import {emptyItem,shift,today,sampleTypes,type Item,type Priority,type Stage} from '../client/model'

export function examples(){
 const day=today(), now=Date.now(), rows:Item[]=[]
 const project = (title:string,cover:number,status:Stage,priority:Priority,team:number[],days:number,notes:string,done:number,tasks:string[])=>{
  const id='ex-p'+cover, created=now-cover*100
  const people=team.map(n=>'m'+n)
  const due=shift(day,days)
  const start=shift(day,status==='planned'?4:status==='done'?-34:-15)
  rows.push({...emptyItem('project'),id,title,status,priority,people,cover,category:sampleTypes[cover],eventDate:due,star:[0,1,2].includes(cover),start,due,notes,sample:true,version:1,created,updated:created})
  tasks.forEach((name,n)=>{
   const completed=n<done
   const date=completed?shift(day,Math.min(-1,days)-done+n):shift(day,Math.max(0,days-2*(tasks.length-n-1)))
   rows.push({...emptyItem('task'),title:name,id:id+'t'+n,status:completed?'done':n===done&&status==='active'?'active':'planned',
    priority:n===done?priority:'normal',project:id,people:[people[n%people.length]],due:date,
    sample:true,version:1,created:created-n-1,updated:created-n-1})
  })
 }
 project('Séminaire à la montagne',0,'active','high',[1,2,3],12,
 'Deux journées de séminaire dans les Alpes pour 60 personnes. Prévoir un parcours en équipe et une activité en salle en cas de neige.',5,[
 'Valider le budget du séjour','Réserver les chambres','Confirmer le transport','Choisir les activités en équipe','Envoyer le programme aux participants','Finaliser le plan des salles','Préparer les badges','Vérifier le matériel au départ'])
 project('Festival en plein air',1,'active','normal',[2,4],24,
 'Une scène extérieure et un espace de restauration. Coordonner les artistes, la régie et les équipes d’accueil.',3,[
 'Repérer le site','Confirmer la programmation','Définir les horaires de montage','Réunir les fiches techniques','Valider le plan de scène','Préparer le planning des bénévoles','Organiser les balances'])
 project('Rallye Colibri',2,'planned','normal',[3,1],36,
 'Concevoir un rallye nature pour sensibiliser les équipes à la biodiversité, à l’énergie et à la réduction des déchets.',0,[
 'Repérer les points d’étape','Rédiger les défis de la patrouille','Créer le carnet de route','Paramétrer les tablettes','Tester le parcours'])
 project('Régate d’équipe',3,'hold','low',[4,3],30,
 'Sortie en voilier sur la côte atlantique. En attente de la confirmation du nombre de bateaux disponibles.',2,[
 'Contacter le club nautique','Demander un devis','Confirmer les bateaux','Répartir les équipages','Réserver le déjeuner','Valider la feuille de route'])
 project('La Balade Nantaise',4,'active','high',[1,4,2],5,
 'Jeu de piste dans Nantes. Préparer les étapes sur l’île de Nantes et finaliser les énigmes pour les équipes.',6,[
 'Définir le parcours','Choisir les points photos','Écrire les questions','Intégrer les indices','Tester les balises','Réserver le point de rendez-vous','Imprimer les feuilles de route','Briefer les animateurs'])
 project('Soirée Espace',5,'done','normal',[2,3],-3,
 'Cinq planètes, cinq défis. L’équipe a organisé la soirée et réuni les retours des participants.',6,[
 'Sélectionner les jeux','Commander les décors','Monter le photobooth','Réaliser le fil conducteur','Animer la soirée','Envoyer le bilan'])
 ;['Faire l’inventaire des tablettes','Planifier la réunion d’équipe','Actualiser le catalogue des animations','Classer les devis fournisseurs'].forEach((title,n)=>{
  rows.push({...emptyItem('task'),id:'ex-i'+n,title,status:n===1?'active':'planned',people:['m'+(n+1)],due:shift(day,n),priority:n===0?'high':'normal',
  sample:true,version:1,created:now-1000-n,updated:now-1000-n})
 })
 return rows
}
