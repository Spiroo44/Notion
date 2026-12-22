import type {Item,Workspace} from './model'
import type {Asset} from './notion'
import {uploadFile,readWorkspace} from './transfers'

export const bytes=(value:unknown)=>new TextEncoder().encode(JSON.stringify(value)).length
export function batches(rows:Item[]){
 const result:Item[][]=[]
 let group:Item[]=[],n=0
 for(const item of rows){
  const k=bytes(item)+1
  if(k>180000)throw Error('Fiche trop longue • '+item.title)
  if(n+k>180000||group.length===75){result.push(group);group=[];n=0}
  group.push(item);n+=k
 }
 if(group.length)result.push(group)
 return result
}
export async function publish(data:Workspace,rows:Item[],assets:Asset[],log:string[],update:(s:string)=>void,stop:()=>boolean){
 let count=0,sent=0,skips=0
 const aborted=()=>{if(stop())throw Error('Arrêt demandé. Les lots déjà validés restent disponibles.')}
 const check=async(r:Response)=>{
  if(!r.ok){const e=await r.json().catch(()=>({}));throw Error(e.error||'Connexion interrompue. Vérifiez le dernier lot.')}
 }
 const before=await fetch('/api/espace',{cache:'no-store',signal:AbortSignal.timeout(60000)})
 await check(before)
 const current:Workspace=await readWorkspace(before)
 if(current.scope!==data.scope||current.me!=='m1'||data.members.some(m=>current.members.find(x=>x.id===m.id)?.version!==m.version))throw Error('Un profil a changé. Rechargez la page pour vérifier les attributions.')
 for(const items of batches(rows)){
  aborted()
  update('Fiches · '+count+' sur '+rows.length)
  const r=await fetch('/api/espace',{method:'POST',headers:{'Content-Type':'application/json','x-zen-client':'1'},
   body:JSON.stringify({action:'notion-import',scope:data.scope,items}),signal:AbortSignal.timeout(60000)})
  await check(r)
  const {added,skipped}=await r.json()
  for(const item of items)log.push((added.includes(item.id)?'Ajoutée':'Existante')+' • '+item.title+' • '+item.id)
  skips+=skipped.length
  count+=items.length
 }
 const known=new Set(current.files.map(f=>JSON.stringify([f.item,f.name,f.size])))
 for(const a of assets){
  aborted()
  const key=JSON.stringify([a.parent,a.file.name,a.file.size])
  if(known.has(key)){log.push('Fichier similaire déjà présent • '+a.path);continue}
  const tick=(p:number)=>update('Fichier '+(sent+1)+' sur '+assets.length+' · '+a.file.name+' · '+p+' %')
  tick(0)
  const r=await uploadFile(a.parent,a.file,tick,true)
  await check(r);known.add(key);sent++
  log.push('Fichier ajouté • '+a.path)
 }
 const total=count-skips
 return total+(total===1?' fiche ajoutée':' fiches ajoutées')+' et '+sent+(sent===1?' fichier transféré.':' fichiers transférés.')+(skips?' Déjà dans Zen • '+skips+'.':'')
}
