'use client'
import React,{useState} from 'react'
import {FilterButton,LocalChips} from './task-filters'
import {matcher,empty,startingStatus,single} from './filters'
import {CleanupDate} from './cleanup-date'
import {SubtaskEditor,SubtaskList} from './subtasks'
import {AttachedPersonal} from './personal'
import {LockKeyhole,Pencil,Plus,Trash2,Check,AtSign,Tag,CalendarDays,Flag,Send,Star,X,ArrowLeft,CheckSquare2,MessagesSquare,Paperclip,Users,ChevronRight,FolderKanban} from 'lucide-react'
import {Dialog,DHeader,useHub,Avatar,Team,Due,PriorityTag,Staged,SelectBox,PersonChoice,TaskRow,Progress,ProjectLink,StatusControl,FileRow,Drop} from './ui'
import {stageName,priorityName,stages,priorities,covers,niceDate,typeList,clean,type Item,type Stage,type Priority} from './model'

export function Editor({initial,close}:{initial:Item,close:()=>void}){
 const {busy,notice,projects,send,upload,confirm,open}=useHub()
 const [i,set]=useState(initial)
 const [files,setFiles]=useState<File[]>([])
 const [saving,setSaving]=useState(false)
 const types=typeList(projects)
 const [custom,setCustom]=useState(false)
 const isProject=i.kind==='project'
 const noun=isProject?'le projet':'la tâche'
 const title=i.id?'Modifier '+noun:isProject?'Nouveau projet':'Nouvelle tâche'
 function patch(v:Partial<Item>){set(old=>({...old,...v}))}
 function cancel(){
  if(saving||busy)return
  if(files.length||JSON.stringify(initial)!==JSON.stringify(i))confirm('Quitter la fiche ?','Les modifications en cours ne seront pas enregistrées.',close,'Quitter sans enregistrer')
  else close()
 }
 async function save(e:React.FormEvent){
  e.preventDefault()
  if(busy||saving)return
  if(!i.title.trim()){notice('Ajoutez un titre.',true);return}
  if(i.due&&i.start&&i.start>i.due){notice('La date limite doit suivre la date de début.',true);return}
  // Enter adds a draft line. Only freshly added blank rows can be ignored.
  if(i.subtasks?.some(s=>!s.title.trim()&&initial.subtasks?.some(old=>old.id===s.id))){
   notice('Donnez un titre à la sous-tâche ou retirez-la avec la croix.',true);return
  }
  const subtasks=i.subtasks?.filter(s=>s.title.trim())
  setSaving(true)
  const result=await send({action:'save',item:{...i,subtasks,category:types.find(t=>clean(t)===clean(i.category))||i.category.trim()}})
  if(result?.saved){
   const ok=!files.length||await upload(files,result.saved)
   close()
   if(ok)notice(isProject?(i.id?'Projet mis à jour':'Projet créé'):(i.id?'Tâche mise à jour':'Tâche créée'))
   else {
    const saved=result.items.find(t=>t.id===result.saved)
    if(saved)open(saved,'files')
    notice('La fiche est enregistrée. Vérifiez les fichiers et ajoutez ceux qui manquent.',true)
   }
  }
  setSaving(false)
 }
 return <Dialog label={title} close={cancel} cls="editor"><form onSubmit={save}>
  <DHeader title={title} close={cancel}/>
  <div className="formbody">
   <label className="field">{isProject?'Nom du projet':'Titre de la tâche'}<input data-focus placeholder={isProject?'Ex. Séminaire de rentrée':'Ex. Confirmer le lieu'} maxLength={140} required value={i.title} onChange={e=>patch({title:e.target.value})}/></label>
   {isProject?<div className="field">Couverture<div className="covers">{covers.map((c,k)=><button type="button" key={k} aria-label={c.title} title={c.title} aria-pressed={i.cover===k} onClick={()=>patch({cover:k})}><img src={'/art/'+k+'.svg'} alt=""/>{i.cover===k&&<Check size={17} strokeWidth={3}/>}</button>)}</div></div>:
    <label className="field">Projet<SelectBox label="Projet" value={i.project||''} options={ [['','Hors projet'],...projects.map(p=>[p.id,p.title] as [string,string])]} onChange={id=>patch({project:id||null})}/></label>}
   {!isProject&&!!(i.project||i.subtasks?.length||initial.subtasks?.length)&&
    <SubtaskEditor rows={i.subtasks||[]} onChange={subtasks=>patch({subtasks})} disabled={busy||saving}/>}
   {isProject&&<div className="grid2">
    <div className="field">Type de projet
    {custom?<div className="row"><input autoFocus aria-label="Nouveau type de projet" maxLength={55} placeholder="Ex. Inauguration" value={i.category} onChange={e=>patch({category:e.target.value})}/><button type="button" className="icon" aria-label="Choisir dans la liste" onClick={()=>{patch({category:''});setCustom(false)}}><X size={15}/></button></div>:
    <SelectBox label="Type de projet" value={i.category} options={ [['','Non renseigné'],...types.map(v=>[v,v] as [string,string]),[' +','＋ Nouveau type…']]} onChange={v=>{setCustom(v===' +');patch({category:v===' +'?'':v})}}/>}
    </div>
    <label className="field">Date de prestation<input type="date" value={i.eventDate} onChange={e=>patch({eventDate:e.target.value})}/></label>
   </div>}
   <div className="field">Attribuer à<PersonChoice ids={i.people} change={people=>patch({people})}/></div>
   <div className="grid2">
    <label className="field">Statut<SelectBox label="Statut" value={i.status} options={stages.map(k=>[k,stageName[k]])} onChange={v=>patch({status:v as Stage})}/></label>
    <label className="field">Priorité<SelectBox label="Priorité" value={i.priority} options={priorities.map(k=>[k,priorityName[k]])} onChange={v=>patch({priority:v as Priority})}/></label>
    <label className="field">Date de début<input type="date" value={i.start} onChange={e=>patch({start:e.target.value})}/></label>
    <label className="field">Date limite<input type="date" min={i.start||undefined} value={i.due} onChange={e=>patch({due:e.target.value})}/></label>
   </div>
   <label className="field">Informations<textarea rows={3} value={i.notes} maxLength={25000} onChange={e=>patch({notes:e.target.value})} placeholder="Brief, contacts, liens, consignes…"/></label>
   <Staged files={files} set={setFiles}/>
  </div>
  <div className="modalfoot row"><button type="button" disabled={saving} className="btn quiet" onClick={cancel}>Annuler</button>
   <button className="btn primary" disabled={saving||busy}>{saving?'Enregistrement…':i.id?'Enregistrer':'Créer '+noun}</button></div>
 </form></Dialog>
}

