import React,{useEffect,useMemo,useRef,useState,type ReactNode} from 'react'
import {ChevronDown,GripVertical} from 'lucide-react'
import {stageName,stages,type Item,type Stage} from './model'
import {projectMove,reorder,type ProjectMove} from './project-order'
import {DHeader,Dialog,useHub} from './ui'
import './project-drag.css'

type Mark={left:number,top:number,width:number,height:number}
type Target={index:number,lane?:Stage,line?:Mark}
type Preview={x:number,y:number,title:string,target?:Target}
type Props={items:Item[],mode:string,children:(items:Item[])=>ReactNode}

export function ProjectGrip({item}:{item:Item}){
 return <button type="button" className="project-grip" aria-label={'Réorganiser '+item.title}
  aria-haspopup="dialog" aria-keyshortcuts="ArrowUp ArrowDown Home End"
  title="Glisser pour déplacer le projet ou cliquer pour choisir sa position">
  <GripVertical size={19} aria-hidden="true"/>
 </button>
}

// A centre drop takes the target's slot. Either edge also allows precise
// insertion, especially between rows of a grid or across board columns.
function locate(root:HTMLElement,source:HTMLElement,mode:string,x:number,y:number):Target|undefined{
 const under=document.elementFromPoint(x,y)
 if(!under||!root.contains(under))return
 const lane=mode==='board'?under.closest<HTMLElement>('[data-lane]'):null
 if(mode==='board'&&!lane)return
 const group=lane||root
 const stage=lane?.dataset.lane as Stage|undefined
 const cards=Array.from(group.querySelectorAll<HTMLElement>('[data-project-id]'))
 if(!cards.length)return {lane:stage,index:0}
 const rects=cards.map(card=>card.getBoundingClientRect())
 const horizontal=mode==='gallery'&&rects.length>1&&rects[0].top===rects[1].top
 const origin=cards.indexOf(source)
 let nearest=0,min=Infinity
 for(const [i,r] of rects.entries()){
  const distance=Math.max(0,r.left-x,x-r.right)**2+Math.max(0,r.top-y,y-r.bottom)**2
  if(distance<min){nearest=i;min=distance}
 }
 const r=rects[nearest]
 const fraction=horizontal?(x-r.left)/r.width:(y-r.top)/r.height
 if(origin===nearest)return
 const threshold=origin<0 ? 0.5 : nearest>origin ? 0.28 : 0.72
 const after=origin>=0&&under.closest('.project-grip') ? nearest>origin : fraction>threshold
 const index=nearest+Number(after)-Number(origin>=0&&origin<nearest)
 if(index===origin)return
 const gap=mode==='list'?0:6
 const line=horizontal
  ?{left:(after?r.right+gap:r.left-gap)-2,top:r.top,width:4,height:r.height}
  :{left:Math.max(0,r.left),top:(after?r.bottom+gap:r.top-gap)-2,width:Math.min(innerWidth,r.right)-Math.max(0,r.left),height:4}
 return {lane:stage,index,line}
}

function edgeDelta(distance:number){
 return Math.max(0,Math.ceil((55-Math.max(0,distance))/4))
}

