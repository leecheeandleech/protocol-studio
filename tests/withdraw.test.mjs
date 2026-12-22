import test from 'node:test'
import assert from 'node:assert/strict'
import {readProject,runEntries} from '../src/export.mjs'
import {compile} from '../src/language.mjs'
import {Engine,applyCommand,publicState} from '../src/engine.mjs'
import {nextSummary} from '../src/runtime-view.mjs'
import {fileURLToPath} from 'node:url'
const project=readProject(fileURLToPath(new URL('../examples/collaborative',import.meta.url)))
const program=compile(project)
const host={name:'Host',roles:[],admin:true}
const operator={name:'Op',roles:['operator']}
function demo(){
 let s=Engine.create(program,project,{},100000)
 const node=k=>Object.values(s.tasks).findLast(x=>x.definition===k)
 function cmd(c,a=host){s=applyCommand(s,{epoch:s.epoch||0,...c},a,s.now+100)}
 const send=(type,k,extra={})=>cmd({type,task_id:node(k).id,...extra})
 const undo=(k,mode='amend')=>send('withdraw',k,{mode,reason:'misread',expected_revision:s.revision})
 const update=(name,value)=>({name,value,expected_revision:Object.values(s.information).findLast(x=>x.name===name).revision})
 const prep=()=>{
   send('start','setup_equipment');send('complete','setup_equipment')
   send('complete','observer_ready',{outcome:'ready',updates:[update('signal_status','good')]})
 }
 return {get s(){return s},node,cmd,send,undo,update,prep}
}
test('wrong decision blocking convergence can be withdrawn and replaced using a new id',()=>{
 const d=demo()
 assert.equal(nextSummary(d.s,d.node('setup_equipment')),'判断装置状态')
 d.prep()
 const old=d.node('inspect_equipment').id
 d.send('complete','inspect_equipment',{outcome:'unavailable'})
 assert.ok(d.s.history.some(e=>e.type==='convergence.blocked'))
 const log=structuredClone(d.s.history)
 d.undo('inspect_equipment')
 assert.notEqual(d.node('inspect_equipment').id,old)
 assert.deepEqual(d.s.history.slice(0,log.length),log)
 assert.equal(d.s.archive[0].tasks.find(x=>x.id===old).outcome,'unavailable')
 assert.equal(d.node('observer_ready').status,'completed')
 d.send('complete','inspect_equipment',{outcome:'ready'})
 assert.equal(d.node('verify_config').status,'ready')
 d.undo('inspect_equipment')
 d.send('complete','inspect_equipment',{outcome:'correctable'})
 assert.equal(d.node('repair_equipment').status,'ready')
 d.undo('setup_equipment','repeat')
 assert.equal(d.node('setup_equipment').started_at,undefined)
 assert.throws(()=>d.send('complete','setup_equipment'),/START/)
 assert.equal(d.node('repair_equipment'),undefined)
 assert.ok(runEntries(d.s)['withdrawals.json'])
 assert.equal(publicState(d.s).frames,undefined)
})
test('live downstream work remains pending until a real stop is acknowledged',()=>{
 const d=demo();d.prep();d.send('complete','inspect_equipment',{outcome:'correctable'})
 d.send('start','repair_equipment')
 const id=d.node('repair_equipment').id
 d.undo('inspect_equipment')
 assert.equal(d.s.pending_stops[0].id,id)
 assert.throws(()=>d.send('complete','inspect_equipment',{outcome:'ready'}),/stop/)
 d.cmd({type:'ack_stop',stop_id:id,reason:'confirmed'})
 d.send('complete','inspect_equipment',{outcome:'ready'})
 assert.equal(d.node('verify_config').status,'ready')
})
test('later loop evidence remains archived while the corrected decision activates review',()=>{
 const d=demo();d.prep();d.send('complete','inspect_equipment',{outcome:'ready'})
 d.send('complete','verify_config',{outcome:'pass'})
 d.send('start','observe_signal')
 for(const id of ['first','second']){
   d.send('start','take_sample')
   d.send('complete','take_sample',{records:[{spec:'sample',value:{sample_id:id,value:1}}],updates:[d.update('sample_quality','usable')]})
   if(id==='first')d.send('complete','target_check',{outcome:'reported',updates:[d.update('target_reached',false)]})
 }
 d.cmd({type:'withdraw',task_id:Object.values(d.s.tasks).find(t=>t.definition==='target_check'&&t.status==='completed').id,expected_revision:d.s.revision,reason:'wrong target',mode:'amend'})
 assert.equal(d.node('observe_signal').status,'active')
 assert.equal(d.s.records.filter(r=>!r.withdrawn_by).length,1)
 assert.doesNotMatch(runEntries(d.s)['records/sample.csv'],/second/)
 d.send('complete','target_check',{outcome:'reported',updates:[d.update('target_reached',true)]})
 assert.equal(d.node('review_results').status,'ready')
 d.send('complete','review_results',{records:[{spec:'review_text',value:'checked'}]})
 d.send('complete','observe_signal');d.send('complete','close_run')
 assert.equal(d.s.status,'completed')
 d.undo('close_run');assert.equal(d.s.status,'running')
 d.send('complete','close_run');assert.equal(d.s.status,'completed')
})
test('old v0.2 events reconstruct and amend, keeping the original explicit start',()=>{
 const d=demo();d.prep();delete d.s.frames;delete d.s.epoch
 const start=d.node('setup_equipment').started_at
 d.undo('setup_equipment')
 assert.equal(d.node('setup_equipment').started_at,start)
 d.send('complete','setup_equipment')
 assert.equal(d.node('inspect_equipment').status,'ready')
})
test('recorder, correction, read-only, withdrawal, stale preview and stale terminal boundaries',()=>{
 const d=demo();d.prep()
 const task_id=d.node('setup_equipment').id
 const rec={type:'record',task_id,spec:'review_text',value:'late'}
 assert.throws(()=>d.cmd(rec),/reason/)
 d.cmd({...rec,reason:'delay'},{name:'R',roles:[],permissions:['record']})
 const fix={type:'correct',event_id:d.s.records[0].id,expected_revision:1,value:'fixed',reason:'error'}
 assert.throws(()=>d.cmd(fix,operator),/original/)
 d.cmd(fix,{...operator,permissions:['correct']})
 const c={type:'withdraw',task_id,mode:'amend',expected_revision:d.s.revision,reason:'typo'}
 assert.throws(()=>d.cmd(c,operator),/permission/)
 assert.throws(()=>d.cmd({...c,reason:' '}),/reason/)
 assert.throws(()=>d.cmd({type:'note',text:'x'},{...operator,readonly:true}),/Read-only/)
 d.cmd({type:'note',text:'x'})
 assert.throws(()=>d.cmd(c),/changed/)
 d.cmd({...c,expected_revision:d.s.revision},{...operator,permissions:['withdraw']})
 assert.throws(()=>d.cmd({type:'note',text:'x',epoch:0}),/changed/)
})

