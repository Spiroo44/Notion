import {test} from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'

// Exercise the same TypeScript module bundled for the web app.
const source=await build({entryPoints:['client/filters.ts'],bundle:true,format:'esm',write:false,platform:'node',target:'node24'})
const {empty,toggleOption,countOptions,matcher,privateTask}=await import('data:text/javascript;base64,'+Buffer.from(source.outputFiles[0].contents).toString('base64'))
const day='2026-12-22'
const projects=new Map([['p1',{category:'Séminaire'}],['p2',{category:'Atelier'}]])
const task=(status,people=['m1'],project='p1',priority='normal')=>({kind:'task',project,status,priority,due:day,people})
const all=[task('planned'),task('active',['m1','m2'],'p2','high'),task('hold'),task('done'),task('active',['m3']),task('planned',[],null)]
const working=toggleOption(toggleOption(empty,'status','active'),'status','planned')

test('Mes tâches • deux statuts ou un seul, dans les deux sens',()=>{
 const mine=all.filter(t=>t.people.includes('m1'))
 const list=f=>mine.filter(matcher(f,day,projects)).map(t=>t.status)
 assert.deepEqual(list(working),['planned','active'])
 assert.deepEqual(list(toggleOption(working,'status','planned')),['active'])
 assert.deepEqual(list(toggleOption(working,'status','active')),['planned'])
 assert.equal(countOptions(working),2)
 assert.equal(countOptions(empty),0)
 assert.deepEqual(list(empty),['planned','active','hold','done'])
})

test('Toutes les tâches • les rubriques se combinent sans doublons',()=>{
 const combined={...working,person:['m1','m2'],priority:['high','normal'],project:['p1','p2'],category:['seminaire','atelier'],deadline:['today','late']}
 assert.deepEqual(all.filter(matcher(combined,day,projects)),[all[0],all[1]])
 assert.deepEqual(all.filter(matcher({...combined,priority:['high']},day,projects)),[all[1]])
 assert.deepEqual(all.filter(matcher({...working,project:['none'],person:['none']},day,projects)),[all[5]])
})

test('Mon espace • une tâche privée cochée est terminée',()=>{
 const t=done=>privateTask({done,due:day,priority:'high'},'m1')
 assert.ok(matcher(working,day,projects)(t(false)))
 assert.ok(!matcher(working,day,projects)(t(true)))
 assert.ok(matcher({...working,status:['active','done']},day,projects)(t(true)))
})
