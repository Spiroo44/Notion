import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {getStore} from '@netlify/blobs'
import {BlobsServer} from '@netlify/blobs/server'
import {main} from '../backend/handler.mjs'
import {gunzipSync} from 'node:zlib'
import {randomBytes,randomUUID} from 'node:crypto'
import {mkdtempSync,writeFileSync,mkdirSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const secret=()=>randomBytes(24).toString('hex')
const user=n=>'profil'+n+'@example.org'
const key=secret()
const password=secret()
process.env.SETUP_KEY=key
const origin='https://test-zen.netlify.app'

function folder(t){
 const dir=mkdtempSync(join(tmpdir(),'zen-verif-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 return dir
}
async function launch(t,dir) {
 const token=secret()
 const server=new BlobsServer({directory:dir,logger:()=>{},token})
 const {port}=await server.start()
 let closed=false
 async function close(){if(!closed){closed=true;await server.stop()}}
 t.after(close)
 const store=getStore({siteID:'zen',apiURL:'http://127.0.0.1:'+port,token,name:'zen-equipe-v1',region:'eu-central-1',consistency:'strong'})
 const context={ip:'127.0.0.1',site:{url:origin},deploy:{context:'production',published:true}}
 async function request(path,cookie,body,expected=200,from=origin){
  const headers={'x-zen-client':'1','Origin':from}
  if(cookie)headers.Cookie=cookie
  const isFile=Buffer.isBuffer(body)
  if(body)headers['Content-Type']=isFile?'application/octet-stream':'application/json'
  const response=await main(new Request(origin+path,{method:body?'POST':'GET',headers,body:body?(isFile?body:JSON.stringify(body)):undefined}),context,()=>store)
  const data=response.headers.get('x-zen-pack')==='gzip'?JSON.parse(gunzipSync(await response.arrayBuffer())):response.headers.get('content-type')?.includes('application/json')?await response.json():Buffer.from(await response.arrayBuffer())
  assert.equal(response.status,expected,path+' — '+(data?.error||'statut inattendu'))
  const raw=response.headers.get('set-cookie')||''
  if(raw){assert.match(raw,/HttpOnly/);assert.match(raw,/SameSite=Lax/);assert.match(raw,/; Secure/);assert.match(raw,/^__Host-/)}
  assert.match(response.headers.get('Cache-Control'),/no-store/)
  return {data,cookie:raw.split(';')[0]}
 }
 return {request,close,store,context,
  auth:(body,cookie,status)=>request('/api/auth',cookie,body,status),
  hub:async(cookie,body,status)=>(await request('/api/espace',cookie,body,status)).data}
}
function unpack(data){
 const bytes=gunzipSync(data)
 const end=4+bytes.readUInt32BE()
 return {index:JSON.parse(bytes.subarray(4,end).toString()),sqlite:bytes.subarray(end)}
}

const owner={op:'setup',name:'Profil 1',key,email:user(1),password,demo:false}
test('Quatre comptes, tâches, projets, pièces jointes, droits et persistance',async t=>{
 const dir=folder(t)
 const {auth,hub,request,close}=await launch(t,dir)
 assert.equal((await request('/api/session')).data.state,'setup')
 await hub(null,null,401)
 await request('/api/backup',null,null,401)
 await request('/api/auth',null,owner,403,'https://other.invalid')
 await auth({...owner,key:secret()},null,403)
 await auth({...owner,password:'court'},null,400)
 const admin=(await auth(owner)).cookie
 assert.ok(admin)
 assert.equal((await request('/api/session',admin)).data.state,'app')
 assert.equal((await request('/api/session')).data.state,'login')
 await auth(owner,null,409)
 let state=await hub(admin)
 assert.equal(state.members.length,4)
 assert.equal(state.items.length,0)
 const cookies=[null,admin]
 for(const n of [2,3,4]){
  const seat='m'+n,email=user(n)
  state=await hub(admin,{action:'member',id:seat,name:'Profil '+n,email,version:1})
  const member=state.members.find(m=>m.id===seat)
  const invite={op:'invite',seat,version:member.version}
  const link=await auth(invite,admin)
  const token=link.data.activation
  assert.ok(token)
  const activation={op:'activate',token,email,password}
  await auth({...activation,email:'autre@example.org'},null,403)
  cookies[n]=(await auth(activation)).cookie
  await auth(activation,null,403)
  const other=await hub(cookies[n])
  assert.equal(other.me,seat)
  assert.equal(other.members[0].email,null)
  await auth(invite,cookies[n],403)
 }
 const [,a,b,c,d]=cookies
 await request('/api/backup',b,null,403)
 await hub(c,{action:'member',id:'m4',name:'Test',email:'',version:3},403)
 const project={id:'',version:0,kind:'project',title:'Atelier à Nantes',people:['m1','m2'],project:null,status:'active',priority:'high',start:'2026-12-10',due:'2026-12-30',notes:'Lieu à confirmer',star:true,cover:0,category:'Séminaire',eventDate:'2027-01-03'}
 const pid=(await hub(a,{action:'save',item:project})).saved
 const item=(await hub(b)).items.find(x=>x.id===pid)
 assert.equal(item.eventDate,'2027-01-03')
 assert.equal(item.category,'Séminaire')
 assert.deepEqual(item.people,['m1','m2'])
 await hub(b,{action:'save',item:{...item,notes:'Salle réservée'}})
 await hub(a,{action:'save',item},409)
 const task={...project,kind:'task',title:'Bon de commande',people:['m4'],project:pid}
 await hub(b,{action:'save',item:task})
 await hub(c,{action:'save',item:{...task,title:'Remplir la feuille de temps',people:['m2','m3'],project:null}})
 state=await hub(d)
 assert.equal(state.items.filter(x=>x.project===pid).length,1)
 assert.equal(state.items.filter(x=>x.kind==='task'&&!x.project).length,1)
 await hub(d,{action:'comment',item:pid,body:'Accord reçu',mentions:['m2']})
 const content=Buffer.from('texte privé\nÉvénement')
 const fid=(await request('/api/begin',c,{item:pid,name:'plan.txt',size:content.length})).data.id
 await request('/api/part?id='+fid+'&part=0',c,content)
 await request('/api/finish',c,{id:fid})
 await request('/api/espace?file='+fid,null,null,401)
 assert.deepEqual((await request('/api/espace?file='+fid,b)).data,content)
 await auth({op:'invite',seat:'m4',version:3},a)
 const dump=await request('/api/backup',a)
 const dest=join(dir,'copie')
 mkdirSync(dest)
 const sqlite=join(dest,'zen.sqlite')
 assert.equal(unpack(dump.data).index.files[0].id,fid)
 writeFileSync(sqlite,unpack(dump.data).sqlite)
 const db=new DatabaseSync(sqlite,{readOnly:true})
 const count=name=>db.prepare('SELECT count(*) AS n FROM '+name).get().n
 assert.equal(count('sessions'),0)
 assert.equal(count('invitations'),0)
 assert.equal(count('objects'),0)
 assert.equal(count('passwords'),4)
 assert.equal(count('items'),3)
 assert.equal(count('messages'),1)
 db.close()
 await auth({op:'logout'},b)
 await hub(b,null,401)
 const signed=(await auth({op:'login',email:user(2),password})).cookie
 await auth({op:'disable',seat:'m2',version:3},a)
 await hub(signed,null,401)
 await auth({op:'login',email:user(2),password},null,401)
 const newPass=secret()
 const changed=(await auth({op:'change',before:password,password:newPass},c)).cookie
 await hub(c,null,401)
 await hub(changed)
 await auth({op:'login',email:user(3),password},null,401)
 await close()
 const restart=await launch(t,dir)
 const again=(await restart.auth({op:'login',email:user(3),password:newPass})).cookie
 assert.equal((await restart.hub(again)).items.length,3)
 await restart.close()
})
test('Configuration hébergée simulée, sélection des exemples et lien remplacé',async t=>{
 const {auth,hub,request,close}=await launch(t,folder(t),true)
 const a=(await auth({...owner,demo:true})).cookie
 assert.equal((await hub(a)).items.filter(x=>x.kind==='project'&&x.sample).length,6)
 await request('/api/auth',a,{op:'logout'},403,'http://127.0.0.1')
 await hub(a,{action:'member',id:'m2',name:'Test',email:user(2),version:1})
 const issue=async()=> (await auth({op:'invite',seat:'m2',version:2},a)).data.activation
 const old=await issue()
 const token=await issue()
 await auth({op:'activate',email:user(2),password,token:old},null,403)
 const b=(await auth({op:'activate',email:user(2),password,token})).cookie
 await hub(b,{action:'clear-examples'},403)
 const state=await hub(a,{action:'clear-examples'})
 assert.equal(state.items.length,0)
 await close()
})

test('Espaces privés séparés, liens, réattribution et sauvegardes',async t=>{
 const {request,auth,hub,close}=await launch(t,folder(t))
 const a=(await auth(owner)).cookie
 const state=await hub(a)
 assert.ok(state.scope)
 const task={id:'',version:0,kind:'task',title:'Vérifier la salle',people:['m1','m2'],project:null,status:'active',priority:'high',start:'',due:'2027-01-03',notes:'',star:false,cover:0}
 const one=(await hub(a,{action:'save',item:task})).saved
 const two=(await hub(a,{action:'save',item:{...task,title:'Valider les horaires',people:['m3']}})).saved
 const create=async(n)=>{
  const seat='m'+n,email=user(n)
  await hub(a,{action:'member',id:seat,name:'Profil '+n,email,version:1})
  const token=(await auth({op:'invite',seat,version:2},a)).data.activation
  return (await auth({op:'activate',token,email,password})).cookie
 }
 const b=await create(2),c=await create(3),d=await create(4)
 const scope=(await hub(b)).scope
 const entry={id:'',version:0,title:'Rappel confidentiel',body:'Contenu personnel unique de Louise',due:'2027-01-02',priority:'normal',done:false,kind:'note',links:[one,two,one]}
 await hub(b,{action:'personal-save',entry,scope:state.scope},409)
 const created=await hub(b,{action:'personal-save',entry,scope})
 const note=created.personal[0]
 assert.deepEqual(note.links,[one,two])
 assert.equal(note.body,entry.body)
 assert.equal(created.items.length,2)
 const todo=(await hub(b,{action:'personal-save',entry:{...entry,kind:'todo',links:[one]},scope})).personal.find(v=>v.kind==='todo')
 await hub(b,{action:'personal-save',entry:{...todo,done:true},scope})
 await hub(b,{action:'personal-save',entry:todo,scope},409)
 assert.equal((await hub(b)).items.find(v=>v.id===one).status,'active')
 for(const member of [a,c,d]){
  const own=await hub(member)
  assert.deepEqual(own.personal,[])
  assert.equal(JSON.stringify(own).includes(entry.body),false)
  await hub(member,{action:'personal-save',entry:{...note,title:'Changement'},scope:own.scope},409)
  await hub(member,{action:'personal-remove',id:note.id,version:1,scope:own.scope},409)
 }
 await hub(a,{action:'save',item:{...task,id:one,version:1,status:'done',people:['m4']}})
 const updated=await hub(b)
 assert.equal(updated.items.find(v=>v.id===one).status,'done')
 assert.equal(updated.personal.length,2)
 await hub(a,{action:'remove',id:one,version:2})
 assert.deepEqual((await hub(b)).personal.find(v=>v.id===note.id).links,[two])
 const reset=(await auth({op:'invite',seat:'m2',version:3},a)).data.activation
 const relog=(await auth({op:'activate',token:reset,email:user(2),password:secret()})).cookie
 assert.equal((await hub(relog)).personal.length,2)
 const dump=await request('/api/backup',a)
 assert.equal(unpack(dump.data).sqlite.includes(Buffer.from(entry.body)),false)
 const removed=await hub(relog,{action:'personal-remove',id:note.id,version:1,scope})
 assert.equal(removed.personal.length,1)
 await hub(relog,{action:'personal-restore',entries:[note,todo],scope})
 const restored=await hub(relog,{action:'personal-restore',entries:[note,todo],scope})
 assert.equal(restored.personal.length,2)
 assert.equal(restored.personal.find(v=>v.id===todo.id).done,true)
 assert.equal(restored.personal.find(v=>v.id===note.id).body,entry.body)
 await auth({op:'disable',seat:'m2',version:4},a)
 await hub(relog,null,401)
 const replacement='remplacement@example.org'
 await hub(a,{action:'member',id:'m2',name:'Remplacement',email:replacement,version:5})
 const token=(await auth({op:'invite',seat:'m2',version:6},a)).data.activation
 const next=(await auth({op:'activate',token,email:replacement,password})).cookie
 assert.deepEqual((await hub(next)).personal,[])
 assert.notEqual((await hub(next)).scope,scope)
 await close()
})
test('Fichier de 25 Mo, envoi interrompu, fragments privés et suppression',async t=>{
 const {auth,hub,request}=await launch(t,folder(t))
 const a=(await auth(owner)).cookie
 await hub(a,{action:'member',id:'m2',name:'Test',email:user(2),version:1})
 const token=(await auth({op:'invite',seat:'m2',version:2},a)).data.activation
 const b=(await auth({op:'activate',token,email:user(2),password})).cookie
 const size=25*1024*1024
 await request('/api/begin',a,{size:size+1,name:'faux.txt'},413)
 const {id,block}=(await request('/api/begin',a,{size,name:'Équipe.pdf',item:null})).data
 const data=randomBytes(size)
 const send=(i,who,n)=>request('/api/part?id='+id+'&part='+i,who,data.subarray(i*block,(i+1)*block),n)
 await send(0,b,404)
 await send(0,a)
 await send(0,a)
 await request('/api/finish',a,{id},409)
 assert.equal((await hub(b)).files.length,0)
 for(let i=1;i<Math.ceil(size/block);i++)await send(i,a)
 await request('/api/finish',b,{id},404)
 const report=await request('/api/finish',a,{id})
 assert.equal(report.data.files[0].size,size)
 const read=[]
 for(let i=0;i<Math.ceil(size/block);i++)read.push((await request('/api/espace?file='+id+'&part='+i,b)).data)
 assert.deepEqual(Buffer.concat(read),data)
 await hub(a,{action:'delete-file',id})
 await request('/api/espace?file='+id+'&part=0',b,null,404)
})
test('Production uniquement, double écriture, clé de dépannage et reconnexion',async t=>{
 const {auth,hub,store,context}=await launch(t,folder(t))
 for(const deploy of [{context:'deploy-preview',published:false},{context:'production',published:false}]){
  const r=await main(new Request(origin+'/api/session'),{...context,deploy},()=>{throw Error('preview')})
  assert.equal(r.status,403)
 }
 const a=(await auth(owner)).cookie
 const task={id:'',version:0,kind:'task',title:'Vérifier la salle',people:['m1'],project:null,status:'active',priority:'high',start:'',due:'',notes:'',star:false,cover:0}
 const set=store.set.bind(store)
 let lose=true
 store.set=async(...args)=>{
  if(lose&&args[0]==='workspace.sqlite.gz'){lose=false;return {modified:false}}
  return set(...args)
 }
 const s=await hub(a,{action:'save',item:task})
 assert.equal(lose,false)
 assert.equal(s.items.length,1)
 await hub(a,{action:'save',item:s.items[0]})
 await hub(a,{action:'save',item:s.items[0]},409)
 const payload={op:'recover',email:user(1),key:secret(),password:secret()}
 await auth(payload,null,403)
 process.env.ZEN_RECOVERY_KEY=payload.key
 const admin=(await auth(payload)).cookie
 await auth(payload,null,403)
 await hub(a,null,401)
 assert.equal((await hub(admin)).items.length,1)
 delete process.env.ZEN_RECOVERY_KEY
})

test('Limitation des tentatives et installation sans clé',async t=>{
 const {request,auth}=await launch(t,folder(t))
 delete process.env.SETUP_KEY
 assert.equal((await request('/api/session')).data.state,'missing')
 await auth(owner,null,403)
 process.env.SETUP_KEY=key
 const tick=Date.now
 const now=tick()
 try{
  Date.now=()=>now
  for(let i=0;i<10;i++)await auth({...owner,email:user(2),key:secret()},null,403)
  await auth({...owner,email:user(2)},null,429)
  Date.now=()=>now+301000
  await auth({...owner,email:user(2)})
 }finally{Date.now=tick}
})

test('Restauration du ZIP dans un projet vide, conservation des fichiers, refus du remplacement',async t=>{
 const {restore}=await import('../restore.mjs')
 const {zipSync}=await import('fflate')
 const source=await launch(t,folder(t))
 const a=(await source.auth({...owner,demo:true})).cookie
 const content=Buffer.from('Pièce vérifiée')
 const {id}=(await source.request('/api/begin',a,{size:content.length,name:'Fiche.txt'})).data
 await source.request('/api/part?id='+id+'&part=0',a,content)
 await source.request('/api/finish',a,{id})
 const {index,sqlite}=unpack((await source.request('/api/backup',a)).data)
 const zip=zipSync({'equipe.sqlite':sqlite,'index.json':Buffer.from(JSON.stringify(index)),['pieces/'+id]:content},{level:0})
 const destination=await launch(t,folder(t))
 assert.equal(await restore(destination.store,zip),1)
 await assert.rejects(restore(destination.store,zip),/existant/)
 await destination.hub(a,null,401)
 const b=(await destination.auth({op:'login',email:user(1),password})).cookie
 assert.equal((await destination.hub(b)).items.filter(i=>i.kind==='project').length,6)
 assert.deepEqual((await destination.request('/api/espace?file='+id,b)).data,content)
})

test('Invitations à usage unique et connexion autonome, session longue facultative',async t=>{
 const {hub,auth,request}=await launch(t,folder(t))
 const a=(await auth(owner)).cookie
 await hub(a,{action:'member',id:'m2',name:'Profil 2',email:user(2),version:1})
 const token=(await auth({op:'invite',seat:'m2',version:2},a)).data.activation
 const check={op:'check-invite',token}
 assert.equal((await auth(check)).data.state,'activate')
 const b=(await auth({op:'activate',token,email:user(2),password})).cookie
 assert.equal((await auth(check,b)).data.state,'app')
 assert.equal((await auth(check)).data.state,'login')
 await auth({op:'logout'},b)
 await hub(b,null,401)
 const c=(await auth({op:'login',email:user(2),password,remember:true})).cookie
 assert.equal((await hub(c)).me,'m2')
 const token2=(await auth({op:'invite',seat:'m2',version:3},a)).data.activation
 assert.equal((await auth({op:'check-invite',token:token2})).data.state,'reset')
 await auth({op:'disable',seat:'m2',version:3},a)
 assert.equal((await auth({op:'check-invite',token:token2})).data.state,'login')
 await hub(c,null,401)
})

test('Notion • import contrôlé, liens valides, réimport sans écrasement',async t=>{
 const {hub,auth,request}=await launch(t,folder(t)),a=(await auth(owner)).cookie
 const {scope}=await hub(a)
 const item={id:'nt-'+'a'.repeat(32),version:0,kind:'project',title:'Projet Z',people:['m2'],project:null,status:'active',priority:'high',notes:'Lieu',due:'2027-01-21',start:'',category:'Convention',eventDate:'2027-01-22',star:false,cover:0}
 const task={...item,id:'nt-'+'b'.repeat(32),kind:'task',title:'T1',project:item.id}
 const call={action:'notion-import',scope,items:[item,task]}
 await hub(a,{...call,scope:'autre'},409)
 await hub(a,{...call,items:[item,{...task,project:'inconnu'}]},409)
 assert.equal((await hub(a)).items.length,0)
 await hub(a,{...call,items:[{...item,id:'ex-p0'}]},400)
 const added=await hub(a,call)
 assert.deepEqual(added.added,[item.id,task.id])
 const state=await hub(a),parent=state.items.find(i=>i.kind==='project')
 assert.equal(parent.eventDate,item.eventDate)
 assert.equal(state.items.find(i=>i.kind==='task').project,parent.id)
 await hub(a,{action:'save',item:{...parent,title:'Titre modifié'}})
 assert.equal((await hub(a,call)).skipped.length,2)
 assert.equal((await hub(a)).items.find(i=>i.kind==='project').title,'Titre modifié')
 await hub(a,{action:'member',id:'m2',name:'Profil 2',email:user(2),version:1})
 const token=(await auth({op:'invite',seat:'m2',version:2},a)).data.activation
 const b=(await auth({op:'activate',token,email:user(2),password})).cookie
 const other=await hub(b)
 assert.equal(other.items.length,2)
 await hub(b,{...call,scope:other.scope},403)
 await request('/api/begin',b,{notion:true,name:'x.txt',size:1},403)
})

import {scheduledCleanup} from '../backend/handler.mjs'
import {deleteAt} from '../src/retention.mjs'
import {gzipSync} from 'node:zlib'
import {readFileSync} from 'node:fs'

test('Calendrier parisien • fin de mois, année bissextile et changements d’heure',()=>{
 const pairs=[
  ['2027-01-31T11:36:47.999Z','2027-02-28T11:36:47.999Z'],
  ['2028-01-30T06:00:00Z','2028-02-29T06:00:00Z'],
  ['2026-12-20T23:45:00Z','2027-01-20T23:45:00Z'],
  ['2027-03-14T08:18:00Z','2027-04-14T07:18:00Z'],
  ['2026-10-12T08:18:00Z','2026-11-12T09:18:00Z'],
  ['2027-02-28T01:30:00Z','2027-03-28T01:30:00Z'],
  ['2027-04-30T22:30:00Z','2027-05-31T22:30:00Z']
 ]
 for(const [a,b] of pairs)assert.equal(deleteAt(Date.parse(a)),Date.parse(b),a)
 assert.equal(deleteAt(null),null)
 assert.equal(deleteAt(-1),null)
})
async function inspectStore(store,dir,check,save=false){
 const key='workspace.sqlite.gz'
 const path=join(dir,secret()+'.db')
 writeFileSync(path,gunzipSync(await store.get(key,{type:'arrayBuffer'})))
 const db=new DatabaseSync(path)
 try{check(db)}finally{db.close()}
 if(save)await store.set(key,new Uint8Array(gzipSync(readFileSync(path))).buffer)
}
const sampleTask={id:'',version:0,title:'Tâche',kind:'task',people:['m1'],status:'done',priority:'high',due:'2026-01-01',start:'',notes:'',star:false,cover:1,project:null}
const samplePrivate={id:'',version:0,title:'Perso',body:'Secret',due:'2026-01-01',priority:'high',done:true,kind:'todo',links:[]}
test('Nettoyage en production hors connexion • préavis, réouverture, fichiers, discussion et éléments privés', async t=>{
 const dir=folder(t),{hub,request,auth,context,store}=await launch(t,dir)
 let now=Date.parse('2027-01-31T12:05:46Z')
 t.mock.method(Date,'now',()=>now)
 const a=(await auth(owner)).cookie
 const {scope}=await hub(a)
 const save=async item=>hub(a,{action:'save',item})
 const priv=async entry=>hub(a,{action:'personal-save',scope,entry})
 const project=(await save({...sampleTask,title:'Projet',kind:'project'})).saved
 const first=(await save({...sampleTask,project,subtasks:[{id:randomUUID(),title:'Vérifier le matériel',done:true}]})).saved
 const lone=(await save({...sampleTask,title:'Sans projet'})).saved
 const kept=(await save({...sampleTask,title:'Rouvrir',project})).saved
 const late=(await save({...sampleTask,title:'Nouvelle clôture',project})).saved
 const linked=(await priv({...samplePrivate,links:[first]})).saved
 const note=(await priv({...samplePrivate,title:'Note à garder',kind:'note',links:[first]})).saved
 const personalKeep=(await priv({...samplePrivate,title:'Rappel à rouvrir'})).saved
 const s=await hub(a)
 const due=Date.parse('2027-02-28T12:05:46Z')
 const get=(state,id)=>[...state.items,...state.personal].find(x=>x.id===id)
 assert.equal(get(s,first).deleteAt,due)
 assert.equal(get(s,linked).deleteAt,due)
 assert.equal(get(s,project).deleteAt,null)
 assert.equal(get(s,note).deleteAt,null)
 now+=3600000
 assert.equal(get(await save({...get(s,first),title:'Modifiée sans changer le statut',completedAt:1,deleteAt:2}),first).deleteAt,due)
 assert.equal(get(await priv({...get(s,linked),title:'Plus tard',completedAt:1,deleteAt:2}),linked).deleteAt,due)
 assert.equal(get(await priv({...get(s,personalKeep),done:false}),personalKeep).deleteAt,null)
 assert.equal(get(await save({...get(s,kept),status:'active'}),kept).deleteAt,null)
 const opened=get(await save({...get(s,late),status:'hold'}),late)
 const last=await save({...opened,status:'done'})
 assert.equal(get(last,late).deleteAt,due+3600000)
 await hub(a,{action:'comment',item:first,body:'Discussion à supprimer',mentions:[]})
 const fid=(await request('/api/begin',a,{name:'archive.txt',size:3,item:first})).data.id
 await request('/api/part?id='+fid+'&part=0',a,Buffer.from('abc'))
 await request('/api/finish',a,{id:fid})
 const cleanup=()=>scheduledCleanup(context,()=>store)
 const count=(db,table)=>db.prepare('SELECT COUNT(*) AS n FROM '+table).get().n
 now=due-1
 await cleanup()
 await inspectStore(store,dir,db=>{assert.equal(count(db,'items'),5);assert.equal(count(db,'personal'),3)})
 now=due
 await scheduledCleanup({deploy:{context:'deploy-preview',published:false}},()=>{throw Error('preview')})
 await cleanup()
 await cleanup()
 await inspectStore(store,dir,db=>{
  assert.equal(count(db,'items'),3)
  assert.equal(count(db,'task_subtasks'),0)
  assert.equal(count(db,'personal'),2)
  assert.equal(count(db,'messages'),0)
  assert.equal(db.prepare('SELECT item FROM uploads WHERE id=?').get(fid).item,null)
  assert.equal(db.prepare('SELECT links FROM personal WHERE id=?').get(note).links,'[]')
  assert.deepEqual(db.prepare('SELECT id FROM items').all().map(r=>r.id).sort(),[project,kept,late].sort())
  assert.equal(db.prepare('PRAGMA foreign_key_check').get(),undefined)
 })
 const b=(await auth({op:'login',email:user(1),password})).cookie
 assert.deepEqual((await request('/api/espace?file='+fid,b)).data,Buffer.from('abc'))
 now+=3600001
 const after=await hub(b)
 assert.ok(!get(after,late)&&!get(after,first)&&!get(after,lone)&&!get(after,linked))
 assert.ok(get(after,project)&&get(after,kept)&&get(after,personalKeep)&&get(after,note))
})
test('Mise à jour des bases existantes • aucun effacement rétroactif, délai enregistré une seule fois',async t=>{
 const dir=folder(t),{hub,auth,store}=await launch(t,dir)
 const a=(await auth(owner)).cookie
 const id=(await hub(a,{action:'save',item:sampleTask})).saved
 const {scope}=await hub(a)
 await hub(a,{action:'personal-save',scope,entry:samplePrivate})
 await inspectStore(store,dir,db=>db.exec("DROP TRIGGER mark_task_created_closed; DROP TRIGGER track_task_closure; DROP TRIGGER mark_private_created_closed; DROP TRIGGER track_private_closure; DROP INDEX closed_tasks; DROP INDEX closed_private_tasks; ALTER TABLE items DROP COLUMN completedAt; ALTER TABLE personal DROP COLUMN completedAt; UPDATE items SET updated=1000; UPDATE personal SET updated=1000; DELETE FROM applied WHERE file='0005_completed_tasks.sql'"),true)
 const start=Date.now()-2000
 const created=await hub(a)
 const reloaded=await hub(a)
 assert.equal(created.items[0].id,id)
 for(const k of ['items','personal']){
  assert.ok(created[k][0].deleteAt>=deleteAt(start))
  assert.equal(created[k][0].deleteAt,reloaded[k][0].deleteAt)
 }
 await inspectStore(store,dir,db=>assert.ok(db.prepare("SELECT file FROM applied WHERE file='0005_completed_tasks.sql'").get()))
})

test('Sous-tâches • anciens accès, création groupée, partage, conflits et suppression',async t=>{
 const dir=folder(t),{hub,auth,request,store}=await launch(t,dir)
 const a=(await auth({...owner,remember:true})).cookie
 await hub(a,{action:'member',id:'m2',name:'Profil 2',email:user(2),version:1})
 const token=(await auth({op:'invite',seat:'m2',version:2},a)).data.activation
 const b=(await auth({op:'activate',token,email:user(2),password})).cookie
 const save=(cookie,item,status=200)=>hub(cookie,{action:'save',item},status)
 const project=(await save(a,{...sampleTask,kind:'project',title:'Atelier',status:'active'})).saved
 const task={...sampleTask,status:'planned',title:'Organisation',project,people:['m1','m2']}
 const previous=(await save(b,{...task,title:'Tâche existante'})).saved
 const before=await hub(a)
 await hub(a,{action:'personal-save',scope:before.scope,entry:{...samplePrivate,done:false,links:[previous]}})
 // Simulate the schema and previously issued sessions of an existing site.
 await inspectStore(store,dir,db=>db.exec("DROP TABLE task_subtasks; DELETE FROM applied WHERE file='0006_subtasks.sql'"),true)
 assert.equal((await request('/api/session',b)).data.state,'app')
 const migrated=await hub(a)
 assert.deepEqual(migrated.members,before.members)
 assert.deepEqual(migrated.items,before.items)
 assert.equal(migrated.scope,before.scope)
 assert.deepEqual(migrated.personal[0].links,[previous])
 assert.equal((await hub(b)).personal.length,0)
 const steps=['Valider le devis','Réserver la salle'].map(title=>({id:randomUUID(),title,done:false}))
 const fresh=await save(a,{...task,subtasks:steps})
 const find=(state,id=fresh.saved)=>state.items.find(i=>i.id===id)
 assert.equal(fresh.items.length,3)
 const copy=find(await hub(b))
 assert.deepEqual(copy.subtasks,steps)
 const checked=steps.map(s=>({...s,done:true}))
 const after=find(await save(b,{...copy,subtasks:checked}))
 assert.equal(after.status,'planned')
 assert.equal(after.deleteAt,null)
 assert.equal(after.version,copy.version+1)
 await save(a,{...copy,subtasks:[]},409)
 assert.deepEqual(find(await hub(a)).subtasks,checked)
 // An older open tab can still edit the task without erasing its checklist.
 const {subtasks,...legacy}=after
 const edited=find(await save(a,{...legacy,priority:'low'}))
 assert.deepEqual(edited.subtasks,checked)
 const reduced=[{...steps[1],title:'Réserver la grande salle'}]
 const renamed=find(await save(a,{...edited,subtasks:reduced}))
 assert.deepEqual(renamed.subtasks,reduced)
 const removed=find(await save(b,{...renamed,subtasks:[]}))
 assert.equal(removed.subtasks,undefined)
 const older=find(await save(a,{...find(migrated,previous),subtasks:steps}),previous)
 assert.deepEqual(older.subtasks,steps)
 const backup=join(dir,'checklist.sqlite')
 writeFileSync(backup,unpack((await request('/api/backup',a)).data).sqlite)
 const db=new DatabaseSync(backup,{readOnly:true})
 try{assert.deepEqual(JSON.parse(db.prepare('SELECT entries FROM task_subtasks WHERE task=?').get(previous).entries),steps)}finally{db.close()}
 await hub(a,{action:'remove',id:project,version:find(migrated,project).version})
 const detached=find(await hub(b),previous)
 assert.equal(detached.project,null)
 assert.deepEqual(detached.subtasks,steps)
 await hub(b,{action:'remove',id:previous,version:detached.version})
 await inspectStore(store,dir,db=>assert.equal(db.prepare('SELECT count(*) n FROM task_subtasks').get().n,0))
})

test('Sous-tâches • refus intégral des formulaires incohérents',async t=>{
 const {hub,auth}=await launch(t,folder(t)),cookie=(await auth(owner)).cookie
 const row={id:randomUUID(),title:'Préparer le jeu',done:false}
 const task={...sampleTask,status:'active'}
 for(const subtasks of [[row,row],[{...row,title:'  '}],[{...row,title:'a'.repeat(141)}],
  [{...row,id:'invalide'}],[{...row,done:'false'}],Array.from({length:101},()=>({...row,id:randomUUID()}))]){
  await hub(cookie,{action:'save',item:{...task,subtasks}},400)
 }
 await hub(cookie,{action:'save',item:{...task,kind:'project',subtasks:[row]}},400)
 assert.equal((await hub(cookie)).items.length,0)
})


test('Projets • migration, ordre partagé, vue filtrée, sauvegarde et conflits',async t=>{
 const dir=folder(t)
 const {auth,hub,store,request}=await launch(t,dir)
 const a=(await auth({...owner,demo:true})).cookie
 await hub(a,{action:'member',id:'m2',name:'Profil 2',email:user(2),version:1})
 const token=(await auth({op:'invite',seat:'m2',version:2},a)).data.activation
 const b=(await auth({op:'activate',token,email:user(2),password})).cookie
 const before=await hub(a)
 await inspectStore(store,dir,db=>db.exec("DROP TABLE project_positions; DELETE FROM applied WHERE file='0007_project_positions.sql'"),true)
 assert.equal((await request('/api/session',b)).data.state,'app')
 const migrated=await hub(a)
 assert.deepEqual(migrated,before)
 const order=before.items.filter(p=>p.kind==='project').map(p=>p.id)
 assert.deepEqual(migrated.projectOrder,order)
 const [p0,p1,p2,p3,p4,p5]=order
 const scope=(await hub(b)).scope
 const move={action:'move-project',scope,id:p4,version:1,visible:[p0,p1,p4],index:0,lane:'active'}
 const state=await hub(b,move)
 assert.deepEqual(state.items,before.items)
 assert.deepEqual(state.projectOrder,[p4,p0,p2,p3,p1,p5])
 assert.deepEqual((await hub(a)).projectOrder,state.projectOrder)
 // This client was still showing the original order when the other user saved.
 await hub(a,{...move,scope:before.scope,id:p0,index:2},409)
 await hub(a,move,409)
 await hub(b,{...move,id:p0,visible:[p4,p0,p0]},409)
 await hub(b,{...move,visible:[p4,p0],index:2},409)
 await hub(b,{...move,id:'ex-p0t0',visible:['ex-p0t0',p4]},409)
 await hub(b,{...move,visible:[p4,p2]},409)
 await hub(b,{...move,visible:[p4,p0],lane:'unknown'},400)
 await hub(null,move,401)
 assert.deepEqual((await hub(a)).projectOrder,state.projectOrder)
 // A cross-column drop changes just the selected project's status and the order together.
 const drop={...move,id:p2,visible:[p4,p0,p2,p1],index:1}
 const next=await hub(b,drop)
 assert.deepEqual(next.projectOrder,[p4,p2,p0,p3,p1,p5])
 assert.equal(next.items.find(i=>i.id===p2).status,'active')
 assert.equal(next.items.find(i=>i.id===p2).version,2)
 assert.deepEqual(next.items.filter(i=>i.id!==p2),before.items.filter(i=>i.id!==p2))
 await hub(b,{...drop,visible:[p4,p2,p0,p1],index:3},409)
 assert.deepEqual((await hub(b)).projectOrder,next.projectOrder)
 const dump=unpack((await request('/api/backup',a)).data)
 const path=join(dir,'ordre.sqlite')
 writeFileSync(path,dump.sqlite)
 const backup=new DatabaseSync(path,{readOnly:true})
 try{assert.deepEqual(backup.prepare('SELECT project FROM project_positions ORDER BY position').all().map(row=>row.project),next.projectOrder)}
 finally{backup.close()}
 const newProject=await hub(a,{action:'save',item:{...sampleTask,kind:'project',title:'Nouveau',status:'planned'}})
 assert.deepEqual(newProject.projectOrder,[newProject.saved,...next.projectOrder])
 const edited=await hub(a,{action:'save',item:{...next.items.find(i=>i.id===p0),notes:'Texte modifié'}})
 assert.deepEqual(edited.projectOrder,newProject.projectOrder)
 const removed=await hub(a,{action:'remove',id:p2,version:2})
 assert.deepEqual(removed.projectOrder,edited.projectOrder.filter(id=>id!==p2))
 await inspectStore(store,dir,db=>assert.equal(db.prepare('SELECT * FROM project_positions WHERE project=?').get(p2),undefined))
})
