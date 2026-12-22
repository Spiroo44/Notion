import {AsyncLocalStorage} from 'node:async_hooks'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {gzipSync,gunzipSync} from 'node:zlib'
import {setTimeout as pause} from 'node:timers/promises'

const session=new AsyncLocalStorage()
export const workspace=()=>session.getStore()
const db=()=>workspace().db
export const run=(q,...args)=>db().prepare(q).run(...args)
export const one=(q,...args)=>db().prepare(q).get(...args)
export const all=(q,...args)=>db().prepare(q).all(...args)
export function transaction(fn){
 db().exec('BEGIN IMMEDIATE')
 try{const r=fn();db().exec('COMMIT');return r}
 catch(e){db().exec('ROLLBACK');throw e}
}
export const env={
 DB:{
  prepare(sql){
   return {bind(...args){
    const stmt=db().prepare(sql)
    return {
     all:()=>({results:stmt.all(...args)}),first:()=>stmt.get(...args),
     run:()=>({meta:stmt.run(...args)}),
     exec(){return /^SELECT/i.test(sql)?this.all():this.run()}
    }
   }}
  },
  batch(statements){
   const exec=()=>statements.map(s=>s.exec())
   return db().isTransaction?exec():transaction(exec)
  }
 }
}
const stateKey='workspace.sqlite.gz'
const readLimit=64*1024*1024
export const failure=(error,status=400)=>Response.json({error},{status})
const count=()=>Number(one('SELECT total_changes() n').n)

// Every invocation uses an isolated private scratch copy. Only a conditional write
// to the site-wide store commits data. A losing writer re-reads and re-authorizes.
export async function inWorkspace(store,op){
 for(let attempt=0;attempt<4;attempt++){
  const source=await store.getWithMetadata(stateKey,{type:'arrayBuffer'})
  if(source&&!source.etag)throw new Error('Missing storage revision')
  const dir=mkdtempSync(join(tmpdir(),'zen-'))
  const path=join(dir,'copy.sqlite')
  const ctx={store,dir,path,db:null,after:[]}
  try{
   if(source){
    const bytes=gunzipSync(source.data,{maxOutputLength:readLimit})
    if(bytes.subarray(0,15).toString()!=='SQLite format 3')throw new Error('Invalid state')
    writeFileSync(path,bytes,{mode:0o600})
   }
   ctx.db=new DatabaseSync(path)
   ctx.db.exec('PRAGMA foreign_keys=ON;PRAGMA secure_delete=ON;PRAGMA journal_mode=DELETE;PRAGMA trusted_schema=OFF;CREATE TABLE IF NOT EXISTS applied(file TEXT PRIMARY KEY NOT NULL);')
   const response=await session.run(ctx,async()=>{
    // Remember migrations on first successful access to an existing site.
    // Re-running the initial grace period on every read would postpone expiry.
    const beforeMigration=source?count():null
    for(const [name,sql] of ZEN_MIGRATIONS){
     if(!one('SELECT file FROM applied WHERE file=?',name)){
      transaction(()=>{db().exec(sql);run('INSERT INTO applied(file) VALUES(?)',name)})
     }
    }
    if(source&&!one("SELECT id FROM members WHERE id='m1'"))throw new Error('Workspace unavailable')
    const before=beforeMigration??count()
    const result=await op()
    if(!result.ok||count()===before)return result
    // A GET, a failed login or an aborted write must never initialise a team.
    if(!one("SELECT id FROM members WHERE id='m1'"))return failure('Installation incomplète.',409)
    ctx.db.close()
    ctx.db=null
    const raw=readFileSync(path)
    const packed=gzipSync(raw,{level:4})
    if(ctx.importing&&(raw.length>48*1024*1024||packed.length>3*1024*1024))return failure('Import suspendu pour garder une marge de stockage. Le dernier lot n’a pas été ajouté. Conservez votre export.',413)
    if(raw.length>readLimit||packed.length>3.5*1024*1024)return failure('La capacité des fiches est atteinte. Sauvegardez vos données et archivez des fiches.',413)
    const {modified}=await store.set(stateKey,new Uint8Array(packed).buffer,source?{onlyIfMatch:source.etag}:{onlyIfNew:true})
    if(!modified)return null
    for(const clean of ctx.after){
     try{await clean()}catch{console.warn('Nettoyage différé des fragments.')}
    }
    return result
   })
   if(response)return response
  }finally{
   try{ctx.db?.close()}finally{rmSync(dir,{recursive:true,force:true})}
  }
  await pause(40+Math.random()*100)
 }
 return failure('Travail simultané. Actualisez la page puis réessayez.',409)
}

export function backupData(){
 const {dir,path}=workspace()
 const files=all('SELECT id,size FROM uploads ORDER BY id')
 const file=join(dir,'backup.sqlite')
 writeFileSync(file,readFileSync(path),{mode:0o600})
 const copy=new DatabaseSync(file)
 try{
  copy.exec('PRAGMA secure_delete=ON; DELETE FROM sessions;DELETE FROM invitations;DELETE FROM personal;DELETE FROM transfers;DELETE FROM objects;DELETE FROM recovery_used;VACUUM;')
  if(copy.prepare('PRAGMA quick_check').get().quick_check!=='ok')throw new Error('Backup failed')
 }finally{copy.close()}
 const raw=readFileSync(file)
 const index=Buffer.from(JSON.stringify({version:1,files}))
 const size=Buffer.alloc(4)
 size.writeUInt32BE(index.length)
 return new Response(gzipSync(Buffer.concat([size,index,raw])),{headers:{'Content-Type':'application/octet-stream'}})
}