export function Thread({item}:{item:Item}){
 const {data,user,busy,send,notice,confirm}=useHub()
 const messages=data.messages.filter(m=>m.item===item.id)
 const [text,setText]=useState('')
 const [tag,setTag]=useState(false)
 const [mentions,setMentions]=useState<string[]>([])
 async function post(){
  if(!text.trim()||busy)return
  if(await send({action:'comment',item:item.id,body:text,mentions})){setText('');setTag(false);setMentions([]);notice('Commentaire ajouté')}
 }
 return <div className="thread">
  {messages.length===0&&<p className="muted small">Ajoutez un premier commentaire. Le bouton @ permet de mentionner un membre de l’équipe.</p>}
  {messages.map(m=><div key={m.id} className="comment row">
   <Avatar id={m.author} size={32}/><div className="grow">
   <strong>{data.members.find(u=>u.id===m.author)?.name}</strong> <span className="small muted">{new Date(m.created).toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'})}</span>
   <p>{m.mentions.map(id=><b className="mention" key={id}>@{data.members.find(u=>u.id===id)?.name} </b>)}{m.body}</p></div>
   {(user.id===m.author||user.id==='m1')&&<button className="icon redhover" aria-label="Supprimer le commentaire" onClick={()=>confirm('Supprimer ce commentaire ?','Il disparaîtra pour toute l’équipe.',()=>send({action:'delete-comment',id:m.id}))}><Trash2 size={16}/></button>}
  </div>)}
  <div className="composer">
   <textarea rows={2} placeholder="Écrire un commentaire…" aria-label="Nouveau commentaire" maxLength={4000} value={text} onChange={e=>{setText(e.target.value);if(e.target.value.endsWith('@'))setTag(true)}}/>
   {tag&&<PersonChoice mention ids={mentions} change={ids=>{setMentions(ids);if(ids.length)setText(t=>t.replace(/@$/,''))}}/>}
   <div className="row between"><button className="btn quiet" aria-pressed={tag} onClick={()=>setTag(!tag)}><AtSign size={17}/>Mentionner {mentions.length||''}</button>
    <button className="btn primary compact" onClick={post} disabled={busy||!text.trim()}><Send size={15}/>Envoyer</button></div>
  </div>
 </div>
}
export function Detail({item:i,initialTab,close,back}:{item:Item,initialTab?:string,close:()=>void,back?:(()=>void)}){
 const {day,data,projects,change,edit,add,tasks,upload,send,confirm,notice,busy}=useHub()
 const p=i.kind==='project',title=p?'projet':'tâche'
 const [tab,setTab]=useState(initialTab||(p?'tasks':'comments'))
 const kids=tasks.filter(t=>t.project===i.id)
 const [filter,setFilter]=useState(empty)
 const visible=kids.filter(matcher(filter,day,new Map()))
 const who=single(filter.person)
 const files=data.files.filter(f=>f.item===i.id)
 const msgs=data.messages.filter(m=>m.item===i.id)
 const linked=data.personal.filter(n=>n.links.includes(i.id)).length
 const parent=projects.find(t=>t.id===i.project)
 const from=i.start?niceDate(i.start,true):''
 function del(){
  confirm('Supprimer '+(p?'le projet':'la tâche')+' ?', '« '+i.title+' »'+(i.subtasks?.length?', ses sous-tâches':'')+' et ses commentaires seront supprimés.'+(kids.length?' Les tâches seront conservées hors projet.':'')+(files.length?' Les pièces jointes resteront dans Fichiers.':''),async()=>{
   if(await send({action:'remove',id:i.id,version:i.version})){close();notice(p?'Projet supprimé':'Tâche supprimée')}
  })
 }
 return <Dialog label={i.title} cls="detail" close={close}>
  {p&&<img src={'/art/'+i.cover+'.svg'} className="detailcover" alt=""/>}
  <div className="detailinner">
   <div className="row between subactions">
    <div className="row">{back&&<button className="icon" aria-label="Retour" onClick={back}><ArrowLeft size={17}/></button>}{p?<span className="muted small row"><FolderKanban size={16}/>Projet</span>:<ProjectLink p={parent}/>}{i.sample&&<span className="example">Exemple</span>}</div>
    <div className="row">{p&&<button className="icon" aria-label={i.star?'Retirer des favoris':'Ajouter aux favoris'} onClick={()=>change({...i,star:!i.star})}><Star size={18} className={i.star?'star':''}/></button>}<button className="btn compact" disabled={busy} onClick={()=>edit(i)}><Pencil size={15}/>Modifier</button><button className="icon redhover" aria-label="Supprimer" disabled={busy} onClick={del}><Trash2 size={17}/></button>
    <button aria-label="Fermer" className="icon" onClick={close}><X size={20}/></button></div>
   </div>
   <h2>{i.title}</h2>
   <div className="props">
    {p&&<><span><Tag/>Type</span><div className="typename">{i.category||'Non renseigné'}</div></>}
    {p&&i.eventDate&&<><span><CalendarDays/>Prestation</span><div>{niceDate(i.eventDate,true)}</div></>}
    <span><Users/>Attribution</span><Team ids={i.people} names/>
    <span><Flag/>Suivi</span><div className="row widegap"><StatusControl item={i}/><PriorityTag value={i.priority}/></div>
    <span><CalendarDays/>Dates</span><div className="row dates">{from&&<>{from}<ChevronRight size={14}/></>}<Due item={i} full/></div>
   </div>
   {!p&&<CleanupDate stamp={i.deleteAt} detail/>}
   {!p&&<SubtaskList rows={i.subtasks||[]} disabled={busy} onChange={subtasks=>change({...i,subtasks})}/>}
   {i.notes&&<p className="notes">{i.notes.split(/(https?:\/\/[^\s]+)/g).map((bit,j)=>/^https?:\/\//.test(bit)?<a key={j} target="_blank" rel="noopener noreferrer" href={bit}>{bit}</a>:bit)}</p>}
   <div className="tabs detailtabs">
    {p&&<button className={tab==='tasks'?'selected':''} onClick={()=>setTab('tasks')}><CheckSquare2 size={16}/>Tâches <span>{kids.length}</span></button>}
    <button className={tab==='files'?'selected':''} onClick={()=>setTab('files')}><Paperclip size={16}/>Fichiers <span>{files.length}</span></button>
    <button className={tab==='comments'?'selected':''} onClick={()=>setTab('comments')}><MessagesSquare size={16}/>Discussion <span>{msgs.length}</span></button>
    {!p&&<button className={tab==='private'?'selected':''} onClick={()=>setTab('private')}><LockKeyhole size={16}/>Mon espace <span>{linked}</span></button>}
   </div>
   {!p&&tab==='private'&&<AttachedPersonal item={i}/>}
   {tab==='tasks'&&<div className="detailtasks"><div className="row between z-tools"><Progress item={i}/><div className="z-tools"><FilterButton filter={filter} onFilter={setFilter} scope="inside" total={visible.length}/><button className="btn compact" onClick={()=>add('task',{project:i.id,people:who&&who!=='none'?[who]:[],status:startingStatus(filter)})}><Plus size={16}/>Nouvelle tâche</button></div></div>
    <LocalChips filter={filter} onFilter={setFilter}/>
    {!!kids.length&&!visible.length&&<p className="muted smparagraph">Aucune tâche pour ces filtres.</p>}
    {visible.map(t=><TaskRow key={t.id} task={t} project={false}/>)}
    {!kids.length&&<p className="muted smparagraph">Aucune tâche dans ce projet.</p>}</div>}
   {tab==='files'&&<div className="detailfiles"><Drop onFiles={a=>upload(a,i.id)}/>{files.map(f=><FileRow key={f.id} file={f}/>)}</div>}
   {tab==='comments'&&<Thread item={i}/>}
  </div>
 </Dialog>
}
