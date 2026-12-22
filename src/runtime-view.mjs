export function parentModule(state, task, includeSelf = true) {
  let t = includeSelf ? task : state.tasks[task?.parent]
  while (t) { if (t.type === 'module') return t; t = state.tasks[t.parent] }
  return null
}
export function ancestors(state, task) { const result=[]; for(let t=task;t;t=state.tasks[t.parent])result.push(t);return result }
export function scopedInformation(state,name,context) {
  const d=state.program.definitions[name],scope=d.scope||'run'
  const owner=scope==='run'?'run':ancestors(state,context).find(t=>t.type===scope)?.id
  return owner ? state.information[owner+':'+name] : null
}
export function modulePanels(state) {
  const tasks=Object.values(state.tasks), nodes=tasks.filter(t=>t.type==='node')
  return tasks.filter(t=>t.type==='module').map(module=>{
    const ownNodes=nodes.filter(t=>parentModule(state,t)?.id===module.id)
    const activeNodes=ownNodes.filter(t=>['ready','active'].includes(t.status) && (!t.control_done || t.stop_requested))
    const unresolved=activeNodes.some(t=>t.stop_requested)
    if (!unresolved && (module.control_done || module.phase!=='body')) return null
    const belongs=id=>{const t=state.tasks[id];return t&&(t.id===module.id||parentModule(state,t)?.id===module.id)}
    const definition=state.program.definitions[module.definition]
    const raw=definition.conditioning,condition=typeof raw==='string'?state.program.definitions[raw]:raw
    const context=activeNodes[0]||module
    const information=Object.entries(state.program.definitions).filter(([,d])=>d.kind==='information').map(([name,definition])=>({name,definition,slot:scopedInformation(state,name,context)})).filter(x=>x.slot)
    return {id:module.id,module,definition,ownNodes,activeNodes,unresolved,context,information,records:state.records.filter(r=>belongs(r.task_id)),notes:state.notes.filter(n=>belongs(n.task_id)),condition,choice:module.choice||null}
  }).filter(Boolean)
}
export function runtimeMap(state, expanded=false, rootFlow=null) {
  let budget=0
  function flow(spec,taskId,path) {
    if(++budget>2000)return{kind:'limit',path}
    const task=state.tasks[taskId]
    if(spec.use) {
      const definition=state.program.definitions[spec.use]
      if(definition.kind==='structure')return{kind:'structure',definition:spec.use,label:definition.title||spec.use,path,child:flow(definition.body,task?.body,path+'/body')}
      if(expanded && definition.kind==='node')return {kind:'node',definition:spec.use,label:definition.title||spec.use,instruction:definition.instruction,role:definition.role,path,taskId:task?.id||null,status:task?.stop_requested?'stop_requested':task?.status||'pending'}
      const item={kind:'module',definition:spec.use,label:definition.title||spec.use,alias:spec.as||'',path,taskId:task?.id||null,status:task?(task.phase==='next'&&!task.control_done?'candidate':task.status):'pending',unresolved:Object.values(state.tasks).some(n=>n.type==='node'&&n.stop_requested&&parentModule(state,n)?.id===task?.id)}
      if(expanded)item.child=flow(definition.body,task?.body,path+'/body')
      if(task?.candidate)return{kind:'sequence',path,items:[item,flow(state.tasks[task.candidate].flow,task.candidate,path+'/candidate')]}
      return item
    }
    if(spec.sequence)return{kind:'sequence',path,items:spec.sequence.map((f,i)=>flow(f,task?.steps?.[i],path+'/'+i))}
    if(spec.branch)return{kind:'branch',alias:spec.as,path,items:Object.entries(spec.branch).map(([name,f])=>({name,tree:flow(f,state.tasks[task?.lanes?.[name]]?.body,path+'/'+name)}))}
    if(spec.converge)return{kind:'converge',path,handles:spec.converge,accept:spec.accept||'completed',status:task?.stop_requested?'stop_requested':task?.status||'pending'}
    if(spec.iterate){const round=state.tasks[task?.current||task?.rounds?.at(-1)];return{kind:'iterate',path,alias:spec.as,count:task?.rounds?.length||0,monitoring:spec.iterate.monitoring,child:flow(spec.iterate.body,round?.body,path+'/round')}}
    if(spec.scope){const body=flow(spec.scope.body,task?.body,path+'/body');return task?.candidate?{kind:'sequence',path,items:[body,flow(state.tasks[task.candidate].flow,task.candidate,path+'/candidate')]}:{kind:'scope',path,monitoring:spec.scope.monitoring,conditioning:spec.scope.conditioning,child:body}}
    return{kind:'limit',path}
  }
  if(rootFlow)return flow(rootFlow,null,'definition')
  const root=state.tasks[state.root],body=flow(state.program.main.body,root.body,'main')
  return root.candidate?{kind:'sequence',path:'root',items:[body,flow(state.tasks[root.candidate].flow,root.candidate,'main/candidate')]}:body
}

// Walk out from this occurrence. Stop at every unresolved fork, join or loop.
// A module's exit rule alone cannot identify the next operation in its body.
export function nextSummary(s,node,locale='zh'){
  const L=(a,b)=>locale==='en'?b:a, defs=s.program.definitions
  const join=L('等待并行分支汇合','Wait for parallel work')
  const loop=L('按循环条件决定是否进入下一轮','Next round depends on loop conditions')
  const first=(flow,depth=0)=>{
    if(!flow||depth>50)return ''
    if(flow.use){
      const d=defs[flow.use]
      return d.kind==='node'?(d.title||flow.use):first(d.body,depth+1)
    }
    if(flow.sequence)return first(flow.sequence[0],depth+1)
    if(flow.branch)return Object.values(flow.branch).map(f=>first(f,depth+1)).join(' + ')
    if(flow.converge)return join
    if(flow.iterate)return loop
    return first(flow.scope?.body,depth+1)
  }
  const end=L('本段结束','End of path')
  function after(t,depth=0){
    const p=s.tasks[t.parent]
    if(!p||depth>60)return end
    if(p.type==='lane')return join
    if(p.type==='iteration')return loop
    if(p.type==='sequence'){
      const next=p.flow.sequence[p.steps.indexOf(t.id)+1]
      if(next)return first(next)
    }
    if(['scope','module'].includes(p.type)&&p.body===t.id){
      const raw=p.spec.conditioning, rule=typeof raw==='string'?defs[raw]:raw
      if(rule){
        const outer=after(p,depth+1)
        const target=x=>x==='resume'?outer:typeof x==='string'?L('结束此路径','End path'):first(x)
        if(rule.cases?.length)return [...rule.cases.map(c=>String(c.is)+' → '+target(c.then)),L('其他','Otherwise')+' → '+target(rule.default)].join('  ·  ')
        return target(rule.default)
      }
    }
    return after(p,depth+1)
  }
  return node.stop_requested?L('等待实际停止确认','Await actual stop confirmation'):after(node)
}
