export const stages = ['planned','active','hold','done'] as const
export const priorities = ['high','normal','low'] as const
export const seats = ['m1','m2','m3','m4'] as const
export const stageName = {planned:'À faire',active:'En cours',hold:'En attente',done:'Terminé'}
export const priorityName = {high:'Haute',normal:'Moyenne',low:'Basse'}
export const covers = [
  {title:'Les Alpes',color:'#3974dd'}, {title:'Concert',color:'#9657d0'}, {title:'Forêt',color:'#20996d'},
  {title:'Voile',color:'#23adde'}, {title:'La ville',color:'#e8894c'}, {title:'Cosmos',color:'#6772dd'},
  {title:'Collines',color:'#d89f2c'}, {title:'Brume',color:'#d5688d'}, {title:'Océan',color:'#228c98'}
]
export type Stage = typeof stages[number]
export type Priority = typeof priorities[number]
export type Kind = 'project'|'task'
export type Member = {id:string,name:string,email:string|null,linked:boolean,version:number}
export type Subtask = {id:string,title:string,done:boolean}
export const maxSubtasks = 100
export type Item = {
 deleteAt?:number|null
 subtasks?:Subtask[]
 id:string,kind:Kind,title:string,category:string,eventDate:string,project:string|null,people:string[],status:Stage,priority:Priority,start:string,due:string,
 notes:string,cover:number,star:boolean,sample:boolean,version:number,created:number,updated:number
}
export type Entry = {id:string,item:string,author:string,body:string,mentions:string[],created:number}
export type Upload = {id:string,item:string|null,name:string,size:number,author:string,created:number}
export type Personal = {
 deleteAt?:number|null
 id:string,kind:'note'|'todo',title:string,body:string,links:string[],due:string,priority:Priority,
 done:boolean,version:number,created:number,updated:number
}
export type Workspace = {me:string,scope:string,personal:Personal[],members:Member[],items:Item[],files:Upload[],messages:Entry[],projectOrder:string[]}
export type Seats = {available:Member[],email:string}

export function asDate(value:string){return new Date(value+'T12:00:00')}
export function ymd(date:Date){
 return [date.getFullYear().toString().padStart(4,'0'),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-')
}
export function today(){
 return new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris',day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date())
}
export function shift(value:string,n:number){const d=asDate(value);d.setDate(d.getDate()+n);return ymd(d)}
export function niceDate(d:string,year=false){
 if(!d) return 'Sans échéance'
 return asDate(d).toLocaleDateString('fr-FR',{day:'numeric',month:'short',year:year?'numeric':undefined})
}
export function emptyItem(kind:Kind):Item{
 return {kind,id:'',title:'',category:'',eventDate:'',people:[],status:'planned',priority:'normal',start:'',due:'',notes:'',cover:0,project:null,
 star:false,version:0,sample:false,created:0,updated:0}
}
export const maxFile = 25*1024*1024
export const fileSize = (n:number)=>n<1024 ? n+' o' : n<1048576 ? Math.ceil(n/1024)+' Ko' : (n/1048576).toLocaleString('fr-FR',{maximumFractionDigits:1})+' Mo'
export const clean = (s:string)=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim()
export const initial = (name:string)=>name.trim().split(/[\s-]+/).slice(0,2).map(s=>s[0]).join('').toLocaleUpperCase('fr')
export const percent = (tasks:Item[])=>tasks.length ? Math.round(tasks.filter(t=>t.status==='done').length*100/tasks.length) : 0
export const isLate = (item:Item,day:string)=>Boolean(item.due && item.due<day && item.status!=='done')


export const defaultTypes=['Séminaire','Soirée','Team building','Rallye','Festival','Atelier','Convention','Interne']
export const sampleTypes=['Séminaire','Festival','Rallye','Team building','Rallye','Soirée']
export function typeList(rows:Item[]){
 const names=new Map<string,string>()
 for(const label of [...defaultTypes,...rows.map(p=>p.category).filter(Boolean)]){
  if(!names.has(clean(label)))names.set(clean(label),label)
 }
 return [...names.values()].sort((a,b)=>a.localeCompare(b,'fr'))
}
