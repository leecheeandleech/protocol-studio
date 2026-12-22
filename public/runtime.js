import {icon} from '/icons.js'
import {review,timeline} from '/review.js'
import {nextSummary} from '/runtime-view.js'
import { formatTime, systemTimeZone, offsetLabel, offsetMinutes, localTimeToUTC } from '/time.js'
import { t, getLocale, codeLabel, actorLabel, eventLabel } from '/i18n.js'
import { modulePanels, runtimeMap, scopedInformation, ancestors } from '/runtime-view.js'
import { esc } from '/graph.js'

export function runtimeValue(spec,name,value,attrs='') {
  if(value && typeof value==='object' && value.$state)value=undefined
  if(spec.type==='boolean')return `<select name="${esc(name)}" ${attrs}><option value="">${t('runtime.choose')}</option><option value="true"${value===true?' selected':''}>${codeLabel('true')}</option><option value="false"${value===false?' selected':''}>${codeLabel('false')}</option></select>`
  if(spec.type==='enum')return `<select name="${esc(name)}" ${attrs}><option value="">${t('runtime.choose')}</option>${spec.values.map(v=>`<option value="${esc(v)}"${value===v?' selected':''}>${esc(v)}</option>`).join('')}</select>`
  if(['object','array'].includes(spec.type))return `<textarea name="${esc(name)}" ${attrs} placeholder="${spec.type==='object'?'{}':'[]'}">${value===undefined?'':esc(JSON.stringify(value))}</textarea>`
  return `<input name="${esc(name)}" ${attrs} value="${esc(value??'')}"${['number','integer','duration'].includes(spec.type)?' type="number" step="any"':''}>`
}
export function inputValue(spec,value) {
  if(value===''&&spec.type!=='string'&&spec.type!=='file')throw new Error(t('请输入有效的必填值。'))
  if(['boolean','object','array'].includes(spec.type))return JSON.parse(value)
  if(['number','integer','duration'].includes(spec.type)){const n=Number(value);if(!Number.isFinite(n))throw new Error(t('请输入有效数字。'));return n}
  return value
}
export function taskCommandFromForm(type,form,state) {
  const task=state.tasks[form.dataset.task],d=state.program.definitions[task.definition],data=new FormData(form)
  const command={type,task_id:task.id,expected_status:task.status}
  if(data.get('occurred_at'))command.occurred_at=localTimeToUTC(data.get('occurred_at'),systemTimeZone(),data.get('utc_offset')||'')
  if(data.get('reason'))command.reason=data.get('reason')
  if(type==='complete'){
    if(data.get('outcome'))command.outcome=data.get('outcome')
    command.updates=[...form.querySelectorAll('[data-write]')].filter(x=>x.value!=='').map(x=>({name:x.dataset.write,value:inputValue(state.program.definitions[x.dataset.write],x.value),expected_revision:Number(x.dataset.revision)}))
    command.records=[]
    for(const name of d.records||[]){
      const spec=state.program.definitions[name],inputs=[...form.querySelectorAll('[data-record]')].filter(x=>x.dataset.record===name)
      if(inputs.every(x=>x.value==='')&&spec.required===false)continue
      if(inputs.every(x=>x.value==='')&&state.records.some(r=>!r.withdrawn_by&&r.task_id===task.id&&r.spec===name))continue
      if(spec.type==='object'&&spec.fields){const value={};for(const input of inputs){const field=spec.fields[input.dataset.field];if(input.value===''&&(field.required===false||field.optional))continue;value[input.dataset.field]=inputValue(field,input.value)}command.records.push({spec:name,value})}
      else if(inputs[0]?.value!==''||spec.required!==false)command.records.push({spec:name,value:inputValue(spec,inputs[0].value)})
    }
  }
  return command
}

