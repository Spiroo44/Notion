import {clean,shift,type Item,type Stage,type Personal} from './model'

// A value can match any checked option in its field. The different fields are combined.
export const filterKeys=['status','person','priority','deadline','project','category'] as const
export type FilterKey=(typeof filterKeys)[number]
export type Filter=Record<FilterKey,string[]>
export const empty:Filter={category:[],person:[],status:[],priority:[],project:[],deadline:[]}
export const toggleOption=(f:Filter,k:FilterKey,v:string):Filter=>({
 ...f,[k]:f[k].includes(v)?f[k].filter(x=>x!==v):[...f[k],v]
})
export const countOptions=(f:Filter)=>filterKeys.reduce((n,k)=>n+f[k].length,0)
export const single=(opts:string[])=>opts.length===1?opts[0]:''
export const startingStatus=(f:Filter):Stage=>
  (['planned','active','hold','done'] as Stage[]).find(k=>f.status.includes(k))||'planned'
export type FilterItem=Pick<Item,'kind'|'project'|'status'|'category'|'priority'|'due'|'people'>
export function privateTask(n:Personal,me:string):FilterItem{
 return {kind:'task',project:null,status:n.done?'done':'planned',category:'',priority:n.priority,due:n.due,people:[me]}
}
export function matcher(f:Filter,day:string,projects:Map<string,Item>){
 const people=new Set(f.person),ids=new Set(f.project)
 const types=new Set(f.category.map(clean))
 const end=f.deadline.includes('week')?shift(day,6):''
 return (t:FilterItem)=>{
  if(f.status.length&&!f.status.includes(t.status))return false
  if(f.priority.length&&!f.priority.includes(t.priority))return false
  if(people.size&&!(t.people.length?t.people.some(id=>people.has(id)):people.has('none')))return false
  if(ids.size&&!ids.has(t.kind==='task'?(t.project||'none'):'__project__'))return false
  if(types.size){
   const label=t.kind==='project'?t.category:projects.get(t.project||'')?.category
   if(!types.has(label?clean(label):'-'))return false
  }
  if(f.deadline.length&&!f.deadline.some(value=>{
   switch(value){
    case 'late':return !!t.due&&t.due<day&&t.status!=='done'
    case 'today':return t.due===day
    case 'week':return !!t.due&&t.due>=day&&t.due<=end
    case 'none':return !t.due
    default:return false
   }
  }))return false
  return true
 }
}

