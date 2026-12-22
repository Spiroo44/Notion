import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {getStore} from '@netlify/blobs'
import {BlobsServer} from '@netlify/blobs/server'
import {main} from '../backend/handler.mjs'
import {gunzipSync} from 'node:zlib'
import {randomBytes} from 'node:crypto'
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
