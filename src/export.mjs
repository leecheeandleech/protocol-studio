import { mapHTML, reportHTML } from './print.mjs'
export { mapHTML, reportHTML } from './print.mjs'
import { localISO } from './time.mjs'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { t, codeLabel, actorLabel, eventLabel } from './i18n.mjs'
import { publicState } from './engine.mjs'
import { resolveCondition, conditionList } from './language.mjs'

export const escape = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const pretty = v => typeof v === 'string' ? v : JSON.stringify(v,null,2)
export function readProject(folder) {
  const files = {}, assets = {}
  function walk(dir,relative = '') {
    for (const entry of readdirSync(dir,{withFileTypes:true})) {
      const rel = relative + entry.name, full = path.join(dir,entry.name)
      if (entry.isSymbolicLink()) throw Error('Symbolic links are not portable project assets')
      if (entry.isDirectory()) { if (!['node_modules','data','.git'].includes(entry.name)) walk(full,rel + '/') }
      else if (entry.name.endsWith('.protocol')) files[rel] = readFileSync(full,'utf8')
      else assets[rel] = { base64:readFileSync(full).toString('base64'), mime:'application/octet-stream' }
    }
  }
  walk(folder); return { entry:'main.protocol', files, assets }
}
const palette = { use:'#ffffff', sequence:'#edf7ff', branch:'#f2f8fb', converge:'#edf7f5', iterate:'#fcf8ed', scope:'#edf7ff' }
function layout(flow,program,locale='zh') {
  const kind = ['use','sequence','branch','converge','iterate','scope'].find(k=>Object.hasOwn(flow,k))
  if (kind === 'use') {
    const d = program.definitions[flow.use]
    return { kind, w:250, h:88, title:d.title || flow.use, subtitle:(d.kind === 'node' ? `${codeLabel(d.type,locale)} · ${d.role}` : d.kind === 'structure' ? codeLabel('structure',locale)+' · '+codeLabel(d.level,locale) : codeLabel('module',locale)) + (flow.as ? ` · ${flow.as}` : ''), id:flow.use, children:[] }
  }
  if (kind === 'converge') return { kind, w:280, h:80, title:codeLabel('converge',locale)+' · '+codeLabel(flow.accept||'completed',locale), subtitle:flow.converge.join(' + '), children:[] }
  let children, horizontal = kind === 'branch', title = codeLabel(kind,locale)
  if (kind === 'sequence') children = flow.sequence.map(x=>layout(x,program,locale))
  if (kind === 'branch') children = Object.entries(flow.branch).map(([name,f])=>({ ...layout(f,program,locale), laneLabel:name }))
  if (kind === 'iterate') { children = [layout(flow.iterate.body,program,locale)]; title = codeLabel('iterate',locale)+' · '+flow.as }
  if (kind === 'scope') { children = [layout(flow.scope.body,program,locale)]; title = codeLabel('scope',locale)+' · '+(flow.as || '') }
  const gap = 28, pad = 18, head = 44
  const w = Math.max(290,horizontal ? children.reduce((sum,c)=>sum+c.w,0)+gap*Math.max(0,children.length-1)+pad*2 : Math.max(0,...children.map(c=>c.w))+pad*2)
  const h = head + pad + (horizontal ? Math.max(80,...children.map(c=>c.h + 24)) : children.reduce((sum,c)=>sum+c.h,0) + gap*Math.max(0,children.length-1)) + pad
  return { kind,w,h,title:title + (flow.as && kind !== 'iterate' && kind !== 'scope' ? ' · ' + flow.as : ''), children,horizontal,pad,head,gap }
}
function textLine(x,y,text,size = 13,weight = 400,color = '#25384c') { return `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${color}">${escape(text)}</text>` }
function draw(box,x,y) {
  let svg = `<rect x="${x}" y="${y}" width="${box.w}" height="${box.h}" rx="12" fill="${palette[box.kind]}" stroke="#c9d5e3"/>`
  svg += textLine(x+14,y+25,box.title,14,650)
  if (!box.children.length) {
    svg += textLine(x+14,y+48,box.subtitle || '',13)
    if (box.id) svg += textLine(x+14,y+69,box.id,13,400,'#425c70')
    return svg
  }
  let offset = box.horizontal ? x+box.pad : y+box.head
  for (const child of box.children) {
    const cx = box.horizontal ? offset : x+(box.w-child.w)/2
    const cy = box.horizontal ? y+box.head+24 : offset
    if (box.horizontal) svg += textLine(cx+8,cy-7,child.laneLabel,12,600)
    svg += draw(child,cx,cy)
    if (!box.horizontal && child !== box.children.at(-1)) svg += `<path d="M ${x+box.w/2} ${cy+child.h} v ${box.gap-5}" stroke="#829ab2" fill="none" />`
    offset += (box.horizontal ? child.w : child.h)+box.gap
  }
  if (box.kind === 'iterate') svg += `<path d="M ${x+box.w-9} ${y+box.h-18} V ${y+32}" stroke="#bd8e38" fill="none" stroke-dasharray="4 4" />`
  return svg
}
function svgHead(w,h) { return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="font-family:'Segoe UI','Microsoft YaHei',sans-serif"><defs><marker id="arrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6" fill="#829ab2"/></marker></defs>` }
export function flowSVG(flow,program,locale='zh') { const box = layout(flow,program,locale); return svgHead(box.w+32,box.h+32)+draw(box,16,16)+'</svg>' }
function targetLabel(target,locale='zh') {
  if (typeof target === 'string') return codeLabel(target,locale)
  if (target?.exit) return codeLabel('exit',locale)+'('+target.exit+')'
  if (target?.use) return target.use + (target.as ? ' · '+target.as : '')
  return pretty(target)
}
function conditionHTML(program,raw,label,locale='zh') {
  const c = resolveCondition(program,raw)
  return `<div class="condition"><b>${escape(t(label,locale))}</b><p>${t('runtime.selector',locale)}: <code>${escape(c.select || t('仅默认出口',locale))}</code> · ${escape(c.at?codeLabel(c.at,locale):t('范围边界或事件时',locale))}</p><table><thead><tr><th>${t('按顺序匹配',locale)}</th><th>${t('后继目标',locale)}</th></tr></thead><tbody>${(c.cases || []).map(x=>`<tr><td><code>${escape(pretty(x.is))}</code></td><td><code>${escape(targetLabel(x.then,locale))}</code></td></tr>`).join('')}<tr><td>${t('runtime.default',locale)}</td><td><code>${escape(targetLabel(c.default,locale))}</code></td></tr></tbody></table></div>`
}
function nestedConditions(flow,program,locale='zh') {
  let s = ''
  if (flow.iterate) s += conditionList(flow.iterate.monitoring).map(c=>conditionHTML(program,c,t('重复结构持续条件',locale)+' · '+flow.as,locale)).join('') + nestedConditions(flow.iterate.body,program,locale)
  if (flow.scope) s += conditionList(flow.scope.monitoring).map(c=>conditionHTML(program,c,'范围持续条件',locale)).join('')+conditionHTML(program,flow.scope.conditioning,'范围后继选择',locale)+nestedConditions(flow.scope.body,program,locale)
  for (const f of flow.sequence || Object.values(flow.branch || {})) s += nestedConditions(f,program,locale)
  return s
}
function collectConditions(program,spec,label,locale='zh') {
  const out=[]
  function add(raw,name){const c=resolveCondition(program,raw);out.push(name+' | '+t('runtime.selector',locale)+': '+(c.select||t('仅默认出口',locale))+' | '+(c.at?codeLabel(c.at,locale):t('范围边界或事件时',locale)));for(const item of c.cases||[])out.push('  '+t('按顺序匹配',locale)+' '+JSON.stringify(item.is)+'  ->  '+targetLabel(item.then,locale));out.push('  '+t('runtime.default',locale)+'  ->  '+targetLabel(c.default,locale))}
  function walk(f,path){if(f.iterate){conditionList(f.iterate.monitoring).forEach(c=>add(c,path+' '+codeLabel('iterate',locale)+' '+f.as+' '+codeLabel('monitoring',locale)));walk(f.iterate.body,path+'/'+f.as)}if(f.scope){conditionList(f.scope.monitoring).forEach(c=>add(c,path+' '+t('范围持续条件',locale)));add(f.scope.conditioning,path+' '+t('范围后继选择',locale));walk(f.scope.body,path+'/scope')}for(const x of f.sequence||Object.values(f.branch||{}))walk(x,path)}
  walk(spec.body,label);conditionList(spec.monitoring).forEach(c=>add(c,label+' '+codeLabel('monitoring',locale)));if(spec.conditioning)add(spec.conditioning,label+' '+codeLabel('conditioning',locale));return out.flatMap(line=>{const rows=[];for(let i=0;i<line.length;i+=100)rows.push(line.slice(i,i+100));return rows.length?rows:['']})
}
export function fullMapSVG(program,locale='zh') {
  const flows = [{id:'Main',flow:program.main.body,spec:program.main},...Object.entries(program.definitions).filter(([,d])=>['module','structure'].includes(d.kind)).map(([id,d])=>({id,flow:d.body,spec:d}))]
  const boxes = flows.map(x=>({...x,box:layout(x.flow,program,locale)})), w = Math.max(1040,...boxes.map(x=>x.box.w))+60
  let h = 20, chunks = []
  for (const {id,box,spec} of boxes) { chunks.push(textLine(22,h+22,id==='Main'?t('Main',locale):id,19,700)+draw(box,22,h+38)); h += box.h+65; for(const line of collectConditions(program,spec,id,locale)){chunks.push(textLine(28,h,line,12,400));h+=21};h+=35 }
  return svgHead(w,h+20)+chunks.join('')+'</svg>'
}
const csvCell = x => {
  let s = typeof x === 'object' && x !== null ? JSON.stringify(x) : String(x ?? '')
  if (typeof x === 'string' && /^(?:\s*[=+@\-]|[\t\r])/.test(s)) s = "'" + s
  return '"'+s.replace(/"/g,'""')+'"'
}
export function recordsCSV(state,spec) {
  const def = state.program.definitions[spec], fields = def.type === 'object' && def.fields ? Object.keys(def.fields) : ['value']
  const head = ['run_id','record_id','task_id','spec','actor','received_at','occurred_at','revision','received_local','received_time_zone','occurred_local','source_time_zone',...fields.map(f=>'data.'+f)]
  const rows = state.records.filter(r=>!r.withdrawn_by && r.spec === spec).map(r=>[state.id,r.id,r.task_id,r.spec,r.actor,new Date(r.received_at).toISOString(),r.occurred_at == null ? '' : new Date(r.occurred_at).toISOString(),r.revision,r.received_time_context?localISO(r.received_at,r.received_time_context.time_zone):'',r.received_time_context?.time_zone||'',r.time_context&&r.occurred_at!=null?localISO(r.occurred_at,r.time_context.time_zone):'',r.time_context?.time_zone||'',...fields.map(f=>def.type === 'object' && def.fields ? r.value[f] : r.value)])
  return '\uFEFF'+[head,...rows].map(r=>r.map(csvCell).join(',')).join('\r\n')+'\r\n'
}
const crcTable = Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++) n=n&1 ? 0xedb88320^(n>>>1) : n>>>1;return n>>>0})
function crc32(b) { let c=0xffffffff;for(const x of b)c=crcTable[(c^x)&255]^(c>>>8);return(c^0xffffffff)>>>0 }
export function zip(entries) {
  const chunks=[], central=[]; let offset=0
  for(const [name,value] of Object.entries(entries)) {
    const filename=Buffer.from(name), data=Buffer.isBuffer(value)?value:Buffer.from(value), crc=crc32(data)
    const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(0x800,6);local.writeUInt16LE(33,12);local.writeUInt32LE(crc,14);local.writeUInt32LE(data.length,18);local.writeUInt32LE(data.length,22);local.writeUInt16LE(filename.length,26)
    chunks.push(local,filename,data)
    const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(0x800,8);c.writeUInt16LE(33,14);c.writeUInt32LE(crc,16);c.writeUInt32LE(data.length,20);c.writeUInt32LE(data.length,24);c.writeUInt16LE(filename.length,28);c.writeUInt32LE(offset,42)
    central.push(c,filename);offset+=local.length+filename.length+data.length
  }
  const size=central.reduce((n,b)=>n+b.length,0),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(Object.keys(entries).length,8);end.writeUInt16LE(Object.keys(entries).length,10);end.writeUInt32LE(size,12);end.writeUInt32LE(offset,16)
  return Buffer.concat([...chunks,...central,end])
}
export function projectEntries(project,prefix='') {
  const out={}
  for(const [p,s] of Object.entries(project.files))out[prefix+p]=s
  for(const [p,a] of Object.entries(project.assets || {}))out[prefix+p]=Buffer.from(a.base64,'base64')
  return out
}
export function runEntries(state,locale='zh') {
  const entries={...projectEntries(state.project,'protocol-snapshot/'),'execution.json':JSON.stringify(publicState(state),null,2),'events.jsonl':state.history.map(e=>JSON.stringify(e)).join('\n')+'\n','executed-workflow.html':reportHTML(state,locale),'node-map.html':mapHTML(state.program,locale),'withdrawals.json':JSON.stringify(state.archive||[],null,2),'records/records.json':JSON.stringify(state.records.filter(r=>!r.withdrawn_by),null,2),'notes.json':JSON.stringify(state.notes,null,2)}
  for(const [name,d] of Object.entries(state.program.definitions))if(d.kind==='record')entries['records/'+name+'.csv']=recordsCSV(state,name)
  for(const [id,a] of Object.entries(state.attachments || {}))entries['attachments/'+id+'/'+a.name]=Buffer.from(a.base64,'base64')
  const manifest={schema:'protocol-run/0.1',run_id:state.id,revision:state.revision,status:state.status,engine:state.engine_version,unresolved_actual_operations:Object.values(state.tasks).filter(t=>t.stop_requested && t.status==='active').map(t=>t.id),files:Object.entries(entries).map(([name,value])=>({name,sha256:createHash('sha256').update(value).digest('hex'),bytes:Buffer.byteLength(value)}))}
  entries['manifest.json']=JSON.stringify(manifest,null,2);return entries
}
