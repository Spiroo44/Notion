import {clean,emptyItem, type Workspace,type Item, type Kind,type Member} from './model'
import {base,dir,stem,decoded,ids,notionId,pretty,labelOf,keyPath,cells,peopleIn,type Bundle,type Table,type Mapping,type Field,type Source} from './notion-source'

export type Config={index:number,map:Mapping}
export type Row={item:Item,issues:string[],source:string,existing:boolean,ref:string,reverse:string,doc?:Source,raw:string,missing:boolean,needsChoice:boolean,possible:boolean}
export type Asset={file:File,path:string,parent:string|null,exists:boolean,issue:string}
export type Plan={rows:Row[],assets:Asset[],warnings:string[]}
export type People=Map<string,string>
const nameKey=(s:string)=>clean(s).replace(/\s+/g,' ')
const idKey=(s:string)=>'nt-'+s
const enc=new TextEncoder()
const cut=(s:string,n:number)=>s.slice(0,n).replace(/[\uD800-\uDBFF]$/,'')
async function fingerprint(s:string){
 const buf=await crypto.subtle.digest('SHA-256',enc.encode(s))
 return Array.from(new Uint8Array(buf).subarray(0,16),b=>b.toString(16).padStart(2,'0')).join('')
}
function index<T>(map:Map<string,T[]>,key:string,val:T){
 if(!key)return
 const group=map.get(key)||[]
 group.push(val);map.set(key,group)
}
const monthNames=['janvier january jan janv','fevrier february fev fevr feb','mars march mar','avril april avr apr','mai may','juin june jun','juillet july juil juill jul','aout august aug','septembre september sep sept','octobre october oct','novembre november nov','decembre december dec']
export function when(value:string){
 const s=clean(value).replace(/^[ @]+/,'').replace(/(\d+)er\b/,'$1').replace(/[.,]/g,'').replace(/\s+/g,' ')
 const iso=s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?=\D|$)/)
 const num=s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?=\D|$)/)
 const words=s.match(/^(?:(\d{1,2}) )?([a-z]+) (?:(\d{1,2}) )?(\d{4})\b/)
 let y='',m=0,d=0
 if(iso){y=iso[1];m=+iso[2];d=+iso[3]}
 else if(num){y=num[3];m=+num[2];d=+num[1];if(m>12&&d<=12)[m,d]=[d,m]}
 else if(words){y=words[4];d=Number(words[1]||words[3]);m=1+monthNames.findIndex(a=>a.split(' ').includes(words[2]))}
 if(!y||!m||!d)return ''
 const day=y+'-'+String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0')
 return Number.isFinite(Date.parse(day))&&new Date(day).toISOString().slice(0,10)===day?day:''
}
export function guessPerson(raw:string,members:Member[]){
 const email=raw.match(/[\w.+-]+@[\w.-]+/)?.[0]
 const matches=members.filter(m=>email?clean(m.email||'')===clean(email):labelOf(m.name)===labelOf(raw))
 return matches.length===1?matches[0].id:''
}
function fieldsOf(table:Table,map:Mapping,c:string[],item:Item,people:People,issues:string[]){
 const get=(f:Field)=>cells(c,map,f)
 const status=labelOf(get('status'))
 if(/^(fait|termine|terminee|fini|cloture|livre|done|completed|complete|oui|yes|true|checked|realise|realisee|archive|valide)$/.test(status)||/^[✅☑✓]$/.test(get('status')))item.status='done'
 else if(/^(en cours|en cours de realisation|in progress|ongoing|doing|en production|en preparation|confirme|actif|active)$/.test(status))item.status='active'
 else if(/^(en attente|en pause|en suspens|suspendu|on hold|waiting|blocked|bloque|annule|annulee)$/.test(status))item.status='hold'
 else if(status&&!/^(to do|todo|a faire|a venir|non commence|pas commence|not started|aucun|aucune|non|no|false|unchecked|planifie|prevu|backlog)$/.test(status))issues.push('Statut à vérifier')
 const priority=labelOf(get('priority'))
 if(/^(high|haute?|urgente?|tres haute?|critique|elevee?|p1|p0|1|important|importante)$/.test(priority))item.priority='high'
 else if(/^(low|basse|bas|faible|p3|p4|3)$/.test(priority))item.priority='low'
 else if(priority&&!/^(medium|middle|moyen|moyenne|normal|normale|standard|p2|2)$/.test(priority))issues.push('Priorité à vérifier')
 const dates=(field:Field)=>get(field).split(/\s*(?:→|->|\s(?:au|to|–|—|-)\s)\s*/).filter(Boolean)
 const due=dates('due'),start=dates('start')
 item.start=when(start[0]||(due.length>1?due[0]:''))
 item.due=when(due.at(-1)||(start.length>1?start.at(-1)!:''))
 if(item.kind==='project'){
  item.eventDate=when(get('event'));item.category=cut(get('category'),55)
  if(get('category').length>55)issues.push('Type abrégé')
  if(get('event')&&!item.eventDate)issues.push('Date de prestation à vérifier')
 }
 if((get('start')&&!item.start)||(get('due')&&!item.due))issues.push('Date à vérifier')
 if(item.due&&item.start>item.due){item.start='';issues.push('Début après échéance')}
 const owners=peopleIn(get('people')).map(x=>people.get(x))
 if(owners.some(x=>!x))issues.push('Responsable à associer')
 item.people=[...new Set(owners.filter(Boolean) as string[])]
 return table.head.map((label,i)=>c[i]?label+' — '+c[i]:'').filter(Boolean).join('\n')
}
function cleanRef(s:string){
 return decoded(s).replace(/\s*\(https?:\/\/[^)]+\)/gi,'').replace(/\[([^\]]+)\]/g,'$1').replace(/^https?:\/\/.*$/i,'').trim()
}
function resolvePath(parent:string,ref:string){
 const out=parent?parent.split('/'):[]
 for(const part of decoded(ref).split('/')){
  if(part==='..')out.pop()
  else if(part&&part!=='.')out.push(part)
 }
 return keyPath(out.join('/'))
}

