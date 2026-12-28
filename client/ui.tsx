'use client'
import {CleanupDate} from './cleanup-date'
import {SubtaskCount} from './subtasks'
import {takeFile} from './transfers'
import React,{createContext,useContext,useEffect,useRef,useState,type ReactNode} from 'react'
import {Check,ChevronDown,CalendarDays,Flag,X,FileText,Download,Trash2,UploadCloud,UserRound,Paperclip,FolderOpen,AtSign,Circle,ChevronRight} from 'lucide-react'
import {initial,fileSize,stageName,priorityName,niceDate,isLate,percent,covers,stages,type Stage,type Item,type Workspace,type Personal,type Priority,type Upload,type Member,type Kind} from './model'

export type Panel='team'|'settings'|'search'|'inbox'|'help'|'upload'|null
export type Section='personal'|'projects'|'mine'|'tasks'|'calendar'|'files'|'member'|'stats'
export interface ContextType{
 data:Workspace
 day:string
 tasks:Item[]
 projects:Item[]
 user:Member
 busy:boolean
 personal:(entry:Personal)=>void
 open:(item:Item,tab?:string)=>void
 change:(item:Item,message?:string)=>Promise<boolean>
 send:(input:object,file?:File)=>Promise<(Workspace&{saved?:string})|null>
 upload:(files:File[],id:string|null)=>Promise<boolean>
 edit:(i:Item)=>void
 add:(kind:Kind,fields?:Partial<Item>)=>void
 panel:(v:Panel)=>void
 notice:(msg:string,error?:boolean)=>void
 confirm:(title:string,description:string,action:()=>void,label?:string)=>void
 go:(s:Section,member?:string)=>void
}
export const Hub=createContext<ContextType>(null!)
export const useHub=()=>useContext(Hub)
export const projectColor=(item:Item)=>covers[item.cover]?.color
export function Dialog({children,close,label,cls=''}:{children:ReactNode,close:()=>void,label:string,cls?:string}){
 const ref=useRef<HTMLDialogElement>(null)
 useEffect(()=>{
  const el=ref.current!
  el.showModal()
  const focus=el.querySelector<HTMLElement>('[data-focus]')
  if(focus)focus.focus()
  return ()=>el.close()
 },[])
 return <dialog ref={ref} aria-label={label} className={cls} onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===ref.current)close()}}>
  <div className="dialogbody">{children}</div></dialog>
}
export function DHeader({title,close}:{title:string,close:()=>void}){return <div className="dh row between"><h2>{title}</h2><button className="icon" aria-label="Fermer" type="button" onClick={close}><X size={20}/></button></div>}
export function Avatar({id,size=28}:{id:string,size?:number}){
 const {data}=useHub()
 const person=data.members.find(m=>m.id===id)
 return <span aria-label={person?.name||'Non attribué'} title={person?.name||'Non attribué'} className={'avatar '+id} style={{width:size,height:size,fontSize:Math.max(11,size*.395)}}>{person?initial(person.name):<UserRound size={15}/>}</span>
}
export function Team({ids,size=29,names=false}:{ids:string[],size?:number,names?:boolean}){
 const {data}=useHub()
 return ids.length?<span className="row team"><span className="overlap">{ids.map(id=><Avatar key={id} id={id} size={size}/>)}</span>
 {names&&<span>{ids.map(id=>data.members.find(m=>m.id===id)?.name).join(', ')}</span>}</span>:
 <span className="row unassigned"><UserRound size={15}/> Non attribué</span>
}
export function Status({value}:{value:Stage}){return <span className={'badge '+value}><span/>{stageName[value]}</span>}
export function PriorityTag({value}:{value:Priority}){return <span className={'priority '+value}><Flag size={15} strokeWidth={1.9} fill="currentColor"/>{priorityName[value]}</span>}
export function Due({item,full=false}:{item:Item,full?:boolean}){
 const {day}=useHub()
 return <span className={'due'+(isLate(item,day)?' late':'')} title={isLate(item,day)?'En retard':niceDate(item.due,true)}><CalendarDays size={16}/>{niceDate(item.due,full||item.due.slice(0,4)!==day.slice(0,4))}</span>
}
export function Progress({item}:{item:Item}){
 const {tasks}=useHub()
 const children=tasks.filter(t=>t.project===item.id),n=children.filter(t=>t.status==='done').length,count=children.length
 const pc=count?percent(children):item.status==='done'?100:0
 return <div className="progress" title={pc+' % des tâches terminées'}><div className="track"><div className={pc===100?'complete':''} style={{width:pc+'%'}}/></div><span>{count?n+' / '+count+(count===1?' tâche':' tâches'):'Aucune tâche'}</span></div>
}
export function SelectBox({label,value,options,onChange}:{label:string,value:string,options:[string,string][],onChange:(s:string)=>void}){
 return <span className="selectbox"><select aria-label={label} value={value} onChange={e=>onChange(e.target.value)}>{options.map(([k,v])=><option key={k} value={k}>{v}</option>)}</select><ChevronDown size={16}/></span>
}
export function ProjectLink({p}:{p?:Item}){
 const {open}=useHub()
 return p?<button className="projectlink truncate" onClick={()=>open(p)}><span className="swatch" style={{background:projectColor(p)}}/><span className="truncate">{p.title}</span></button>:<span className="muted small">Hors projet</span>
}
export function TaskRow({task:t,project=true}:{task:Item,project?:boolean}){
 const {open,projects,change,busy}=useHub()
 const done=t.status==='done'
 return <div className={'taskrow'+(done?' finished':'')}>
  <button className="tick" disabled={busy} aria-label={(done?'Rouvrir ':'Terminer ')+t.title} onClick={()=>change({...t,status:done?'planned':'done'},done?'Tâche rouverte':'Tâche terminée')}>{done&&<Check size={14} strokeWidth={3}/>}</button>
  <div className="tasktitle"><button onClick={()=>open(t)}>{t.title}</button><SubtaskCount rows={t.subtasks}/>{project&&<ProjectLink p={projects.find(p=>p.id===t.project)}/>}{done&&<CleanupDate stamp={t.deleteAt}/>}</div>
  <span className="ts"><StatusControl item={t}/></span><PriorityTag value={t.priority}/><Due item={t}/><Team ids={t.people} size={27}/>
 </div>
}
export function StatusControl({item}:{item:Item}){
 const {change,busy}=useHub()
 return <span className="statuscontrol"><Status value={item.status}/><select disabled={busy} aria-label={'Statut de '+item.title} value={item.status} onChange={e=>change({...item,status:e.target.value as Stage},'Statut mis à jour')}>{stages.map(k=><option key={k} value={k}>{stageName[k]}</option>)}</select></span>
}
export function Blank({title,copy,button,onClick,icon}:{title:string,copy?:string,button?:string,onClick?:()=>void,icon?:ReactNode}){
 return <div className="blank"><div>{icon||<FolderOpen size={29}/>}</div><h3>{title}</h3>{copy&&<p>{copy}</p>}{button&&<button className="btn" onClick={onClick}>{button}</button>}</div>
}
export function FileRow({file:f,showParent=false}:{file:Upload,showParent?:boolean}){
 const {data,confirm,send,notice,open}=useHub()
 const [pending,setPending]=useState(false)
 async function save(){
  if(pending)return
  setPending(true)
  try{await takeFile(f)}catch(err){notice((err as Error).message,true)}finally{setPending(false)}
 }
 const parent=data.items.find(t=>t.id===f.item)
 return <div className="filerow row">
  <FileText size={23} className="blue"/>
  <div className="fileinfo"><button type="button" onClick={save} disabled={pending} className="filetitle truncate">{pending?'Téléchargement…':f.name}</button><div className="muted small">{fileSize(f.size)} · {new Date(f.created).toLocaleDateString('fr-FR')}{showParent&&parent&&<> · <button className="textlink" onClick={()=>open(parent)}>{parent.title}</button></>}</div></div>
  <Avatar id={f.author}/><button type="button" aria-label={'Télécharger '+f.name} disabled={pending} className="icon" onClick={save}><Download size={18}/></button>
  <button aria-label={'Supprimer '+f.name} className="icon redhover" onClick={()=>confirm('Supprimer le fichier ?',f.name+' sera définitivement supprimé pour toute l’équipe.',async()=>{if(await send({action:'delete-file',id:f.id}))notice('Fichier supprimé')})}><Trash2 size={17}/></button>
 </div>
}
export function Drop({onFiles,small=false}:{onFiles:(f:File[])=>void,small?:boolean}){
 const {busy}=useHub()
 const [over,setOver]=useState(false)
 return <label className={'drop'+(over?' over':'')+(small?' smallDrop':'')} onDragOver={e=>{e.preventDefault();setOver(true)}} onDragLeave={()=>setOver(false)} onDrop={e=>{e.preventDefault();setOver(false);if(!busy)onFiles([...e.dataTransfer.files])}}>
  {small?<Paperclip size={17}/>:<UploadCloud size={24}/>}<span>{small?'Joindre des fichiers':'Sélectionner ou déposer des fichiers'}</span><span className="muted small">25 Mo par fichier</span>
  <input type="file" multiple disabled={busy} onChange={e=>{onFiles(Array.from(e.target.files||[]));e.target.value=''}}/>
 </label>
}
export function Staged({files,set}:{files:File[],set:(v:File[])=>void}){
 const {notice}=useHub()
 return <><Drop small onFiles={a=>{
 const ok=a.filter(f=>f.size>0&&f.size<=25*1024*1024&&f.name.length<=240)
 if(ok.length!==a.length)notice('Fichier ignoré. Vérifiez le nom et la taille (1 octet à 25 Mo).',true)
 set([...files,...ok])
 }}/>{files.map((f,i)=><div className="staged row" key={i}><FileText size={16}/><span className="truncate">{f.name}</span><small>{fileSize(f.size)}</small><button aria-label="Retirer le fichier" type="button" className="icon" onClick={()=>set(files.filter((_,k)=>k!==i))}><X size={15}/></button></div>)}</>
}
export function Results({records,empty,tab}:{records:Item[],empty:string,tab?:string}){
 const {open}=useHub()
 return records.length?<div className="results">{records.map(t=><button key={t.id} onClick={()=>open(t,tab)}>{t.kind==='task'?<Circle size={16}/>:<img src={'/art/'+t.cover+'.svg'} alt=""/>}<span className="rtitle">{t.title}</span><Due item={t}/><ChevronRight size={16}/></button>)}</div>:<p className="muted smparagraph">{empty}</p>
}
export function PersonChoice({ids,change,mention=false}:{ids:string[],change:(p:string[])=>void,mention?:boolean}){
 const {data}=useHub()
 return <div className="choices">{data.members.map(u=>{
  const yes=ids.includes(u.id)
  return <button type="button" key={u.id} aria-pressed={yes} title={u.name} className={yes?'chosen':''} onClick={()=>change(yes?ids.filter(id=>id!==u.id):[...ids,u.id])}>{mention?<AtSign size={14}/>:<Avatar id={u.id} size={24}/>}{u.name.split(' ')[0]}{yes&&<Check size={14}/>}</button>
 })}</div>
}
