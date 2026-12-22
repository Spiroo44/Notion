'use client'
import React,{useState,type ComponentType} from 'react'
import {Check,Link2,Link2Off,LockKeyhole,Plus,Users,NotebookPen,CalendarDays,ChevronDown,Search,X,Trash2,Rows3,Download,Upload,Archive,SquareCheckBig,StickyNote} from 'lucide-react'
import {type Personal,type Item,type Priority,priorityName,priorities,niceDate,clean} from './model'
import {Dialog,DHeader,useHub,Avatar,SelectBox,Due,StatusControl,PriorityTag,Blank,ProjectLink} from './ui'

import {CleanupDate} from './cleanup-date'
import {FilterButton,LocalChips} from './task-filters'
import {matcher,privateTask,empty,type Filter} from './filters'

export function blankPrivate(kind:Personal['kind'],task?:string,due=''):Personal{
 return {kind,id:'',version:0,title:'',body:'',priority:'normal',done:false,due,links:task?[task]:[],updated:0,created:0}
}
const caption=(n:Personal)=>n.kind==='note'?'Note privée':'Tâche privée'

export function PrivateEditor({initial,close}:{initial:Personal,close:()=>void}){
 const {busy,data,send,notice,confirm,tasks,projects}=useHub()
 const [n,set]=useState(initial)
 const [q,query]=useState('')
 const [pick,show]=useState(false)
 const task=n.kind==='todo'
 const patch=(fields:Partial<Personal>)=>set({...n,...fields})
 const project=(t:Item)=>projects.find(p=>p.id===t.project)?.title||'Hors projet'
 const attached=tasks.filter(t=>n.links.includes(t.id))
 const matches=tasks.filter(t=>!n.links.includes(t.id)&&clean(t.title+' '+project(t)).includes(clean(q))).sort((a,b)=>Number(a.status==='done')-Number(b.status==='done')||Number(b.people.includes(data.me))-Number(a.people.includes(data.me))||a.title.localeCompare(b.title,'fr'))
 function cancel(){
  if(busy)return
  if(JSON.stringify(n)!==JSON.stringify(initial))confirm('Fermer sans enregistrer ?','Les modifications de cet élément privé seront perdues.',close,'Fermer sans enregistrer')
  else close()
 }
 function remove(){
  confirm('Supprimer cet élément privé ?','Les tâches partagées resteront inchangées.',async()=>{
   if(await send({action:'personal-remove',id:n.id,version:n.version,scope:data.scope})){close();notice('Élément privé supprimé')}
  })
 }
 async function save(e:React.FormEvent){
  e.preventDefault()
  if(busy||!n.title.trim())return
  const ok=await send({action:'personal-save',entry:n,scope:data.scope})
  if(ok){close();notice(task?'Tâche privée enregistrée':'Note privée enregistrée')}
 }
 const title=n.id?caption(n):task?'Nouvelle tâche privée':'Nouvelle note privée'
 return <Dialog label={title} close={cancel} cls="editor privateeditor">
 <DHeader title={title} close={cancel}/>
 <form onSubmit={save}>
  <div className="formbody">
   <div className="privacyline row"><LockKeyhole size={16}/>Visible uniquement par vous, même après liaison.</div>
   <label className="field">{task?'Titre de la tâche privée':'Titre de la note'}<input data-focus value={n.title} onChange={e=>patch({title:e.target.value})} required maxLength={140} placeholder={task?'Ex. Préparer mes questions':'Ex. Idées pour le séminaire'}/></label>
   <label className="field">{task?'Détails privés':'Contenu de la note'}<textarea rows={task?3:6} maxLength={25000} value={n.body} onChange={e=>patch({body:e.target.value})} placeholder="Écrivez ici…"/></label>
   <div className="grid2">
    <label className="field">{task?'Échéance':'Date de suivi'}<input type="date" value={n.due} onChange={e=>patch({due:e.target.value})}/></label>
    <label className="field">Priorité<SelectBox label="Priorité privée" value={n.priority} onChange={priority=>patch({priority:priority as Priority})} options={priorities.map(k=>[k,priorityName[k]])}/></label>
   </div>
   {task&&<label className="pcheck row"><input type="checkbox" checked={n.done} onChange={e=>patch({done:e.target.checked})}/>Tâche privée terminée</label>}
   {task&&n.done&&<CleanupDate stamp={n.deleteAt} detail/>}
   <div className="privatelinks">
    <h3 className="row"><Link2 size={17}/>Tâches partagées liées</h3>
    {attached.map(t=><div key={t.id} className="pattach row"><span className="grow"><b>{t.title}</b><small>{project(t)}</small></span><button type="button" className="icon redhover" aria-label={'Délier '+t.title} title="Délier" onClick={()=>patch({links:n.links.filter(k=>k!==t.id)})}><Link2Off size={17}/></button></div>)}
    {!tasks.length?<p className="small muted">Créez d’abord une tâche d’équipe. Vous pourrez la lier plus tard.</p>:!pick?<button type="button" className="textlink" disabled={attached.length>=40} onClick={()=>show(true)}><Plus size={16}/>{attached.length?'Lier une autre tâche':'Lier une tâche'}</button>:
     <div className="privatepick">
      <div className="row"><input autoFocus aria-label="Rechercher une tâche partagée" placeholder="Rechercher une tâche ou un projet…" value={q} onChange={e=>query(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')e.preventDefault()}}/><button className="icon" aria-label="Fermer la liste" type="button" onClick={()=>show(false)}><X size={16}/></button></div>
      <div>{matches.map(t=><button type="button" key={t.id} className="row" onClick={()=>{patch({links:[...attached.map(t=>t.id),t.id]});query('');show(false)}}><span className="grow">{t.title}<small>{project(t)}{t.status==='done'?' · Terminée':''}</small></span><Plus size={16}/></button>)}
       {!matches.length&&<p className="small muted">Aucune autre tâche disponible pour cette recherche.</p>}</div>
     </div>}
   </div>
  </div>
  <div className="modalfoot row">
   {n.id&&<button type="button" className="icon redhover" disabled={busy} title="Supprimer" aria-label="Supprimer cet élément privé" onClick={remove}><Trash2 size={18}/></button>}
   <button type="button" className="btn quiet end" onClick={cancel}>Annuler</button>
   <button type="submit" className="btn primary" disabled={!n.title.trim()||busy}>Enregistrer</button>
  </div>
 </form></Dialog>
}

function PrivateLinks({n,except}:{n:Personal,except?:string}){
 const {tasks,open}=useHub()
 const links=n.links.filter(id=>id!==except).map(id=>tasks.find(t=>t.id===id)).filter((x):x is Item=>!!x)
 if(!links.length)return null
 return <div className="plinklist">{links.map(t=><button key={t.id} className="row" title={'Ouvrir la tâche partagée · '+t.title} onClick={()=>open(t,'private')}><Link2 size={14}/><span className="truncate">{t.title}</span></button>)}</div>
}

function Tick({finished,title,toggle}:{finished:boolean,title:string,toggle:()=>void}){
 const {busy}=useHub()
 return <button className="tick" disabled={busy} aria-label={(finished?'Rouvrir ':'Terminer ')+title} onClick={toggle}>{finished&&<Check size={14}/>}</button>
}

function PrivateCard({n,except}:{n:Personal,except?:string}){
 const {personal,day,data,send,notice}=useHub()
 const task=n.kind==='todo'
 async function toggle(){
  if(await send({action:'personal-save',scope:data.scope,entry:{...n,done:!n.done}}))notice(n.done?'Tâche privée rouverte':'Tâche privée terminée')
 }
 return <div className={'pentry '+(task?'ptask':'pnote')+(n.done?' finished':'')}>
  <div className="row ptop">
   {task?<Tick finished={n.done} toggle={toggle} title={n.title}/>:<StickyNote size={18} className="pnoteicon"/>}
   <button className="pname grow" onClick={()=>personal(n)}>{n.title}</button>
   <span className="pprivate row"><LockKeyhole size={13}/>Privée</span>
  </div>
  {n.body&&<button className="pbody" onClick={()=>personal(n)}>{n.body}</button>}
  {task&&n.done&&<CleanupDate stamp={n.deleteAt}/>}
  <PrivateLinks n={n} except={except}/>
  {(task||n.due||n.priority!=='normal')&&<div className="pmeta row">{(task||n.priority!=='normal')&&<PriorityTag value={n.priority}/>}
   {n.due&&<span className={'due'+(n.due<day&&!n.done&&task?' late':'')}><CalendarDays size={15}/>{niceDate(n.due,n.due.slice(0,4)!==day.slice(0,4))}</span>}</div>}
 </div>
}

export function AttachedPersonal({item}:{item:Item}){
 const {data,personal,busy,notice,send}=useHub()
 const [chosen,select]=useState('')
 const linked=data.personal.filter(n=>n.links.includes(item.id))
 const available=data.personal.filter(n=>!n.links.includes(item.id)&&n.links.length<40)
 async function attach(n:Personal,link:boolean){
  const links=link?[...n.links,item.id]:n.links.filter(id=>id!==item.id)
  if(await send({action:'personal-save',scope:data.scope,entry:{...n,links}})){
   notice(link?'Élément lié à cette tâche':'Lien retiré. L’élément reste dans Mon espace.')
   select('')
  }
 }
 const target=available.find(n=>n.id===chosen)
 return <div className="attachedprivate">
  <p className="privacyline row"><LockKeyhole size={16}/>Seul votre compte voit ces éléments. L’équipe voit la tâche commune.</p>
  <div className="pactions row">
   <button className="btn compact" onClick={()=>personal(blankPrivate('note',item.id))}><NotebookPen size={16}/>Nouvelle note</button>
   <button className="btn compact" onClick={()=>personal(blankPrivate('todo',item.id))}><Plus size={16}/>Tâche privée</button>
  </div>
  {available.length>0&&<div className="row paddexisting"><SelectBox label="Lier un élément existant" value={target?.id||''} options={[[ '', 'Choisir dans mon espace…'],...available.map(n=>[n.id,caption(n)+' · '+n.title] as [string,string])]} onChange={select}/>
   <button className="btn compact" disabled={busy||!target} onClick={()=>target&&attach(target,true)}><Link2 size={16}/>Lier</button></div>}
  {linked.map(n=><div key={n.id} className="attachedrow"><PrivateCard n={n} except={item.id}/><button className="textlink" disabled={busy} onClick={()=>attach(n,false)}><Link2Off size={15}/>Retirer le lien</button></div>)}
  {!linked.length&&<p className="smparagraph">Aucun élément personnel lié à cette tâche pour le moment.</p>}
 </div>
}

function SharedRow({task:t}:{task:Item}){
 const {data,projects,user,open,change}=useHub()
 const count=data.personal.filter(v=>v.links.includes(t.id)).length
 const done=t.status==='done'
 return <div className={'pentry pshared'+(done?' finished':'')}>
  <div className="row ptop">
   <Tick title={t.title} finished={done} toggle={()=>change({...t,status:done?'planned':'done'},done?'Tâche d’équipe rouverte':'Tâche d’équipe terminée')}/>
   <button className="pname grow" onClick={()=>open(t)}>{t.title}</button>
   <span className="pshare row"><Users size={14}/>{t.people.includes(user.id)?'Équipe':'Liée'}</span>
  </div>
  <div className="pcontext row">
   <ProjectLink p={projects.find(p=>p.id===t.project)}/>
   <button className="textlink" onClick={()=>open(t,'private')}><LockKeyhole size={13}/>{count?count+(count>1?' éléments privés':' élément privé'):'Lier à mon espace'}</button>
  </div>
  {done&&<CleanupDate stamp={t.deleteAt}/>}
  <div className="pmeta row"><StatusControl item={t}/><PriorityTag value={t.priority}/><Due item={t}/></div>
 </div>
}
function PrivateBackup({close}:{close:()=>void}){
 const {data,send,notice,busy}=useHub()
 const [incoming,load]=useState<Personal[]|null>(null)
 const [working,setWorking]=useState(false)
 const [message,setMessage]=useState('')
 function download(){
  const url=URL.createObjectURL(new Blob([JSON.stringify({format:'zen-prive-1',scope:data.scope,entries:data.personal},null,2)],{type:'application/json'}))
  const a=document.createElement('a');a.href=url;a.download='Mon-espace-'+new Date().toISOString().slice(0,10)+'.json'
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000)
 }
 async function fileRead(file?:File){
  load(null);setMessage('')
  if(!file)return
  try{
   const content=JSON.parse(await file.text())
   if(content.format!=='zen-prive-1'||content.scope!==data.scope||!Array.isArray(content.entries))throw new Error()
   const ids=new Set(data.personal.map(n=>n.id))
   const additions=content.entries.filter((n:Personal)=>{
    if(!n?.id||typeof n.id!=='string')throw new Error()
    if(ids.has(n.id))return false
    ids.add(n.id);return true
   })
   load(additions)
  }catch{setMessage('Sélectionnez une sauvegarde JSON de ce compte dans ce même espace.')}
 }
 async function restore(){
  if(!incoming||working||busy)return
  setWorking(true);setMessage('')
  let batch:Personal[]=[],size=0
  const flush=()=>send({action:'personal-restore',scope:data.scope,entries:batch})
  try{
   for(const n of incoming){
    const len=new Blob([JSON.stringify(n)]).size
    if(batch.length&&(batch.length>=40||size+len>170000)){
     if(!await flush())throw new Error()
     size=0;batch=[]
    }
    batch.push(n);size+=len
   }
   if(batch.length&&!await flush())throw new Error()
   close();notice('Éléments personnels restaurés')
  }catch{setMessage('Restauration interrompue. Vérifiez le fichier et réessayez, les doublons seront ignorés.')}
  finally{setWorking(false)}
 }
 return <Dialog label="Sauvegarder mon espace" close={()=>{if(!working)close()}}><DHeader title="Sauvegarder mon espace" close={()=>{if(!working)close()}}/>
  <div className="formbody">
   <p>Cette copie contient vos notes, vos tâches privées et leurs liens. Gardez le fichier JSON dans un emplacement protégé. Les tâches partagées restent dans l’espace de l’équipe.</p>
   <button className="btn primary" disabled={!data.personal.length||working} onClick={download}><Download size={17}/>Télécharger ma copie ({data.personal.length})</button>
   <h3>Restaurer une copie</h3>
   <p>Seuls les éléments manquants de ce compte seront ajoutés. Vos modifications actuelles sont conservées.</p>
   <label className="field">Ma sauvegarde JSON<input type="file" accept=".json,application/json" disabled={working} onChange={e=>fileRead(e.target.files?.[0])}/></label>
   {message&&<p className="red" role="alert">{message}</p>}
   {incoming&&<button className="btn" disabled={working||busy||!incoming.length} onClick={restore}><Upload size={16}/>{working?'Restauration…':incoming.length?'Restaurer ('+incoming.length+')':'Aucun nouvel élément'}</button>}
  </div></Dialog>
}

export function MySpace({calendar:Calendar}:{calendar:ComponentType<{items:Item[],privateEntries?:Personal[]}>}){
 const {data,user,tasks,projects,personal,day,add}=useHub()
 const [tab,view]=useState('list'),[text,search]=useState(''),[period,filter]=useState('open')
 const [source,choose]=useState('all'),[backup,showBackup]=useState(false)
 const [filters,setFilters]=useState(empty)
 const accept=matcher(filters,day,new Map(projects.map(p=>[p.id,p])))
 function apply(next:Filter){
  if(next.status!==filters.status||next.deadline!==filters.deadline)filter('all')
  setFilters(next)
 }
 const q=clean(text)
 const links=new Set(data.personal.flatMap(n=>n.links))
 const projectName=(t:Item)=>projects.find(p=>p.id===t.project)?.title||''
 const allTasks=tasks.filter(t=>t.people.includes(user.id)||links.has(t.id))
 const shared=allTasks.filter(t=>clean([t.title,t.notes,projectName(t)].join(' ')).includes(q))
 const privateList=data.personal.filter(n=>clean([n.title,n.body,...n.links.map(k=>tasks.find(t=>t.id===k)?.title||'')].join(' ')).includes(q))
 const notes=privateList.filter(n=>n.kind==='note')
 const list=[...shared.filter(accept).map(t=>({entry:t,done:t.status==='done',shared:true})),...privateList.filter(n=>n.kind==='todo'&&accept(privateTask(n,user.id))).map(n=>({entry:n,done:n.done,shared:false}))]
  .filter(row=>source==='all'||(source==='team')===row.shared)
  .sort(({entry:a},{entry:b})=>(a.due||'z').localeCompare(b.due||'z')||priorities.indexOf(a.priority)-priorities.indexOf(b.priority)||b.updated-a.updated)
 const categories=[{key:'all',label:'Toutes',items:list},{key:'open',label:'Ouvertes',items:list.filter(r=>!r.done)},
  {key:'today',label:'Aujourd’hui',items:list.filter(r=>!r.done&&r.entry.due===day)},
  {key:'late',label:'En retard',items:list.filter(r=>!r.done&&r.entry.due&&r.entry.due<day)},
  {key:'done',label:'Terminées',items:list.filter(r=>r.done)}]
 const displayed=categories.find(k=>k.key===period)!.items
 const newPrivate=(kind:Personal['kind'])=>{
  search('');view('list')
  if(kind==='todo'){choose('all');filter('open');setFilters(empty)}
  personal(blankPrivate(kind))
 }
 function assign(){
  search('');view('list');choose('all');filter('open');setFilters(empty)
  add('task',{people:[user.id]})
 }
 return <div className="personalpage">
  <div className="pagetitle row between">
   <div><h1>Mon espace</h1><div className="row personalowner"><Avatar id={user.id} size={25}/>{user.name}</div></div>
   <div className="row pactions">
    <button className="btn" onClick={()=>newPrivate('note')}><NotebookPen size={17}/>Nouvelle note</button>
    <button className="btn primary" onClick={()=>newPrivate('todo')}><Plus size={18}/>Tâche privée</button>
    <button className="icon" title="Sauvegarder ou restaurer mon espace" aria-label="Sauvegarder ou restaurer mon espace" onClick={()=>showBackup(true)}><Archive size={19}/></button>
   </div>
  </div>
  <div className="ptoolbar row between">
   <div className="tabs"><button className={tab==='list'?'selected':''} onClick={()=>view('list')}><Rows3 size={17}/>Vue d’ensemble</button>
    <button className={tab==='calendar'?'selected':''} onClick={()=>view('calendar')}><CalendarDays size={17}/>Calendrier</button>
   </div>
   <div className="searchfield"><Search size={16}/><input aria-label="Rechercher dans mon espace" type="search" placeholder="Rechercher dans mon espace…" value={text} onChange={e=>search(e.target.value)}/></div>
  </div>
  {tab==='calendar'?<>
   <div className="privacyline row"><LockKeyhole size={16}/>Vos échéances privées et les tâches d’équipe qui vous sont attribuées ou que vous avez liées.</div>
   <Calendar items={shared} privateEntries={privateList}/>
  </>:<div className="personalgrid">
   <section>
    <div className="row between psection z-tools"><h2>Mes tâches</h2><div className="z-tools"><FilterButton filter={filters} onFilter={apply} scope="personal" total={displayed.length}/><SelectBox label="Visibilité des tâches" value={source} onChange={choose} options={ [['all','Toutes mes tâches'],['team','Partagées'],['private','Privées']]}/></div></div>
    <LocalChips filter={filters} onFilter={apply}/>
    <div className="row taskquick">{categories.map(c=><button key={c.key} aria-pressed={period===c.key} className={period===c.key?'chosen':''} onClick={()=>filter(c.key)}>{c.label} <span>{c.items.length}</span></button>)}</div>
    <div className="ptasks">
     {displayed.map(({entry})=>entry.kind==='todo'||entry.kind==='note'?<PrivateCard key={entry.id} n={entry}/>:<SharedRow key={entry.id} task={entry as Item}/>)}
     {!displayed.length&&<Blank icon={<SquareCheckBig size={23}/>} title={q||period==='all'?'Aucune tâche trouvée':period==='done'?'Aucune tâche terminée':period==='today'?'Aucune échéance aujourd’hui':period==='late'?'Aucun retard':'Aucune tâche en attente'} copy={q?'Modifiez votre recherche.':source==='all'&&period==='open'?'Vos tâches privées et vos missions d’équipe s’afficheront ici.':undefined}/>}
    </div>
    <button className="textlink paddequipe" onClick={assign}><Plus size={16}/>Créer une tâche partagée</button>
   </section>
   <section className="pnotes">
    <div className="row between psection"><h2 className="row"><LockKeyhole size={18}/>Notes privées</h2><button className="icon" aria-label="Ajouter une note privée" onClick={()=>newPrivate('note')}><Plus size={19}/></button></div>
    <p className="pintro">Vous seul voyez vos notes, même liées à une tâche d’équipe.</p>
    {notes.map(n=><PrivateCard key={n.id} n={n}/>)}
    {!notes.length&&(q?<p className="muted smparagraph">Aucune note pour cette recherche.</p>:<button className="pempty" onClick={()=>newPrivate('note')}><NotebookPen size={25}/><b>Écrire ma première note</b><span>Ajoutez une idée, une liste ou un compte rendu et liez-le à une tâche.</span></button>)}
   </section>
  </div>}
  {backup&&<PrivateBackup close={()=>showBackup(false)}/>}
 </div>
}