function MoveDialog({items,item,board,close,save}:{items:Item[],item:Item,board:boolean,close:()=>void,save:(item:Item,index:number,lane?:Stage)=>void}){
 const [column,setColumn]=useState<Stage|undefined>(board?item.status:undefined)
 const rows=items.filter(p=>!column||p.status===column)
 const start=rows.findIndex(p=>p.id===item.id)
 const others=rows.filter(p=>p.id!==item.id)
 const [position,setPosition]=useState<number|null>(null)
 const index=position??(start<0?others.length:start)
 return <Dialog label="Déplacer le projet" close={close} cls="move-project">
  <DHeader title="Déplacer le projet" close={close}/>
  <div className="formbody"><strong>{item.title}</strong>
   {board&&<label className="field">Statut
    <span className="selectbox"><select value={column} onChange={e=>{setColumn(e.target.value as Stage);setPosition(null)}}>
     {stages.map(s=><option key={s} value={s}>{stageName[s]}</option>)}
    </select><ChevronDown size={16}/></span>
   </label>}
   <label className="field">{column?'Position dans la colonne':'Position parmi les projets affichés'}
    <span className="selectbox"><select value={index} onChange={e=>setPosition(Number(e.target.value))} data-focus>
     {Array.from({length:others.length+1},(_,i)=><option key={i} value={i}>{i+1} · {i===start?'Position actuelle':!others.length?'Première position':i===0?'Avant '+others[0].title:'Après '+others[i-1].title}</option>)}
    </select><ChevronDown size={16}/></span>
   </label>
   <p className="muted small">L’ordre est partagé avec l’équipe. Les projets masqués gardent leur place.</p>
  </div>
  <div className="modalfoot row"><button className="btn quiet" onClick={close}>Annuler</button>
   <button className="btn primary" disabled={start===index} onClick={()=>{close();save(item,index,column)}}>Déplacer</button>
  </div>
 </Dialog>
}

