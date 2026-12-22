import {randomBytes,randomUUID,createHash,timingSafeEqual,scrypt} from 'node:crypto'
import {promisify} from 'node:util'
import {z} from 'zod'
import {one,run,transaction,env} from './storage.mjs'
import {seed} from './api.ts'
const derive=promisify(scrypt)
const now=()=>Date.now(),hr=3600000
const token=()=>randomBytes(32).toString('base64url')
const digest=s=>createHash('sha256').update(s).digest('hex')
const equal=(a,b)=>a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b))
const fakeSalt=randomBytes(16).toString('hex')
const emailSchema=z.string().trim().toLowerCase().email().max(254)
const error=(m,status=400)=>Response.json({error:m},{status})
const reply=(x={},headers={})=>Response.json(x,{headers})
const badLogin=()=>error('L’adresse ou le mot de passe est incorrect.',401)
const busy=()=>error('Trop de tentatives. Réessayez dans quelques minutes.',429)
// Un calcul à la fois pour le petit serveur de l’équipe.
let computing=0
let tail=Promise.resolve()
async function encode(password,salt){
 computing++
 const previous=tail
 let release
 tail=new Promise(done=>{release=done})
 await previous
 try{return (await derive(password,salt,64,{N:131072,r:8,p:1,maxmem:160*1024*1024})).toString('hex')}
 finally{computing--;release()}
}
export function ready(){return Boolean(one('SELECT id FROM members WHERE id=?','m1'))}
function sessionCookie(value,secure,maxAge){
 return (secure?'__Host-zen_session':'zen_session')+'='+value+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+maxAge+(secure?'; Secure':'')
}
function currentToken(req,secure){
 const name=secure?'__Host-zen_session=':'zen_session='
 return digest((req.headers.get('cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(name))?.slice(name.length)||'')
}
export function current(req,secure){
 return one('SELECT m.id AS seat,m.account AS id,m.email FROM sessions s JOIN members m ON m.id=s.member JOIN passwords p ON p.member=m.id WHERE s.token=? AND s.expires>?',currentToken(req,secure),now())
}
function enter(id,secure,remember=false){
 const seconds=remember===true?30*24*3600:12*3600
 const raw=token()
 run('DELETE FROM sessions WHERE expires<=?',now())
 run('INSERT INTO sessions(token,member,expires) VALUES(?,?,?)',digest(raw),id,now()+seconds*1000)
 return reply({ok:true},{'Set-Cookie':sessionCookie(raw,secure,seconds)})
}
export async function auth(req,secure,who){
 const payload=await req.json().catch(()=>null)
 if(!payload||typeof payload.op!=='string')return error('Requête invalide.')
 const {op,seat}=payload
 if(op==='check-invite'){
  // Return no address or profile. Checking an activation link never consumes it.
  const hash=typeof payload.token==='string'&&/^[A-Za-z0-9_-]{43}$/.test(payload.token)?digest(payload.token):''
  const found=one('SELECT m.account FROM invitations i JOIN members m ON m.id=i.member AND i.email=m.email WHERE i.token=? AND i.expires>?',hash,now())
  return reply({state:found?(found.account?'reset':'activate'):(who?'app':'login')})
 }
 if(op==='logout'){
  run('DELETE FROM sessions WHERE token=?',currentToken(req,secure))
  return reply({ok:true},{'Set-Cookie':sessionCookie('',secure,0)})
 }
 if(op==='invite'||op==='disable'){
  if(who?.seat!=='m1'||!['m2','m3','m4'].includes(seat))return error('Action réservée au responsable.',403)
  const m=one('SELECT * FROM members WHERE id=?',seat)
  if(!m?.email||m.version!==payload.version)return error('Enregistrez une adresse à jour sur ce profil puis réessayez.',409)
  if(op==='disable'){
   transaction(()=>{
    for(const table of ['sessions','passwords','invitations'])run('DELETE FROM '+table+' WHERE member=?',seat)
    run('UPDATE members SET account=NULL,email=NULL,version=version+1 WHERE id=?',seat)
   })
   return reply({ok:true})
  }
  const raw=token()
  run('INSERT OR REPLACE INTO invitations(token,member,email,expires) VALUES(?,?,?,?)',digest(raw),seat,m.email,now()+24*hr)
  return reply({activation:raw})
 }
 if(!['login','setup','activate','change','recover'].includes(op))return error('Action inconnue.',404)
 if(op==='change'&&!who)return error('Session expirée.',401)
 const parsed=emailSchema.safeParse(op==='change'?who.email:payload.email)
 if(!parsed.success)return error('Vérifiez votre adresse e-mail.')
 const email=parsed.data,password=payload.password
 if(typeof password!=='string'||!password||password.length>256)return error('Vérifiez votre mot de passe.')
 if(computing>=5)return busy()
 if(op!=='login'&&password.length<14)return error('Choisissez un mot de passe de 14 caractères minimum.')
 const credentials=()=>one('SELECT m.id,p.salt,p.digest FROM members m JOIN passwords p ON p.member=m.id WHERE m.email=?',email)
 if(op==='login'||op==='change'){
  const row=credentials()
  const check=op==='login'?password:payload.before
  if(typeof check!=='string'||check.length>256)return badLogin()
  const coded=await encode(check,row?.salt||fakeSalt)
  if(!row||!equal(coded,row.digest)||credentials()?.digest!==row.digest)return badLogin()
  if(op==='login')return enter(row.id,secure,payload.remember)
  if(row.id!==who.seat)return badLogin()
  const salt=randomBytes(16).toString('hex'),hash=await encode(password,salt)
  if(credentials()?.digest!==row.digest||!current(req,secure))return badLogin()
  return transaction(()=>{
   run('UPDATE passwords SET salt=?,digest=? WHERE member=?',salt,hash,who.seat)
   run('DELETE FROM sessions WHERE member=?',who.seat)
   run('DELETE FROM invitations WHERE member=?',who.seat)
   return enter(who.seat,secure)
  })
 }
 if(op==='recover'){
  const secret=process.env.ZEN_RECOVERY_KEY||''
  const hash=digest(secret)
  if(secret.length<32||secret===process.env.SETUP_KEY||typeof payload.key!=='string'||!equal(hash,digest(payload.key))||one('SELECT token FROM recovery_used WHERE token=?',hash)||credentials()?.id!=='m1')return error('Récupération indisponible. Vérifiez le guide et votre adresse.',403)
  const salt=randomBytes(16).toString('hex'),newPass=await encode(password,salt)
  return transaction(()=>{
   run("INSERT INTO recovery_used(token) VALUES(?)",hash)
   run("UPDATE passwords SET salt=?,digest=? WHERE member='m1'",salt,newPass)
   run("DELETE FROM sessions WHERE member='m1'")
   return enter('m1',secure)
  })
 }
 if(op==='setup'){
  if(ready())return error('Le compte responsable existe déjà.',409)
  const key=process.env.SETUP_KEY||''
  if(key.length<24||typeof payload.key!=='string'||!equal(digest(key),digest(payload.key)))return error('Vérifiez la clé d’installation fournie au serveur.',403)
  const name=typeof payload.name==='string'?payload.name.trim():''
  if(!name||name.length>50)return error('Indiquez le nom du responsable.')
  const salt=randomBytes(16).toString('hex'),hash=await encode(password,salt)
  if(ready())return error('Installation déjà effectuée.',409)
  return transaction(()=>{
   env.DB.batch(seed(randomUUID(),email,name,payload.demo===true))
   run('INSERT INTO passwords VALUES(?,?,?)','m1',salt,hash)
   return enter('m1',secure,payload.remember)
  })
 }
 const code=typeof payload.token==='string'?digest(payload.token):''
 const invitation=()=>one('SELECT i.member FROM invitations i JOIN members m ON i.member=m.id WHERE i.token=? AND i.expires>? AND i.email=? AND m.email=i.email',code,now(),email)
 const invalid=()=>error('Vérifiez l’adresse invitée et la validité du lien. Si votre compte est déjà activé, utilisez la connexion habituelle.',403)
 if(!invitation())return invalid()
 const salt=randomBytes(16).toString('hex'),hash=await encode(password,salt)
 return transaction(()=>{
  const record=invitation()
  if(!record)return invalid()
  const id=record.member
  run('UPDATE members SET account=COALESCE(account,?),version=version+1 WHERE id=?',randomUUID(),id)
  run('INSERT OR REPLACE INTO passwords(member,salt,digest) VALUES(?,?,?)',id,salt,hash)
  run('DELETE FROM invitations WHERE member=?',id)
  run('DELETE FROM sessions WHERE member=?',id)
  return enter(id,secure,payload.remember)
 })
}
