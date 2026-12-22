import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { timeContext, offsetMinutes, offsetLabel, localISO, localTimeToUTC, formatTime } from '../src/time.mjs'
import { Engine, applyCommand } from '../src/engine.mjs'
import { compile, print } from '../src/language.mjs'
import { runtimeMap } from '../src/runtime-view.mjs'
import { mapHTML, reportHTML, readProject, recordsCSV } from '../src/export.mjs'
const instant=Date.parse('2026-12-16T01:02:03Z'),actor={name:'Tester',roles:['operator'],admin:true}
function state(){const doc={version:'0.1',title:'Print proof',definitions:{operator:{kind:'role',title:'Operator'},sample:{kind:'record',type:'number'},n:{kind:'node',type:'action',role:'operator',instruction:'A human-readable instruction.'},M:{kind:'module',body:{use:'n'},conditioning:{default:'resume'}}},main:{body:{as:'fork',branch:{first:{use:'M'},second:{use:'M'}}},conditioning:{default:'resume'}}},project={entry:'main.protocol',files:{'main.protocol':print(doc)},assets:{}};return Engine.create(compile(project),project,{},instant)}
test('local times convert to UTC with signed whole-hour and fractional offsets',()=>{
 assert.equal(localTimeToUTC('2026-12-16T10:02:03','Asia/Tokyo'),'2026-12-16T01:02:03.000Z')
 assert.equal(localTimeToUTC('2026-12-16T06:47:03','Asia/Kathmandu'),'2026-12-16T01:02:03.000Z')
 assert.equal(offsetMinutes(instant,'Asia/Tokyo'),540)
 assert.equal(localISO(instant,'America/New_York'),'2026-12-15T20:02:03-05:00')
 assert.equal(offsetLabel(-210),'UTC-03:30');assert.match(formatTime(instant,'en','Asia/Tokyo'),/10:02:03 UTC\+09:00/)
})
test('daylight-saving gaps are rejected and repeated local times require an explicit offset',()=>{
 assert.throws(()=>localTimeToUTC('2026-03-08T02:30','America/New_York'),/time.nonexistent/)
 assert.throws(()=>localTimeToUTC('2026-11-01T01:30','America/New_York'),/time.ambiguous/)
 assert.equal(localTimeToUTC('2026-11-01T01:30','America/New_York','-04:00'),'2026-11-01T05:30:00.000Z')
 assert.equal(localTimeToUTC('2026-11-01T01:30','America/New_York','-05:00'),'2026-11-01T06:30:00.000Z')
 assert.throws(()=>localTimeToUTC('2026-02-30T10:00','Asia/Tokyo'),/time.nonexistent/)
})
test('events and record exports retain device and host zones while storing UTC timestamps',()=>{
 let s=state(),node=Object.values(s.tasks).find(x=>x.type==='node'),context=timeContext(instant,'Asia/Tokyo')
 s=applyCommand(s,{type:'record',task_id:node.id,spec:'sample',value:1.25,occurred_at:'2026-12-16T09:30:00+09:00',time_context:context},actor,instant+200)
 const record=s.records[0],event=s.history.find(x=>x.id===record.id)
 assert.equal(event.occurred_at,Date.parse('2026-12-16T00:30:00Z'));assert.equal(event.source_time_context.time_zone,'Asia/Tokyo');assert.equal(event.source_time_context.occurrence_offset_minutes,540)
 assert.equal(event.received_at,instant+200);assert.ok(event.received_time_context.time_zone);assert.deepEqual(record.time_context,event.source_time_context)
 const csv=recordsCSV(s,'sample');assert.match(csv,/2026-12-16T00:30:00.000Z/);assert.match(csv,/2026-12-16T09:30:00\+09:00/);assert.match(csv,/Asia\/Tokyo/)
 assert.throws(()=>applyCommand(s,{type:'note',text:'Invalid offset',time_context:{...context,offset_minutes:0}},actor,instant+300),/offset does not match/)
 assert.throws(()=>applyCommand(s,{type:'note',text:'Ambiguous API input',occurred_at:'2026-12-16T10:00:00'},actor,instant+300),/must include a UTC offset/)
 const legacy=structuredClone(s);delete legacy.time_context;for(const r of legacy.records){delete r.time_context;delete r.received_time_context}assert.match(reportHTML(legacy,'en'),/Original time zone was not recorded/)
})
test('expanded definition map binds every concurrent node to its own execution instance',()=>{
 const s=state(),nodes=[];function visit(n){if(n.kind==='node')nodes.push(n);if(n.child)visit(n.child);for(const x of n.items||[])visit(x.tree||x)}visit(runtimeMap(s,true))
 assert.equal(nodes.length,2);assert.equal(new Set(nodes.map(n=>n.taskId)).size,2);assert.ok(nodes.every(n=>n.instruction==='A human-readable instruction.'))
})
test('portrait documents include every authored instruction and route without source dumps',()=>{
 const project=readProject(fileURLToPath(new URL('../examples/collaborative/',import.meta.url))),program=compile(project),html=mapHTML(program,'en')
 assert.match(html,/@page\{size:A4 portrait/);assert.doesNotMatch(html,/<pre|landscape|print-tile|"kind"\s*:/)
 for(const d of Object.values(program.definitions).filter(d=>d.kind==='node'))assert.ok(html.includes(d.instruction.replaceAll('&','&amp;')),d.title)
 for(const label of ['Converging','Resume the outer sequence','Repair','count_limit'])if(label!=='Resume the outer sequence')assert.ok(html.includes(label),label)
 assert.ok(!html.includes('info(&quot;'));assert.match(html,/data-destination="Acquire"/)
})
test('both themes meet 4.5:1 contrast for primary, secondary and status text',()=>{
 const css=readFileSync(new URL('../public/style.css',import.meta.url),'utf8')
 const luminance=h=>{const c=h.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return c[0]*.2126+c[1]*.7152+c[2]*.0722}
 for(const mode of ['light','dark']){const block=(mode==='light'?css:css.slice(css.indexOf(':root[data-theme=dark]'))).split('}')[0],colors=Object.fromEntries([...block.matchAll(/--([\w-]+):(#\w+)/g)].map(m=>[m[1],m[2]]))
 for(const [a,b]of [['text','surface'],['muted','surface'],['muted','inset'],['accent','surface'],['accent','soft'],['green','green-soft'],['red','red-soft'],['amber','amber-soft'],['on-brand','brand'],['on-brand','accent-hover']]){const x=luminance(colors[a]),y=luminance(colors[b]),ratio=(Math.max(x,y)+.05)/(Math.min(x,y)+.05);assert.ok(ratio>=4.5,mode+' '+a+'/'+b+': '+ratio)}
 }
})

const trees=html=>html.match(/<svg\b[\s\S]*?<\/svg>/g)||[]
test('print maps and execution reports contain offline vector trees without paper labels',()=>{
 const p=compile(readProject(fileURLToPath(new URL('../examples/collaborative/',import.meta.url))))
 for(const lang of ['zh','en']){
   const map=mapHTML(p,lang),s=state(),report=reportHTML(s,lang)
   for(const html of [map,report]){
     assert.match(html,/@page\{size:A4 portrait/)
     assert.doesNotMatch(html,/210\s*×\s*297|A4\s*·/)
     assert.match(trees(html)[0],/<path d="M/)
   }
   const svg=trees(map).join('')
   assert.match(svg,/<a href="#Acquire">/)
   assert.match(svg,/correctable/)
   assert.match(svg,lang==='en'?/Main workflow/:/主流程/)
   const path=trees(report).join('')
   for(const n of Object.values(s.tasks).filter(x=>x.type==='node'))assert.ok(path.includes(n.id))
   assert.match(path,lang==='en'?/Execution/:/执行路径/)
 }
})
test('long modules split across sheets with every step retained and titles escaped',()=>{
 const p=state().program
 p.definitions.M.body={sequence:Array.from({length:70},()=>({use:'n'}))}
 p.definitions.n.title='A < B & C'
 const svgs=trees(mapHTML(p,'en'))
 assert.ok(svgs.length>3)
 assert.equal((svgs.join('').match(/A &lt; B &amp; C/g)||[]).length,70)
 for(const svg of svgs)assert.ok(Number(svg.match(/viewBox="0 0 700 (\d+)"/)[1])<=733)
})
