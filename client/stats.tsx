'use client'
import React,{useState} from 'react'
import {Download,CalendarDays,Folder,ChartColumn,CheckCircle2,AlarmClock,RotateCcw,ChartNoAxesColumn,ChevronRight} from 'lucide-react'
import {type Item,asDate,niceDate,priorityName,stages,stageName,clean,isLate,ymd} from './model'
import {Avatar,Status,Team,SelectBox,useHub,Blank} from './ui'
import {PeriodButton,TypeBox,periodTitle,allTime,forMonth,basisNames,byName,itemDate,fits,type Basis,type Period} from './period'

export function projectMonths(items:Item[],p:Period,map:Map<string,Item>){
 const counts=new Map<string,number>()
 let missing=0
 for(const t of items){
  const first=itemDate(t,p.basis,map)
  if(!first){missing++;continue}
  const from=p.from&&p.from>first?p.from:first
  const last=p.basis==='during'?t.due||first:first
  const to=p.to&&p.to<last?p.to:last
  const d=asDate(from.slice(0,7)+'-01')
  for(let n=0;n<1200&&ymd(d).slice(0,7)<=to.slice(0,7);n++){
   const k=ymd(d).slice(0,7)
   counts.set(k,(counts.get(k)||0)+1)
   d.setMonth(d.getMonth()+1)
  }
 }
 const dates=[...counts.keys()].sort()
 if(dates.length){
  const a=asDate((p.from?p.from.slice(0,7):dates[0])+'-01'),b=p.to?p.to.slice(0,7):dates.at(-1)!
  for(let i=0;i<36&&ymd(a).slice(0,7)<=b;i++){
   const k=ymd(a).slice(0,7)
   if(!counts.has(k))counts.set(k,0)
   a.setMonth(a.getMonth()+1)
  }
 }
 return {rows:[...counts].sort(([a],[b])=>a.localeCompare(b)),missing}
}
export function csvText(items:Item[],names:Map<string,string>){
 function cell(s:string){
  const safe=/^[\s\u0000-\u001f]*[=+@-]/.test(s)?"'"+s:s
  return '"'+safe.replaceAll('"','""')+'"'
 }
 const rows=[['Projet','Type','Collaborateurs','Statut','Priorité','Début','Date limite','Prestation','Création','Exemple'],...items.map(t=>[t.title,t.category||'Sans type',t.people.length?byName(t.people,names):'Non attribué',stageName[t.status],priorityName[t.priority],t.start,t.due,t.eventDate,itemDate(t,'created',new Map()),t.sample?'Oui':'Non'])]
 return '\uFEFF'+rows.map(r=>r.map(cell).join(';')).join('\r\n')
}
function download(items:Item[],names:Map<string,string>,day:string){
 const url=URL.createObjectURL(new Blob([csvText(items,names)],{type:'text/csv;charset=utf-8'}))
 const a=document.createElement('a');a.href=url;a.download='Zen-Projets-'+day+'.csv'
 document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000)
}
export function Stats(){
 const {projects,data,day,open}=useHub()
 const [period,setPeriod]=useState<Period>(allTime)
 const [person,setPerson]=useState(''),[category,setCategory]=useState(''),[state,setState]=useState('')
 const [samples,showSamples]=useState<boolean|null>(null)
 const [sort,setSort]=useState('date')
 const names=new Map(data.members.map(m=>[m.id,m.name]))
 const map=new Map(projects.map(p=>[p.id,p]))
 const examples=projects.some(t=>t.sample)
 const include=samples??!projects.some(t=>!t.sample)
 const store=projects.filter(t=>include||!t.sample)
 const eligible=store.filter(t=>(!person||(person==='none'?!t.people.length:t.people.includes(person)))&&(!category||(category==='-'?!t.category:clean(t.category)===clean(category)))&&fits(t,period,map))
 const records=eligible.filter(t=>!state||(state==='late'?isLate(t,day):t.status===state))
 const completed=records.filter(t=>t.status==='done').length
 const ongoing=records.filter(t=>t.status==='active').length
 const late=records.filter(t=>isLate(t,day)).length
 const {rows,missing}=projectMonths(records,period,map)
 const max=Math.max(1,...rows.map(v=>v[1]))
 const byType=new Map<string,number>()
 for(const t of records){const key=t.category||'-';byType.set(key,(byType.get(key)||0)+1)}
 const groups=[...byType].sort((a,b)=>b[1]-a[1])
 const members=[...data.members.map(u=>({id:u.id,name:u.name,n:records.filter(t=>t.people.includes(u.id)).length})),{id:'none',name:'Non attribué',n:records.filter(t=>!t.people.length).length}].filter(m=>m.id!=='none'||m.n)
 const reset=()=>{setPeriod(allTime);setPerson('');setCategory('');setState('');showSamples(null)}
 const textBasis=basisNames[period.basis]
 const sorted=records.slice().sort((a,b)=>{
  const pair=(t:Item)=>sort==='title'?t.title:sort==='person'?byName(t.people,names):sort==='type'?t.category||'\uffff':itemDate(t,period.basis,map)||'\uffff'
  return pair(a).localeCompare(pair(b),'fr')
 })
 return <div className="statistics">
  <div className="row pagetitle between"><h1>Statistiques</h1><button className="btn primary" disabled={!records.length} onClick={()=>download(sorted,names,day)}><Download size={17}/>Exporter CSV</button></div>
  <div className="statfilters">
   <PeriodButton period={period} set={setPeriod} stats/>
   <SelectBox label="Date de référence" value={period.basis} onChange={v=>setPeriod({...period,basis:v as Basis})} options={Object.entries(basisNames)}/>
   <TypeBox projects={projects} value={category} onChange={setCategory}/>
   <SelectBox label="Collaborateur" value={person} onChange={setPerson} options={ [['','Toute l’équipe'],...data.members.map(u=>[u.id,u.name] as [string,string]),['none','Non attribué']]}/>
   <SelectBox label="Statut" value={state} onChange={setState} options={ [['','Tous les statuts'],...stages.map(k=>[k,stageName[k]] as [string,string]),['late','En retard']]}/>
   <button className="icon" title="Réinitialiser les filtres" aria-label="Réinitialiser les filtres" onClick={reset}><RotateCcw size={17}/></button>
  </div>
  <div className="statcaption row between"><span>{periodTitle(period)} · {textBasis}</span>{examples&&<label className="row"><input type="checkbox" checked={include} onChange={e=>showSamples(e.target.checked)}/>Inclure les exemples</label>}</div>
  <div className="metrics">
   {[{k:'',name:'Projets',v:records.length,Icon:Folder},{k:'active',name:'En cours',v:ongoing,Icon:ChartColumn},{k:'done',name:'Terminés',v:completed,Icon:CheckCircle2},{k:'late',name:'En retard',v:late,Icon:AlarmClock}].map(({k,name,v,Icon})=><div key={k} className={'metric m-'+k}><span className="row"><Icon size={18}/>{name}</span><strong>{v}</strong></div>)}
  </div>
  {!records.length?<Blank icon={<ChartNoAxesColumn size={28}/>} title="Aucun projet pour cette sélection" copy={period.mode!=='all'?'Vérifiez les dates de référence des fiches ou ajustez la période.':'Modifiez les filtres ou créez un projet.'} onClick={reset} button="Réinitialiser"/>:<>
   <div className="statpanel months">
    <div className="row between"><h3>Projets par mois</h3><span className="muted small">{missing>0?missing+' sans date de référence':textBasis}</span></div>
    {!rows.length?<p className="small muted">Renseignez la date choisie sur les fiches ou changez de référence.</p>:
    <div className="monthbars">{rows.map(([key,n])=>{
     const title=asDate(key+'-01').toLocaleDateString('fr-FR',{month:'short',year:'numeric'})
     return <button key={key} aria-label={title+' · '+n+' projet'+(n>1?'s':'')} className="monthbar" onClick={()=>setPeriod(forMonth(key+'-01',period.basis))}><span className="barzone"><b>{n}</b><i style={{height:Math.max(n?5:1,n/max*93)}}/></span><span>{title}</span></button>
    })}</div>}
    {period.basis==='during'&&<p className="muted small">Un projet apparaît dans chaque mois qu’il couvre et une seule fois dans le total.</p>}
   </div>
   <div className="statpair">
    <section className="statpanel"><h3>Par type de projet</h3>
     {groups.map(([label,count],index)=><button key={label} className="statline typebar" title="Filtrer par type" onClick={()=>setCategory(category===label?'':label)}><span className="truncate">{label==='-'?'Sans type':label}</span><span className="track"><i style={{width:count/records.length*100+'%',background:['#3e6ee9','#23ac80','#9360d9','#f1a441','#4bacce','#de7896'][index%6]}}/></span><b>{count}</b><span>{Math.round(count/records.length*100)} %</span></button>)}
    </section>
    <section className="statpanel"><h3>Par collaborateur</h3>
     {members.map(m=><button key={m.id} className="statline" title="Filtrer par collaborateur" onClick={()=>setPerson(m.id===person?'':m.id)}><span className="row truncate"><Avatar id={m.id} size={25}/><span className="truncate">{m.name}</span></span><span className="track"><i style={{width:m.n/records.length*100+'%'}}/></span><b>{m.n}</b></button>)}
     <p className="small muted">Un projet partagé compte pour chaque personne concernée et une seule fois dans le total.</p>
    </section>
   </div>
   <div className="row between stathead"><h3>Projets retenus ({records.length})</h3>
    <SelectBox label="Trier les statistiques" value={sort} onChange={setSort} options={ [['date','Date de référence'],['title','Nom du projet'],['person','Collaborateur'],['type','Type de projet']]}/></div>
   <div className="statresults">{sorted.map(p=><button key={p.id} onClick={()=>open(p)}>
    <img alt="" src={'/art/'+p.cover+'.svg'}/><span><b>{p.title}</b><small>{p.category||'Sans type'}</small></span><Status value={p.status}/><Team ids={p.people} size={26}/>
    <span className="row small"><CalendarDays size={15}/>{itemDate(p,period.basis,map)?niceDate(itemDate(p,period.basis,map),true):'Sans date'}</span><ChevronRight size={16}/></button>)}</div>
  </>}
 </div>
}