export function ProjectLayout({items,mode,children}:Props){
 const {data,busy,send,notice}=useHub()
 const [preview,setPreview]=useState<Preview|null>(null)
 const [pending,setPending]=useState<ProjectMove|null>(null)
 const [picker,setPicker]=useState('')
 const cancel=useRef<(()=>void)|null>(null)
 const suppressClick=useRef(false)
 const board=mode==='board'
 // Cancel a gesture if a refresh or a change of filters modifies its targets.
 const signature=items.map(p=>p.id+':'+p.version).join(',')
 useEffect(()=>()=>{cancel.current?.()},[signature,mode])

 async function save(item:Item,index:number,lane?:Stage){
  if(busy||pending)return
  const move=projectMove(items,item,index,lane)
  if(move.visible.indexOf(item.id)===index&&(!lane||lane===item.status))return
  setPending(move)
  const result=await send({action:'move-project',scope:data.scope,...move})
  setPending(null)
  if(result)notice(lane&&lane!==item.status?'Projet déplacé dans « '+stageName[lane]+' »':'Ordre des projets enregistré pour l’équipe')
 }
 function itemAt(target:EventTarget){
  const id=(target as Element).closest<HTMLElement>('[data-project-id]')?.dataset.projectId
  return items.find(p=>p.id===id)
 }
 function onDown(e:React.PointerEvent<HTMLDivElement>){
  if(e.button!==0||!e.isPrimary||cancel.current)return
  suppressClick.current=false
  const el=e.target as Element
  const grip=el.closest('.project-grip')
  if(busy||pending||(!board&&items.length<2)||el.closest('.more,.statuscontrol,select,a,input')||(!grip&&e.pointerType==='touch'))return
  const source=el.closest<HTMLElement>('[data-project-id]')
  const item=itemAt(el)
  if(!source||!item)return
  const surface:HTMLDivElement=e.currentTarget, pointer=e.pointerId
  const scroller=surface.querySelector<HTMLElement>('.board')
  let x=e.clientX,y=e.clientY,started=false,frame=0
  const initialX=x,initialY=y
  const controller=new AbortController()
  const options={signal:controller.signal}
  function paint(){
   const target=locate(surface,source!,mode,x,y)
   setPreview({x,y,title:item!.title,target})
  }
  function scroll(){
   const dy=edgeDelta(innerHeight-y)-edgeDelta(y)
   if(dy)window.scrollBy(0,dy)
   if(scroller){
    const r=scroller.getBoundingClientRect()
    scroller.scrollLeft+=edgeDelta(r.right-x)-edgeDelta(x-r.left)
   }
   frame=requestAnimationFrame(scroll)
  }
  function move(ev:PointerEvent){
   if(ev.pointerId!==pointer)return
   x=ev.clientX;y=ev.clientY
   if(!started){
    if(Math.hypot(x-initialX,y-initialY)<6)return
    started=true
    window.addEventListener('scroll',paint,{...options,capture:true})
    suppressClick.current=true
    surface.setPointerCapture(pointer)
    source!.classList.add('moving')
    frame=requestAnimationFrame(scroll)
   }
   paint()
  }
  function stop(){
   controller.abort()
   cancel.current=null
   if(!started)return
   cancelAnimationFrame(frame)
   source!.classList.remove('moving')
   if(surface.hasPointerCapture(pointer))surface.releasePointerCapture(pointer)
   setPreview(null)
  }
  cancel.current=stop
  window.addEventListener('pointermove',move,options)
  window.addEventListener('pointerup',ev=>{
   if(ev.pointerId!==pointer)return
   const target=started&&locate(surface,source,mode,ev.clientX,ev.clientY)
   stop()
   if(target)void save(item,target.index,target.lane)
  },options)
  window.addEventListener('pointercancel',ev=>{if(ev.pointerId===pointer)stop()},options)
  surface.addEventListener('lostpointercapture',ev=>{if(ev.target===surface&&ev.pointerId===pointer)stop()},options)
  window.addEventListener('blur',stop,options)
  window.addEventListener('keydown',ev=>{if(ev.key==='Escape')stop()},options)
 }
 function onKey(e:React.KeyboardEvent){
  if(!(e.target as Element).closest('.project-grip')||cancel.current)return
  const item=itemAt(e.target)
  if(!item)return
  const lane=board?item.status:undefined
  const column=items.filter(p=>!lane||p.status===lane)
  const at=column.indexOf(item)
  const next=({ArrowUp:at-1,ArrowLeft:at-1,ArrowDown:at+1,ArrowRight:at+1,Home:0,End:column.length-1} as Record<string,number>)[e.key]
  if(next===undefined)return
  e.preventDefault()
  if(next<0||next>=column.length||busy||pending)return
  const grip=e.target as HTMLElement
  void save(item,next,lane)
  requestAnimationFrame(()=>{grip.focus({preventScroll:true});grip.scrollIntoView({block:'nearest',inline:'nearest'})})
 }
 const current=items.find(p=>p.id===picker)
 const target=preview?.target
 const order=pending&&reorder(items.map(p=>p.id),pending)
 let rows=items
 if(order&&pending){
  const byId=new Map(items.map(p=>[p.id,p]))
  rows=order.map(id=>id===pending.id&&pending.lane?{...byId.get(id)!,status:pending.lane}:byId.get(id)!)
 }
 // Keep the cards stable while only the pointer preview changes.
 const content=useMemo(()=>children(rows),[children,rows])
 return <div data-drop-lane={target?.lane} className={'project-layout'+(preview?' in-motion':'')} aria-busy={!!pending}
  onPointerDown={onDown} onKeyDown={onKey} onDragStart={e=>e.preventDefault()}
  onClickCapture={e=>{
   if(suppressClick.current&&e.detail){e.preventDefault();e.stopPropagation();suppressClick.current=false;return}
   if((e.target as Element).closest('.project-grip')&&!busy&&!pending)setPicker(itemAt(e.target)?.id||'')
  }}>
  {content}
  {preview&&<>
   {target?.line&&<div className="project-insert" style={target.line}/>}
   <div className="project-preview" aria-hidden="true" style={{left:Math.max(6,Math.min(preview.x+14,innerWidth-240)),top:Math.max(6,Math.min(preview.y+14,innerHeight-88))}}>
    <strong className="truncate">{preview.title}</strong>
    <span>{target?(target.lane?stageName[target.lane]+' · ':'')+'Position '+(target.index+1):'Déplacer le projet'}</span>
   </div>
  </>}
  {current&&<MoveDialog key={signature} item={current} items={items} board={board} close={()=>setPicker('')} save={save}/>}
 </div>
}
