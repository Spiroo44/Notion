import {unzipSync} from 'fflate'
import {clean, fileSize, maxFile, type Kind} from './model'
export const labelOf=(s:string)=>clean(s).replace(/[^\p{L}\p{N}]+/gu,' ').trim()
export const base=(s:string)=>s.split('/').pop()||''
export const dir=(s:string)=>s.slice(0,Math.max(0,s.lastIndexOf('/')))
export const decoded=(s:string)=>{try{return decodeURIComponent(s)}catch{return s}}
const notionPattern=/(?<![a-f0-9])[a-f0-9]{8}(?:-?[a-f0-9]{4}){3}-?[a-f0-9]{12}(?![a-f0-9])/gi
export const ids=(s:string)=>Array.from(new Set((decoded(s).match(notionPattern)||[]).map(x=>x.toLowerCase().replaceAll('-',''))))
export const notionId=(s:string)=>ids(s.split(/[?#]/)[0])[0]||''
export const stem=(s:string)=>s.replace(/(?:_all)?\.(?:md|csv|markdown)$/i,'')
export const pretty=(s:string)=>stem(base(s)).replace(notionPattern,'').trim()
export const keyPath=(s:string)=>s.normalize('NFC').toLowerCase().replaceAll('\\','/').replace(/^\.\//,'')
export type Source={path:string,file:File,text?:string}
export type Table={path:string,name:string,head:string[],body:string[][]}
export type Bundle={tables:Table[],sources:Source[],warnings:string[]}
const MiB=1024**2
const useFolder='Décompressez l’export sur votre ordinateur et utilisez « Choisir un dossier ».'
function parseRows(input:string,sep:string,first=false){
 const rows:string[][]=[]
 let field='',row:string[]=[],quoted=false,cells=0
 for(let i=0;i<=input.length;i++){
  const c=input[i]
  if(c===undefined&&quoted)throw Error('Guillemet non fermé dans le CSV.')
  if(c==='"'&&(quoted||!field)){
   if(quoted&&input[i+1]==='"'){field+='"';i++}
   else quoted=!quoted
  }else if(!quoted&&(c===sep||c==='\n'||c==='\r'||c===undefined)){
   row.push(field.trim());field=''
   if(++cells>2000000)throw Error('Trop de cellules. Scindez le tableau.')
   if(c===sep)continue
   if(row.some(Boolean)){rows.push(row);if(first)return rows}
   if(c==='\r'&&input[i+1]==='\n')i++
   row=[]
  }else field+=c
 }
 return rows
}
export function csv(input:string,path:string):Table{
 const s=input.replace(/^\uFEFF/,'').replace(/^\s*(?:\r?\n)+/,'')
 const sep=[',',';','\t'].map(c=>{try{return {c,n:parseRows(s,c,true)[0]?.length||0}}catch{return {c,n:0}}}).sort((a,b)=>b.n-a.n)[0].c
 const [head,...body]=parseRows(s,sep)
 if(!head?.length)throw Error('Tableau vide.')
 for(const row of body)if(row.length>head.length)throw Error('Nombre de colonnes incohérent. Vérifiez le format CSV.')
 return {path,name:pretty(path)||'Tableau',head:head.map((x,i)=>x||'Colonne '+(i+1)),body}
}
export async function readBundle(files:File[],progress:(v:string)=>void=()=>{}):Promise<Bundle>{
 const sources:Source[]=[],warnings:string[]=[],tables:Table[]=[]
 const seen=new Set<string>()
 let unpacked=0,textBytes=0,steps=0
 function usable(path:string){
  const parts=path.split('/')
  if(!path||path.endsWith('/')||parts.some(x=>x==='__MACOSX'||x.startsWith('.')&&x!=='..'))return false
  if(path.startsWith('/')||parts.includes('..')||/[\0-\x1f]/.test(path)){warnings.push('Chemin ignoré • '+path);return false}
  return true
 }
 async function collect(path:string,file:File,depth:number,fromDir=false){
  if(!usable(path))return
  if(++steps%75===0){progress(steps+' éléments lus…');await new Promise(r=>setTimeout(r,0))}
  if(steps>50000)throw Error('Plus de 50 000 entrées. Sélectionnez seulement le dossier concerné.')
  if(/\.zip$/i.test(path)&&depth<2&&(!depth&&!fromDir||/^(?:export(?:block)?[-_ ]?|.*part[-_ ]?\d+)/i.test(base(path)))){
   if(file.size>200*MiB)throw Error(useFolder)
   let entries:Record<string,Uint8Array>
   try{
    entries=unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:e=>{
     if(e.name.endsWith('/'))return false
     unpacked+=e.originalSize
     if(!Number.isSafeInteger(unpacked)||unpacked>260*MiB)throw Error(useFolder)
     return true
    }})
   }catch{throw Error('ZIP trop volumineux, incomplet ou non reconnu. '+useFolder)}
   for(const [name,bytes] of Object.entries(entries)){
    const p=name.replaceAll('\\','/').replace(/^(\.\/)+/,'').normalize('NFC')
    await collect(p,new File([bytes as Uint8Array<ArrayBuffer>],base(p)),depth+1)
   }
   return
  }
  if(!file.size){warnings.push('Fichier vide • '+path);return}
  if(file.size>maxFile){warnings.push('Plus de 25 Mo • '+path+' ('+fileSize(file.size)+')');return}
  if(seen.has(keyPath(path))){warnings.push('Chemin en double, première copie conservée • '+path);return}
  seen.add(keyPath(path))
  const source:Source={path,file}
  if(/\.(md|markdown|csv)$/i.test(path)){
   textBytes+=file.size
   if(textBytes>70*MiB)throw Error('Plus de 70 Mo de texte. Exportez les deux bases seules avec leurs sous-pages ou procédez par lots.')
   try{source.text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())}
   catch{warnings.push('Encodage illisible. Utilisez UTF-8 • '+path)}
   if(source.text&&/\.csv$/i.test(path)){
    try{tables.push(csv(source.text,path))}
    catch(e){warnings.push(path+' • '+(e as Error).message)}
   }
  }
  sources.push(source)
 }
 progress('Lecture sur cet appareil…')
 for(const file of files){
  const path=file.webkitRelativePath||file.name
  await collect((file.webkitRelativePath?path.slice(path.indexOf('/')+1):path).normalize('NFC'),file,0,!!file.webkitRelativePath)
 }
 tables.sort((a,b)=>Number(/_all\.csv$/i.test(b.path))-Number(/_all\.csv$/i.test(a.path))||a.name.localeCompare(b.name,'fr'))
 if(!tables.length)throw Error('Aucun tableau CSV lisible. Sélectionnez l’export « Markdown et CSV » contenant Projets et Tâches. '+warnings.slice(0,3).join(' '))
 return {sources,tables,warnings}
}

export const labels={
 title:'Titre',link:'Projet lié',reverse:'Tâches liées',people:'Responsables',status:'Statut',priority:'Priorité',start:'Début',
 due:'Échéance',event:'Date de prestation',category:'Type de projet',id:'ID ou URL de la fiche'
}
export type Field=keyof typeof labels
export type Mapping=Record<Field,number>
const names:Record<Field,string>={
 title:'nom|name|titre|title|intitule|libelle|nom du projet|nom de la tache|tache|task|projet|project|evenement|mission',
 link:'projet|projets|project|projects|projet lie|projet associe|projet parent|relation projet|nom du projet|base projets|projet rattache|projets lies|dossier',
 reverse:'taches|tasks|taches liees|taches associees|relation taches|liste des taches',
 people:'responsable|responsables|assigne a|assigne|assignee|assignes|assignes a|personne|personnes|chef de projet|charge de projet|collaborateur|collaborateurs|equipe|owner|assigned to|assignees|attribue a|qui|intervenants',
 status:'statut|etat|status|avancement|progression|progress|fait|termine|done|etape',
 priority:'priorite|priority|importance|urgence|niveau de priorite',
 start:'date de debut|date debut|debut|du|start|start date|debut du projet',
 due:'date limite|echeance|date d echeance|date butoir|deadline|due date|due|fin|date de fin|date fin|a faire pour|date de livraison|a rendre le',
 event:'date de prestation|date prestation|date d evenement|date de l evenement|date evenement|date du projet|date event|event date|prestation|date',
 category:'type de projet|type projet|type de prestation|type d evenement|categorie|type|activite|nature|category|format',
 id:'id notion|notion id|id de fiche|url notion|url de la page|lien notion|page id|id de page|page url|identifiant notion|id de la page'
}
export const fields=(kind:Kind)=>(Object.keys(labels) as Field[]).filter(f=>kind==='project'?f!=='link':!['reverse','event','category'].includes(f))
export function inferTable(b:Bundle,kind:Kind){
 const match=kind==='project'?/\b(projets?|projects?)\b/:/\b(taches?|tasks?)\b/
 return b.tables.findIndex(t=>match.test(labelOf(t.name)))
}
export function inferMap(t:Table|undefined,kind:Kind):Mapping{
 const headers=t?.head.map(labelOf)||[]
 const m={} as Mapping
 for(const f of Object.keys(names) as Field[]){
  let hints=names[f].split('|')
  if(f==='title')hints=hints.filter(x=>kind==='project'?!/tache|task/.test(x):!/projet|project/.test(x))
  if(f==='due'&&kind==='task')hints.push('date')
  m[f]=hints.map(x=>headers.indexOf(x)).find(x=>x>=0)??-1
 }
 if(m.title<0&&t)m.title=0
 if(m.link===m.title)m.link=-1
 return m
}
export const cells=(row:string[],map:Mapping,f:Field)=>(row[map[f]]||'').trim()
export const peopleIn=(s:string)=>s.split(/[,;\n]+/).map(x=>x.trim()).filter(Boolean)
export function who(t:Table|undefined,m:Mapping){
 return t?t.body.flatMap(row=>peopleIn(cells(row,m,'people'))):[]
}

