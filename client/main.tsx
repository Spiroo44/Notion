import {version} from '../package.json'
import React,{useEffect,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {Eye,EyeOff,ShieldCheck,KeyRound,Mail} from 'lucide-react'
import App from './page'
import {authRequest} from './access'
import './globals.css'

const code=new URLSearchParams(location.hash.slice(1)).get('activer')
if(code)history.replaceState(null,'','/')
function Login({mode}:{mode:'setup'|'login'|'activate'|'reset'}){
 const [recovery,recover]=useState(false)
 const setup=mode==='setup',activate=mode==='activate'||mode==='reset',login=mode==='login'&&!recovery
 const [message,setMessage]=useState(''),[busy,wait]=useState(false),[visible,show]=useState(false)
 const [advice,help]=useState(false)
 async function submit(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();if(busy)return
  const fields=new FormData(e.currentTarget)
  if(!login&&fields.get('password')!==fields.get('repeat')){setMessage('Les deux mots de passe diffèrent.');return}
  wait(true);setMessage('')
  try{
   await authRequest({...Object.fromEntries(fields.entries()),demo:fields.has('demo'),remember:fields.has('remember'),op:recovery?'recover':activate?'activate':mode,token:activate?code:undefined})
   location.replace('/')
  }catch(err){setMessage((err as Error).message);wait(false)}
 }
 return <main className="entry"><div className="accessbox">
  <img src="/art/0.svg" className="accesscover" alt=""/>
  <form onSubmit={submit}>
   <div className="brand"><img src="/favicon.svg" width="32" height="32" alt=""/>Zen Projets</div>
   <div><h1>{recovery?'Récupérer mon compte':setup?'Créer l’espace de travail':mode==='reset'?'Réinitialiser mon mot de passe':activate?'Activer mon accès':'Connexion'}</h1>
   <p>{recovery?'Accès réservé au responsable de l’hébergement. Utilisez la clé temporaire du guide.':setup?'Configurez le premier compte. Vous pourrez ensuite inviter les trois autres membres.':mode==='reset'?'Saisissez votre e-mail et un nouveau mot de passe.':activate?'Choisissez votre mot de passe une seule fois. Ensuite, connectez-vous avec votre e-mail sur '+location.host+'.':code?'Ce lien a déjà servi ou a expiré. Si votre compte est activé, connectez-vous ci-dessous. Sinon, demandez une nouvelle invitation.':'Accédez à votre espace avec votre e-mail et votre mot de passe.'}</p></div>
   {recovery&&<label className="field">Clé de récupération<input name="key" type="password" autoComplete="off" minLength={32} placeholder="ZEN_RECOVERY_KEY" required/></label>}
   {setup&&<>
   <label className="field">Clé d’installation<input type="password" autoComplete="off" name="key" placeholder="Valeur de SETUP_KEY" required minLength={24} maxLength={1024}/></label>
   <label className="field">Nom affiché<input name="name" autoComplete="name" maxLength={50} placeholder="Prénom et nom" required/></label></>}
   <label className="field">Adresse e-mail<input type="email" name="email" autoComplete="username" placeholder="prenom@entreprise.fr" maxLength={254} required/></label>
   <label className="field">{login?'Mot de passe':'Nouveau mot de passe'}<span className="pwfield"><input type={visible?'text':'password'} name="password" autoComplete={login?'current-password':'new-password'} placeholder={login?'Votre mot de passe':'14 caractères minimum'} required minLength={login?1:14} maxLength={256}/><button type="button" className="icon" aria-label="Afficher ou masquer le mot de passe" onClick={()=>show(!visible)}>{visible?<EyeOff size={17}/>:<Eye size={17}/>}</button></span></label>
   {!login&&<label className="field">Confirmer le mot de passe<input type="password" name="repeat" autoComplete="new-password" minLength={14} maxLength={256} required/></label>}
   {setup&&<label className="row demochoice"><input name="demo" type="checkbox"/>Inclure les six projets d’exemple</label>}
   {!recovery&&<label className="row demochoice"><input name="remember" type="checkbox"/><span>Rester connecté 30 jours sur cet appareil<br/><small className="muted">À réserver à votre appareil personnel.</small></span></label>}
   {message&&<p role="alert" className="red">{message}</p>}
   <button type="submit" className="btn primary" disabled={busy}>{busy?'Validation…':recovery?'Enregistrer mon mot de passe':login?'Se connecter':setup?'Créer mon espace':mode==='reset'?'Enregistrer mon mot de passe':'Activer mon compte'}</button>
   {login&&<button type="button" className="textlink" onClick={()=>help(!advice)}>Mot de passe oublié ?</button>}
   {login&&advice&&<div className="info small">Pour un mot de passe oublié, demandez un lien de réinitialisation au responsable. Pour le compte responsable, suivez la procédure de récupération du guide d’hébergement.<br/><button type="button" className="textlink" onClick={()=>{setMessage('');recover(true)}}>Je suis le responsable</button></div>}
   {(activate||recovery)&&<a href="/" className="textlink">J’ai déjà un mot de passe · Se connecter</a>}
   <div className="zen-version">Zen Projets · Version {version}</div>
  </form>
 </div></main>
}
function Root(){
 const [state,set]=useState('loading')
 useEffect(()=>{const init=code?authRequest({op:'check-invite',token:code}):fetch('/api/session',{cache:'no-store'}).then(r=>r.json())
  init.then(v=>set(v.state||'retry')).catch(()=>set('retry'))},[])
 if(state==='app')return <App/>
 if(state==='loading')return <div className="loading"><span className="spinner"/></div>
 if(state==='missing')return <main className="entry"><div className="accessbox"><form><div className="brand"><img src="/favicon.svg" width="32" height="32" alt=""/>Zen Projets</div><h1>Installation à terminer</h1><p>Le responsable doit enregistrer la clé SETUP_KEY dans les variables du projet Netlify, puis lancer un nouveau déploiement.</p><button className="btn primary" type="button" onClick={()=>{if(code)history.replaceState(null,'','/#activer='+encodeURIComponent(code));location.reload()}}>Vérifier la configuration</button></form></div></main>
 if(state==='retry')return <div className="loading">Ouvrez l’adresse principale du site ou vérifiez le déploiement.<button className="btn" onClick={()=>{if(code)history.replaceState(null,'','/#activer='+encodeURIComponent(code));location.reload()}}>Réessayer</button></div>
 return <Login mode={state as 'setup'|'login'|'activate'|'reset'}/>
}
createRoot(document.getElementById('app')!).render(<Root/>)
