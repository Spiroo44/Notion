import {deleteAt} from './retention.mjs'
import {markRemoval} from './parts.mjs'
import {env,workspace} from './storage.mjs'
import {z} from 'zod'
import {examples} from './examples'
import {reorder} from '../client/project-order'
import {type Item,type Member, type Workspace,type Personal, stages,priorities,seats,maxFile,covers,sampleTypes,maxSubtasks} from '../client/model'

const names=['Camille Martin','Lucas Bernard','Léa Dubois','Hugo Morel']
class Fault extends Error {
 constructor(message:string,public code=400){super(message)}
}
const fail=(message:string,code=400):never=>{throw new Fault(message,code)}
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}
function reply(data:unknown,status=200){return Response.json(data,{status,headers})}
type Account = {id:string,email:string}
type Slot = {id:string,name:string,account:string|null,email:string|null,version:number}
const db=()=>env.DB!

const sql=(q:string,...args:unknown[])=>db().prepare(q).bind(...args)
const key=z.string().regex(/^[a-zA-Z0-9-]{1,60}$/)
const people=z.array(z.enum(seats)).max(4).transform(ids=>[...new Set(ids)])
const date=z.string().refine(s=>!s||(/^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s))
const record=z.object({
 id:z.union([key,z.literal('')]),version:z.number().int().min(0),kind:z.enum(['task','project']),title:z.string().trim().min(1).max(140),
 people,project:key.nullable(),status:z.enum(stages),priority:z.enum(priorities),notes:z.string().max(25000),start:date,due:date,
 category:z.string().trim().max(55).default(''),eventDate:date.default(''),
 star:z.boolean(),cover:z.number().int().min(0).max(covers.length-1)
})
const subtasks=z.array(z.object({
 id:z.string().uuid(),title:z.string().trim().min(1).max(140),done:z.boolean()
})).max(maxSubtasks).refine(rows=>new Set(rows.map(r=>r.id)).size===rows.length)
const privateItem=z.object({
 id:z.union([z.string().uuid(),z.literal('')]),version:z.number().int().min(0),kind:z.enum(['note','todo']),
 title:z.string().trim().min(1).max(140),body:z.string().max(25000),priority:z.enum(priorities),done:z.boolean(),due:date,
 links:z.array(key).max(40).transform(v=>[...new Set(v)])
})
// The server derives ownership from the signed-in account. A reused seat has a new scope.
async function personalScope(id:string){
 const key=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('zen-personal:'+id))
 return Array.from(new Uint8Array(key),b=>b.toString(16).padStart(2,'0')).join('')
}
const displayName = z.string().trim().min(1).max(50)
const personId = z.enum(seats)
const actions=z.discriminatedUnion('action',[
 z.object({action:z.literal('move-project'),scope:z.string(),id:key,version:z.number().int().positive(),
  visible:z.array(key).min(1),index:z.number().int().nonnegative(),lane:z.enum(stages).optional()}),
 z.object({action:z.literal('notion-import'),scope:z.string(),items:z.array(record.extend({
  id:z.string().regex(/^nt-[0-9a-f]{32}$/),version:z.literal(0)
 })).min(1).max(75)}),
 z.object({action:z.literal('personal-save'),scope:z.string(),entry:privateItem}),
 z.object({action:z.literal('personal-remove'),scope:z.string(),id:z.string().uuid(),version:z.number().int().positive()}),
 z.object({action:z.literal('personal-restore'),scope:z.string(),entries:z.array(privateItem).min(1).max(40)}),
 z.object({action:z.literal('save'),item:record.extend({subtasks:subtasks.optional()})}),
 z.object({action:z.literal('remove'),id:key,version:z.number().int().positive()}),
 z.object({action:z.literal('member'),id:personId,name:displayName,email:z.union([z.literal(''),z.string().trim().email().max(254)]),version:z.number().int().positive()}),
 z.object({action:z.literal('comment'),item:key,body:z.string().trim().min(1).max(4000),mentions:people}),
 z.object({action:z.literal('delete-comment'),id:key}),
 z.object({action:z.literal('delete-file'),id:key}),
 z.object({action:z.literal('clear-examples')})
])
function insert(r:Item){
 return sql('INSERT OR IGNORE INTO items(id,kind,title,category,eventDate,project,people,status,priority,start,due,notes,cover,star,sample,version,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
  r.id,r.kind,r.title,r.category,r.eventDate,r.project,JSON.stringify(r.people),r.status,r.priority,r.start,r.due,r.notes,r.cover,+r.star,+r.sample,1,r.created,r.updated)
}
export function seed(owner:string,email:string,name:string,demo:boolean){
 const s=seats.map((id,i)=>sql('INSERT INTO members(id,name,account,email) VALUES(?,?,?,?)',id,i?names[i]:name,i===0?owner:null,i===0?email:null))
 return [...s,...(demo?examples().map(insert):[])]
}
async function resolve(account:Account){
 const all=(await sql('SELECT * FROM members ORDER BY id').all()).results as Slot[]
 const mine=all.find(p=>p.account===account.id&&p.email===account.email)
 return {mine,all}
}
// New and imported projects start above the saved order, most recent first.
const orderedProjects=()=>sql(`SELECT i.id,i.status,i.version,p.position FROM items i
 LEFT JOIN project_positions p ON p.project=i.id WHERE i.kind='project'
 ORDER BY p.position IS NOT NULL,p.position,i.created DESC,i.id`)
