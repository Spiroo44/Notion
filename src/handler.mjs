import {pruneCompleted} from './retention.mjs'
import {createHash} from 'node:crypto'
import {gzipSync} from 'node:zlib'
import {setTimeout as pause} from 'node:timers/promises'
import {inWorkspace,backupData,failure,workspace} from './storage.mjs'
import {current,ready,auth} from './auth.mjs'
import {handle} from './api.ts'
import {begin,receive,finish,download} from './parts.mjs'

const hash=s=>createHash('sha256').update(s).digest('hex')
const paths=new Map([['/api/auth','POST'],['/api/session','GET'],['/api/backup','GET'],['/api/espace','GET POST'],['/api/part','POST'],['/api/begin','POST'],['/api/finish','POST']])

// Shared across instances, separate from the workspace. Bounded five-minute windows.
async function throttle(store,ip,email){
 const key='connections-v1'
 const bucket=Math.floor(Date.now()/300000)
 for(let i=0;i<5;i++){
  const prior=await store.getWithMetadata(key,{type:'json'})
  if(prior&&!prior.etag)throw new Error('Missing version')
  const state=prior?.data?.bucket===bucket?prior.data:{bucket,counts:{}}
  for(const [name,max] of [['ip-'+hash(ip),35],['email-'+hash(String(email||'').trim().toLowerCase()),10],['total',120]]){
   const n=(state.counts[name]||0)+1
   if(n>max)return false
   state.counts[name]=n
  }
  const done=await store.setJSON(key,state,prior?{onlyIfMatch:prior.etag}:{onlyIfNew:true})
  if(done.modified)return true
  await pause(60+i*50)
 }
 return false
}

async function bodyResponse(r,req){
 if(!r.ok)return r
 const bytes=Buffer.from(await r.arrayBuffer())
 const revision=hash(bytes)
 if(req.method==='GET'&&req.headers.get('x-zen-revision')===revision)return new Response(null,{status:204})
 const headers=new Headers({'X-Zen-Revision':revision,'Content-Type':'application/json; charset=utf-8'})
 if(bytes.length>100000){
  const payload=gzipSync(bytes)
  if(payload.length>4*1024*1024)return failure('Volume des fiches trop important. Contactez le responsable.',413)
  headers.set('X-Zen-Pack','gzip')
  headers.set('Content-Type','application/octet-stream')
  return new Response(payload,{headers})
 }
 return new Response(bytes,{headers})
}
async function route(req,context,open){
 const url=new URL(req.url)
 const path=url.pathname
 if(!context?.site?.url||context.deploy?.context!=='production'||context.deploy?.published===false||url.protocol!=='https:'||new URL(context.site.url).origin!==url.origin)
  return failure('Utilisez l’adresse principale HTTPS du site en production.',403)
 if(path==='/api/health')return Response.json({ok:true})
 if(!paths.has(path))return failure('Page introuvable.',404)
 if(!paths.get(path).split(' ').includes(req.method))return failure('Méthode refusée.',405)
 const writing=req.method==='POST'
 if(writing&&(req.headers.get('origin')!==url.origin||req.headers.get('x-zen-client')!=='1'))return failure('Adresse de connexion non reconnue.',403)
 const part=path==='/api/part'
 const type=part?'application/octet-stream':'application/json'
 const limit=part?3*1024*1024:(path==='/api/auth'?8192:200000)
 if(writing&&req.headers.get('content-type')?.split(';')[0]!==type)return failure('Format incorrect.',415)
 if(writing&&Number(req.headers.get('content-length'))>limit)return failure('Envoi trop volumineux.',413)
 const body=writing?await req.arrayBuffer():undefined
 if(body?.byteLength>limit)return failure('Envoi trop volumineux.',413)
 let payload
 if(writing&&!part){
  try{payload=JSON.parse(new TextDecoder().decode(body))}catch{return failure('Requête invalide.')}
  if(!payload||typeof payload!=='object')return failure('Requête invalide.')
 }
 const store=open()
 if(path==='/api/auth'&&['setup','activate','recover','login','change'].includes(payload.op)){
  if(!await throttle(store,context.ip||'unknown',payload.email||context.ip))return failure('Trop de tentatives. Réessayez dans quelques minutes.',429)
 }
 return inWorkspace(store,async()=>{
  const request=new Request(req.url,{method:req.method,headers:req.headers,body})
  const who=current(request,true)
  if(path==='/api/session')return Response.json({state:who?'app':ready()?'login':(process.env.SETUP_KEY||'').length>=24?'setup':'missing'})
  if(path==='/api/auth')return auth(request,true,who)
  if(!who)return failure('Connexion nécessaire.',401)
  // Catch up on a missed run on the next authenticated read of the workspace.
  if(!writing&&path==='/api/espace'&&!url.searchParams.has('file'))pruneCompleted()
  if(path==='/api/backup'&&who.seat==='m1')pruneCompleted()
  if(path==='/api/backup')return who.seat==='m1'?backupData():failure('Accès réservé au responsable.',403)
  const importing=(path==='/api/begin'||path==='/api/finish')&&payload.notion===true
  if(importing){
   if(who.seat!=='m1')return failure('Import réservé au responsable.',403)
   workspace().importing=true
  }
  if(path==='/api/begin')return begin(payload,who)
  if(part)return receive(body,url.searchParams,who)
  if(path==='/api/finish'){
   const problem=await finish(payload,who)
   if(problem)return problem
   if(importing)return Response.json({ok:true})
   return bodyResponse(await handle(new Request(url.origin+'/api/espace'),who),req)
  }
  if(!writing&&url.searchParams.has('file'))return download(url.searchParams)
  return bodyResponse(await handle(request,who),req)
 })
}
export async function main(req,context,open){
 let response
 try{response=await route(req,context,open)}
 catch(err){
  console.error('Zen Projets',err?.name,err?.code||'Espace indisponible')
  response=failure('Espace indisponible. Réessayez puis consultez les journaux de la fonction zen.',503)
 }
 response.headers.set('Cache-Control','private, no-store, max-age=0')
 response.headers.set('Netlify-CDN-Cache-Control','no-store')
 response.headers.set('X-Content-Type-Options','nosniff')
 response.headers.set('X-Robots-Tag','noindex')
 response.headers.set('Referrer-Policy','no-referrer')
 return response
}

// This export is only called by the scheduled Netlify function. It has no web route.
export async function scheduledCleanup(context,open){
 if(context?.deploy?.context!=='production'||context.deploy.published===false)return
 const response=await inWorkspace(open(),async()=>{
  if(ready())pruneCompleted()
  return new Response(null,{status:204})
 })
 if(!response.ok)throw Error('Échec du nettoyage automatique ('+response.status+').')
}
