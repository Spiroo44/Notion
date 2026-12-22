// Run locally only with a trusted ZIP from Zen Projets, on a fresh site.
import {getStore} from '@netlify/blobs'
import {unzipSync} from 'fflate'
import {DatabaseSync} from 'node:sqlite'
import {gzipSync} from 'node:zlib'
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

export async function restore(store,archive){
 const key='workspace.sqlite.gz'
 if(await store.getMetadata(key))throw Error('Espace existant. Restauration refusée pour préserver les données.')
 const entries=unzipSync(archive)
 const data=entries['equipe.sqlite']
 if(!data||data.length>64*1024*1024)throw Error('Copie invalide.')
 const zipIndex=JSON.parse(new TextDecoder().decode(entries['index.json']))
 if(zipIndex.version!==1)throw Error('Version non prise en charge.')
 const dir=mkdtempSync(join(tmpdir(),'zen-restore-'))
 let files,packed,db
 try{
  const path=join(dir,'check.sqlite')
  writeFileSync(path,data,{mode:0o600})
  db=new DatabaseSync(path,{readOnly:true,enableLoadExtension:false})
  db.exec('PRAGMA trusted_schema=OFF')
  if(db.prepare('PRAGMA quick_check').get().quick_check!=='ok'||db.prepare('PRAGMA foreign_key_check').get())throw Error('Copie endommagée.')
  if(!db.prepare("SELECT member FROM passwords WHERE member='m1'").get())throw Error('Compte responsable absent.')
  for(const name of ['sessions','invitations','personal','transfers','objects','recovery_used']){
   if(db.prepare('SELECT 1 FROM '+name+' LIMIT 1').get())throw Error('Contenu incompatible.')
  }
  files=db.prepare('SELECT id,size FROM uploads ORDER BY id').all()
  if(JSON.stringify(files)!==JSON.stringify(zipIndex.files))throw Error('Inventaire non conforme.')
  for(const f of files){
   if(!/^[a-f0-9-]{36}$/.test(f.id)||f.size<1||f.size>25*1024*1024||entries['pieces/'+f.id]?.length!==f.size)throw Error('Pièce absente ou corrompue.')
  }
  packed=gzipSync(data,{level:4})
  if(packed.length>3.5*1024*1024)throw Error('Volume trop important pour cette édition.')
 }finally{
  db?.close()
  rmSync(dir,{recursive:true,force:true})
 }
 const block=3*1024*1024
 for(const file of files){
  const body=entries['pieces/'+file.id]
  for(let offset=0;offset<body.length;offset+=block){
   const part=body.slice(offset,offset+block)
   const dest='pieces/'+file.id+'/'+offset/block
   const response=await store.set(dest,part.buffer,{onlyIfNew:true,metadata:{bytes:part.length}})
   if(!response.modified){
    const old=await store.get(dest,{type:'arrayBuffer'})
    if(!old||!Buffer.from(old).equals(part))throw Error('Fichier différent déjà présent. Utilisez un nouveau site.')
   }
  }
 }
 if(!(await store.set(key,new Uint8Array(packed).buffer,{onlyIfNew:true})).modified)throw Error('Espace déjà initialisé.')
 return files.length
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const {NETLIFY_SITE_ID:siteID,NETLIFY_AUTH_TOKEN:token}=process.env
 if(!siteID||!token||!process.argv[2]||process.env.NETLIFY==='true')throw Error('Consultez la section Restauration du guide technique.')
 const store=getStore({name:'zen-equipe-v1',region:'eu-central-1',consistency:'strong',siteID,token})
 try{
  const count=await restore(store,readFileSync(process.argv[2]))
  console.log('Équipe restaurée. Fichiers récupérés',count)
 }catch(e){console.error('Vérifiez la copie et le site de destination.',e?.name||'Erreur');process.exitCode=1}
}
