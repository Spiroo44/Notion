import {build} from 'esbuild'
import {readFileSync, readdirSync, existsSync} from 'node:fs'
if(Number(process.versions.node.split('.')[0])!==24) throw new Error('Choisissez Node.js 24 dans Netlify.')
const migrations=readdirSync('sql').filter(x=>x.endsWith('.sql')).sort().map(name=>[name,readFileSync('sql/'+name,'utf8')])
if(migrations.length<5||!existsSync('site/index.html'))throw new Error('Archive incomplète. Vérifiez les dossiers sql et site.')
const common={bundle:true,format:'esm',target:'es2022',legalComments:'eof',charset:'utf8'}
await build({...common,entryPoints:['src/handler.mjs'],platform:'node',outfile:'backend/handler.mjs',define:{ZEN_MIGRATIONS:JSON.stringify(migrations)}})
await build({...common,entryPoints:['client/main.tsx'],platform:'browser',external:['/geist.woff2'],jsx:'automatic',minify:true,define:{'process.env.NODE_ENV':'"production"'},outfile:'site/app.js'})
console.log('Zen Projets • site et fonction prêts.')
