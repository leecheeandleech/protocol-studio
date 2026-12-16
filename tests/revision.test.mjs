import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, print, compile, migrateProject } from '../src/language.mjs'
import { Engine, applyCommand } from '../src/engine.mjs'
import { modulePanels, runtimeMap } from '../src/runtime-view.mjs'
import { t, codeLabel, diagnostic } from '../src/i18n.mjs'
import { mapHTML, reportHTML } from '../src/export.mjs'
const actor={name:'Verifier',roles:['operator'],admin:true}
const node=(extra={})=>({kind:'node',type:'action',role:'operator',instruction:'Describe the operation.',...extra})
const mod=body=>({kind:'module',title:'Module title',body,conditioning:{default:'resume'}})
function fixture(definitions,body,main={}){const doc={version:'0.1',title:'English protocol title',definitions:{operator:{kind:'role',title:'Operator'},...definitions},main:{body,conditioning:{default:'resume'},...main}},project={entry:'main.protocol',files:{'main.protocol':print(doc)},assets:{}};return Engine.create(compile(project),project,{},1000)}
const nodes=s=>Object.values(s.tasks).filter(x=>x.type==='node'&&['ready','active'].includes(x.status)&&!x.control_done)
const send=(s,command)=>applyCommand(s,command,actor,s.now+100)