async function snapshot(me:string,scope:string,saved?:string){
 const [users,records,files,messages,privateRows,order]=await db().batch([
  sql('SELECT * FROM members ORDER BY id'),
  sql('SELECT i.*,s.entries AS steps FROM items i LEFT JOIN task_subtasks s ON s.task=i.id ORDER BY i.created DESC,i.id'),
  sql('SELECT * FROM uploads ORDER BY created DESC'),
  sql('SELECT * FROM messages ORDER BY created ASC'),
  sql('SELECT id,kind,title,body,due,priority,done,links,version,created,updated,completedAt FROM personal WHERE owner=? ORDER BY updated DESC,id',scope),
  orderedProjects()
 ])
 const members:Member[]=(users.results as unknown as Slot[]).map(u=>({id:u.id,name:u.name,version:u.version,linked:!!u.account,
  email:me==='m1'||u.id===me?u.email:null}))
 const visible=new Set((records.results as {kind:string,id:string}[]).filter(r=>r.kind==='task').map(r=>r.id))
 const personal=(privateRows.results as Record<string,unknown>[]).map(({completedAt,...r})=>({...r,done:!!r.done,
  deleteAt:r.kind==='todo'&&r.done?deleteAt(completedAt):null,
  links:(JSON.parse(String(r.links)) as string[]).filter(id=>visible.has(id))})) as Personal[]
 const data:Workspace={me,members,scope,personal,projectOrder:order.results.map(r=>String(r.id)),
  items:(records.results as Record<string,unknown>[]).map(({completedAt,steps,...r})=>({...r,
   ...(steps?{subtasks:JSON.parse(String(steps))}:{}),
   deleteAt:r.kind==='task'&&r.status==='done'?deleteAt(completedAt):null,
   category:r.category||(r.sample&&/^ex-p[0-5]$/.test(String(r.id))?sampleTypes[Number(String(r.id).slice(-1))]:''),
   eventDate:r.eventDate||(r.sample&&r.kind==='project'?r.due:''),
   star:!!r.star,sample:!!r.sample,people:JSON.parse(String(r.people))})) as Item[],
  files:files.results as unknown as Workspace['files'],
  messages:(messages.results as Record<string,unknown>[]).map(m=>({...m,mentions:JSON.parse(String(m.mentions))})) as Workspace['messages']}
 return reply({...data,saved})
}
function changed(result:{meta:{changes:number|bigint}}){
 if(!result.meta.changes) fail('Cette fiche a été modifiée ou supprimée entre-temps. Rouvrez-la pour consulter la dernière version.',409)
}
async function checkItem(id:string,kind?:string){
 const r=await sql('SELECT kind FROM items WHERE id=?',id).first() as {kind:string}|undefined
 if(!r||(kind&&r.kind!==kind)) fail('La fiche associée est introuvable.',404)
}
async function perform(req:Request,account:Account){
 if(req.method!=='GET'&&req.headers.get('x-zen-client')!=='1') return fail('Requête refusée.',403)
 const {mine,all}=await resolve(account)
 const scope=await personalScope(account.id)
 const url=new URL(req.url)
 if(!mine)return fail('Connexion expirée.',401)
 if(req.method==='GET')return snapshot(mine.id,scope)
 if(Number(req.headers.get('content-length'))>200000) return fail('Formulaire trop volumineux.',413)
 const a=actions.parse(await req.json())
 const me=mine.id, admin=me==='m1'
 if('scope' in a&&a.scope!==scope)fail('Le compte connecté a changé. Rechargez la page.',409)
 let saved:string|undefined
 switch(a.action){
  case 'move-project': {
   const rows=(await orderedProjects().all()).results as {id:string,status:string,version:number,position:number|null}[]
   const projects=new Map(rows.map(p=>[p.id,p]))
   const item=projects.get(a.id)
   const ids=reorder(rows.map(p=>p.id),a)
   if(!ids||!item||item.version!==a.version||
      (a.lane&&a.visible.some(id=>id!==a.id&&projects.get(id)?.status!==a.lane))){
    return fail('Les projets ont changé. Vérifiez le nouvel ordre et réessayez.',409)
   }
   const writes:ReturnType<typeof sql>[]=[]
   if(a.lane&&a.lane!==item.status){
    writes.push(sql("UPDATE items SET status=?,updated=?,sample=0,version=version+1 WHERE id=? AND kind='project' AND version=?",
     a.lane,Date.now(),a.id,a.version))
   }
   if(ids.some((id,i)=>rows[i].id!==id)){
    ids.forEach((id,i)=>{
     if(projects.get(id)!.position!==i)writes.push(sql('INSERT INTO project_positions(project,position) VALUES(?,?) ON CONFLICT(project) DO UPDATE SET position=excluded.position',id,i))
    })
   }
   if(writes.length)await db().batch(writes)
   saved=item.id
   break
  }
  case 'notion-import': {
   if(!admin)return fail('Import réservé au responsable.',403)
   workspace().importing=true
   const known=new Map((await sql('SELECT id,kind FROM items').all()).results.map(r=>[String(r.id),String(r.kind)] as const))
   const stamp=Date.now(), added:string[]=[], skipped:string[]=[]
   const writes:ReturnType<typeof sql>[]=[]
   // Validate every link before applying the batch. The current snapshot is
   // isolated and conditionally committed by inWorkspace, including on retries.
   for(const r of a.items){
    if(known.has(r.id)){
     if(known.get(r.id)!==r.kind)return fail('Ce contenu existe déjà sous un autre type. Vérifiez vos tableaux.',409)
     skipped.push(r.id)
     continue
    }
    if(r.start&&r.due&&r.start>r.due)return fail('Dates incohérentes pour '+r.title+'.')
    if(r.kind==='project')r.project=null
    else{r.category='';r.eventDate='';r.star=false}
    if(r.project&&known.get(r.project)!=='project')return fail('Projet absent pour « '+r.title+' ». Vérifiez les liens.',409)
    known.set(r.id,r.kind)
    added.push(r.id)
    writes.push(insert({...r,sample:false,created:stamp,updated:stamp}))
    if(r.project)writes.push(sql('UPDATE items SET sample=0 WHERE id=? AND sample=1',r.project))
   }
   if(writes.length)await db().batch(writes)
   return reply({added,skipped})
  }
  case 'personal-save':
  case 'personal-restore': {
   const rows=a.action==='personal-save'?[a.entry]:a.entries
   const tasks=new Set((await sql("SELECT id FROM items WHERE kind='task'").all()).results.map(t=>String(t.id)))
   const stamp=Date.now()
   const writes=rows.map(r=>{
    const links=JSON.stringify(r.links.filter(id=>tasks.has(id)))
    const done=r.kind==='todo'&&r.done?1:0
    const id=r.id||crypto.randomUUID()
    saved=id
    if(a.action==='personal-save'&&r.id){
     return sql('UPDATE personal SET title=?,body=?,due=?,priority=?,done=?,links=?,updated=?,version=version+1 WHERE id=? AND owner=? AND version=? AND kind=?',
      r.title,r.body,r.due,r.priority,done,links,stamp,id,scope,r.version,r.kind)
    }
    return sql('INSERT OR IGNORE INTO personal(id,owner,kind,title,body,due,priority,done,links,version,created,updated) VALUES(?,?,?,?,?,?,?,?,?,1,?,?)',
     id,scope,r.kind,r.title,r.body,r.due,r.priority,done,links,stamp,stamp)
   })
   const results=await db().batch(writes)
   if(a.action==='personal-save')changed(results[0])
   break
  }
  case 'personal-remove': {
   changed(await sql('DELETE FROM personal WHERE id=? AND owner=? AND version=?',a.id,scope,a.version).run())
   break
  }
  case 'save': {
   const r=a.item
   if(r.kind!=='task'&&r.subtasks!==undefined)fail('Les sous-tâches doivent être rattachées à une tâche.')
   if(r.due&&r.start&&r.start>r.due) fail('La date limite doit suivre la date de début.')
   if(r.kind==='project') r.project=null
   else {r.star=false;r.category='';r.eventDate=''}
   if(r.project) await checkItem(r.project,'project')
   const time=Date.now()
   saved=r.id||crypto.randomUUID()
   if(!r.id){
    changed(await insert({...r,id:saved,version:1,sample:false,created:time,updated:time}).run())
   }else{
    changed(await sql('UPDATE items SET title=?,category=?,eventDate=?,project=?,people=?,status=?,priority=?,start=?,due=?,notes=?,cover=?,star=?,sample=0,version=version+1,updated=? WHERE id=? AND kind=? AND version=?',
     r.title,r.category,r.eventDate,r.project,JSON.stringify(r.people),r.status,r.priority,r.start,r.due,r.notes,r.cover,+r.star,time,r.id,r.kind,r.version).run())
   }
   // The version check above guards both writes. inWorkspace commits the snapshot
   // only on success. A client without a checklist field leaves existing rows alone.
   if(r.subtasks!==undefined){
    if(r.subtasks.length){
     await sql('INSERT INTO task_subtasks(task,entries) VALUES(?,?) ON CONFLICT(task) DO UPDATE SET entries=excluded.entries',
      saved,JSON.stringify(r.subtasks)).run()
    }else await sql('DELETE FROM task_subtasks WHERE task=?',saved).run()
   }
   if(r.project) await sql('UPDATE items SET sample=0 WHERE id=? AND sample=1',r.project).run()
   break
  }
  case 'remove': {
   const result=await db().batch([
    sql('UPDATE items SET project=NULL,version=version+1 WHERE project=? AND EXISTS(SELECT 1 FROM items WHERE id=? AND version=?)',a.id,a.id,a.version),
    sql('DELETE FROM items WHERE id=? AND version=?',a.id,a.version)
   ])
   changed(result[1]);break
  }
  case 'member': {
   if(!admin&&me!==a.id) fail('Seul le responsable peut modifier les autres profils.',403)
   const prev=all.find(p=>p.id===a.id)!
   const email=prev.account?prev.email:a.email.toLowerCase()||null
   if(email&&all.some(u=>u.id!==a.id&&u.email===email)) fail('Cette adresse correspond déjà à un profil.')
   changed(await sql('UPDATE members SET name=?,email=?,version=version+1 WHERE id=? AND version=?',a.name,email,a.id,a.version).run())
   break
  }
  case 'comment': {
   await checkItem(a.item)
   saved=crypto.randomUUID()
   await db().batch([sql('INSERT INTO messages(id,item,author,body,mentions,created) VALUES(?,?,?,?,?,?)',saved,a.item,me,a.body,JSON.stringify(a.mentions),Date.now()),
    sql('UPDATE items SET sample=0 WHERE id=?',a.item)])
   break
  }
  case 'delete-comment':{
   changed(await sql('DELETE FROM messages WHERE id=? AND (author=? OR ?=1)',a.id,me,+admin).run())
   break
  }
  case 'delete-file':{
   const removal=await sql('SELECT size FROM uploads WHERE id=?',a.id).first()
   changed(await sql('DELETE FROM uploads WHERE id=?',a.id).run())
   markRemoval(a.id,removal!.size);break
  }
  case 'clear-examples': {
   if(!admin) fail('Seul le responsable peut effacer les exemples.',403)
   await db().batch([
    sql('UPDATE items SET sample=0 WHERE id IN (SELECT project FROM items WHERE sample=0 AND project IS NOT NULL)'),
    sql("DELETE FROM items WHERE kind='task' AND sample=1"),
    sql("DELETE FROM items WHERE kind='project' AND sample=1")
   ])
   break
  }
 }
 return snapshot(me,scope,saved)
}
export async function handle(req:Request,account:Account){
 try{return await perform(req,account)}
 catch(e){
  if(e instanceof Fault) return reply({error:e.message},e.code)
  if(e instanceof z.ZodError || e instanceof SyntaxError) return reply({error:'Vérifiez les informations saisies.'},400)
  console.error('Erreur de traitement de la fiche')
  return reply({error:'Opération impossible pour le moment. Actualisez puis réessayez.'},500)
 }
}
