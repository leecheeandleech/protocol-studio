import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFileSync, mkdtempSync, rmSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startServer } from '../server.mjs'
import { print } from '../src/language.mjs'
const WORK=fileURLToPath(new URL('../.test-work/',import.meta.url))
mkdirSync(WORK,{recursive:true})
const project={entry:'main.protocol',files:{'main.protocol':print({version:'0.1',title:'Network test',definitions:{operator:{kind:'role'},observer:{kind:'role'},x:{kind:'information',type:'number',initial:0,writers:['operator']},note:{kind:'record',type:'string'},step:{kind:'node',type:'action',role:'operator',instruction:'Report completion'},M:{kind:'module',body:{use:'step'},conditioning:{default:'resume'}}},main:{body:{use:'M'},conditioning:{default:'resume'}}})},assets:{}}
async function setup(dbPath=':memory:') {const app=startServer({dbPath,hostKey:'test-host-key',port:0,host:'127.0.0.1',quiet:true});await once(app.server,'listening');const base='http://127.0.0.1:'+app.server.address().port;return{...app,base}}
async function call(app,path,body,cookie,method=body?'POST':'GET'){const r=await fetch(app.base+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),'Content-Type':'application/json','Accept-Language':'en'},...(body?{body:JSON.stringify(body)}:{})});const result=await r.json();return{status:r.status,data:result,cookie:r.headers.get('set-cookie')?.split(';')[0]}}
async function hostRun(app){const login=await call(app,'/api/login',{key:'test-host-key'});const cookie=login.cookie;const p=await call(app,'/api/projects',{project},cookie);assert.equal(p.status,201);const r=await call(app,'/api/runs',{project_id:p.data.id},cookie);assert.equal(r.status,201);return{cookie,id:r.data.id,projectId:p.data.id,state:r.data.state}}

test('HTTP: authentication, trusted role bindings, idempotent retry and atomic persistence',async()=>{const app=await setup();try{
 const {cookie,id,state}=await hostRun(app),task=Object.values(state.tasks).find(t=>t.type==='node')
 assert.equal((await call(app,'/api/runs/'+id)).status,403)
 const invitation=await call(app,'/api/runs/'+id+'/invitations',{name:'Observer',roles:['observer']},cookie)
 const participant=await call(app,'/api/login',{key:invitation.data.code})
 const denied=await call(app,'/api/runs/'+id+'/commands',{request_id:'forged-role',command:{type:'complete',task_id:task.id,actor:{admin:true,roles:['operator']}}},participant.cookie)
 assert.equal(denied.status,409)
 const packet={request_id:'exactly-once',command:{type:'complete',task_id:task.id,expected_status:'ready'}}
 const first=await call(app,'/api/runs/'+id+'/commands',packet,cookie);assert.equal(first.status,200)
 const after=(await call(app,'/api/runs/'+id,null,cookie)).data.state
 const retry=await call(app,'/api/runs/'+id+'/commands',packet,cookie);assert.equal(retry.data.duplicate,true)
 assert.equal((await call(app,'/api/runs/'+id,null,cookie)).data.state.history.length,after.history.length)
 assert.equal((await call(app,'/api/runs/'+id+'/commands',{request_id:'exactly-once',command:{type:'note',text:'different'}},cookie)).status,409)
 assert.equal(app.db.prepare('SELECT count(*) AS n FROM events WHERE run_id=?').get(id).n,after.history.length)
 assert.equal(after.status,'completed')
 const archive=await fetch(app.base+'/api/runs/'+id+'/export',{headers:{Cookie:cookie}});assert.equal(archive.status,200);assert.equal(Buffer.from(await archive.arrayBuffer()).readUInt32LE(0),0x04034b50)
 }finally{await app.close()}})
