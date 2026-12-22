import React,{useMemo,useRef,useState} from 'react'
import {FileInput,FolderOpen,Upload,ChevronRight,CheckCircle2,Download} from 'lucide-react'
import {Dialog,DHeader,useHub} from './ui'
import {stageName,priorityName,fileSize,clean,type Kind,type Workspace} from './model'
import {readBundle,fields,inferTable,inferMap,labels,who,type Bundle,type Table} from './notion-source'
import {guessPerson,makePlan,type Config,type People,type Plan} from './notion'
import {publish} from './notion-write'
import './notion.css'

function download(lines:string[]){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([lines.join('\n')],{type:'text/plain;charset=utf-8'}))
 a.download='Controle-Notion-'+new Date().toISOString().slice(0,10)+'.txt'
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
type Settings={config:Config,kind:Kind,tables:Table[],set:(cfg:Config)=>void}
function Mapping({config,kind,tables,set}:Settings){
 const {index,map}=config,t=tables[index],title=kind==='project'?'Projets':'Tâches'
 return <section className="ni-table">
  <h3>{title} {t&&<small>· {t.body.length} lignes</small>}</h3>
  <select aria-label={'Tableau '+title} value={index} onChange={e=>{const i=+e.target.value;set({index:i,map:inferMap(tables[i],kind)})}}>
   <option value="-1">Ne pas importer ce tableau</option>
   {tables.map((table,i)=><option value={i} key={i}>{table.name} · {table.body.length} lignes{/_all\.csv$/i.test(table.path)?' · _all':''} · {table.path}</option>)}
  </select>
  {t&&<><div className="ni-sample">{t.path}</div>
  {fields(kind).map(f=><label key={f}>{labels[f]}<select value={map[f]} onChange={e=>set({index,map:{...map,[f]:+e.target.value}})}>
   <option value="-1">{f==='title'?'À choisir':'Notes uniquement'}</option>
   {t.head.map((h,j)=><option key={j} value={j}>{h}</option>)}
  </select></label>)}
  {!!t.body[0]&&<div className="ni-sample">Exemple · {t.body[0][map.title]||'Titre manquant'}</div>}</>}
 </section>
}

