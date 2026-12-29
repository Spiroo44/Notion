import {build} from 'esbuild'
import {readFileSync, readdirSync, existsSync} from 'node:fs'
if(Number(process.versions.node.split('.')[0])!==24) throw new Error('Choisissez Node.js 24 dans Netlify.')
const migrations=readdirSync('sql').filter(x=>x.endsWith('.sql')).sort().map(name=>[name,readFileSync('sql/'+name,'utf8')])
if(!existsSync('sql/0007_project_positions.sql'))throw Error('Ajoutez le fichier sql/0007_project_positions.sql pour enregistrer l’ordre des projets.')
if(!existsSync('sql/0006_subtasks.sql'))throw Error('Mise à jour des sous-tâches incomplète. Vérifiez le dossier sql.')
if(!existsSync('sql/0005_completed_tasks.sql')||!existsSync('netlify/functions/zen-entretien.mjs'))throw Error('Mise à jour des tâches incomplète. Ajoutez les dossiers sql et netlify à la racine du dépôt.')
if(migrations.length<5||!existsSync('site/index.html'))throw new Error('Archive incomplète. Vérifiez les dossiers sql et site.')
const common={bundle:true,format:'esm',target:'es2022',legalComments:'eof',charset:'utf8'}
await build({...common,entryPoints:['src/handler.mjs'],platform:'node',outfile:'backend/handler.mjs',define:{ZEN_MIGRATIONS:JSON.stringify(migrations)}})
const web=await build({...common,metafile:true,entryPoints:['client/main.tsx'],platform:'browser',external:['/geist.woff2'],jsx:'automatic',minify:true,define:{'process.env.NODE_ENV':'"production"'},outfile:'site/app.js'})
const {version}=JSON.parse(readFileSync('package.json','utf8'))
for(const file of ['client/project-drag.tsx','client/project-drag.css','client/project-order.ts','client/filters.ts','client/task-filters.tsx','client/task-filters.css','client/subtasks.tsx','client/subtasks.css']){
 if(!web.metafile.inputs[file])throw Error('Version incomplète. Vérifiez le dossier client et la présence de '+file)
}
if(!readFileSync('site/index.html','utf8').includes('/app.js?v='+version+'"'))throw Error('Vérifiez que site/index.html et package.json proviennent de la même version.')
console.log('Zen Projets '+version+' • ordre manuel des projets • site et fonctions prêts.')
