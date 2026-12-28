import React,{useRef,useState} from 'react'
import {ListChecks,Plus,X} from 'lucide-react'
import {maxSubtasks,type Subtask} from './model'
import './subtasks.css'

type Props = {rows:Subtask[],disabled:boolean,onChange:(rows:Subtask[])=>void}

function update(rows:Subtask[],id:string,patch:Partial<Subtask>){
 return rows.map(row=>row.id===id?{...row,...patch}:row)
}

export function SubtaskCount({rows=[]}:{rows?:Subtask[]}){
 if(!rows.length)return null
 const done=rows.filter(s=>s.done).length
 const text='Sous-tâches terminées, '+done+' sur '+rows.length
 return <span className={'steps-count'+(done===rows.length?' complete':'')} title={text} aria-label={text}>
  <ListChecks size={15} aria-hidden="true"/>{done}/{rows.length}
 </span>
}

export function SubtaskEditor({rows,onChange,disabled}:Props){
 const inputs=useRef(new Map<string,HTMLInputElement>())
 const focusNext=useRef('')
 function add(){
  const blank=rows.find(s=>!s.title.trim())
  if(blank){inputs.current.get(blank.id)?.focus();return}
  if(disabled||rows.length>=maxSubtasks)return
  const id=crypto.randomUUID()
  focusNext.current=id
  onChange([...rows,{id,title:'',done:false}])
 }
 return <section className="steps steps-edit" aria-label="Sous-tâches">
  <div className="steps-heading">Sous-tâches <SubtaskCount rows={rows.filter(s=>s.title.trim())}/></div>
  {rows.map((s,index)=><div className="step-editor" key={s.id}>
   <input type="checkbox" checked={s.done} disabled={disabled}
    aria-label={(s.done?'Rouvrir ':'Terminer ')+(s.title.trim()||'la sous-tâche '+(index+1))}
    onChange={e=>onChange(update(rows,s.id,{done:e.target.checked}))}/>
   <input type="text" maxLength={140} disabled={disabled} autoComplete="off"
    ref={node=>{
     if(!node){inputs.current.delete(s.id);return}
     inputs.current.set(s.id,node)
     if(focusNext.current===s.id){focusNext.current='';node.focus()}
    }}
    aria-label={'Titre de la sous-tâche '+(index+1)} placeholder="Ex. Demander le devis" value={s.title}
    onChange={e=>onChange(update(rows,s.id,{title:e.target.value}))}
    onKeyDown={e=>{
     if(e.key==='Enter'&&!e.nativeEvent.isComposing){
      e.preventDefault()
      if(rows[index+1])inputs.current.get(rows[index+1].id)?.focus()
      else add()
     }
    }}/>
   <button type="button" className="icon redhover" disabled={disabled}
    aria-label={'Retirer la sous-tâche '+(index+1)} title="Retirer de la liste"
    onClick={()=>onChange(rows.filter(row=>row.id!==s.id))}><X size={17}/></button>
  </div>)}
  {rows.length<maxSubtasks?<button type="button" className="textlink steps-add" disabled={disabled} onClick={add}>
   <Plus size={16}/>Ajouter une sous-tâche
  </button>:<span className="muted small">Limite de {maxSubtasks} sous-tâches atteinte.</span>}
 </section>
}

export function SubtaskList({rows:saved,disabled,onChange}:Omit<Props,'onChange'>&{onChange:(rows:Subtask[])=>Promise<boolean>}){
 const [pending,setPending]=useState<Subtask[]|null>(null)
 const rows=pending||saved
 if(!rows.length)return null
 const done=rows.filter(s=>s.done).length
 async function toggle(id:string,checked:boolean){
  if(disabled||pending)return
  const next=update(saved,id,{done:checked})
  setPending(next)
  // Give immediate feedback. If saving fails, fall back to the last server snapshot.
  try{await onChange(next)}finally{setPending(null)}
 }
 return <section className="steps steps-read" aria-label="Sous-tâches" aria-busy={!!pending}>
  <div className="steps-heading">Sous-tâches <SubtaskCount rows={rows}/>
   <div className="track" aria-hidden="true"><div className={done===rows.length?'complete':''} style={{width:100*done/rows.length+'%'}}/></div>
  </div>
  {rows.map(s=><label key={s.id} className="step-check">
   <input type="checkbox" checked={s.done} disabled={disabled||!!pending} onChange={e=>toggle(s.id,e.target.checked)}/>
   <span>{s.title}</span>
  </label>)}
 </section>
}
