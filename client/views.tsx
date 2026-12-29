'use client'
import React,{useEffect,useRef,useState, type ReactNode} from 'react'
import {MySpace,blankPrivate} from './personal'
import {ProjectGrip,ProjectLayout} from './project-drag'
import {SubtaskCount} from './subtasks'
import {UsersRound,LockKeyhole,Plus,Ellipsis,Star,Pencil,Copy,Trash2,ArrowDownUp,Check,Rows3,LayoutGrid,Columns3,ChevronLeft,ChevronRight,FolderKanban,CheckSquare2,FileText,X,ChevronDown,SquareCheckBig} from 'lucide-react'
import {Dialog,DHeader,useHub,Blank,Team,Due,ProjectLink,TaskRow,Progress,StatusControl,PriorityTag,Status,Avatar,FileRow,SelectBox,type Section} from './ui'
import {type Item,type Personal,type Stage,type Kind,stages,stageName,priorityName,priorities,ymd,asDate,niceDate,shift,clean,isLate} from './model'

import {FilterButton,FilterChips,StatusBar} from './task-filters'
import {empty,countOptions,toggleOption,matcher,startingStatus,single,type Filter} from './filters'
import {Stats} from './stats'
import {allTime,PeriodButton,fits,itemDate,categoryOf,byName,basisNames,periodTitle,type Period} from './period'

function Pop({button,children,cls='',label,active=false}:{button:ReactNode,children:(close:()=>void)=>ReactNode,cls?:string,label:string,active?:boolean}){
 const ref=useRef<HTMLDivElement>(null)
 const [show,set]=useState(false)
 useEffect(()=>{
  if(!show)return
  function click(e:PointerEvent){if(!ref.current?.contains(e.target as Node))set(false)}
  function key(e:KeyboardEvent){if(e.key==='Escape')set(false)}
  document.addEventListener('pointerdown',click);document.addEventListener('keydown',key)
  return ()=>{document.removeEventListener('pointerdown',click);document.removeEventListener('keydown',key)}
 },[show])
 return <div ref={ref} className={'pop '+cls}>
 <button className={(cls==='more'?'icon':'btn filterbtn')+(show||active?' marked':'')} aria-label={label} aria-expanded={show} onClick={()=>set(!show)}>{button}</button>
 {show&&<div className="popover">{children(()=>set(false))}</div>}</div>
}
function More({item}:{item:Item}){
 const {edit,change,confirm,send,notice}=useHub()
 return <Pop label={'Options de '+item.title} button={<Ellipsis size={21}/>} cls="more">{close=><>
  <button onClick={()=>{close();edit(item)}}><Pencil/>Modifier</button>
  <button onClick={()=>{close();change({...item,star:!item.star},item.star?'Retiré des favoris':'Ajouté aux favoris')}}><Star/>{item.star?'Retirer des favoris':'Ajouter aux favoris'}</button>
  <button onClick={()=>{close();edit({...item,id:'',version:0,title:(item.title+' (copie)').slice(0,140),star:false,status:'planned',sample:false})}}><Copy/>Copier la fiche</button>
  <button className="red" onClick={()=>{close();confirm('Supprimer ce projet ?','« '+item.title+' » et ses commentaires seront supprimés. Ses tâches et fichiers seront conservés sans projet.',async()=>{if(await send({action:'remove',id:item.id,version:item.version}))notice('Projet supprimé')})}}><Trash2/>Supprimer</button>
 </>}</Pop>
}

