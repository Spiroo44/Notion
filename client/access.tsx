import {NotionImport} from './notion-ui'
import {teamBackup} from './transfers'
import React,{useState} from 'react'
import {KeyRound,LogOut,Download,Copy,ShieldOff,Link} from 'lucide-react'
import {type Member} from './model'
import {useHub} from './ui'
export async function authRequest(payload:Record<string,unknown>){
 const r=await fetch('/api/auth',{method:'POST',headers:{'Content-Type':'application/json','x-zen-client':'1'},body:JSON.stringify(payload)})
 const data=await r.json()
 if(!r.ok)throw new Error(data.error||'Demande impossible.')
 return data
}
export function AccountControls(){
 const {user,notice,confirm}=useHub()
 const [progress,setProgress]=useState('')
 async function backup(){
  try{await teamBackup(setProgress);notice('Copie de l’équipe prête. Conservez le ZIP en lieu sûr.')}
  catch(err){notice((err as Error).message||'Sauvegarde interrompue.',true)}
  finally{setProgress('')}
 }
 const [pwd,toggle]=useState(false),[busy,wait]=useState(false)
 async function submit(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault()
  const fields=new FormData(e.currentTarget)
  if(fields.get('password')!==fields.get('repeat')){notice('Les deux mots de passe diffèrent.',true);return}
  wait(true)
  try{await authRequest({op:'change',before:fields.get('before'),password:fields.get('password')});toggle(false);notice('Mot de passe modifié. Les autres sessions ont été fermées.')}
  catch(e){notice((e as Error).message,true)}finally{wait(false)}
 }
 return <>
 {user.id==='m1'&&<button disabled={!!progress} className="settingrow row" onClick={()=>confirm('Sauvegarder l’espace ?','Cette copie contient les projets, tâches partagées, fichiers, commentaires et comptes. Les espaces personnels sont exclus. Chacun les sauvegarde depuis Mon espace.',backup,'Télécharger')}><Download size={18}/>{progress||'Sauvegarde de l’équipe'}</button>}
 {user.id==='m1'&&<NotionImport/>}
 <button type="button" className="settingrow row" onClick={()=>toggle(!pwd)}><KeyRound size={18}/>Modifier mon mot de passe</button>
 {pwd&&<form className="changeform" onSubmit={submit}><label className="field">Mot de passe actuel<input name="before" autoComplete="current-password" type="password" maxLength={256} required/></label><label className="field">Nouveau mot de passe<input name="password" type="password" minLength={14} maxLength={256} placeholder="14 caractères minimum" autoComplete="new-password" required/></label><label className="field">Confirmer<input name="repeat" type="password" minLength={14} maxLength={256} autoComplete="new-password" required/></label><button className="btn primary" disabled={busy}>Enregistrer</button></form>}
 <button className="settingrow row" onClick={async()=>{try{await authRequest({op:'logout'});location.replace('/')}catch{notice('Déconnexion impossible. Réessayez.',true)}}}><LogOut size={18}/>Se déconnecter</button>
 </>
}
export function AccountLinks({m}:{m:Member}){
 const {user,notice,confirm}=useHub()
 const [url,set]=useState(''),[busy,wait]=useState(false)
 if(user.id!=='m1'||m.id==='m1'||!m.email)return null
 async function perform(op:string){
  wait(true)
  try{
   const res=await authRequest({op,seat:m.id,version:m.version})
   if(op==='disable'){location.reload();return}
   set(location.origin+'/#activer='+res.activation)
  }catch(err){notice((err as Error).message,true)}
  finally{wait(false)}
 }
 return <div className="userlinks">
  <div className="row between"><button type="button" className="textlink" disabled={busy} onClick={()=>perform('invite')}><Link size={15}/>{m.linked?'Créer un lien de réinitialisation':'Créer le lien d’activation'}</button>
  <button type="button" className="textlink red" disabled={busy} onClick={()=>confirm('Retirer cet accès ?',m.name+' ne pourra plus se connecter. Les sessions et les liens de cette personne seront invalidés. Son profil et les tâches associées resteront disponibles.',()=>perform('disable'),'Retirer l’accès')}><ShieldOff size={15}/>Retirer l’accès</button></div>
  {url&&<div className="info"><strong>{m.email}</strong><p>Transmettez ce lien en privé à son destinataire. Il est valable 24 heures, une seule fois. Un nouveau lien remplace le précédent. Pour les connexions suivantes, ouvrez {location.host} avec votre e-mail et votre mot de passe.</p><div className="row"><input aria-label="Lien confidentiel" value={url} readOnly onFocus={e=>e.currentTarget.select()}/><button className="btn" type="button" onClick={async()=>{try{await navigator.clipboard.writeText(url);notice('Lien copié')}catch{notice('Sélectionnez le lien pour le copier manuellement.')}}}><Copy size={14}/>Copier</button></div></div>}
 </div>
}