test('commas are mandatory for object entries and array elements, including across whitespace and comments',()=>{
 for(const source of ['protocol { a:1 b:2 }','protocol { a:1\n b:2 }','protocol { a:1\t b:2 }','protocol { a:1 /* gap */ b:2 }','protocol { a:[1 2] }','protocol { a:[{} {}] }'])assert.throws(()=>parse(source),/Expected comma/)
 assert.deepEqual(parse('protocol { a: 1, /* comment */ b: [2, 3] }'),{a:1,b:[2,3]})
})
test('JSON-like delimiter rules reject sparse, leading, trailing and doubled commas',()=>{
 for(const source of ['protocol {,a:1}','protocol {a:1,}','protocol {a:1,,b:2}','protocol {a:[,1]}','protocol {a:[1,,2]}','protocol {a:[1,]}'])assert.throws(()=>parse(source))
})
test('strict printer round-trips nested strings containing literal commas',()=>{
 const doc={version:'0.1',description:'a,b, c',items:[{name:'x,y'},true,false,2]};const source=print(doc)
 assert.deepEqual(parse(source),doc);assert.deepEqual(parse(source.replace(/\n/g,' ')),doc)
})
test('legacy conversion is explicit, preserves protocol values and returns strictly parseable files',()=>{
 const legacy={entry:'main.protocol',files:{'main.protocol':'protocol { version:"0.1" title:"原始标题,a" definitions:{} main:{body:{sequence:[]} conditioning:{default:"resume"}} }'},assets:{}}
 assert.throws(()=>compile(legacy),/Expected comma/)
 const result=migrateProject(legacy);assert.deepEqual(result.changed,['main.protocol']);assert.equal(compile(result.project).title,'原始标题,a');assert.equal(legacy.files['main.protocol'].includes('version:"0.1" title:'),true);assert.deepEqual(migrateProject(result.project).changed,[])
})
test('each active module instance owns its records and notes even when definitions are reused',()=>{
 let s=fixture({r:{kind:'record',type:'string'},n:node(),M:mod({use:'n'})},{as:'fork',branch:{a:{use:'M'},b:{use:'M'}}})
 let panels=modulePanels(s);assert.equal(panels.length,2);assert.notEqual(panels[0].id,panels[1].id)
 const first=panels[0].id,second=panels[1].id
 s=send(s,{type:'note',task_id:first,text:'First module only'})
 s=send(s,{type:'record',task_id:second,spec:'r',value:'Second module only'})
 panels=modulePanels(s);assert.equal(panels.find(x=>x.id===first).notes.length,1);assert.equal(panels.find(x=>x.id===first).records.length,0);assert.equal(panels.find(x=>x.id===second).notes.length,0);assert.equal(panels.find(x=>x.id===second).records.length,1)
})
test('candidate-body panels replace their caller panel without inheriting caller evidence',()=>{
 let s=fixture({a:node(),b:node(),A:{...mod({use:'a'}),conditioning:{default:{use:'B'}}},B:mod({use:'b'})},{use:'A'})
 const a=modulePanels(s)[0];s=send(s,{type:'note',task_id:a.id,text:'Caller note'});s=send(s,{type:'complete',task_id:nodes(s)[0].id})
 const panels=modulePanels(s);assert.deepEqual(panels.map(p=>p.module.definition),['B']);assert.equal(panels[0].notes.length,0)
})
test('physically unconfirmed operations retain their module panel after a monitored exit',()=>{
 let s=fixture({halt:{kind:'information',type:'boolean',initial:false},n:node({lifecycle:'explicit'}),A:mod({use:'n'})},{use:'A'},{monitoring:{select:'info("halt")',cases:[{is:true,then:{exit:'stop'}}],default:'continue'}})
 const id=nodes(s)[0].id;s=send(s,{type:'start',task_id:id});s=send(s,{type:'update',updates:[{name:'halt',value:true,expected_revision:0}]})
 assert.equal(s.status,'completed_pending_ack');assert.equal(modulePanels(s).length,1);assert.equal(modulePanels(s)[0].unresolved,true)
 s=send(s,{type:'interrupt',task_id:id,reason:'Confirmed physical stop'});assert.equal(modulePanels(s).length,0)
})
test('the live map binds repeated definitions to exact execution IDs and retains pending locations',()=>{
 const s=fixture({n:node(),M:mod({use:'n'})},{sequence:[{as:'fork',branch:{a:{use:'M'},b:{use:'M'}}},{converge:['fork.a','fork.b']},{use:'M'}]})
 const result=[];function walk(x){if(x.kind==='module')result.push(x);for(const y of x.items||[])walk(y.tree||y);if(x.child)walk(x.child)}walk(runtimeMap(s))
 assert.equal(result.length,3);assert.equal(new Set(result.filter(x=>x.taskId).map(x=>x.taskId)).size,2);assert.equal(result.at(-1).status,'pending')
})
test('application catalogs have separate languages while arbitrary protocol content remains untouched',()=>{
 assert.equal(t('app.title','zh'),'实验流程工作台');assert.equal(t('app.title','en'),'Protocol Studio');assert.equal(t('自定义实验标题','en'),'自定义实验标题')
 assert.equal(codeLabel('completed','zh'),'已完成');assert.equal(codeLabel('completed','en'),'Completed');assert.match(diagnostic('main.protocol:3:8: Expected comma between object entries','zh'),/^main.protocol:3:8:.*逗号/);assert.equal(diagnostic('Unclosed string','zh'),'字符串未闭合。')
})
test('all directly referenced UI translation keys and editor helper labels have English entries',()=>{
 for(const file of ['../public/app.js','../public/graph.js','../public/designer.js','../public/runtime.js']){
  const source=readFileSync(new URL(file,import.meta.url),'utf8')
  const patterns=[/(?<![\w.])t\(['"]([^'"\\]+)['"]/g,/(?<![\w.])(?:field|checks|simpleInput|conditionForm|openDialog)\('([^']+)'/g]
  for(const pattern of patterns)for(const match of source.matchAll(pattern)){const key=match[1];if(!/[\u3400-\u9fff]/.test(key))continue;assert.equal(/[\u3400-\u9fff]/.test(t(key,'en')),false,`Missing translation for ${key}`)}
 }
})
test('English print and execution report chrome contains no untranslated Chinese for an English protocol',()=>{
 const state=fixture({n:node(),M:mod({use:'n'})},{use:'M'})
 const map=mapHTML(state.program,'en'),report=reportHTML(state,'en')
 assert.match(map,/<html lang="en">/);assert.equal(/[\u3400-\u9fff]/.test(map),false)
 assert.match(report,/<html lang="en">/);assert.equal(/[\u3400-\u9fff]/.test(report),false)
})

test('a node can complete using evidence already saved through its independent Records channel',()=>{
 let s=fixture({r:{kind:'record',type:'number'},n:node({records:['r']}),M:mod({use:'n'})},{use:'M'})
 const id=nodes(s)[0].id;s=send(s,{type:'record',task_id:id,spec:'r',value:0.83})
 assert.equal(modulePanels(s)[0].records[0].task_id,id)
 s=send(s,{type:'complete',task_id:id,records:[]});assert.equal(s.status,'completed');assert.equal(s.records.length,1)
})
