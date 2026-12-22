'use client'
import React,{useEffect,useRef,useState,useCallback} from 'react'
import {readWorkspace,uploadFile} from './transfers'
import {createPortal} from 'react-dom'
import {PrivateEditor} from './personal'
import {NotebookPen,Bell,Search,ChartNoAxesColumn,Menu,ChevronRight,Settings,Files,CalendarDays,PanelLeft,HelpCircle,SquareCheckBig,UserRoundCog,TriangleAlert,RefreshCw,X,WifiOff,Folder,CheckCircle2,ClipboardList,Command} from 'lucide-react'
import {Hub,useHub,Avatar,Dialog,DHeader,projectColor,type ContextType,type Panel,type Section} from './ui'
import {type Personal,type Workspace,type Item,type Kind,emptyItem,today,maxFile,initial} from './model'
import {Views,sections} from './views'
import {Detail,Editor} from './details'
import {Panels,activity} from './panels'

type Data = Workspace&{saved?:string}
type Ask = {title:string,description:string,action:()=>void,label?:string}
type Note = {message:string,error?:boolean}
type Place = {id:string,tab?:string}

function Mark(){
 return <span className="brand"><svg aria-hidden="true" width="36" height="36" viewBox="0 0 42 42" fill="none">
  <path d="M3 9.5 9.5 3h29L30 12H3Z" fill="#709dff"/><path d="M38.5 3v9L13 39H3.5v-9L29 3Z" fill="#345cf0"/><path d="M3.5 39 12 30h27v2.5L32.5 39Z" fill="#163fbf"/></svg>Zen Projets</span>
}
function Shell({section,member,setDrawer,setNarrow,narrow,unread}:{section:Section,member:string,setDrawer:(v:boolean)=>void,setNarrow:(v:boolean)=>void,narrow:boolean,unread:boolean}){
 const {data,user,tasks,projects,go,open,panel}=useHub()
 const menu=[['projects',Folder],['personal',NotebookPen],['tasks',ClipboardList],['mine',SquareCheckBig],['calendar',CalendarDays],['files',Files],['stats',ChartNoAxesColumn]] as const
 const my=tasks.filter(t=>t.people.includes(user.id)&&t.status!=='done').length
 const stars=projects.filter(i=>i.star)
 return <>
 <div className="scrim" onClick={()=>setDrawer(false)}/>
 <aside>
  <div className="logobar"><button onClick={()=>go('projects')}><Mark/></button><button className="icon mobile" aria-label="Fermer le menu" onClick={()=>setDrawer(false)}><X size={20}/></button></div>
  <div className="sidebody">
   <nav>{menu.map(([key,Icon])=><button key={key} className={'navitem '+(section===key?'current':'')} onClick={()=>go(key)}><Icon size={19}/>{sections[key]}{key==='mine'&&my>0&&<span className="navcount">{my}</span>}</button>)}</nav>
   {!!stars.length&&<div className="sidegroup"><div className="sidecaption">Favoris</div>{stars.map(p=>
    <button className="navitem favorite" key={p.id} title={p.title} onClick={()=>open(p)}><span className="swatch" style={{background:projectColor(p)}}/><span className="truncate">{p.title}</span></button>
   )}</div>}
   <div className="sidegroup"><div className="sidecaption">Équipe<button aria-label="Gérer l’équipe" title="Gérer l’équipe" className="icon" onClick={()=>panel('team')}><UserRoundCog size={17}/></button></div>
    {data.members.map(u=><button className={'navitem sidemember '+(section==='member'&&member===u.id?'current':'')} key={u.id} onClick={()=>go('member',u.id)}><Avatar id={u.id} size={27}/><span className="truncate">{u.name}</span>{user.id===u.id&&<small>Vous</small>}</button>)}
   </div>
  </div>
  <div className="sidefooter"><button className="navitem" onClick={()=>panel('settings')}><Settings size={19}/>Paramètres</button><button className="icon" aria-label="Aide" onClick={()=>panel('help')}><HelpCircle size={18}/></button></div>
 </aside>
 <header className="top">
  <div className="row crumbs"><button className="icon desktop" aria-label={narrow?'Afficher la barre latérale':'Masquer la barre latérale'} onClick={()=>setNarrow(!narrow)}><PanelLeft size={19}/></button>
  <button className="icon mobile" aria-label="Ouvrir le menu" onClick={()=>setDrawer(true)}><Menu size={21}/></button>
  <i/><button onClick={()=>go('projects')} className="org">Zen Organisation</button><ChevronRight size={14}/><span>{sections[section]}</span></div>
  <div className="row topactions">
   <button className="searchbutton" aria-label="Rechercher" onClick={()=>panel('search')}><Search size={17}/><span>Rechercher…</span><kbd><Command size={12}/>K</kbd></button>
   <button className="icon bell" aria-label="Notifications" onClick={()=>panel('inbox')}><Bell size={20}/>{unread&&<i/>}</button>
   <span className="topdivider"/><button aria-label="Mon profil" onClick={()=>panel('settings')}><Avatar id={user.id} size={34}/></button>
  </div>
 </header>
 </>
}
function Toast({note,clear}:{note:Note,clear:()=>void}){
 const [target,set]=useState<Element|null>(null)
 useEffect(()=>{
  const mount=()=>set(Array.from(document.querySelectorAll('dialog[open]')).pop()||document.body)
  mount()
  const observer=new MutationObserver(mount)
  observer.observe(document.body,{subtree:true,childList:true})
  return ()=>observer.disconnect()
 },[note])
 const view=<div className={'toast'+(note.error?' bad':'')} role="status">{note.error?<TriangleAlert size={18}/>:<CheckCircle2 size={18}/>}<span>{note.message}</span><button aria-label="Fermer le message" onClick={clear}><X size={16}/></button></div>
 return target?createPortal(view,target):null
}
export default function App(){
 const [data,setData]=useState<Data|null>(null)
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[day,setDay]=useState('')
 const [section,setSection]=useState<Section>('projects'),[member,setMember]=useState('')
 const [drawer,setDrawer]=useState(false),[narrow,setNarrow]=useState(false)
 const [ask,setAsk]=useState<Ask|null>(null),[note,setNote]=useState<Note|null>(null)
 const [panel,setPanel]=useState<Panel>(null),[editing,edit]=useState<Item|null>(null),[trail,stack]=useState<Place[]>([])
 const [privateEntry,personal]=useState<Personal|null>(null)
 const accountScope=useRef(''),revision=useRef('')
 const [readAt,setRead]=useState('')
 const seq=useRef(0),working=useRef(false),timer=useRef<ReturnType<typeof setTimeout>|null>(null)
 const notice=useCallback((message:string,error=false)=>{
  if(timer.current)clearTimeout(timer.current)
  setNote({message,error})
  timer.current=setTimeout(()=>setNote(null),error?7000:3300)
 },[])
 const request=useCallback(async (body?:object,file?:File)=>{
  const post=!!body
  if(working.current)return null
  const serial=++seq.current
  if(post){working.current=true;setBusy(true)}
  try{
   const res=file?await uploadFile((body as {item:string|null}).item,file,p=>notice('Envoi du fichier · '+p+' %')):
    await fetch('/api/espace',{method:post?'POST':'GET',cache:'no-store',headers:post?{'Content-Type':'application/json','x-zen-client':'1'}:{'x-zen-revision':revision.current},
    body:post?JSON.stringify(body):undefined,signal:AbortSignal.timeout(45000)})
   if(serial!==seq.current)return null
   if(res.status===204){setError('');setDay(today());return null}
   const dat=(await readWorkspace(res).catch(()=>({error:res.status===413?'Ce fichier est trop volumineux.':'Impossible de joindre l’espace de travail.'}))) as Data&{error?:string}
   if(serial!==seq.current)return null
   if(!res.ok||dat.error){
    const text=dat.error||'Erreur de synchronisation.'
    if(res.status===401){location.replace('/')}
    else if(post){notice(text,true);if(res.status===409)setTimeout(()=>request(),40)}
    else setError(text)
    return null
   }
   setError('');setDay(today())
   if(accountScope.current&&accountScope.current!==dat.scope){location.replace('/');return null}
   accountScope.current=dat.scope
   revision.current=res.headers.get('x-zen-revision')||''
   setData(dat);return dat as Data
  }catch{
   if(post)notice('Connexion interrompue. Vérifiez la fiche avant de réessayer.',true)
   else setError('Connexion interrompue. Nouvelle tentative automatique.')
   return null
  }finally{if(post){working.current=false;setBusy(false)}}
 },[notice])
 useEffect(()=>{
  request()
  const refetch=()=>{if(!document.hidden)request()}
  const int=setInterval(refetch,75000)
  document.addEventListener('visibilitychange',refetch);window.addEventListener('online',refetch)
  return ()=>{clearInterval(int);window.removeEventListener('online',refetch);document.removeEventListener('visibilitychange',refetch)}
 },[request])
 useEffect(()=>{
  function key(e:KeyboardEvent){
   if(e.key==='Escape')setDrawer(false)
   if(e.key.toLowerCase()==='k'&&(e.ctrlKey||e.metaKey)){
    e.preventDefault()
    if(!privateEntry&&!editing&&!ask&&!trail.length){setDrawer(false);setPanel('search')}
   }
  }
  window.addEventListener('keydown',key);return ()=>window.removeEventListener('keydown',key)
 },[editing,ask,trail,privateEntry])
 useEffect(()=>{if(data?.me){try{setRead(localStorage.getItem('zen-read-'+data.me)||'')}catch{}}},[data?.me])
 function go(s:Section,id=''){
  setSection(s);setMember(id);setPanel(null);setDrawer(false);stack([]);window.scrollTo(0,0)
 }
 function showPanel(which:Panel){setDrawer(false);setPanel(which)}
 function open(i:Item,tab?:string){
  stack(arr=>arr.slice(-8).concat({id:i.id,tab}));setDrawer(false);setPanel(null)
 }
 function add(kind:Kind,fields?:Partial<Item>){edit({...emptyItem(kind),cover:(data?.items.filter(t=>t.kind==='project').length||0)%9,...fields})}
 const change=async(item:Item,message?:string)=>{
  const res=await request({action:'save',item})
  if(res&&message)notice(message)
  return !!res
 }
 async function upload(f:File[],id:string|null){
  if(!f.length)return false
  let count=0
  for(const file of f){
   if(!file.size||file.size>maxFile||file.name.length>240){notice('Fichier ignoré. Vérifiez le nom et la taille (1 octet à 25 Mo).',true);continue}
   if(await request({item:id},file))count++
  }
  if(count===f.length)notice(count===1?'Fichier ajouté':count+' fichiers ajoutés')
  else if(f.length>1)notice(count+' sur '+f.length+' fichiers ajoutés. Vérifiez les fichiers restants.',true)
  return count===f.length
 }
 if(!data)return <main className="loading"><Mark/>{error?<><p>{error}</p><button className="btn" onClick={()=>request()}><RefreshCw size={17}/>Réessayer</button></>:<span className="spinner" aria-label="Chargement"/>}</main>
 const tasks=data.items.filter(t=>t.kind==='task'),projects=data.items.filter(t=>t.kind==='project')
 const user=data.members.find(m=>m.id===data.me)!
 const context:ContextType={data,day,personal,tasks,projects,user,busy,notice,go,panel:showPanel,open,edit,add,change,send:request,upload,confirm:(title,description,action,label)=>setAsk({title,description,action,label})}
 const {stamp,tagged,upcoming}=activity(data,day)
 const current=trail.at(-1),selected=data.items.find(t=>t.id===current?.id)
 function mark(){setRead(stamp);try{localStorage.setItem('zen-read-'+data!.me,stamp)}catch{}}
 return <Hub.Provider value={context}>
  <div className={'shell'+(drawer?' drawer':'')+(narrow?' narrow':'')}>
   <Shell {...{section,member,setDrawer,setNarrow,narrow}} unread={readAt!==stamp&&!!(tagged.length+upcoming.length)}/>
   <main className="content">
    {error&&<button className="syncerror row" onClick={()=>request()}><WifiOff size={17}/>{error}<RefreshCw size={16}/></button>}
    <Views section={section} key={section+member} member={member}/>
   </main>
  </div>
  <Panels which={panel} mark={mark} read={stamp===readAt}/>
  {selected&&<Detail key={selected.id} item={selected} initialTab={current?.tab} close={()=>stack([])} back={trail.length>1?()=>stack(a=>a.slice(0,-1)):undefined}/>}
  {editing&&<Editor key={editing.id||editing.kind} initial={editing} close={()=>edit(null)}/>}
  {privateEntry&&<PrivateEditor key={privateEntry.id||privateEntry.kind} initial={privateEntry} close={()=>personal(null)}/>}
  {ask&&<Dialog label={ask.title} close={()=>setAsk(null)} cls="ask"><DHeader title={ask.title} close={()=>setAsk(null)}/><p>{ask.description}</p><div className="modalfoot row"><button className="btn" onClick={()=>setAsk(null)}>Annuler</button><button className="btn danger" onClick={()=>{setAsk(null);ask.action()}}>{ask.label||'Supprimer'}</button></div></Dialog>}
  {note&&<Toast note={note} clear={()=>setNote(null)}/>}
 </Hub.Provider>
}
