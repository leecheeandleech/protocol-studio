import {L,allowed,canAct,evidence,readable,fields,readFields,occurrence} from '/runtime.js'
import {esc} from '/graph.js'
import {formatTime,localTimeToUTC,systemTimeZone} from '/time.js'
import {t,codeLabel,eventLabel,actorLabel} from '/i18n.js'
import {ancestors} from '/runtime-view.js'

const title=(s,n)=>s.program.definitions[n.definition]?.title||n.definition
const show=v=>esc(typeof v==='string'?v:JSON.stringify(v)??'—')
const reason=()=>`<label class="field">${L('原因（必填）','Reason (required)')}<textarea name="reason" required rows="2"></textarea></label>`
const btn=(action,id,label)=>`<button type="button" class="small" data-action="${action}" data-id="${esc(id)}">${label}</button>`
function owner(ui,e){
 return !ui.actor.readonly&&(allowed(ui.actor,'correct')||ui.actor.id===e.actor_id)
}
export function timeline(ui,events){
 const s=ui.run
 return [...events].reverse().map(e=>{
  const p=e.payload,old=s.voided?.[e.id],fix=e.type==='information.updated'&&owner(ui,e)&&!old&&s.information[p.key]
  return `<details class="ps-event" data-fold="event-${e.id}"><summary>#${e.seq} · ${esc(eventLabel(e.type))} · ${esc(e.task_id||'')} ${old?L('已撤回','Withdrawn'):''}
  <small>${esc(actorLabel(e.actor))} · ${esc(formatTime(e.received_at,ui.locale))}</small></summary>
  ${p.reason?`<p>${L('原因','Reason')} · ${esc(p.reason)}</p>`:''}
  ${Object.hasOwn(p,'previous_value')?`<p>${show(p.previous_value)} → ${show(p.value??p.replacement)}</p>`:''}
  ${e.occurred_at!=null?esc(formatTime(e.occurred_at,ui.locale)):''}
  ${fix?btn('correct-info',e.id,t('runtime.correct')):''}
  <pre>${esc(JSON.stringify(p,null,2))}</pre></details>`
 }).join('')
}
export function review(ui){
 const s=ui.run, nodes=Object.values(s.tasks).filter(n=>n.type==='node').reverse()
 const archived=(s.archive||[]).flatMap(a=>a.tasks.filter(x=>x.type==='node'&&!s.tasks[x.id])).reverse()
 const rows=[...nodes,...archived],selected=rows.find(n=>n.id===ui.inspect)
 const row=n=>{
   const round=s.tasks[n.id]?ancestors(s,n).find(x=>x.type==='iteration'):null
   const edits=s.history.filter(e=>e.task_id===n.id&&e.type.endsWith('.corrected')).length
   return `<button class="ps-row" data-action="inspect" data-id="${n.id}" aria-pressed="${n===selected}">
   <span>${esc(title(s,n))} ${round?' · '+t('runtime.round')+round.index:''}</span>
   <small>${n.id} · ${s.tasks[n.id]?codeLabel(n.status):L('已撤回','Withdrawn')} ${esc(n.outcome??'')} ${edits?' · '+t('runtime.correct')+' × '+edits:''}</small></button>`
 }
 function detail(n){
  const d=s.program.definitions[n.definition],live=s.tasks[n.id],terminal=['completed','failed','interrupted'].includes(n.status)
  const edit=live&&canAct(ui.actor,d),undo=live&&terminal&&allowed(ui.actor,'withdraw')&&!ui.actor.readonly
  return `<div class="ps-detail">${btn('inspect','',L('‹ 全部步骤','‹ All steps'))}
  <h3>${esc(title(s,n))} · ${n.id}</h3><p>${esc(d.instruction)}</p>
  <p>${live?codeLabel(n.status):L('已撤回','Withdrawn')} · ${esc(n.outcome??'')} ${esc(formatTime(n.actual_ended_at??n.ended_at,ui.locale))}</p>
  ${undo?`<div class="button-group">${btn('amend',n.id,L('撤回并改判','Withdraw and revise'))}${btn('repeat',n.id,L('撤回并重做','Withdraw and repeat'))}</div>`:''}
  ${edit?`<div class="button-group">${btn('add-record',n.id,L('补录记录','Add record'))}${btn('late-note',n.id,L('补充说明','Add note'))}</div>`:''}
  ${[...s.records,...s.notes].filter(x=>x.task_id===n.id).map(x=>evidence(ui,x)).join('')}
  ${timeline(ui,s.history.filter(e=>e.task_id===n.id))}</div>`
 }
 return `<aside class="ps-aside" data-scroll-id="review-${selected?.id||'list'}"><div class="row between"><h2>${L('步骤历史','History')}</h2>${btn('review','','×')}</div>
 ${selected?detail(selected):rows.map(row).join('')}</aside>`
}
export function recordEditor(ui,id){
 const d=ui.run.program.definitions[id]
 return fields(d,undefined)
}
export async function reviewAction(button,{ui,openDialog,api,render}){
 const {action:a,id}=button.dataset,s=ui.run
 if(a==='review'||a==='inspect'){
   ui.review=a==='inspect'||!ui.review;ui.inspect=id||null;ui.mapExpanded=false;render()
   if(ui.review&&innerWidth<850)document.querySelector('.ps-aside')?.scrollIntoView()
   return true
 }
 if(!s||ui.actor.readonly)return false
 const ctx={run:s.id,epoch:s.epoch||0}
 if(['amend','repeat'].includes(a)){
   const mode=a,task_id=id,expected_revision=s.revision
   const {impact}=await api('/api/runs/'+s.id+'/preview',{method:'POST',body:{...ctx,mode,task_id,expected_revision}})
   const list=impact.affected.map(k=>`<li>${esc(title(s,s.tasks[k]))} · ${k} · ${codeLabel(s.tasks[k].status)} ${esc(s.tasks[k].outcome??'')} ${impact.stops.includes(k)?L('待确认停止','Stop confirmation required'):''}</li>`).join('')
   const changes=impact.superseded.map(i=>s.history[i-1]).filter(e=>['information.updated','event.marked','information.corrected'].includes(e.type))
   openDialog(a==='amend'?L('撤回并改判','Withdraw and revise'):L('撤回并重做','Withdraw and repeat'),
    `<h3>${esc(title(s,s.tasks[id]))} · ${id} · ${show(impact.previous_value)}</h3>
    <p class="ps-alert">${L('整个流程将回到这次提交前，包括此后推进的并行分支。原始事实和已撤回路径保留在历史中。','All paths return to the pre-submission state, including later parallel progress. Evidence stays in history.')}</p>
    <p>${a==='amend'?L('核对后重新提交结果，可沿用原开始时间。','Review and resubmit, retaining the original start.'):L('新实例需重新执行，计时与输入重置。','Repeat with fresh timing and inputs.')}</p>
    <b>${L('受影响的步骤','Affected steps')}</b><ul>${list}</ul>
    ${changes.map(e=>`<p>#${e.seq} · ${esc(e.payload.key||e.payload.name)} · ${show(e.payload.value??e.payload.time)}</p>`).join('')}
    ${reason()}<label class="check"><input type="checkbox" name="confirm">${L('已核对受影响的步骤和现场状态','I reviewed affected steps and actual operations')}</label>`,
    'withdraw',{...ctx,mode,task_id,expected_revision})
   return true
 }
 if(a==='ack'||a==='late-note'){
   openDialog(a==='ack'?t('runtime.interrupt'):t('runtime.notes'),`<p>${esc(id)}</p>`+(a==='ack'?'':'<textarea rows="3" name="text" required></textarea>')+reason()+occurrence(),a,{...ctx,id});return true
 }
 if(a==='correct-entry'||a==='correct-info'){
   const event=s.history.find(e=>e.id===id),p=event.payload,info=a==='correct-info'
   const item=info?s.information[p.key]:[...s.records,...s.notes].find(r=>r.id===id)
   const spec=info?p.name:item.spec
   const value=info?(s.history.findLast(e=>e.type==='information.corrected'&&e.payload.original_event===id)?.payload.value??p.value):spec?item.value:item.text
   const n=s.tasks[event.task_id]
   openDialog(t('runtime.correct'),`<p>${esc(n?.definition?title(s,n):event.task_id)} · ${esc(event.task_id)} · v${item.revision}</p>
   <p>${L('原值','Previous')} · ${readable(s.program.definitions[spec],value)}</p>
   ${info?`<p class="ps-alert">${L('更新当前信息可能触发监测，不会重选历史分支。要改判请撤回步骤。','Current updates may trigger monitors. Withdraw to revise earlier decisions.')}</p>`:''}
   ${spec?fields(s.program.definitions[spec],value):`<textarea name="value" rows="3">${esc(value)}</textarea>`}
   ${info?'':occurrence()}${reason()}`,'fix',{...ctx,id,spec,revision:item.revision});return true
 }
 if(a==='add-record'){
   const key=id||button.dataset.task,requested=s.tasks[key],task=requested.type==='node'&&!canAct(ui.actor,s.program.definitions[requested.definition])?s.tasks[s.root]:requested
   const contexts=id?[task]:[task,...Object.values(s.tasks).filter(n=>n.id!==key&&(n.type==='node'&&canAct(ui.actor,s.program.definitions[n.definition])||n.type==='module'&&!n.control_done))]
   const specs=Object.entries(s.program.definitions).filter(([,d])=>d.kind==='record'&&(allowed(ui.actor,'record')||!d.writers?.length||d.writers.some(r=>ui.actor.roles.includes(r))))
   if(!specs.length)throw Error(L('没有可用记录规范','No available record types'))
   const preferred=s.program.definitions[task.definition]?.records?.[0]
   specs.sort(([k],[j])=>Number(j===preferred)-Number(k===preferred))
   openDialog(t('runtime.addRecord'),`<label class="field">${L('所属步骤','Step')}<select name="context_task">${contexts.map(n=>`<option value="${n.id}">${esc(title(s,n)||codeLabel(n.type))} · ${n.id} · ${codeLabel(n.status)}</option>`).join('')}</select></label>
   <label class="field">${L('记录类型','Record type')}<select name="spec">${specs.map(([k,d])=>`<option value="${esc(k)}">${esc(d.title||k)}</option>`).join('')}</select></label>
   <div id="typed-record">${recordEditor(ui,specs[0][0])}</div>${occurrence()}<div id="late-reason">${task.control_done?reason():''}</div>`,'typed-record',ctx);return true
 }
 return false
}
export function changeEditor(ui,el){
 if(el.form?.dataset.op!=='typed-record')return
 if(el.name==='spec')document.querySelector('#typed-record').innerHTML=recordEditor(ui,el.value)
 if(el.name==='context_task')document.querySelector('#late-reason').innerHTML=ui.run.tasks[el.value].control_done?reason():''
}
export async function submitReview(ui,op,ctx,fd,send){
 if(!['withdraw','ack','late-note','fix','typed-record','exception'].includes(op))return false
 if(ctx.run!==ui.run.id||ctx.epoch!==(ui.run.epoch||0))throw Error('Run changed. Review the impact again.')
 const extra={reason:fd.get('reason')}
 if(fd.get('occurred_at'))extra.occurred_at=localTimeToUTC(fd.get('occurred_at'),systemTimeZone(),fd.get('utc_offset')||'')
 if(op==='withdraw'){
   if(!fd.has('confirm'))throw Error(L('请确认影响范围','Confirm the impact'))
   await send({...ctx,type:'withdraw',...extra})
 }else if(op==='ack')await send({type:'ack_stop',stop_id:ctx.id,...extra})
 else if(op==='late-note')await send({type:'note',task_id:ctx.id,text:fd.get('text'),...extra})
 else if(op==='exception')await send({...ctx.command,...extra})
 else if(op==='fix')await send({type:'correct',event_id:ctx.id,expected_revision:ctx.revision,value:ctx.spec?readFields(ui.run.program.definitions[ctx.spec],fd):fd.get('value'),...extra})
 else await send({type:'record',spec:fd.get('spec'),task_id:fd.get('context_task'),value:readFields(ui.run.program.definitions[fd.get('spec')],fd),...extra})
 return true
}
