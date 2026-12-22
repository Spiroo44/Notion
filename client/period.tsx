'use client'
import React,{useState} from 'react'
import {Check,ChevronLeft,ChevronRight,CalendarRange} from 'lucide-react'
import {Dialog,DHeader,useHub,SelectBox} from './ui'
import {type Item,asDate,shift,ymd,niceDate,typeList} from './model'

export type Basis='due'|'start'|'eventDate'|'created'|'during'
export type Period={mode:'all'|'month'|'range'|'year',from:string,to:string,basis:Basis}
export const allTime:Period={mode:'all',from:'',to:'',basis:'due'}
export const basisNames:Record<Basis,string>={due:'Date limite',start:'Date de début',eventDate:'Date de prestation',created:'Création de la fiche',during:'En activité sur la période'}
const paris=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris',day:'2-digit',month:'2-digit',year:'numeric'})
export const eventOf=(i:Item,projects:Map<string,Item>)=>i.project?projects.get(i.project):i.kind==='project'?i:undefined
export const categoryOf=(i:Item,projects:Map<string,Item>)=>eventOf(i,projects)?.category||''
export function itemDate(i:Item,basis:Basis,projects:Map<string,Item>){
 if(basis==='eventDate')return eventOf(i,projects)?.eventDate||''
 if(basis==='created')return paris.format(new Date(i.created))
 if(basis==='during')return i.start||i.due||i.eventDate
 return i[basis]
}
export function fits(i:Item,period:Period,projects:Map<string,Item>){
 if(period.mode==='all')return true
 const d=itemDate(i,period.basis,projects)
 const end=period.basis==='during'?i.due||d:d
 return !!d&&end>=period.from&&d<=period.to
}
export function forMonth(day:string,basis:Basis='due',change=0):Period{
 const d=asDate(day.slice(0,7)+'-01')
 d.setMonth(d.getMonth()+change)
 const from=ymd(d);d.setMonth(d.getMonth()+1)
 return {mode:'month',basis,from,to:shift(ymd(d),-1)}
}
const forYear=(s:string,basis:Basis):Period=>({mode:'year',basis,from:s.slice(0,4)+'-01-01',to:s.slice(0,4)+'-12-31'})
export const periodTitle=(p:Period)=>p.mode==='all'?'Toutes les dates':p.mode==='year'?p.from.slice(0,4):p.mode==='month'?asDate(p.from).toLocaleDateString('fr-FR',{month:'long',year:'numeric'}):niceDate(p.from,true)+' – '+niceDate(p.to,true)
export function PeriodButton({period,set,stats=false}:{period:Period,set:(p:Period)=>void,stats?:boolean}){
 const {day}=useHub()
 const [draft,update]=useState<Period|null>(null)
 const active=period.mode!=='all'
 const ref=draft?.from||day, base=draft?.basis||period.basis
 const minYear=Math.min(Number(day.slice(0,4))-8,Number(ref.slice(0,4))||2026)
 const years=Array.from({length:Math.min(200,Math.max(20,Number(ref.slice(0,4))-minYear+12))},(_,j)=>String(minYear+j))
 const invalid=draft?.mode!=='all'&&(!draft?.from||!draft.to||draft.from>draft.to)
 function jump(step:number){
  if(!draft)return
  if(draft.mode==='month')update(forMonth(ref,base,step))
  else update(forYear(String(Number(ref.slice(0,4))+step),base))
 }
 return <>
 <button className={'btn filterbtn periodbtn '+(active?'marked':'')} onClick={()=>update(period)} title={active?periodTitle(period):'Filtrer par mois ou période'} aria-label="Période"><CalendarRange size={17}/><span>{stats?periodTitle(period):'Période'}</span></button>
 {draft&&<Dialog label="Choisir la période" close={()=>update(null)} cls="perioddialog">
  <DHeader title="Choisir la période" close={()=>update(null)}/>
  <div className="formbody">
   <div className="row taskquick">
    <button className={draft.mode==='all'?'chosen':''} onClick={()=>update({...allTime,basis:base})}>Toutes les dates</button>
    <button className={draft.mode==='month'?'chosen':''} onClick={()=>update(forMonth(ref,base))}>Mois</button>
    <button className={draft.mode==='year'?'chosen':''} onClick={()=>update(forYear(ref,base))}>Année</button>
    <button className={draft.mode==='range'?'chosen':''} onClick={()=>update({...(!draft.from?forMonth(day,base):draft),mode:'range'})}>Sur mesure</button>
   </div>
   {(draft.mode==='month'||draft.mode==='year')&&<div className="row">
    <button className="icon" aria-label="Période précédente" onClick={()=>jump(-1)}><ChevronLeft size={17}/></button>
    {draft.mode==='month'&&<SelectBox label="Mois" value={ref.slice(5,7)} options={Array.from({length:12},(_,k)=>[String(k+1).padStart(2,'0'),new Date(2026,k,1).toLocaleDateString('fr-FR',{month:'long'})])} onChange={m=>update(forMonth(ref.slice(0,4)+'-'+m+'-01',base))}/>}
    <SelectBox label="Année" value={ref.slice(0,4)} options={years.map(y=>[y,y])} onChange={y=>update(draft.mode==='month'?forMonth(y+ref.slice(4),base):forYear(y,base))}/>
    <button className="icon" aria-label="Période suivante" onClick={()=>jump(1)}><ChevronRight size={17}/></button>
   </div>}
   {draft.mode==='range'&&<div className="grid2"><label className="field">Du<input type="date" min="1900-01-01" max="2200-12-31" value={draft.from} onChange={e=>update({...draft,from:e.target.value})}/></label>
    <label className="field">Au inclus<input type="date" min={draft.from} max="2200-12-31" value={draft.to} onChange={e=>update({...draft,to:e.target.value})}/></label></div>}
   {invalid&&<p className="red">Choisissez une date de fin égale ou postérieure à la date de début.</p>}
   {(draft.mode!=='all'||stats)&&<label className="field">Date de référence<SelectBox label="Date de référence" value={base} options={Object.entries(basisNames)} onChange={v=>update({...draft,basis:v as Basis})}/></label>}
   {draft.mode!=='all'&&<p className="small">{base==='during'?'Inclut toute fiche dont les dates de début et de fin recouvrent au moins une journée de la période. Une date seule compte pour une journée.':base==='eventDate'?'Les tâches reprennent la date de prestation de leur projet. Les fiches sans cette date sont exclues.':'Les deux bornes sont incluses. Les fiches sans cette date sont exclues.'}</p>}
   <div className="row shortcuts"><button className="textlink" onClick={()=>update(forMonth(day,base,-1))}>Mois dernier</button><button className="textlink" onClick={()=>update(forMonth(day,base))}>Ce mois</button><button className="textlink" onClick={()=>update(forMonth(day,base,1))}>Mois prochain</button><button className="textlink" onClick={()=>update(forYear(day,base))}>Cette année</button></div>
  </div>
  <div className="modalfoot row"><button className="btn quiet" onClick={()=>{set(allTime);update(null)}}>Réinitialiser</button>
  <button className="btn primary" disabled={invalid} onClick={()=>{set(draft);update(null)}}><Check size={17}/>Appliquer</button></div>
 </Dialog>}
 </>
}
export function TypeBox({value,onChange,projects}:{value:string,onChange:(s:string)=>void,projects:Item[]}){
 return <SelectBox label="Type de projet" value={value} onChange={onChange} options={ [['','Tous les types'],...typeList(projects).map(c=>[c,c] as [string,string]),['-','Sans type']]}/>
}
export function byName(people:string[],names:Map<string,string>){
 return people.map(k=>names.get(k)||'').sort((a,b)=>a.localeCompare(b,'fr')).join(', ')||'\uffff'
}