test('HTTP: concurrent stale writes produce one commit and one explicit conflict',async()=>{const app=await setup();try{const{cookie,id}=await hostRun(app);const packets=[1,2].map(value=>({request_id:'update-'+value,command:{type:'update',updates:[{name:'x',value,expected_revision:0}]}}));const responses=await Promise.all(packets.map(p=>call(app,'/api/runs/'+id+'/commands',p,cookie)));assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);const s=(await call(app,'/api/runs/'+id,null,cookie)).data.state;assert.equal(s.information['run:x'].revision,1);assert.equal(s.history.filter(e=>e.type==='information.updated').length,1)}finally{await app.close()}})
test('HTTP: browser synchronization emits revision changes and supports reconnect snapshots',async()=>{const app=await setup();let reader;try{const{cookie,id}=await hostRun(app);const response=await fetch(app.base+'/api/runs/'+id+'/stream',{headers:{Cookie:cookie}});assert.equal(response.headers.get('content-type'),'text/event-stream');reader=response.body.getReader();assert.match(new TextDecoder().decode((await reader.read()).value),/event: change/);await call(app,'/api/runs/'+id+'/commands',{request_id:'note',command:{type:'note',text:'shared annotation'}},cookie);const update=new TextDecoder().decode((await reader.read()).value);assert.match(update,/revision/);const state=(await call(app,'/api/runs/'+id,null,cookie)).data.state;assert.equal(state.notes[0].text,'shared annotation')}finally{if(reader)await reader.cancel();await app.close()}})
test('HTTP: definition edits cannot mutate the snapshot of an existing Run',async()=>{const app=await setup();try{const{cookie,id,projectId}=await hostRun(app);const changed=structuredClone(project);changed.files['main.protocol']=changed.files['main.protocol'].replace('Network test','Changed protocol');assert.equal((await call(app,'/api/projects/'+projectId,{project:changed,expected_revision:1},cookie,'PUT')).status,200);assert.equal((await call(app,'/api/runs/'+id,null,cookie)).data.state.program.title,'Network test');const cross=await fetch(app.base+'/api/runs/'+id+'/commands',{method:'POST',headers:{Cookie:cookie,Origin:'http://unrelated.example','Content-Type':'application/json','Accept-Language':'en'},body:JSON.stringify({request_id:'x',command:{type:'note',text:'x'}})});assert.equal(cross.status,403)}finally{await app.close()}})
test('HTTP: restart restores exact execution identities, records, history and retry receipts',async()=>{const dir=mkdtempSync(path.join(WORK,'protocol-restart-'));const database=path.join(dir,'test.sqlite');let app=await setup(database);try{const{cookie,id,state}=await hostRun(app);const task=Object.values(state.tasks).find(t=>t.type==='node');const packet={request_id:'survives-restart',command:{type:'record',spec:'note',value:'durable record',task_id:task.id}};await call(app,'/api/runs/'+id+'/commands',packet,cookie);const before=(await call(app,'/api/runs/'+id,null,cookie)).data.state;await app.close();app=await setup(database);const login=await call(app,'/api/login',{key:'test-host-key'});const after=(await call(app,'/api/runs/'+id,null,login.cookie)).data.state;assert.deepEqual(after.tasks,before.tasks);assert.deepEqual(after.history,before.history);assert.deepEqual(after.records,before.records);assert.equal((await call(app,'/api/runs/'+id+'/commands',packet,login.cookie)).data.duplicate,true)}finally{await app.close();const resolved=path.resolve(dir);assert.ok(resolved.startsWith(path.resolve(WORK)+path.sep));rmSync(resolved,{recursive:true,force:true})}})