function choose<T>(from:Set<T>,keys:T[],on:boolean){
 const s=new Set(from);for(const k of keys)if(on)s.add(k);else s.delete(k)
 return s
}
const qty=(n:number,s:string)=>n+' '+s+(n===1?'':'s')
const tabs=['Projets','Tâches','Fichiers','Contrôles']
type ReviewProps={plan:Plan,data:Workspace,back:()=>void,run:(v:boolean)=>void,finish:(text:string,lines:string[],err:boolean)=>void}
function Review({plan,data,back,run,finish}:ReviewProps){
 const {rows,assets,warnings}=plan
 const [tab,setTab]=useState(0),[filter,setFilter]=useState(''),[page,setPage]=useState(0)
 const [selected,pick]=useState(new Set<string>()),[files,include]=useState(new Set<string>())
 const [overrides,override]=useState(new Map<string,string>()),[accept,agree]=useState(false)
 const [progress,tick]=useState(''),cancel=useRef(false)
 const names=new Map(data.items.map(x=>[x.id,x.title]))
 const projects=new Map(data.items.filter(x=>x.kind==='project'&&!x.sample).map(x=>[x.id,x.title]))
 const existing=new Set(data.items.map(x=>x.id))
 for(const r of rows){
  if(!r.existing)names.set(r.item.id,r.item.title)
  if(r.item.kind==='project'&&!r.existing)projects.set(r.item.id,r.item.title)
 }
 const ready=(id:string|null)=>!id||existing.has(id)||selected.has(id)
 const resolved=rows.map(r=>{
  const id=r.item.id,link=overrides.get(id)
  const item=link===undefined?r.item:{...r.item,project:link||null}
  const missing=(r.needsChoice&&link===undefined)||!ready(item.project)
  return {...r,item,missing}
 })
 const grouped=new Map<string,string[]>()
 for(const r of resolved){
  const k=r.item.project
  if(k&&!r.existing&&!r.possible&&(!r.needsChoice||overrides.has(r.item.id))){
   if(!grouped.has(k))grouped.set(k,[])
   grouped.get(k)!.push(r.item.id)
  }
 }
 const chosen=resolved.filter(r=>selected.has(r.item.id)&&!r.existing)
 const missing=chosen.filter(x=>x.missing).length
 const tasks=chosen.filter(x=>x.item.kind==='task')
 const attached=assets.filter(a=>files.has(a.path)&&ready(a.parent)&&!a.exists)
 const weight=attached.reduce((n,f)=>n+f.file.size,0)
 const diagnostics=[...warnings,...rows.flatMap(r=>r.issues.map(x=>r.source+' · '+r.item.title+' • '+x))]
 const out=()=>['ZEN PROJETS   /   CONTRÔLE LOCAL   /   '+new Date().toLocaleString('fr-FR'),'','AVANT IMPORT • points à contrôler',...diagnostics,'','SÉLECTION',
  ...resolved.map(r=>[r.source,r.item.title,r.existing?'Déjà dans Zen':!selected.has(r.item.id)?'Exclue':r.missing?'À relier':'Sélectionnée',r.item.kind==='task'?(names.get(r.item.project||'')||'Hors projet'):'',r.item.id].join(' • ')),
  ...assets.map(a=>(a.exists?'Déjà présent ou similaire':files.has(a.path)&&ready(a.parent)?'Sélectionné':'Exclu')+' • '+a.path+' • '+(names.get(a.parent||'')||'Commun'))]
 const msg=clean(filter)
 const shown=resolved.filter(r=>r.item.kind===(tab===0?'project':'task')&&clean(r.item.title+' '+r.ref+' '+r.issues.join(' ')+' '+(names.get(r.item.project||'')||'')).includes(msg))
 const docs=assets.filter(a=>clean(a.path+' '+(names.get(a.parent||'')||'')).includes(msg))
 const review=diagnostics.filter(d=>clean(d).includes(msg))
 const size=[shown.length,shown.length,docs.length,review.length][tab]
 const slice=<T,>(s:T[])=>s.slice(page*35,page*35+35)
 function nextTab(i:number){setTab(i);setFilter('');setPage(0)}
 function select(ids:string[],on:boolean){pick(choose(selected,ids,on));agree(false)}
 function selectFiles(keys:string[],on:boolean){include(choose(files,keys,on));agree(false)}
 const visibleIds=shown.filter(r=>!r.existing&&!r.possible&&(!r.needsChoice||overrides.has(r.item.id))).map(r=>r.item.id)
 const visibleFiles=docs.filter(a=>!a.exists&&ready(a.parent)&&a.parent).map(a=>a.path)
 const np=rows.filter(r=>r.item.kind==='project').length
 const counts=[np,rows.length-np,assets.length,diagnostics.length]
 async function start(){
  if(!accept||progress||missing)return
  const lines=out().concat(['','RÉSULTAT • lots confirmés par Zen'])
  tick('Vérification de la session…');run(true)
  try{
   const summary=await publish(data,chosen.map(r=>r.item),attached,lines,tick,()=>cancel.current)
   finish(summary,lines.concat(summary),false)
  }catch(e){const error=(e as Error).message||'Connexion interrompue.';finish(error,lines.concat('Interruption • '+error),true)}
 }
 if(progress)return <div className="ni-body" aria-live="polite"><h3>Import en cours</h3><p>{progress}</p>
 <p>Laissez cette fenêtre ouverte. L’arrêt prend effet après le lot ou le fichier en cours.</p><button className="btn" onClick={()=>{cancel.current=true}}>Arrêter après cet envoi</button></div>
 return <>
 <div className="ni-body">
  <div className="row ni-wrap between"><div><h3>Choisir ce que l’équipe pourra consulter</h3>
   <p>Les fiches existantes sont conservées. Dépliez un titre pour relire les notes.</p></div>
   <button className="btn compact" onClick={()=>download(out())}><Download size={15}/>Contrôle</button></div>
  <div className="ni-tabs">{tabs.map((s,i)=><button key={i} aria-pressed={tab===i} onClick={()=>nextTab(i)}>{s} <b>{counts[i]}</b></button>)}</div>
  <div className="row ni-wrap">
   <input type="search" aria-label="Filtrer" placeholder="Filtrer…" value={filter} onChange={e=>{setFilter(e.target.value);setPage(0)}}/>
   {tab<2&&<><button className="textlink" onClick={()=>select(visibleIds,true)}>Cocher les lignes filtrées</button>
    <button className="textlink" onClick={()=>select(shown.map(r=>r.item.id),false)}>Décocher</button></>}
   {tab===2&&<><button className="textlink" onClick={()=>selectFiles(visibleFiles,true)}>Cocher les fichiers liés</button>
    <button className="textlink" onClick={()=>selectFiles(docs.map(a=>a.path),false)}>Décocher</button></>}
  </div>
  <p>{tab===0?'Les titres en double ou absents restent à cocher un par un. « Avec ses tâches » sélectionne les tâches reconnues, hors doublons.':tab===1?'Les liens ambigus restent à cocher un par un. Choisissez un projet ou « Hors projet » pour ces lignes.':tab===2?'Les fichiers communs sont à cocher un par un. Les pages indépendantes restent des fichiers Markdown. Les cases indisponibles indiquent un doublon ou une fiche non cochée.':'Constats de la lecture initiale. Vérifiez les lignes signalées dans les autres onglets.'}</p>
  <div className="ni-list" key={tab+'-'+page}>
   {!size&&<p className="ni-empty">{tab===3?'Aucun signalement.':'Aucun élément à afficher.'}</p>}
   {tab<2&&slice(shown).map(r=>{
    const i=r.item,id=i.id,children=grouped.get(id)||[]
    return <div key={id} className="ni-row">
     <input aria-label={'Choisir '+i.title} type="checkbox" checked={selected.has(id)} disabled={r.existing} onChange={e=>select([id],e.target.checked)}/>
     <div className="grow">
      <details><summary>{i.title} {r.existing&&<small>· Déjà dans Zen</small>}</summary><pre>{r.raw}</pre></details>
      <small>{r.source} {r.possible&&' · '+i.id.slice(-5)} · {stageName[i.status]} · {priorityName[i.priority]} · {i.people.map(a=>data.members.find(m=>m.id===a)?.name).join(', ')||'Sans responsable'} {i.due&&' · '+i.due} {i.eventDate&&' · '+i.eventDate}</small>
      {r.ref&&<div className="ni-sample">Relation · {r.ref}</div>}
      {r.issues.length>0&&<div className="ni-alert">{r.issues.join(' · ')}</div>}
      {r.missing&&selected.has(id)&&<div className="ni-alert">Sélectionnez le projet ou corrigez le lien.</div>}
     </div>
     {tab===0&&!!children.length&&<button className="textlink" onClick={()=>select([...(r.existing?[]:[id]),...children],true)}>Avec ses tâches ({children.length})</button>}
     {tab===1&&!r.existing&&<select aria-label={'Projet de '+i.title} value={overrides.get(id)??(r.needsChoice?'?':i.project||'')} onChange={e=>{override(new Map(overrides).set(id,e.target.value));agree(false)}}>
      {r.needsChoice&&<option disabled value="?">Choisir un projet…</option>}
      <option value="">Hors projet</option>
      {[...projects].map(([key,title])=><option key={key} value={key}>{title} · {key.slice(-5)}{!ready(key)?' (à cocher)':''}</option>)}
     </select>}
    </div>
   })}
   {tab===2&&slice(docs).map(a=><label className="ni-row" key={a.path}>
    <input type="checkbox" checked={files.has(a.path)&&ready(a.parent)} disabled={a.exists||!ready(a.parent)} onChange={e=>selectFiles([a.path],e.target.checked)}/>
    <div className="grow"><b>{a.file.name}</b><div className="ni-sample">{a.path}</div><small>{a.issue||names.get(a.parent||'')} {!ready(a.parent)&&' · fiche non cochée'}</small></div><small>{fileSize(a.file.size)}</small></label>)}
   {tab===3&&slice(review).map((line,i)=><div className="ni-row" key={i}>{line}</div>)}
  </div>
  {size>35&&<div className="row between"><button className="textlink" disabled={!page} onClick={()=>setPage(page-1)}>Précédent</button><small>{page+1} / {Math.ceil(size/35)}</small><button className="textlink" disabled={(page+1)*35>=size} onClick={()=>setPage(page+1)}>Suivant</button></div>}
  <div className="ni-info"><strong>{qty(chosen.length-tasks.length,'projet')} · {qty(tasks.length,'tâche')} · {qty(attached.length,'fichier')} ({fileSize(weight)})</strong>
   {!!missing&&<div className="ni-alert">{qty(missing,'tâche')} à relier dans l’onglet Tâches.</div>}
   <label className="row"><input type="checkbox" checked={accept} onChange={e=>agree(e.target.checked)}/>J’autorise le partage avec les quatre membres des fiches, notes et fichiers cochés. J’ai vérifié les données privées et les sauvegardes.</label>
  </div>
 </div>
 <div className="ni-foot"><button className="btn" onClick={back}>Retour</button>
  <button className="btn primary" onClick={start} disabled={!accept||!!missing||(!chosen.length&&!attached.length)}>Importer la sélection</button></div>
 </>
}