export const L=(zh,en)=>getLocale()==='en'?en:zh
export const allowed=(a,key)=>a.admin||a.permissions?.includes(key)
export const canAct=(a,d)=>!a.readonly&&(allowed(a,'record')||a.roles.includes(d.role))
const name=(s,k)=>esc(s.program.definitions[k]?.title||k)
export function fields(spec,value,base='value',attrs=''){
  if(spec.type==='object'&&spec.fields)return (spec.unit&&base==='value'?'<b>'+esc(spec.title||'')+' · '+esc(spec.unit)+'</b>':'')+Object.entries(spec.fields).map(([key,f])=>
    `<label class="field">${esc(f.title||key)}${f.unit?' · '+esc(f.unit):''}${f.required===false||f.optional?'':' *'}${runtimeValue(f,base+':'+key,value?.[key],attrs+' data-field="'+esc(key)+'"')}</label>`).join('')
  return `<label class="field">${esc(spec.title||t('print.value'))}${spec.unit?' · '+esc(spec.unit):''}${runtimeValue(spec,base,value,attrs)}</label>`
}
export function readFields(spec,fd){
  if(spec.type!=='object'||!spec.fields)return inputValue(spec,fd.get('value'))
  const value={}
  for(const [k,f] of Object.entries(spec.fields)){
    const v=fd.get('value:'+k)
    if(v===''&&(f.optional||f.required===false))continue
    value[k]=inputValue(f,v)
  }
  return value
}
export function occurrence(){
 return `<details class="ps-time"><summary>${t('runtime.occurrence')} · ${L('默认使用提交时间','Defaults to submission time')}</summary>
 <label class="field">${esc(systemTimeZone())}<input name="occurred_at" type="datetime-local" step="1"></label>
 <label class="field">${t('time.offset')}<input name="utc_offset" placeholder="${offsetLabel(offsetMinutes(Date.now()))}"></label></details>`
}
function recordFields(s,d,node){
 return (d.records||[]).map(k=>{
   const spec=s.program.definitions[k], existing=s.records.some(r=>!r.withdrawn_by&&r.task_id===node.id&&r.spec===k)
   const old=node.reopened?s.records.findLast(r=>r.task_id===node.replaces&&r.spec===k)?.value:undefined
   return `<div class="ps-fields"><b>${name(s,k)}${spec.unit?' · '+esc(spec.unit):''}</b>${existing?`<p>${t('runtime.recordAlready')}</p>`:''}
   ${fields(spec,old,'record:'+k,'data-record="'+esc(k)+'"')}</div>`
 }).join('')
}
function clock(node){
 return node.started_at!=null&&node.status==='active'?`<span class="ps-clock" data-clock-start="${node.started_at}"></span>`:''
}
function taskForm(ui,n){
 const s=ui.run,d=s.program.definitions[n.definition],round=ancestors(s,n).find(x=>x.type==='iteration')
 const requiresStart=d.lifecycle==='explicit'&&n.status==='ready'&&!(n.reopened&&n.started_at!=null)
 const remaining=d.type==='wait'&&n.started_at!=null&&!n.wait_satisfied&&d.wait_seconds!=null?n.started_at+d.wait_seconds*1000:0
 const locked=s.pending_stops?.length&&n.status==='ready'
 const start=`<button type="button" class="${requiresStart?'primary':''}" data-node-command="start">${icon('play',17)}${t('runtime.start')}</button>`
 const complete=`<button class="primary" type="submit" ${remaining>s.now?'disabled data-until="'+remaining+'"':''}>${icon('check',17)}${n.stop_requested?t('runtime.lateComplete'):t('runtime.complete')}</button>`
 const content=`<header class="ps-head"><div><small>${icon('role',14)}${name(s,d.role)} · ${esc(n.id)} ${round?' / '+t('runtime.round')+' '+round.index:''}</small>
 <h2>${name(s,n.definition)}</h2></div><div><span class="status ${n.stop_requested?'stop':n.status}">${codeLabel(n.stop_requested?'stop_requested':n.status)}</span>${clock(n)}</div></header>
 <p class="ps-copy">${esc(d.instruction)}</p>
 ${d.completion_criteria?`<p class="ps-criteria">${t('runtime.criteria')} · ${esc(d.completion_criteria)}</p>`:''}
 ${(d.resources||[]).map(id=>{const r=s.program.definitions[id];return r?.file?`<a class="resource-link" href="/api/runs/${s.id}/assets?path=${encodeURIComponent(r.file)}">${name(s,id)}</a>`:''}).join('')}
 ${n.stop_requested?`<p class="ps-alert">${t('runtime.stopHelp')}</p>`:''}
 ${n.reopened?`<p class="ps-alert">${L('已撤回，请核对原始事实后重新提交。','Withdrawn. Check the original facts before resubmission.')} ${esc(n.replaces||'')}</p>`:''}`
 return `<section class="ps-step" id="task-card-${n.id}">${content}
 ${canAct(ui.actor,d)&&!locked?`<form class="node-form" id="task-${n.id}" data-task="${n.id}" novalidate>
 ${requiresStart?'':`${d.outcomes?`<label class="field">${t('runtime.outcome')} *<select name="outcome"><option value="">${t('runtime.choose')}</option>${d.outcomes.map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join('')}</select></label>`:''}
 ${(d.writes||[]).map(k=>{const spec=s.program.definitions[k],slot=scopedInformation(s,k,n);return `<label class="field">${name(s,k)}${d.required_updates?.includes(k)?' *':''}${runtimeValue(spec,'write:'+k,n.reopened?undefined:slot?.value,`data-write="${esc(k)}" data-revision="${slot?.revision??0}"`)}</label>`}).join('')}
 ${recordFields(s,d,n)}`}
 ${occurrence()}
 <div class="ps-actions">${n.status==='ready'&&!n.reopened?start:''}${requiresStart?'':complete}
 <button type="button" data-node-command="fail">${t('runtime.fail')}</button>
 ${n.status==='active'?`<button type="button" class="danger" data-node-command="interrupt">${t('runtime.interrupt')}</button>`:''}</div></form>`:`<p class="muted">${locked?L('待确认实际停止','Stop confirmation pending'):t('runtime.otherRole')}</p>`}
 <div class="ps-next">${icon('sequence',16)}<small>${L('下一步','Next')}</small> ${esc(nextSummary(s,n,ui.locale))}</div></section>`
}
function targetLabel(target,program){if(typeof target==='string')return codeLabel(target);if(target?.use)return program.definitions[target.use]?.title||target.use;if(target?.sequence)return codeLabel('sequence')+' · '+target.sequence.length;if(target?.branch)return codeLabel('branch')+' · '+Object.keys(target.branch).length;return codeLabel(target?.iterate?'iterate':target?.scope?'scope':'flow')}
function valueText(value){return value&&typeof value==='object'&&value.$state?codeLabel(value.$state):typeof value==='string'?value:JSON.stringify(value)}
function definitionConditions(raw,program,label){
 if(!raw)return ''
 if(Array.isArray(raw))return raw.map(c=>definitionConditions(c,program,label)).join('')
 const c=typeof raw==='string'?program.definitions[raw]:raw
 return `<section class="definition-conditions"><h4>${esc(label)}</h4>${c.select?`<p class="metadata">${esc(c.select)}</p>`:''}${(c.cases||[]).map(r=>`<p><span>${esc(valueText(r.is))}</span><b> → ${esc(r.then?.exit?r.then.exit:targetLabel(r.then,program))}</b></p>`).join('')}<p><span>${t('runtime.default')}</span><b> → ${esc(c.default?.exit?c.default.exit:targetLabel(c.default,program))}</b></p></section>`
}
function definitionTree(node,program){
 const label=node.label||node.alias||codeLabel(node.kind),definition=program.definitions[node.definition]||{}
 if(node.kind==='limit')return `<p>${t('runtime.mapLimit')}</p>`
 if(node.kind==='node')return `<article class="definition-node ${esc(node.status)}"><div class="row"><span class="status ${esc(node.status)}">${codeLabel(node.status)}</span><span class="metadata">${codeLabel(program.definitions[node.definition]?.type||'node')}</span></div><h4>${esc(label)}</h4><p>${esc(node.instruction)}</p><span class="metadata">${esc(node.taskId||node.definition)} · ${esc(program.definitions[node.role]?.title||node.role||'')}</span></article>`
 if(node.kind==='module')return `<section class="definition-module ${esc(node.status)}"><header>${node.taskId?`<button data-action="focus-module" data-module="${node.taskId}">${esc(label)}</button>`:`<h3>${esc(label)}</h3>`}<span class="metadata">${esc(node.taskId||node.definition)} · ${codeLabel(node.status)}</span></header>${definitionConditions(definition.monitoring,program,codeLabel('monitoring'))}${node.child?definitionTree(node.child,program):''}${definitionConditions(definition.conditioning,program,codeLabel('conditioning'))}</section>`
 if(node.kind==='converge')return `<article class="definition-join"><b>${codeLabel('converge')} · ${codeLabel(node.status)}</b><p>${esc(node.handles.join(' + '))}</p><span class="metadata">${codeLabel(node.accept)}</span></article>`
 const children=node.kind==='branch'?node.items.map(x=>`<section class="definition-lane"><h4>${esc(x.name)}</h4>${definitionTree(x.tree,program)}</section>`).join(''):node.items?node.items.map(x=>definitionTree(x,program)).join('<div class="flow-chevron" aria-hidden="true">﹀</div>'):definitionTree(node.child,program)
 return `<section class="definition-flow ${esc(node.kind)}">${node.kind==='sequence'?'':`<h4>${codeLabel(node.kind)}${node.alias?' · '+esc(node.alias):''}${node.kind==='iterate'?' · '+node.count:''}</h4>`}${definitionConditions(node.monitoring,program,codeLabel('monitoring'))}${children}${definitionConditions(node.conditioning,program,codeLabel('conditioning'))}</section>`
}
export function experimentMap(state){
 const tree=runtimeMap(state,true),seen=new Set()
 function visit(n){if(n.definition)seen.add(n.definition);if(n.child)visit(n.child);for(const c of n.items||[])visit(c.tree||c)}visit(tree)
 const other=Object.entries(state.program.definitions).filter(([id,d])=>['module','structure'].includes(d.kind)&&!seen.has(id))
 return `<div class="definition-main">${definitionConditions(state.program.main.monitoring,state.program,codeLabel('monitoring'))}${definitionTree(tree,state.program)}${definitionConditions(state.program.main.conditioning,state.program,codeLabel('conditioning'))}</div>${other.length?`<h3 class="definition-index-title">${t('runtime.definitionIndex')}</h3>${other.map(([id,d])=>`<section class="definition-extra"><h3>${esc(d.title||id)}</h3>${definitionTree(runtimeMap(state,true,{use:id}),state.program)}</section>`).join('')}`:''}`
}