test('HTTP: stored legacy project sources migrate with a backup while historical run snapshots remain byte-exact',async()=>{
 const dir=mkdtempSync(path.join(WORK,'protocol-migration-')),database=path.join(dir,'test.sqlite');let app=await setup(database)
 try{
  const {cookie,id,projectId}=await hostRun(app)
  const original=app.db.prepare('SELECT * FROM projects WHERE id=?').get(projectId),data=JSON.parse(original.json)
  data.project.files['main.protocol']=data.project.files['main.protocol'].replace(/,\n/g,'\n')
  const legacyJSON=JSON.stringify(data)
  app.db.prepare('UPDATE projects SET json=? WHERE id=?').run(legacyJSON,projectId)
  const oldRun=JSON.parse(app.db.prepare('SELECT json FROM runs WHERE id=?').get(id).json)
  oldRun.project=structuredClone(data.project);oldRun.engine_version='0.1.0'
  app.db.prepare('UPDATE runs SET json=? WHERE id=?').run(JSON.stringify(oldRun),id)
  await app.close();app=await setup(database)
  const row=app.db.prepare('SELECT * FROM projects WHERE id=?').get(projectId),migrated=JSON.parse(row.json)
  assert.equal(row.revision,original.revision+1);assert.ok(migrated.project.files['main.protocol'].includes(',\n'))
  assert.equal(app.db.prepare('SELECT json FROM project_source_backups WHERE id=? AND revision=?').get(projectId,original.revision).json,legacyJSON)
  const restored=JSON.parse(app.db.prepare('SELECT json FROM runs WHERE id=?').get(id).json)
  assert.deepEqual(restored.project,oldRun.project);assert.deepEqual(restored.history,oldRun.history);assert.equal(restored.engine_version,'0.1.0')
 }finally{await app.close();const resolved=path.resolve(dir);assert.ok(resolved.startsWith(path.resolve(WORK)+path.sep));rmSync(resolved,{recursive:true,force:true})}
})
test('HTTP: diagnostics and printable views follow the requested language',async()=>{
 const app=await setup()
 try{
  const {cookie,id,projectId}=await hostRun(app)
  const zhLogin=await fetch(app.base+'/api/login',{method:'POST',headers:{'Content-Type':'application/json','Accept-Language':'zh'},body:JSON.stringify({key:'wrong'})})
  assert.match((await zhLogin.json()).error,/密钥.*无效/)
  const enLogin=await fetch(app.base+'/api/login',{method:'POST',headers:{'Content-Type':'application/json','Accept-Language':'en'},body:JSON.stringify({key:'wrong'})})
  assert.equal(/[\u3400-\u9fff]/.test((await enLogin.json()).error),false)
  for(const route of ['/api/projects/'+projectId+'/map?lang=en','/api/runs/'+id+'/report?lang=en']){
   const response=await fetch(app.base+route,{headers:{Cookie:cookie}}),html=await response.text();assert.equal(response.status,200);assert.match(html,/<html lang="en">/);assert.equal(/[\u3400-\u9fff]/.test(html),false)
  }
  const bad={...project,files:{'main.protocol':'protocol { version:"0.1" definitions:{} }'}}
  const response=await fetch(app.base+'/api/validate',{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json','Accept-Language':'zh'},body:JSON.stringify({project:bad})})
  assert.match((await response.json()).error,/逗号/)
 }finally{await app.close()}
})

test('v0.3 preview is read only, scoped access and withdrawal survive service restart',async()=>{
 const folder=mkdtempSync(path.join(WORK,'revise-')),file=path.join(folder,'test.sqlite')
 let app=await setup(file)
 try{
 const {cookie,id,state}=await hostRun(app),url='/api/runs/'+id
 const task_id=Object.values(state.tasks).find(t=>t.type==='node').id
 const access=async opts=>{
   const invite=await call(app,url+'/invitations',{name:'Tester',roles:[],...opts},cookie)
   return (await call(app,'/api/login',{key:invite.data.code})).cookie
 }
 const viewer=await access({readonly:true}),writer=await access({permissions:['record']}),reviewer=await access({permissions:['withdraw']})
 const packet={request_id:'one',command:{type:'complete',task_id}}
 assert.equal((await call(app,url+'/commands',packet,viewer)).status,409)
 assert.equal((await call(app,url+'/commands',packet,writer)).status,200)
 const cmd={type:'withdraw',task_id,expected_revision:1,mode:'repeat',reason:'wrong'}
 assert.equal((await call(app,url+'/preview',cmd,writer)).status,409)
 const pre=await call(app,url+'/preview',cmd,reviewer)
 assert.deepEqual(pre.data.impact.affected,[task_id])
 assert.equal((await call(app,url,null,cookie)).data.state.status,'completed')
 const body={request_id:'undo',command:cmd}
 assert.equal((await call(app,url+'/commands',body,reviewer)).status,200)
 await app.close();app=await setup(file)
 assert.equal((await call(app,url+'/commands',body,reviewer)).data.duplicate,true)
 const after=(await call(app,url,null,cookie)).data.state
 assert.equal(after.epoch,1);assert.equal(after.status,'running')
 assert.equal(after.history.filter(e=>e.type==='node.withdrawn').length,1)
 assert.equal(app.db.prepare('SELECT COUNT(*) n FROM events WHERE run_id=?').get(id).n,after.history.length)
 }finally{await app.close();rmSync(folder,{recursive:true,force:true})}
})

test('HTTP: favicon, brand color and version agree across the public page and service',async()=>{
 const app=await setup()
 try{
   const html=await (await fetch(app.base+'/')).text()
   assert.match(html,/<link rel="icon"[^>]*href="\/favicon\.svg"/)
   assert.match(html,/<meta name="theme-color" content="#1e99ff"/)
   const icon=await fetch(app.base+'/favicon.svg')
   assert.equal(icon.status,200)
   assert.match(icon.headers.get('content-type'),/^image\/svg\+xml/)
   assert.match(await icon.text(),/fill="#1e99ff"/)
   const styles=await (await fetch(app.base+'/style.css')).text()
   for(const selector of [':root{',':root[data-theme=dark]{'])
     assert.match(styles.split(selector)[1].split('}')[0],/--brand:#1e99ff;/)
   const version=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version
   assert.equal((await call(app,'/api/health')).data.version,version)
   assert.equal((await hostRun(app)).state.engine_version,version)
 }finally{await app.close()}
})