export async function makePlan(b:Bundle,projects:Config,tasks:Config,people:People,data:Workspace):Promise<Plan>{
 const rows:Row[]=[],warnings=[...b.warnings],assets:Asset[]=[]
 const used=new Set<string>(),byName=new Map<string,Source[]>(),byId=new Map<string,Source[]>(),byFile=new Map<string,Source[]>()
 const byPath=new Map<string,Source>(),current=new Map(data.items.map(x=>[x.id,x])),sameName=new Map<string,Item[]>()
 const linked=new Map<string,Set<string>>(),parents=new Map<string,Set<string>>()
 function tie(map:Map<string,Set<string>>,p:string,id:string){
  const k=keyPath(p);if(!map.has(k))map.set(k,new Set());map.get(k)!.add(id)
 }
 for(const i of data.items)index(sameName,i.kind+nameKey(i.title),i)
 for(const s of b.sources){
  byPath.set(keyPath(s.path),s);index(byFile,keyPath(base(s.path)),s)
  if(/\.(md|markdown)$/i.test(s.path)){
   const basename=labelOf(pretty(s.path)),heading=labelOf(s.text?.match(/^#\s+(.+)$/m)?.[1]||'')
   index(byName,basename,s);if(heading!==basename)index(byName,heading,s)
   index(byId,notionId(base(s.path)),s)
  }
 }
 const seen=new Set<string>(),overflow:Source[]=[]
 async function read(cfg:Config,kind:Kind){
  const t=b.tables[cfg.index]
  if(!t)return
  const {map}=cfg
  if(map.title<0)throw Error('Choisissez la colonne Titre du tableau '+t.name+'.')
  const root=keyPath(stem(t.path)),tableId=notionId(base(t.path))
  for(const s of b.sources)if(/\.csv$/i.test(s.path)&&keyPath(stem(s.path))===root)used.add(s.path)
  const repeats=new Map<string,number>(),totals=new Map<string,number>()
  for(const a of t.body){const k=labelOf(cells(a,map,'title'));totals.set(k,(totals.get(k)||0)+1)}
  for(const [n,c] of t.body.entries()){
   const get=(f:Field)=>cells(c,map,f),title=get('title'),k=labelOf(title),source=t.name+' · ligne '+(n+2)
   const issues:string[]=[],item=emptyItem(kind)
   item.title=cut(title||'Sans titre · ligne '+(n+2),140)
   if(!title)issues.push('Titre absent')
   if(title.length>140)issues.push('Titre abrégé')
   const csvId=notionId(get('id'))
   if(get('id')&&!csvId)issues.push('ID Notion non reconnu')
   const possibleDocs=csvId?byId.get(csvId)||[]:byName.get(k)||[]
   const candidates=possibleDocs.filter(d=>csvId||keyPath(dir(d.path))===root||tableId&&notionId(base(dir(d.path)))===tableId||
    !notionId(base(dir(d.path)))&&nameKey(base(dir(d.path)))===nameKey(t.name))
   const doc=candidates.length===1&&(csvId||totals.get(k)===1)?candidates[0]:undefined
   if(!doc&&candidates.length)issues.push('Page à vérifier dans les fichiers')
   const id=csvId||notionId(base(doc?.path||''))
   const fallbackName=nameKey(title)
   const seq=1+(repeats.get(fallbackName)||0);repeats.set(fallbackName,seq)
   const fallback=JSON.stringify([kind,tableId||nameKey(t.name),nameKey(item.title),seq])
   item.id=idKey(id||await fingerprint(fallback))
   if(seen.has(item.id)){warnings.push(source+' • ID en double ignoré • '+title);continue}
   seen.add(item.id)
   const existing=current.get(item.id)
   if(existing&&existing.kind!==kind)throw Error('La fiche « '+title+' » existe déjà sous un autre type. Vérifiez le choix des tableaux.')
   if(!id&&kind==='project')issues.push('ID absent • rapprochement par nom')
   const possible=!!sameName.get(kind+nameKey(item.title))?.some(x=>x.id!==item.id)||Number(totals.get(k))>1||!title
   if(possible&&!existing)issues.push('Titre absent ou en double')
   const props=fieldsOf(t,map,c,item,people,issues)
   const raw=[doc?.text?.trim(),props].filter(Boolean).join('\n\n')
   if(raw.length>25000){
    const path='Notes intégrales – '+item.id.slice(3)+'.md'
    overflow.push({path,file:new File([raw],path)});tie(linked,path,item.id)
    item.notes=cut(raw,24800)+'\n\nTexte abrégé. Sélectionnez le fichier des notes intégrales lors de l’import.'
    issues.push('Notes longues • joindre le fichier intégral')
   }else item.notes=raw
   if(doc?.text){used.add(doc.path);tie(parents,stem(doc.path),item.id)}
   const refs=(text:string,from:string)=>{
    const matches=text.matchAll(/(?:\]\(|(?:^|[\s,(]))([^()\n,]+?\.[a-z0-9]{1,12})(?=[\s,)]|$)/gim)
    for(const match of matches){
     const ref=match[1].trim()
     if(/^https?:|^data:|^mailto:|\.csv$|\.md$/i.test(ref))continue
     let s=byPath.get(resolvePath(from,ref))
     if(!s){const a=byFile.get(keyPath(base(decoded(ref))));if(a?.length===1&&ref.includes('/'))s=a[0]}
     if(s)tie(linked,s.path,item.id)
     else if(/\.(pdf|docx?|pptx?|xlsx?|jpe?g|png|gif|webp|svg|zip|mp4|wav|mp3)$/i.test(ref))issues.push('Fichier à vérifier • '+base(decoded(ref)).slice(-90))
    }
   }
   if(doc?.text)refs(doc.text,dir(doc.path))
   for(const v of c)if(v.includes('.'))refs(v,dir(t.path))
   rows.push({item,issues,source,existing:!!existing,ref:kind==='task'?get('link'):'',reverse:kind==='project'?get('reverse'):'',doc,raw,missing:false,needsChoice:false,possible})
  }
 }
 await read(projects,'project')
 await read(tasks,'task')
 const available=new Map(data.items.filter(i=>i.kind==='project'&&!i.sample).map(i=>[i.id,i.title]))
 const projectNames=new Map<string,string[]>(),reverse=new Map<string,string[]>(),inverseName=new Map<string,string[]>()
 for(const r of rows.filter(x=>x.item.kind==='project')){
  available.set(r.item.id,r.item.title)
  for(const key of ids(r.reverse))index(reverse,idKey(key),r.item.id)
  for(const part of r.reverse.split(/,\s*|\n/))index(inverseName,nameKey(cleanRef(part)),r.item.id)
 }
 for(const [id,title] of available)index(projectNames,nameKey(title),id)
 const uniqueTask=new Map<string,number>()
 for(const {item} of rows)if(item.kind==='task')uniqueTask.set(nameKey(item.title),(uniqueTask.get(nameKey(item.title))||0)+1)
 for(const r of rows){
  if(r.item.kind!=='task'||r.existing)continue
  const references=ids(r.ref).map(idKey)
  const hits=references.filter(key=>available.has(key))
  const label=nameKey(cleanRef(r.ref))
  const direct=hits.length?hits:projectNames.get(label)||[]
  const back=reverse.get(r.item.id)||(uniqueTask.get(nameKey(r.item.title))===1?inverseName.get(nameKey(r.item.title)):undefined)||[]
  const found=[...new Set([...direct,...back])]
  if(found.length===1&&references.length<=1){
   r.item.project=found[0]
   if(references.length&&!hits.length)r.issues.push('Lien par nom ou relation inverse à vérifier')
  }else if(r.ref||found.length){
   r.needsChoice=true;r.issues.push(found.length>1||references.length>1?'Plusieurs projets possibles':'Projet introuvable')
  }
 }
 const uploads=new Set(data.files.map(f=>JSON.stringify([f.item,f.name,f.size])))
 for(const s of b.sources.concat(overflow)){
  if(used.has(s.path))continue
  let folder=dir(s.path),owner=linked.get(keyPath(s.path))
  while(folder&&!owner){owner=parents.get(keyPath(folder));folder=dir(folder)}
  const parent=owner?.size===1?[...owner][0]:null
  const file=s.file,orig=base(s.path).trim().replace(/[\x00-\x1f\x7f/\\]/g,'-')
  const name=orig.length>240?cut(orig,185)+'…'+orig.slice(-50):orig
  const k=JSON.stringify([parent,name,file.size])
  const exists=uploads.has(k)
  const issue=exists?'Déjà présent ou même nom et taille':owner&&owner.size>1?'Plusieurs fiches • fichier commun':!parent?'Fichier commun':''
  assets.push({path:s.path,parent,exists,issue,file:file.name===name?file:new File([file],name)})
  if(exists)warnings.push('Fichier à contrôler • '+s.path+' • même nom et même taille')
  uploads.add(k)
 }
 return {rows,assets,warnings}
}

