import React,{useState} from 'react'
import {createPortal} from 'react-dom'
import {ChevronDown,Search,SlidersHorizontal,X,RotateCcw} from 'lucide-react'
import {clean,typeList,priorities,priorityName,stages,stageName,type Item,type Member} from './model'
import {Dialog,DHeader,useHub,Avatar} from './ui'
import {countOptions,empty,filterKeys,toggleOption,type Filter,type FilterKey} from './filters'
import './task-filters.css'

type Option=[string,string]
const titles:Record<FilterKey,string>={status:'Statut',person:'Collaborateur',priority:'Priorité',project:'Projet',deadline:'Date limite',category:'Type de projet'}
const dates:Option[]=[['today','Aujourd’hui'],['late','En retard'],['week','Sept prochains jours'],['none','Sans échéance']]
function options(k:FilterKey,projects:Item[],members:Member[]):Option[]{
 switch(k){
  case 'status':return stages.map(key=>[key,stageName[key]])
  case 'person':return [...members.map(m=>[m.id,m.name] as Option),['none','Non attribué']]
  case 'priority':return priorities.map(key=>[key,priorityName[key]])
  case 'deadline':return dates
  case 'category':return [...typeList(projects).map(c=>[c,c] as Option),['-','Sans type']]
  case 'project':return [['none','Hors projet'],...[...projects].sort((a,b)=>a.title.localeCompare(b.title,'fr')).map(p=>[p.id,p.title] as Option)]
 }
}
type Props={filter:Filter,onFilter:(v:Filter)=>void}
function Choices({name,filter,onFilter}:{name:FilterKey}&Props){
 const {data,projects}=useHub()
 const [query,search]=useState('')
 const opts=options(name,projects,data.members),selected=filter[name]
 const list=opts.filter(([key,v])=>clean(v).includes(clean(query)))
 const primary=name==='status'||name==='priority'
 const section=<div className={'zchoices z-'+name}>
  {opts.length>8&&<div className="zfind"><Search size={16}/><input type="search" value={query} aria-label={'Rechercher · '+titles[name]} placeholder="Rechercher…" onChange={e=>search(e.target.value)}/></div>}
  <div className="zoptions">
   {list.map(([key,label])=><label key={key} className={selected.includes(key)?'on':''}>
    <input type="checkbox" aria-label={label} checked={selected.includes(key)} onChange={()=>onFilter(toggleOption(filter,name,key))}/>
    {name==='status'&&<i className={'zdot '+key}/>}
    {name==='person'&&key!=='none'&&<Avatar id={key} size={22}/>}
    <span>{label}</span>
   </label>)}
   {!list.length&&<p className="muted small">Aucun résultat</p>}
  </div>
 </div>
 const label=<>{titles[name]}{selected.length>0&&<b className="zcount">{selected.length}</b>}</>
 return primary?<fieldset className="zblock"><legend>{label}</legend>{section}</fieldset>:
 <details className="zgroup"><summary>{label}<ChevronDown size={17}/></summary>{section}</details>
}
type Context='tasks'|'mine'|'member'|'calendar'|'projects'|'inside'|'personal'
const groups:Record<Context,FilterKey[]>={
 tasks:['status','priority','person','project','category','deadline'],
 mine:['status','priority','project','category','deadline'],
 member:['status','priority','category','deadline'],
 calendar:['status','priority','person','category','deadline'],
 projects:['status','priority','person','category','deadline'],
 inside:['status','priority','person','deadline'],
 personal:['status','priority','project','category','deadline']
}
export function FilterButton({scope,filter,onFilter,total}:{scope:Context,total:number}&Props){
 const [show,set]=useState(false)
 const count=countOptions(filter),close=()=>set(false)
 return <>
  <button type="button" className={'btn filterbtn zfilter'+(count?' marked':'')} aria-label="Filtrer" aria-expanded={show} onClick={()=>set(true)}>
   <SlidersHorizontal size={17}/><span>Filtrer</span>{count>0&&<b>{count}</b>}
  </button>
  {show&&createPortal(<Dialog label="Filtres" cls="zfilters" close={close}>
   <DHeader title="Filtres" close={close}/>
   <div className="zcontent">
    <p className="muted">Cochez un ou plusieurs choix par rubrique. Les rubriques se combinent.</p>
    {scope==='personal'&&<p className="zhelp">Les tâches privées sont classées « À faire » ou « Terminé », hors projet. Ces filtres laissent vos notes visibles.</p>}
    {groups[scope].map(k=><Choices key={k} name={k} filter={filter} onFilter={onFilter}/>)}
   </div>
   <div className="zfooter">
    <button className="textlink" disabled={!count} onClick={()=>onFilter(empty)}><RotateCcw size={14}/>Réinitialiser</button>
    <button className="btn primary" onClick={close}>Voir les résultats <span aria-live="polite">({total})</span></button>
   </div>
  </Dialog>,document.body)}
 </>
}
export function StatusBar({filter,onFilter,clear}:{clear?:()=>void}&Props){
 return <div className="z-statusbar" role="group" aria-label="Filtrer par statut">
  <strong>Statut</strong>
  <div className="z-status-list">
   {stages.map(k=><label key={k} className={filter.status.includes(k)?'on':''}>
    <input type="checkbox" checked={filter.status.includes(k)} onChange={()=>onFilter(toggleOption(filter,'status',k))}/>
    <i className={'zdot '+k} aria-hidden="true"/>{stageName[k]}
   </label>)}
  </div>
  {clear&&<button type="button" className="textlink" onClick={clear}><X size={14}/>Effacer les filtres</button>}
 </div>
}

export function FilterChips({filter,onFilter,hideStatus=false}:Props&{hideStatus?:boolean}){
 const {data,projects}=useHub()
 return <>{filterKeys.map(k=>{
  if(!filter[k].length||(hideStatus&&k==='status'))return null
  const names=new Map(options(k,projects,data.members))
  return filter[k].map(v=>{
   const name=names.get(v)||'Option indisponible'
   return <button key={k+':'+v} type="button" className="chip zchip" title={titles[k]+' · '+name} aria-label={'Retirer le filtre '+titles[k]+' · '+name} onClick={()=>onFilter(toggleOption(filter,k,v))}>
    {k==='status'&&<i className={'zdot '+v}/>}<span>{name}</span><X size={14}/></button>
  })
 })}</>
}
export function LocalChips(props:Props){
 if(!countOptions(props.filter))return null
 return <div className="row zlocal"><FilterChips {...props}/><button type="button" className="textlink" onClick={()=>props.onFilter(empty)}>Effacer les filtres</button></div>
}