export function readable(spec,value){
 if(spec?.fields&&value&&typeof value==='object')return Object.entries(value).map(([k,v])=>esc(spec.fields[k]?.title||k)+' · '+esc(valueText(v))).join(' / ')+(spec.unit?' '+esc(spec.unit):'')
 return esc(valueText(value))
}
export function evidence(ui,item){
 const s=ui.run, original=s.history.find(e=>e.id===item.id)
 const edit=!ui.actor.readonly&&!item.withdrawn_by&&(allowed(ui.actor,'correct')||original?.actor_id===ui.actor.id)
 return `<div class="ps-entry"><div class="row between"><b>${item.spec?name(s,item.spec):t('runtime.notes')} · ${esc(item.task_id)}</b>
 ${edit?`<button class="small" data-action="correct-entry" data-id="${esc(item.id)}">${icon('edit',17)}${t('runtime.correct')}</button>`:''}</div>
 <p>${item.spec?readable(s.program.definitions[item.spec],item.value):esc(item.text)}</p><small>${esc(actorLabel(item.actor))} · ${esc(formatTime(item.received_at,ui.locale))} · v${item.revision} ${item.withdrawn_by?L('已撤回','Withdrawn'):''}</small></div>`
}
function tools(ui,p){
 const s=ui.run,m=p.module,records=p.records.filter(x=>!x.withdrawn_by),notes=p.notes.filter(x=>!x.withdrawn_by)
 return `<details data-fold="info-${m.id}"><summary>${t('runtime.information')}</summary>${p.information.map(({name:k,definition:d,slot})=>{
 const can=!ui.actor.readonly&&(allowed(ui.actor,'record')||(d.writers?.length?d.writers.some(r=>ui.actor.roles.includes(r)):p.context.type!=='node'||canAct(ui.actor,s.program.definitions[p.context.definition])))
 return `<div class="ps-entry"><b>${name(s,k)}</b> · ${esc(valueText(slot.value))} ${can?`<button class="small" data-action="update-info" data-name="${esc(k)}" data-task="${p.context.id}">${t('runtime.update')}</button>`:''}</div>`}).join('')}</details>
 <details data-fold="records-${m.id}"><summary>${t('runtime.records')} · ${records.length}</summary>
 ${ui.actor.readonly?'':`<button data-action="add-record" data-task="${p.context.id}">${icon('plus',17)}${t('runtime.addRecord')}</button> <button data-action="attachment" data-task="${m.id}">${icon('resource',17)}${t('runtime.attachment')}</button>`}
 ${records.map(x=>evidence(ui,x)).join('')}</details>
 <details data-fold="notes-${m.id}"><summary>${t('runtime.notes')} · ${notes.length}</summary>
 ${ui.actor.readonly?'':`<form class="module-note" id="note-${m.id}" data-task="${m.id}"><textarea name="text" rows="2" placeholder="${t('runtime.noteHelp')}"></textarea><button>${t('runtime.saveNote')}</button></form>`}
 ${notes.map(x=>evidence(ui,x)).join('')}</details>`
}
function warnings(ui){
 const s=ui.run,blocked=Object.values(s.tasks).filter(t=>t.status==='blocked'&&!t.control_done)
 return (ui.online?'':`<div class="ps-alert" role="alert">${L('连接中断，内容可能过期。上次同步','Offline. Data may be stale. Last sync')} ${esc(formatTime(ui.lastSync,ui.locale))}</div>`)+
 (blocked.length?`<div class="ps-alert">${L('汇合受阻，请检查分支结果','Join blocked. Review branch results')} · ${blocked.map(t=>esc(t.flow.converge.join(' + '))).join(', ')}</div>`:'')+
 (s.pending_stops||[]).map(n=>`<div class="ps-alert">${L('撤回路径仍有操作待确认停止','Withdrawn path still needs stop confirmation')} · ${name(s,n.definition)} ${esc(n.id)}
 ${!ui.display&&canAct(ui.actor,s.program.definitions[n.definition])?`<button data-action="ack" data-id="${n.id}">${t('runtime.interrupt')}</button>`:''}</div>`).join('')+
 (ui.changeNotice?`<div class="ps-change" role="status">${esc(ui.changeNotice)}</div>`:'')
}
function display(ui,nodes){
 const s=ui.run
 return `<div class="ps-screen"><header><strong>${esc(s.title)}</strong><span>${codeLabel(s.status)} · ${nodes.length} ${L('项任务','tasks')}</span>
 <button data-action="fullscreen">${icon('fullscreen',17)}${L('全屏','Full screen')}</button><button data-action="display">${icon('back',17)}${L('退出展示','Exit display')}</button></header>
 ${warnings(ui)}
 <div class="ps-wall" style="--cols:${Math.max(1,Math.ceil(Math.sqrt(nodes.length)))}">
 ${nodes.sort((a,b)=>Number(!!b.stop_requested)-Number(!!a.stop_requested)).map(n=>{
 const d=s.program.definitions[n.definition],round=ancestors(s,n).find(x=>x.type==='iteration')
 return `<article class="ps-tile ${n.stop_requested?'urgent':''}"><div class="row between"><b>${icon('role',23)}${name(s,d.role)} ${round?' · '+t('runtime.round')+' '+round.index:''}</b>
 <span>${n.reopened&&!n.stop_requested?L('等待重新提交','Awaiting resubmission'):codeLabel(n.stop_requested?'stop_requested':n.status)} ${clock(n)}</span></div>
 <h2>${name(s,n.definition)}</h2><div class="ps-body"><p>${esc(n.stop_requested?t('runtime.stopHelp'):d.instruction)}</p>
 ${d.completion_criteria?`<p class="ps-criteria">${t('runtime.criteria')} · ${esc(d.completion_criteria)}</p>`:''}</div>
 <footer><small>${L('下一步','Next')}</small> ${esc(nextSummary(s,n,ui.locale))}</footer></article>`
 }).join('')||`<h2>${codeLabel(s.status)} · ${t('runtime.noModules')}</h2>`}</div></div>`
}
export function renderRuntime(ui){
 const s=ui.run,panels=s?modulePanels(s):[],nodes=panels.flatMap(p=>p.activeNodes)
 if(s&&ui.display)return display(ui,nodes)
 const bar=`<div class="toolbar ps-toolbar"><select id="run-select" aria-label="${t('runtime.selectRun')}"><option value="">${t('runtime.selectRun')}</option>${ui.runs.map(r=>`<option value="${r.id}"${r.id===ui.runId?' selected':''}>${esc(r.title)} · ${codeLabel(r.status)}</option>`).join('')}</select>
 ${ui.actor.admin?`<button data-action="start-run">${icon('plus',17)}${t('runtime.newRun')}</button>${s?`<button data-action="invite">${icon('invite',17)}${t('runtime.invite')}</button>`:''}`:''}
 <span class="spacer"></span>${s?`<button data-action="display" class="primary">${icon('display',17)}${L('现场展示','Display')}</button>
 <button data-action="review" aria-pressed="${!!ui.review}">${icon('history',17)}${L('步骤历史','History')}</button>
 <button data-action="toggle-map" aria-pressed="${!!ui.mapExpanded}">${icon('map',17)}${t('runtime.map')}</button>
 <a class="button" href="/api/runs/${s.id}/export?lang=${ui.locale}">${icon('exports',17)}${t('runtime.export')}</a>`:''}</div>`
 if(!s)return bar+`<section class="panel empty">${t('runtime.noRun')}</section>`
 const aside=ui.review?review(ui):ui.mapExpanded?`<aside class="ps-aside" data-scroll-id="map"><a class="button small" target="_blank" href="/api/runs/${s.id}/map?lang=${ui.locale}">${t('print.preview')}</a>${experimentMap(s)}</aside>`:''
 return bar+warnings(ui)+(ui.pending?`<div class="pending">${t('runtime.pending')} <button data-action="retry-pending">${t('runtime.retry')}</button></div>`:'')+
 `<div class="ps-layout"><div class="ps-main"><div class="ps-grid">
 ${panels.map(p=>`<article class="ps-module" id="module-${p.id}"><div class="ps-title">${icon('module',17)}${name(s,p.module.definition)} · ${p.id}</div>
 ${p.activeNodes.map(n=>taskForm(ui,n)).join('')||`<p>${t('runtime.noTasks')}</p>`}
 <div class="ps-tools">${tools(ui,p)}</div></article>`).join('')||`<section class="panel empty">${codeLabel(s.status)} · ${t('runtime.noModules')}</section>`}</div>
 <details class="panel ps-all" data-fold="all"><summary>${t('runtime.runEvidence')}</summary>
 ${ui.actor.readonly?'':`<button data-action="add-record" data-task="${s.root}">${icon('plus',17)}${t('runtime.addRecord')}</button> <button data-action="attachment" data-task="${s.root}">${icon('resource',17)}${t('runtime.attachment')}</button> <button data-action="mark">${t('runtime.mark')}</button>`}
 ${[...s.records,...s.notes].map(x=>evidence(ui,x)).join("")}
 ${Object.entries(s.attachments||{}).map(([id,a])=>`<p><a href="/api/runs/${s.id}/attachments/${id}">${esc(a.name)}</a></p>`).join('')}</details>
 <input id="attachment-input" type="file" hidden>
 <details class="panel ps-all" data-fold="timeline"><summary>${t('runtime.history')} · ${s.history.length}</summary>${timeline(ui,s.history)}</details></div>${aside}</div>`
}