test('failed explicit step can be reopened and completed without duplicating its start',()=>{
 const d=demo()
 d.send('start','setup_equipment')
 d.send('fail','setup_equipment',{reason:'mistake'})
 d.undo('setup_equipment')
 d.send('complete','setup_equipment')
 assert.equal(d.node('inspect_equipment').status,'ready')
 assert.equal(d.s.history.filter(e=>e.type==='node.started').length,1)
})
test('an acknowledgement after exit may be corrected without reopening the discarded branch',()=>{
 const d=demo()
 d.send('start','setup_equipment')
 d.cmd({type:'update',updates:[d.update('halt_requested',true)]})
 assert.ok(d.node('setup_equipment').stop_requested)
 d.send('interrupt','setup_equipment',{reason:'old report'})
 assert.throws(()=>d.undo('setup_equipment','repeat'),/closed path/)
 d.undo('setup_equipment')
 assert.ok(d.node('setup_equipment').stop_requested)
 d.send('complete','setup_equipment')
 assert.equal(d.node('inspect_equipment'),undefined)
 assert.equal(d.node('close_run').status,'ready')
})
test('a recorder can correct a reported time with a reason and retain the old timestamp',()=>{
 const d=demo();d.prep()
 const task_id=d.node('setup_equipment').id
 d.cmd({type:'note',task_id,text:'log',reason:'late',occurred_at:100005})
 const note=d.s.notes[0]
 d.cmd({type:'correct',event_id:note.id,expected_revision:1,value:'log',reason:'wrong time',occurred_at:100010})
 assert.equal(d.s.notes[0].occurred_at,100010)
 assert.equal(d.s.history.find(e=>e.type==='entry.corrected').payload.previous_time,100005)
})