function Wizard({quit}:{quit:()=>void}){
 const {data:live}=useHub()
 const [data]=useState(live)
 const [bundle,store]=useState<Bundle|null>(null),[plan,preview]=useState<Plan|null>(null)
 const [busy,working]=useState(false),[wait,banner]=useState(''),[error,alert]=useState('')
 const [pro,setPro]=useState<Config>({index:-1,map:inferMap(undefined,'project')})
 const [task,setTask]=useState<Config>({index:-1,map:inferMap(undefined,'task')})
 const [people,assign]=useState<People>(new Map())
 const [result,display]=useState<{summary:string,lines:string[],err:boolean}|null>(null)
 const folder=useRef<HTMLInputElement>(null),input=useRef<HTMLInputElement>(null)
 const pairs=useMemo(()=>{
  const names=new Set([...who(bundle?.tables[pro.index],pro.map),...who(bundle?.tables[task.index],task.map)])
  return new Map([...names].map(s=>[s,people.get(s)??guessPerson(s,data.members)]))
 },[bundle,people,data,pro,task])
 function close(){if(busy||wait)return;if(result)location.reload();else quit()}
 async function load(e:React.ChangeEvent<HTMLInputElement>){
  const files=Array.from(e.target.files||[]);e.target.value=''
  if(!files.length)return
  alert('');banner('Lecture…')
  try{
   const b=await readBundle(files,banner)
   const p=inferTable(b,'project'),t=inferTable(b,'task')
   setPro({index:p,map:inferMap(b.tables[p],'project')})
   setTask({index:t===p?-1:t,map:inferMap(b.tables[t],'task')})
   assign(new Map());store(b)
  }catch(e){alert((e as Error).message)}finally{banner('')}
 }
 async function review(){
  if(!bundle)return
  banner('Vérification des liens et des doublons…');alert('')
  try{
   await new Promise(r=>setTimeout(r,20))
   preview(await makePlan(bundle,pro,task,pairs,data))
  }catch(e){alert((e as Error).message)}finally{banner('')}
 }
 const step=result?4:plan?3:bundle?2:1
 const invalid=pro.index===task.index||pro.index>=0&&pro.map.title<0||task.index>=0&&task.map.title<0
 return <Dialog cls="ni" label="Importer depuis Notion" close={close}>
  <DHeader title="Importer depuis Notion" close={close}/>
  <div className="ni-steps">{['Export','Colonnes','Sélection','Bilan'].map((s,i)=><span className={i+1===step?'on':''} key={s}>{i+1} · {s}</span>)}</div>
  {wait?<div className="ni-body" role="status">{wait}</div>:result?<div className="ni-body">
   <h3 className="row">{!result.err&&<CheckCircle2 className="blue"/>}{result.err?'Import interrompu':'Import terminé'}</h3>
   <div role="status">{result.summary}</div>
   <p>{result.err?'Les lots enregistrés restent en place. Téléchargez le bilan, rechargez puis vérifiez avant de relancer le même export.':'Vérifiez les fiches, leurs tâches et les pièces jointes dans Zen. Gardez une copie de votre export Notion et du bilan.'}</p>
   <div className="row ni-wrap"><button className="btn" onClick={()=>download(result.lines)}><Download size={16}/>Télécharger le bilan</button><button className="btn primary" onClick={close}>Voir mon espace</button></div>
  </div>:plan?<Review plan={plan} data={data} back={()=>preview(null)} run={working} finish={(summary,lines,err)=>{working(false);display({summary,lines,err})}}/>:!bundle?
  <div className="ni-body">
   <h3>Vos tableaux Projets et Tâches</h3>
   <p>Dans Notion, exportez les deux bases au format <b>Markdown et CSV</b> avec les sous-pages et les fichiers. Sélectionnez les deux exports ensemble ou le ZIP complet.</p>
   <div className="ni-drop">
    <input type="file" aria-label="Export Notion" multiple hidden ref={input} accept=".zip,.csv,.md,.markdown" onChange={load}/>
    <input type="file" aria-label="Dossier Notion" multiple hidden ref={el=>{folder.current=el;el?.setAttribute('webkitdirectory','')}} onChange={load}/>
    <button className="btn primary" onClick={()=>input.current?.click()}><Upload size={17}/>Choisir un ZIP ou des CSV</button>
    <button className="btn" onClick={()=>folder.current?.click()}><FolderOpen size={17}/>Choisir un dossier</button>
    <p>Pour un gros export, décompressez le ZIP puis choisissez le dossier complet.</p>
   </div>
   {error&&<div role="alert" className="ni-alert">{error}</div>}
   <div className="ni-info"><b>Lecture locale jusqu’à votre confirmation</b><p>Enregistrez d’abord une sauvegarde de l’équipe dans Paramètres. Aucun droit Notion n’est repris. Seuls les contenus destinés à toute l’équipe doivent être sélectionnés.</p></div>
   <p>Deux tableaux par passage. Les autres pages peuvent être jointes comme fichiers. Les vues, automatisations, historiques et formules actives restent dans Notion.</p>
  </div>:<>
  <div className="ni-body">
   <div><h3>Associer les colonnes</h3><p>Choisissez les deux tableaux et vérifiez surtout « Projet lié ». Les notes incluront toutes les colonnes de chaque ligne retenue. Un CSV « _all » peut inclure des lignes masquées dans Notion.</p></div>
   <div className="ni-grid">
    <Mapping tables={bundle.tables} kind="project" config={pro} set={setPro}/>
    <Mapping tables={bundle.tables} kind="task" config={task} set={setTask}/>
   </div>
   {task.index>=0&&task.map.link<0&&(pro.index<0||pro.map.reverse<0)&&<div className="ni-alert">Aucune relation choisie. Les tâches seront hors projet, sauf correction manuelle.</div>}
   {!!pairs.size&&<section className="ni-table"><h3>Correspondance des collaborateurs</h3>
    {[...pairs].map(([person,id])=><label key={person}>{person}<select value={id} onChange={e=>assign(new Map(people).set(person,e.target.value))}>
     <option value="">Sans attribution</option>{data.members.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
    </select></label>)}
   </section>}
   <p>Dates numériques en jour/mois/année ou année-mois-jour. Une plage peut fournir le début et l’échéance. Vérifiez les heures dans les notes.</p>
   {(error||invalid)&&<div className="ni-alert" role="alert">{error||'Choisissez au moins un tableau et une colonne de titre par tableau. Utilisez deux tableaux distincts.'}</div>}
  </div>
  <div className="ni-foot"><button className="btn" onClick={()=>{store(null);alert('')}}>Retour</button><button className="btn primary" disabled={invalid} onClick={review}>Voir l’aperçu<ChevronRight size={16}/></button></div></>}
 </Dialog>
}
export function NotionImport(){
 const [open,show]=useState(false)
 return <><button type="button" className="settingrow row" onClick={()=>show(true)}><FileInput size={18}/>Importer depuis Notion</button>
 {open&&<Wizard quit={()=>show(false)}/>}</>
}
