import { readProject, mapHTML, fullMapSVG, runEntries, zip } from './src/export.mjs'
import { compile } from './src/language.mjs'
import { Engine, applyCommand } from './src/engine.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
const [command='check',folder='examples/collaborative',destination] = process.argv.slice(2)
try {
 const project=readProject(path.resolve(folder)),program=compile(project)
 if(command==='check')console.log(`VALID · ${program.title}\n${Object.keys(program.definitions).length} definitions · ${Object.keys(project.files).length} source files`)
 else if(command==='map'){if(!destination)throw Error('Usage: node cli.mjs map <project-folder> <output-folder>');mkdirSync(destination,{recursive:true});writeFileSync(path.join(destination,'node-map.html'),mapHTML(program));writeFileSync(path.join(destination,'node-map.svg'),fullMapSVG(program));console.log('Map exported:',path.resolve(destination))}
 else if(command==='demo'){
  let s=Engine.create(program,project,{title:'完整演示：纠正路径 + 两轮采样'},Date.now()),clock=s.now
  const actor={name:'Demo operator',roles:['operator','observer','supervisor'],admin:true}
  function task(name){const t=Object.values(s.tasks).find(t=>t.definition===name&&['ready','active'].includes(t.status)&&!t.control_done);if(!t)throw Error('Demo cannot find '+name);return t}
  function send(type,name,extra={}){const t=task(name);s=applyCommand(s,{type,task_id:t.id,...extra},actor,clock+=1000)}
  function update(name,value,context){const prefix=context||'run',slot=s.information[prefix+':'+name];return{name,value,expected_revision:slot.revision}}
  send('start','setup_equipment');send('complete','setup_equipment')
  send('complete','observer_ready',{outcome:'ready',updates:[update('signal_status','good')]})
  send('complete','inspect_equipment',{outcome:'correctable'})
  send('start','repair_equipment');send('complete','repair_equipment');send('complete','inspect_equipment',{outcome:'ready'})
  send('complete','verify_config',{outcome:'pass'});send('start','observe_signal')
  for(let round=1;round<=2;round++){
   send('start','take_sample');const sample=task('take_sample');let parent=s.tasks[sample.parent];while(parent.type!=='iteration')parent=s.tasks[parent.parent]
   send('complete','take_sample',{records:[{spec:'sample',value:{sample_id:'S'+round,value:round===1?0.82:0.91}}],updates:[update('sample_quality','usable',parent.id)]})
   send('complete','target_check',{outcome:'reported',updates:[update('target_reached',round===2)]})
  }
  const first=s.records.find(r=>r.spec==='sample');s=applyCommand(s,{type:'correct',event_id:first.id,expected_revision:first.revision,value:{sample_id:'S1',value:0.83},reason:'录入值校正，保留原始提交'},actor,clock+=1000)
  send('complete','review_results',{records:[{spec:'review_text',value:'两轮采样完成；第一轮数值追加更正。观察分支仍持续，随后完成交接。'}]})
  send('complete','observe_signal');send('complete','close_run')
  s=applyCommand(s,{type:'note',text:'完整示例演示结束；本文件不代表真实实验数据。'},actor,clock+=1000)
  if(s.status!=='completed')throw Error('Demo did not complete: '+s.status)
  if(destination){mkdirSync(destination,{recursive:true});for(const [name,value]of Object.entries(runEntries(s))){const file=path.join(destination,name);mkdirSync(path.dirname(file),{recursive:true});writeFileSync(file,value)}writeFileSync(path.join(destination,'complete-run.zip'),zip(runEntries(s)))}
  console.log(`COMPLETED · ${s.history.length} events · ${s.records.length} records · ${Object.values(s.tasks).filter(t=>t.type==='iteration').length} iterations`)
 }else throw Error('Commands: check, map, demo')
}catch(e){console.error(e.message);process.exitCode=1}