function ProjectCard({item:p,manual}:{item:Item,manual:boolean}){
 const {open}=useHub()
 return <article className="card" data-project-id={p.id}>
  {manual&&<ProjectGrip item={p}/>}
  <img className="cover" src={'/art/'+p.cover+'.svg'} alt="" draggable="false"/>
  <div className="cardbody">
   <div className="row ctitle"><h3><button title={p.title} onClick={()=>open(p)}>{p.title}</button></h3><More item={p}/></div>
   <div className="row cardmeta"><Status value={p.status}/><PriorityTag value={p.priority}/>{p.category&&<span className="cardtype truncate" title={p.category}>{p.category}</span>}</div>
   <Progress item={p}/>
   <div className="row between bottom"><Team ids={p.people} size={30}/><Due item={p}/></div>
  </div>
 </article>
}
function ListView({items,manual}:{items:Item[],manual:boolean}){
 const {open}=useHub()
 return <div className="tablewrap"><table><thead><tr>
 {['Projet','Statut','Priorité','Équipe','Date limite','Progression',''].map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>
 {items.map(p=><tr key={p.id} data-project-id={p.id}><td><div className="row project-cell">{manual&&<ProjectGrip item={p}/>}<button className="tabletitle" onClick={()=>open(p)}><img alt="" src={'/art/'+p.cover+'.svg'}/><span>{p.title}<small className="tabletype">{p.category||"Sans type"}</small></span></button></div></td><td><StatusControl item={p}/></td><td><PriorityTag value={p.priority}/></td><td><Team ids={p.people} size={27}/></td><td><Due item={p}/></td><td><Progress item={p}/></td><td><More item={p}/></td></tr>)}
 </tbody></table></div>
}
function Board({items,create,kind,manual=false}:{items:Item[],create:(s:Stage)=>void,kind:Kind,manual?:boolean}){
 const {open,change,projects}=useHub()
 const [over,setOver]=useState('')
 const [drag,setDrag]=useState<{id:string,x:number,y:number,title:string}|null>(null)
 const pointer=useRef<{item:Item,x:number,y:number,started:boolean}|null>(null)
 const stopClick=useRef(false)
 function lane(e:React.PointerEvent){
  const column=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>('[data-lane]')
  return column?.dataset.lane as Stage|undefined
 }
 function start(e:React.PointerEvent,t:Item){
  if(manual||e.button!==0||!e.isPrimary||(e.target as HTMLElement).closest('select'))return
  stopClick.current=false
  pointer.current={item:t,x:e.clientX,y:e.clientY,started:false}
 }
 function move(e:React.PointerEvent<HTMLDivElement>){
  const m=pointer.current
  if(!m||!e.isPrimary||!(e.buttons&1))return
  if(!m.started&&Math.hypot(e.clientX-m.x,e.clientY-m.y)<5)return
  if(!m.started){e.currentTarget.setPointerCapture(e.pointerId);m.started=true;stopClick.current=true}
  setDrag({id:m.item.id,x:e.clientX,y:e.clientY,title:m.item.title});setOver(lane(e)||'')
 }
 function finish(e:React.PointerEvent<HTMLDivElement>,cancelled=false){
  const m=pointer.current
  if(!m)return
  if(m.started&&!cancelled){
   const s=lane(e)
   if(s&&s!==m.item.status)change({...m.item,status:s},'Statut mis à jour')
  }
  pointer.current=null;setDrag(null);setOver('')
  setTimeout(()=>{stopClick.current=false},30)
 }
 return <div className="board" onPointerMove={move} onPointerUp={finish} onPointerCancel={e=>finish(e,true)} onClickCapture={e=>{if(stopClick.current){e.stopPropagation();e.preventDefault()}}}>
  {drag&&<div className="dragpreview" style={{left:drag.x,top:drag.y}}>{drag.title}</div>}
  {stages.map(s=>{
  const list=items.filter(t=>t.status===s)
  return <section key={s} data-lane={s} className={over===s?'dragging':''}>
   <div className="row"><Status value={s}/><span className="muted small">{list.length}</span><button aria-label={'Ajouter dans '+stageName[s]} className="icon end" onClick={()=>create(s)}><Plus size={19}/></button></div>
   {list.map(t=><div key={t.id} className={'boardcard'+(t.id===drag?.id?' moving':'')} data-project-id={manual?t.id:undefined} onPointerDown={e=>start(e,t)} onDragStart={e=>e.preventDefault()}>
    {manual&&<ProjectGrip item={t}/>}
    <button className="btitle" onClick={()=>open(t)}>{t.kind==='project'&&<img src={'/art/'+t.cover+'.svg'} alt=""/>}{t.title}</button>
    {t.kind==='task'&&<><SubtaskCount rows={t.subtasks}/><ProjectLink p={projects.find(p=>p.id===t.project)}/></>}
    <div className="row between"><PriorityTag value={t.priority}/><Team ids={t.people} size={25}/></div>
    {t.kind==='project'&&<Progress item={t}/>}<div className="row between"><Due item={t}/><span className="statuscontrol move selectmove" title="Changer de statut"><ArrowDownUp size={15}/><select aria-label={'Déplacer '+t.title} value={s} onChange={e=>change({...t,status:e.target.value as Stage},'Statut mis à jour')}>{stages.map(k=><option key={k} value={k}>{stageName[k]}</option>)}</select></span></div>
   </div>)}
   <button className="btn quiet" onClick={()=>create(s)}><Plus size={17}/>{kind==='project'?'Projet':'Tâche'}</button>
  </section>
 })}</div>
}
const sorts=[['created','Plus récents'],['person','Collaborateur'],['type','Type de projet'],['due','Date limite'],['start','Date de début'],['eventDate','Date de prestation'],['priority','Priorité'],['title','Ordre alphabétique'],['updated','Dernières modifications']]
function Controls({section,filter,onFilter,order,onOrder,period,setPeriod,total,projects}:{projects:boolean,total:number,period:Period,setPeriod:(p:Period)=>void,section:Section,filter:Filter,onFilter:(v:Filter)=>void,order:string,onOrder:(s:string)=>void}){
 return <div className="row controls">
  {section!=='calendar'&&<PeriodButton period={period} set={setPeriod}/>}
  <FilterButton scope={section==='tasks'||section==='mine'||section==='member'||section==='calendar'?section:'projects'} filter={filter} onFilter={onFilter} total={total}/>
  {section!=='calendar'&&<Pop label="Trier" active={order!==(projects?'manual':'created')} button={<><ArrowDownUp size={17}/><span>Trier</span></>}>{close=><>{(projects?[['manual','Ordre manuel'],...sorts]:sorts).map(([k,t])=><button key={k} className={order===k?'blue':''} onClick={()=>{onOrder(k);close()}}>{t}{order===k&&<Check className="end"/>}</button>)}</>}</Pop>}
 </div>
}
export const sections={personal:'Mon espace',projects:'Projets',mine:'Mes tâches',tasks:'Toutes les tâches',files:'Fichiers',calendar:'Calendrier',member:'Équipe',stats:'Statistiques'}
export function Views({section,member}:{section:Section,member:string}){
 const {data,user,tasks,projects,day,add,panel}=useHub()
 const p=section==='projects',mine=section==='mine',team=section==='member',cal=section==='calendar'
 const person=data.members.find(m=>m.id===member)||user
 const [mode,setMode]=useState(p?'gallery':'list')
 const [period,setPeriod]=useState<Period>(allTime)
 const names=new Map(data.members.map(m=>[m.id,m.name]))
 const projectMap=new Map(projects.map(p=>[p.id,p]))
 const [filter,setFilter]=useState(empty)
 const taskSorting=useState('created')
 const projectSorting=useState('manual')
 const [caltype,setCaltype]=useState('all')
 const [showDone,setShowDone]=useState<boolean|null>(null)
 const updateFilter=(f:Filter)=>{setFilter(f);setShowDone(null)}
 const [teamSection,setTeamSection]=useState<Kind>('task')
 const kind:Kind=p?'project':team?teamSection:'task'
 const [sort,setSort]=kind==='project'?projectSorting:taskSorting
 const ranks=new Map(sort==='manual'?data.projectOrder?.map((id,i)=>[id,i]):[])
 const accept=matcher(filter,day,projectMap)
 const filtered=(cal?data.items:kind==='project'?projects:tasks).filter(t=>{
  if(!fits(t,period,projectMap))return false
  if(mine&&!t.people.includes(user.id))return false
  if(team&&!t.people.includes(member))return false
  if(cal&&caltype!=='all'&&caltype!==t.kind)return false
  return accept(t)
 }).sort((a,b)=>{
  switch(sort){
   case 'manual':return (ranks.get(a.id)??-1)-(ranks.get(b.id)??-1)
   case 'person':return byName(a.people,names).localeCompare(byName(b.people,names),'fr')||(a.due||'z').localeCompare(b.due||'z')
   case 'type':return (categoryOf(a,projectMap)||'\uffff').localeCompare(categoryOf(b,projectMap)||'\uffff','fr')
   case 'eventDate':case 'start':return (itemDate(a,sort,projectMap)||'z').localeCompare(itemDate(b,sort,projectMap)||'z')
   case 'due':return (a.due||'z').localeCompare(b.due||'z')
   case 'priority':return priorities.indexOf(a.priority)-priorities.indexOf(b.priority)
   case 'title':return a.title.localeCompare(b.title,'fr')
   case 'updated':return b.updated-a.updated
   default:return b.created-a.created
  }
 })
 const tasksOpen=filtered.filter(t=>t.status!=='done'),done=filtered.filter(t=>t.status==='done')
 const expanded=showDone??(!tasksOpen.length||filter.status.includes('done'))
 const reset=()=>{updateFilter(empty);setPeriod(allTime)}
 const hasFilters=countOptions(filter)>0||period.mode!=='all'
 const directStatuses=kind==='task'&&!cal
 const showChips=hasFilters&&(!directStatuses||period.mode!=='all'||countOptions(filter)>filter.status.length)
 const cat=single(filter.category),who=single(filter.person),pr=single(filter.project)
 const create=(stage?:Stage)=>add(kind,{category:kind==='project'&&cat!=='-'?cat:'',people:mine?[user.id]:team?[member]:who&&who!=='none'?[who]:[],project:kind==='task'&&pr&&pr!=='none'?pr:null,status:stage||startingStatus(filter)})
 const manual=sort==='manual'
 function projectView(rows:Item[]){
  const grips=manual&&rows.length>1
  if(mode==='board')return <Board kind="project" items={rows} create={create} manual={manual}/>
  if(mode==='list')return <ListView items={rows} manual={grips}/>
  return <div className="gallery">{rows.map(t=><ProjectCard key={t.id} item={t} manual={grips}/>)}</div>
 }
 if(section==='personal')return <MySpace calendar={Calendar}/>
 if(section==='files')return <Files/>
 if(section==='stats')return <Stats/>
 return <>
 <div className="row between pagetitle"><div className="row heading">{team&&<Avatar id={member} size={38}/>}<h1>{team?person.name:sections[section]}</h1>{!cal&&<span className="count">{filtered.length}</span>}</div>
 {cal?<Pop label="Ajouter" cls="newmenu" button={<><Plus size={19}/>Ajouter<ChevronDown size={16}/></>}>{close=><>{(['project','task'] as const).map(k=><button key={k} onClick={()=>{close();add(k)}}>{k==='project'?<><FolderKanban/>Nouveau projet</>:<><SquareCheckBig/>Nouvelle tâche</>}</button>)}</>}</Pop>:<button className="btn primary newbtn" onClick={()=>create()}><Plus size={19} strokeWidth={2.2}/><span>{kind==='project'?'Nouveau projet':'Nouvelle tâche'}</span></button>}
 </div>
 <div className="toolbar row between"><div className="tabs">
 {team?<><button className={kind==='task'?'selected':''} onClick={()=>setTeamSection('task')}><SquareCheckBig size={17}/>Tâches</button><button className={kind==='project'?'selected':''} onClick={()=>setTeamSection('project')}><FolderKanban size={17}/>Projets</button></>:
 cal?<>{[['all','Tout'],['project','Projets'],['task','Tâches']].map(([k,t])=><button key={k} className={caltype===k?'selected':''} onClick={()=>setCaltype(k)}>{t}</button>)}</>:<>
 {p&&<button className={mode==='gallery'?'selected':''} onClick={()=>setMode('gallery')}><LayoutGrid size={17}/>Galerie</button>}
 <button className={mode==='list'?'selected':''} onClick={()=>setMode('list')}><Rows3 size={17}/>Liste</button>
 <button className={mode==='board'?'selected':''} onClick={()=>setMode('board')}><Columns3 size={17}/>Tableau</button>
 {section==='tasks'&&<button className={mode==='groups'?'selected':''} onClick={()=>setMode('groups')}><UsersRound size={17}/>Par collaborateur</button>}
 </>}
 </div><Controls projects={kind==='project'} period={period} setPeriod={setPeriod} section={section} filter={filter} onFilter={updateFilter} total={filtered.length} order={sort} onOrder={setSort}/></div>
 {directStatuses&&<StatusBar filter={filter} onFilter={updateFilter} clear={hasFilters&&!showChips?reset:undefined}/>}
 {showChips&&<div className="activefilters row">
  {period.mode!=='all'&&<button className="chip" onClick={()=>setPeriod(allTime)}>{periodTitle(period)} · {basisNames[period.basis]} <X size={14}/></button>}
  <FilterChips filter={filter} onFilter={updateFilter} hideStatus={directStatuses}/>
  <button onClick={reset} className="textlink"><X size={15}/>Effacer les filtres</button></div>}
 {cal?<Calendar items={filtered}/>:<>
 {!p&&!team&&<div className="taskquick row">
  <button aria-pressed={!hasFilters} className={!hasFilters?'chosen':''} onClick={reset}>Toutes</button>
  {([['project','none','Hors projet'],['deadline','today','Aujourd’hui'],['deadline','late','En retard']] as const).map(([field,key,label])=>
   <button key={key} aria-pressed={filter[field].includes(key)} className={filter[field].includes(key)?'chosen':''} onClick={()=>updateFilter(toggleOption(filter,field,key))}>{label}</button>)}
 </div>}

 {kind==='project'&&!manual&&filtered.length>1&&<div className="manual-sort-hint">
  <button className="textlink" onClick={()=>setSort('manual')}>Revenir à l’ordre manuel</button> pour déplacer les projets
 </div>}
 {mode!=='board'&&!filtered.length?<Blank title={hasFilters?'Aucun résultat':kind==='project'?'Aucun projet':'Aucune tâche'} button={hasFilters?'Tout afficher':kind==='project'?'Créer un projet':'Ajouter une tâche'} onClick={hasFilters?reset:()=>create()}/>:
 kind==='project'?(manual?<ProjectLayout key={mode} items={filtered} mode={mode}>{projectView}</ProjectLayout>:projectView(filtered)):
 mode==='board'?<Board kind={kind} items={filtered} create={create}/>:
 mode==='groups'?<TaskGroups items={filtered} person={filter.person}/>:<div className="tasklist">
 {tasksOpen.map(t=><TaskRow key={t.id} task={t}/>)}
 {!!done.length&&<><button className="completedtoggle" aria-expanded={expanded} onClick={()=>setShowDone(!expanded)}>{expanded?<ChevronDown size={17}/>:<ChevronRight size={17}/>}Terminées ({done.length})</button>{expanded&&done.map(t=><TaskRow key={t.id} task={t}/>)}</>}
 </div>}
 {p&&data.items.some(i=>i.sample)&&<div className="samples">Cet espace contient des exemples. <button className="textlink" onClick={()=>panel('settings')}>Gérer les exemples</button></div>}
 </>}
 </>
}
function TaskGroups({items,person}:{items:Item[],person:string[]}){
 const {data,add}=useHub()
 const [fold,setFold]=useState<string[]>([])
 return <div className="taskgroups">
 <p className="muted small">Les tâches partagées figurent sous chaque nom. Le total de la page compte chaque tâche une seule fois.</p>
 {[...data.members,{id:'none',name:'Non attribué'}].filter(m=>!person.length||person.includes(m.id)).map(m=>{
  const list=items.filter(t=>m.id==='none'?!t.people.length:t.people.includes(m.id))
  const count=list.filter(t=>t.status!=='done').length
  const hidden=fold.includes(m.id)
  return <section className="tasklist" key={m.id}>
   <div className="row grouphead"><button className="row grow" aria-expanded={!hidden} onClick={()=>setFold(hidden?fold.filter(v=>v!==m.id):[...fold,m.id])}>{hidden?<ChevronRight size={16}/>:<ChevronDown size={16}/>}<Avatar id={m.id} size={27}/><strong className="truncate">{m.name}</strong><small>{count} à faire sur {list.length}</small></button>
    <button className="icon" title={'Nouvelle tâche · '+m.name} aria-label={'Nouvelle tâche · '+m.name} onClick={()=>add('task',{people:m.id==='none'?[]:[m.id]})}><Plus size={18}/></button>
   </div>
   {!hidden&&(!list.length?<p className="muted small noassigned">Aucune tâche pour cette sélection.</p>:list.sort((a,b)=>Number(a.status==='done')-Number(b.status==='done')).map(t=><TaskRow key={t.id} task={t}/>))}
  </section>
 })}
 </div>
}
function Files(){
 const {data,panel,projects,tasks,upload}=useHub()
 const [q,setQ]=useState(''),[project,setP]=useState('')
 const entries=data.files.filter(f=>{
 const parent=tasks.find(t=>t.id===f.item)
 return (!project||(project==='none'?!f.item:project===f.item||parent?.project===project))&&clean(f.name).includes(clean(q))})
 const [over,setOver]=useState(false)
 return <div className={over?'filepanel over':'filepanel'} onDragOver={e=>{e.preventDefault();setOver(true)}} onDragLeave={()=>setOver(false)} onDrop={e=>{e.preventDefault();setOver(false);upload([...e.dataTransfer.files],project&&project!=='none'?project:null)}}>
  <div className="row between pagetitle"><div className="row heading"><h1>Fichiers</h1><span className="count">{entries.length}</span></div><button className="btn primary" onClick={()=>panel('upload')}><Plus size={19}/>Ajouter</button></div>
  <div className="filefilters row"><input aria-label="Rechercher un fichier" placeholder="Rechercher un fichier…" value={q} onChange={e=>setQ(e.target.value)}/>
   <SelectBox label="Projet" value={project} onChange={setP} options={ [['','Tous les fichiers'],['none','Sans fiche associée'],...projects.map(p=>[p.id,p.title] as [string,string])]}/></div>
  {entries.length?entries.map(f=><FileRow key={f.id} file={f} showParent/>):<Blank icon={<FileText size={28}/>} title={data.files.length?'Aucun résultat':'Aucun fichier partagé'} copy={data.files.length?'Essayez un autre filtre.':'Déposez ici vos briefs, devis, photos ou feuilles de route.'} button={data.files.length?'Réinitialiser':'Ajouter des fichiers'} onClick={()=>{if(data.files.length){setP('');setQ('')}else panel('upload')}}/>}
 </div>
}
function Calendar({items,privateEntries}:{items:Item[],privateEntries?:Personal[]}){
 const {open,day,add,personal,user}=useHub()
 const [month,setMonth]=useState(day.slice(0,7)+'-01'),[selected,setDay]=useState('')
 const first=asDate(month),offset=(first.getDay()+6)%7
 const last=new Date(first.getFullYear(),first.getMonth()+1,0).getDate()
 const cells=Array.from({length:Math.ceil((last+offset)/7)*7},(_,i)=>shift(month,i-offset))
 const events=(d:string)=>([...(privateEntries||[]).filter(n=>n.due===d),...items.filter(t=>t.start===d||t.due===d||t.eventDate===d).sort((a,b)=>a.kind.localeCompare(b.kind))])
 const move=(n:number)=>setMonth(ymd(new Date(first.getFullYear(),first.getMonth()+n,1)))
 const event=(t:Item|Personal,d:string)=>{
  if('links' in t)return <button key={t.id} title={'Privé · '+t.title} className={'event privateevent'+(t.done?' completed':'')} onClick={()=>{setDay('');personal(t)}}><LockKeyhole size={13}/><span className="truncate">{t.title}</span></button>
  const due=t.due===d
  const prefix=t.eventDate===d?(due?'Prestation et échéance · ':'Prestation · '):due?'':'Début · '
  return <button key={t.id} className={'event '+t.status} title={(prefix||'Échéance · ')+t.title} onClick={()=>{setDay('');open(t)}}>
   {t.kind==='project'?<FolderKanban size={13}/>:<CheckSquare2 size={13}/>}<span className="truncate">{prefix}{t.title}</span></button>
 }
 return <div className="calendar">
  <div className="row between monthhead"><div className="row"><button className="icon" aria-label="Mois précédent" onClick={()=>move(-1)}><ChevronLeft size={18}/></button><h2>{first.toLocaleDateString('fr-FR',{month:'long',year:'numeric'})}</h2><button className="icon" aria-label="Mois suivant" onClick={()=>move(1)}><ChevronRight size={18}/></button></div>
  <button className="btn compact" onClick={()=>setMonth(day.slice(0,7)+'-01')}>Aujourd’hui</button></div>
  <div className="calendargrid">{['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'].map(name=><div className="weekday" key={name}>{name}</div>)}
  {cells.map(d=>{
   const list=events(d)
   return <div key={d} className={'daycell'+(d===day?' today':'')+(d.slice(0,7)!==month.slice(0,7)?' outside':'')} onClick={e=>{if(e.currentTarget===e.target)setDay(d)}}>
    <button className="dayhead" onClick={()=>setDay(d)} aria-label={niceDate(d,true)+', '+list.length+' éléments'}><span>{Number(d.slice(8))}</span><Plus size={15}/></button>
    {list.slice(0,3).map(t=>event(t,d))}
    {list.length>3&&<button className="extras" onClick={()=>setDay(d)}>+ {list.length-3} {list.length===4?'autre':'autres'}</button>}
    {list.length>0&&<button className="mobileevents" onClick={()=>setDay(d)}>{list.length}</button>}
   </div>
  })}</div>
  <div className="legend row">{privateEntries?<span className="row"><LockKeyhole size={15}/>Privé</span>:<span className="row"><FolderKanban size={15}/>Projet</span>}<span className="row"><SquareCheckBig size={15}/>Tâche</span>{stages.map(k=><Status key={k} value={k}/>)}</div>
  {selected&&<Dialog label="Programme du jour" close={()=>setDay('')} cls="calendarpopup"><DHeader title={asDate(selected).toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'})} close={()=>setDay('')}/>
   <div className="formbody">{events(selected).map(t=>event(t,selected))}{events(selected).length===0&&<p className="muted">Aucun élément ce jour.</p>}</div>
   {privateEntries?<div className="modalfoot row"><button className="btn" onClick={()=>{add('task',{due:selected,people:[user.id]});setDay('')}}>Tâche partagée</button><button className="btn primary" onClick={()=>{personal(blankPrivate('todo',undefined,selected));setDay('')}}>Tâche privée</button></div>:<div className="modalfoot row"><button className="btn" onClick={()=>{add('project',{due:selected});setDay('')}}><Plus size={16}/>Projet</button><button className="btn primary" onClick={()=>{add('task',{due:selected});setDay('')}}><Plus size={16}/>Tâche</button></div>}
  </Dialog>}
 </div>
}
