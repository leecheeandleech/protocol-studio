import { timeContext, validTimeContext } from './time.mjs'
import { randomUUID } from 'node:crypto'
import { ProtocolError, MISSING, evaluate, matches, isUnavailable, conditionList, resolveCondition, validateValue } from './language.mjs'

const terminal = new Set(['completed','failed','interrupted','cancelled','ended'])
const clone = x => structuredClone(x)
const error = message => { throw new ProtocolError(message) }
const done = t => Boolean(t && (t.control_done || terminal.has(t.status)))
export class Engine {
  constructor(state) { this.s = state; this.actor = { name:'Runtime', roles:[], source:'runtime' }; this.budget = 0 }
  static create(program, project, options = {}, now = Date.now()) {
    const s = { id:options.id || randomUUID(), title:options.title || program.title, engine_version:'0.3.0', frames:[],epoch:0, time_context:{storage:'UTC',server:timeContext(now)}, revision:0, status:'running', control_status:'running', created_at:now, now, program:clone(program), project:clone(project), tasks:{}, information:{}, records:[], notes:[], marks:{}, history:[], next_task:1, metadata:options.metadata || {} }
    const e = new Engine(s); e.initializeInformation('run','run')
    s.root = e.task('scope',null,{ spec:program.main, main:true, as:'main', phase:'body' }).id
    e.log('run.created',{ title:s.title }); e.settle(); return s
  }
  log(type, payload = {}, taskId = null, source = 'runtime', occurredAt = null) {
    const event = { id:randomUUID(), seq:this.s.history.length + 1, type, source, actor:source === 'human' ? this.actor.name : 'Runtime', actor_id:source === 'human' ? (this.actor.id || this.actor.name) : 'runtime', roles:source === 'human' ? this.actor.roles : [], task_id:taskId, received_at:this.s.now, occurred_at:occurredAt, payload:clone(payload), received_time_context:timeContext(this.s.now), source_time_context:source==='human'?this.sourceTimeContext||null:null }
    this.s.history.push(event); return event
  }
  task(type,parent,extra = {}) {
    const id = 't' + this.s.next_task++
    const t = { id, type, parent, status:'active', entered_at:this.s.now, children:[], ...extra }
    this.s.tasks[id] = t
    if (parent) this.s.tasks[parent].children.push(id)
    if (type === 'module') this.initializeInformation('module',id)
    if (type === 'iteration') this.initializeInformation('iteration',id)
    if (type === 'node') { t.status = 'ready'; this.initializeInformation('node',id); this.log('node.ready',{ definition:t.definition, alias:t.as },id) }
    return t
  }
  spawn(flow,parent,level) {
    const common = { flow:clone(flow), as:flow.as || null, level }
    if (flow.use) {
      const d = this.s.program.definitions[flow.use]
      return this.task(d.kind === 'node' ? 'node' : d.kind === 'structure' ? 'reference' : 'module',parent,{ ...common, definition:flow.use, phase:d.kind === 'module' ? 'body' : undefined, spec: ['module','structure'].includes(d.kind) ? d : undefined })
    }
    if (flow.sequence) return this.task('sequence',parent,{ ...common, cursor:0, steps:[], forks:{} })
    if (flow.branch) return this.task('branch',parent,common)
    if (flow.converge) return this.task('converge',parent,common)
    if (flow.iterate) return this.task('iterate',parent,{ ...common, rounds:[], current:null })
    if (flow.scope) return this.task('scope',parent,{ ...common, spec:flow.scope, phase:'body' })
    error('Invalid flow')
  }
  ancestors(t) { const a = []; while (t) { a.push(t); t = this.s.tasks[t.parent] }; return a }
  descendants(t) { return [t, ...t.children.flatMap(id=>this.descendants(this.s.tasks[id]))] }
  nearest(t,type) { return this.ancestors(t).find(x=>x.type === type && !(type === 'module' && x.phase === 'next')) }
  slot(name,context) {
    const d = this.s.program.definitions[name]
    if (!d || d.kind !== 'information') error(`Unknown information ${name}`)
    const scope = d.scope || 'run'
    const owner = scope === 'run' ? 'run' : this.nearest(context,scope)?.id
    if (!owner) return { key:null, value:MISSING, revision:0, scope, name }
    const key = owner + ':' + name
    return { key, value:MISSING, revision:0, scope, name, ...(this.s.information[key] || {}) }
  }
  initializeInformation(scope,owner) {
    for (const [name,d] of Object.entries(this.s.program.definitions)) if (d.kind === 'information' && (d.scope || 'run') === scope) {
      this.s.information[owner + ':' + name] = { name, scope, owner, revision:0, value:Object.hasOwn(d,'initial') ? clone(d.initial) : MISSING, source:Object.hasOwn(d,'initial') ? 'definition' : 'unreported' }
    }
  }
  findAlias(context,alias) {
    for (const scope of this.ancestors(context).filter(t=>['iteration','module','scope'].includes(t.type))) {
      const list = this.descendants(scope).filter(t=>t.as === alias && !['lane','iteration'].includes(t.type))
      if (list.length === 1) return list[0]
      if (list.length > 1) return null
    }
    return null
  }
  expression(source,context) {
    return evaluate(source, {
      variable:name=>name === 'exit_reason' ? (context.exit_reason || MISSING) : (this.nearest(context,'iteration')?.index || MISSING),
      call:(name,args)=> {
        const arg = args[0]
        if (name === 'info') return this.slot(arg,context).value
        if (name === 'param') return this.s.program.definitions[arg]?.value ?? MISSING
        if (name === 'outcome' || name === 'status') { const t = this.findAlias(context,arg); return t ? (name === 'outcome' ? (t.outcome ?? MISSING) : t.status) : MISSING }
        if (name === 'since') { const mark = this.s.marks[arg]; return mark ? Math.max(0,(this.s.now - mark.time)/1000) : MISSING }
        if (name === 'elapsed') {
          const ref = arg ? this.findAlias(context,arg) : context
          const time = ref?.type === 'node' ? ref.started_at : ref?.entered_at
          return time === undefined ? MISSING : Math.max(0,(this.s.now - time)/1000)
        }
        const loop = arg ? this.ancestors(context).find(x=>x.type === 'iterate' && x.as === arg) : this.ancestors(context).find(x=>x.type === 'iterate')
        if (!loop) return MISSING
        const rounds = loop.rounds.map(id=>this.s.tasks[id])
        if (name === 'started_count') return rounds.length
        if (name === 'completed_count') return rounds.filter(t=>t.status === 'completed').length
        if (name === 'ended_count') return rounds.filter(done).length
        if (name === 'failed_count') return rounds.filter(t=>t.status === 'failed').length
        if (name === 'interrupted_count') return rounds.filter(t=>['interrupted','cancelled'].includes(t.status)).length
        return MISSING
      }
    })
  }
  choose(condition,context,mode) {
    const c = resolveCondition(this.s.program,condition)
    const value = c.select === undefined ? null : this.expression(c.select,context)
    const index = (c.cases || []).findIndex(x=>matches(x.is,value))
    const target = index < 0 ? c.default : c.cases[index].then
    return { target:clone(target), selector:c.select || null, value:clone(value), case:index < 0 ? 'default' : index, mode }
  }
  finish(t,status = 'completed') { t.status = status; t.ended_at = this.s.now; t.control_done = true; return true }
  cancel(t,reason) {
    if (done(t)) return
    for (const id of t.children) this.cancel(this.s.tasks[id],reason)
    t.control_done = true; t.control_ended_at = this.s.now; t.cancel_reason = reason
    if (t.type === 'node' && t.status === 'active') { t.stop_requested = true; this.log('node.stop_requested',{ reason },t.id) }
    else { t.status = 'cancelled'; t.ended_at = this.s.now }
  }
  exitScope(t,reason,choice) {
    if (done(t) || t.phase === 'next') return false
    if (choice) this.log('monitoring.exit',choice,t.id)
    for (const id of t.children) this.cancel(this.s.tasks[id],reason)
    t.exit_reason = reason
    if (t.type === 'iterate') { this.log('iteration_scope.exited',{ reason, started_count:t.rounds.length },t.id); return this.finish(t) }
    t.body_done = true; return true
  }
  monitors() {
    let changed = false
    const tasks = Object.values(this.s.tasks).filter(t=>!done(t)).sort((a,b)=>this.ancestors(a).length - this.ancestors(b).length)
    for (const t of tasks) {
      if (done(t) || (['module','scope'].includes(t.type) && (t.phase !== 'body' || t.body_done))) continue
      const spec = t.type === 'iterate' ? t.flow.iterate : ['module','scope'].includes(t.type) ? t.spec : null
      for (const raw of conditionList(spec?.monitoring)) {
        const c = resolveCondition(this.s.program,raw)
        if ((c.at || (t.type === 'iterate' ? 'before_iteration' : 'on_event')) !== 'on_event') continue
        const choice = this.choose(raw,t,'monitoring')
        if (choice.target !== 'continue') { changed = this.exitScope(t,choice.target.exit,choice) || changed; break }
      }
    }
    return changed
  }
  advance(t) {
    if (done(t)) return false
    if (t.type === 'node') {
      const d = this.s.program.definitions[t.definition]
      if (d.type === 'wait' && t.status === 'active' && !t.wait_satisfied && d.wait_seconds !== undefined && (this.s.now - t.started_at)/1000 >= d.wait_seconds) {
        t.wait_satisfied = true; this.log('wait.satisfied',{ seconds:d.wait_seconds },t.id); return true
      }
      return false
    }
    if (t.type === 'reference') { if(!t.body){t.body=this.spawn(t.spec.body,t.id,t.spec.level).id;return true}const child=this.s.tasks[t.body];return done(child)?this.finish(t,child.status):false }
    if (t.type === 'sequence') {
      const specs = t.flow.sequence
      if (t.cursor < specs.length) {
        if (!t.steps[t.cursor]) {
          const child = this.spawn(specs[t.cursor],t.id,t.level); t.steps[t.cursor] = child.id
          if (child.type === 'branch') t.forks[child.as] = child.id
          return true
        }
        const child = this.s.tasks[t.steps[t.cursor]]
        if (child.type === 'branch' && child.launched) { t.cursor++; return true }
        if (done(child)) {
          if (child.status !== 'completed') return this.finish(t,child.status)
          t.cursor++; return true
        }
        return false
      }
      const forks = Object.values(t.forks).map(id=>this.s.tasks[id])
      if (forks.every(done)) return this.finish(t, forks.some(x=>x.status !== 'completed') ? 'ended' : 'completed')
      return false
    }
    if (t.type === 'branch') {
      if (!t.launched) {
        t.lanes = {}
        for (const [name,flow] of Object.entries(t.flow.branch)) {
          const lane = this.task('lane',t.id,{ as:name, level:t.level }); t.lanes[name] = lane.id
          lane.body = this.spawn(flow,lane.id,t.level).id
        }
        t.launched = true; this.log('branches.opened',{ branches:t.lanes },t.id); return true
      }
      const lanes = Object.values(t.lanes).map(id=>this.s.tasks[id])
      if (lanes.every(done)) return this.finish(t,lanes.every(x=>x.status === 'completed') ? 'completed' : 'ended')
      return false
    }
    if (t.type === 'lane' || t.type === 'iteration') {
      const child = this.s.tasks[t.body]
      if (done(child)) { this.log(t.type + '.ended',{ status:child.status },t.id); return this.finish(t,child.status) }
      return false
    }
    if (t.type === 'converge') {
      const sequence = this.ancestors(t).find(x=>x.type === 'sequence')
      const lanes = t.flow.converge.map(h=>{ const [fork,name] = h.split('.'); const f = this.s.tasks[sequence.forks[fork]]; return this.s.tasks[f.lanes?.[name]] })
      if (lanes.some(x=>!x)) return false
      const ended = lanes.every(done)
      if (ended && (t.flow.accept === 'ended' || lanes.every(x=>x.status === 'completed'))) {
        this.log('branches.converged',{ handles:t.flow.converge, instances:lanes.map(x=>x.id), accept:t.flow.accept || 'completed' },t.id); return this.finish(t)
      }
      if (ended && t.status !== 'blocked') { t.status = 'blocked'; t.blocked_reason = 'Branches ended without normal completion; completed convergence is not satisfied'; this.log('convergence.blocked',{ reason:t.blocked_reason },t.id); return true }
      return false
    }
    if (t.type === 'iterate') {
      if (t.current) {
        const current = this.s.tasks[t.current]
        if (!done(current)) return false
        if (current.status !== 'completed') return this.finish(t,current.status)
        t.current = null; return true
      }
      for (const raw of conditionList(t.flow.iterate.monitoring)) {
        const c = resolveCondition(this.s.program,raw)
        if ((c.at || 'before_iteration') !== 'before_iteration') continue
        const choice = this.choose(raw,t,'monitoring')
        if (choice.target !== 'continue') return this.exitScope(t,choice.target.exit,choice)
      }
      const round = this.task('iteration',t.id,{ index:t.rounds.length + 1, level:t.level })
      round.body = this.spawn(t.flow.iterate.body,round.id,t.level).id
      t.rounds.push(round.id); t.current = round.id
      this.log('iteration.started',{ index:round.index, started_count:t.rounds.length },round.id); return true
    }
    if (t.type === 'module' || t.type === 'scope') {
      if (t.phase === 'body') {
        if (!t.body && !t.body_done) { t.body = this.spawn(t.spec.body,t.id,t.type === 'module' ? 'node' : 'module').id; this.log(t.type + '.entered',{ definition:t.definition || 'scope' },t.id); return true }
        const body = this.s.tasks[t.body]
        if (!t.body_done && !done(body)) return false
        t.exit_reason ||= body?.status || 'completed'; t.body_ended_at = this.s.now
        this.log(t.type + '.exited',{ reason:t.exit_reason },t.id)
        const choice = this.choose(t.spec.conditioning,t,'conditioning')
        this.log('conditioning.selected',choice,t.id); t.phase = 'next'; t.choice = choice
        const target = choice.target
        if (target === 'resume') return this.finish(t)
        if (target === 'terminate') {
          this.cancel(this.s.tasks[this.s.root],'terminate'); this.s.control_status = 'terminated'; this.log('run.terminated',{},t.id); return true
        }
        if (target === 'end_branch') {
          const lane = this.ancestors(t).find(x=>x.type === 'lane')
          if (!lane) error('end_branch requires a containing named branch')
          this.cancel(lane,'end_branch'); lane.status = 'ended'; this.log('branch.ended',{ branch:lane.as },lane.id); return true
        }
        t.candidate = this.spawn(target,t.id,'module').id; return true
      }
      const child = this.s.tasks[t.candidate]
      if (done(child)) return this.finish(t,child.status)
    }
    return false
  }
  settle() {
    for (let turns = 0; turns < 10000; turns++) {
      let changed = this.monitors()
      // One structural transition per pass: ancestors get a chance to monitor every change.
      if (!changed) for (const t of Object.values(this.s.tasks)) { if (this.advance(t)) { changed = true; break } }
      if (!changed) {
        if (done(this.s.tasks[this.s.root]) && this.s.control_status === 'running') { this.s.control_status = 'completed'; this.log('run.control_ended') }
        const unresolved = this.s.pending_stops?.length || Object.values(this.s.tasks).some(t=>t.type === 'node' && t.stop_requested && t.status === 'active')
        this.s.status = this.s.control_status === 'running' ? 'running' : this.s.control_status + (unresolved ? '_pending_ack' : '')
        return
      }
    }
    error('Automatic transition budget exceeded; possible empty or unguarded cycle')
  }
  authorizeNode(t) {
    if (!t || t.type !== 'node') error('A node execution instance is required')
    const d = this.s.program.definitions[t.definition]
    if (!this.actor.admin && !this.actor.permissions?.includes('record') && !this.actor.roles.includes(d.role)) error(`This operation requires role ${d.role}`)
    return d
  }
  addRecord(specName,value,taskId = null,occurredAt = null) {
    const d = this.s.program.definitions[specName]
    if (!this.actor.admin && !this.actor.permissions?.includes('record') && d?.writers?.length && !d.writers.some(r=>this.actor.roles.includes(r))) error(`Not authorized to submit ${specName}`)
    if (!d || d.kind !== 'record') error(`Unknown record specification ${specName}`)
    validateValue(d,value,specName)
    if (d.type === 'object' && d.fields) {
      for (const [key,field] of Object.entries(d.fields)) {
        if (!Object.hasOwn(value,key)) { if (field.required !== false && !field.optional) error(`${specName}.${key} is required`); continue }
        validateValue(field,value[key],`${specName}.${key}`)
      }
    }
    if (d.type === 'file' && !this.s.attachments?.[value] && !this.s.project.assets?.[value]) error('File record must reference a bundled project asset or an uploaded attachment')
    const ev = this.log('record.submitted',{ spec:specName, value },taskId,'human',occurredAt)
    const record = { id:ev.id, spec:specName, value:clone(value), task_id:taskId, actor:this.actor.name, received_at:this.s.now, occurred_at:occurredAt, time_context:ev.source_time_context, received_time_context:ev.received_time_context, revision:1 }
    this.s.records.push(record); return record
  }
  updateInformation(update,context,occurredAt) {
    const d = this.s.program.definitions[update.name]
    if (!d || d.kind !== 'information') error(`Unknown information ${update.name}`)
    if (!this.actor.admin && !this.actor.permissions?.includes('record') && d.writers?.length && !d.writers.some(r=>this.actor.roles.includes(r))) error(`Not authorized to update ${update.name}`)
    const slot = this.slot(update.name,context)
    if (!slot.key) error(`${update.name} has no ${d.scope} instance in this context`)
    if (update.expected_revision !== slot.revision) error(`Information conflict for ${update.name}: expected revision ${slot.revision}`)
    if (Object.hasOwn(update,'value')) validateValue(d,update.value,update.name)
    else if (!['invalidated','conflict'].includes(update.state)) error('Update requires value, or invalidated/conflict state')
    const value = Object.hasOwn(update,'value') ? update.value : { $state:update.state }
    const event = this.log('information.updated',{ name:update.name, key:slot.key, value, previous_revision:slot.revision },context.id,'human',occurredAt)
    const { original_event_id, ...base } = slot
    this.s.information[slot.key] = { ...base, value:clone(value), revision:slot.revision + 1, event_id:event.id, actor:this.actor.name, received_at:this.s.now }
  }
  command(command,actor,now = Date.now()) {
    this.actor = { ...actor, source:'human' }
    if (!this.actor.name || !Array.isArray(this.actor.roles)) error('Authenticated participant required')
    this.s.now = Math.max(this.s.now,now)
    const c = command, t = this.s.tasks[c.task_id || this.s.root]
    const occurredAt = c.occurred_at == null || c.occurred_at === '' ? null : (typeof c.occurred_at === 'number' ? c.occurred_at : Date.parse(c.occurred_at))
    if(typeof c.occurred_at==='string' && c.occurred_at!=='' && !/(?:Z|[+-]\d{2}:\d{2})$/i.test(c.occurred_at)) error('Occurrence time must include a UTC offset')
    if (occurredAt !== null && !Number.isFinite(occurredAt)) error('Invalid occurrence time')
    this.sourceTimeContext=validTimeContext(c.time_context,occurredAt)
    if (!t) error('Unknown execution instance')
    if(actor.readonly) error('Read-only access')
    if(c.type!=='tick' && (c.epoch??0)!==(this.s.epoch??0))error('Run changed. Review the impact again.')
    if(c.type==='withdraw')return withdraw(this,c,t)
    if(this.s.pending_stops?.length && ['start','complete','fail'].includes(c.type)&&t.status!=='active')error('Confirm outstanding stops first')
    if (c.type === 'tick') {
      this.actor = { name:'Runtime', roles:[], source:'runtime' }
      this.log('timer.observed',{ time:this.s.now })
    } else {
      this.log('command.accepted',{ type:c.type },t.id,'human',occurredAt)
      if(c.type==='ack_stop'){
        const item=this.s.pending_stops?.find(n=>n.id===c.stop_id)
        if(!item||!c.reason?.trim())error('A correction reason is required')
        this.authorizeNode(item)
        this.s.pending_stops=this.s.pending_stops.filter(n=>n!==item)
        this.log('stop.confirmed',{reason:c.reason},item.id,'human',occurredAt)
      } else if (['start','complete','fail','interrupt'].includes(c.type)) {
        const d = this.authorizeNode(t)
        if (c.expected_status !== undefined && c.expected_status !== t.status) error(`Node state changed: now ${t.status}`)
        if (c.type === 'interrupt') {
          if (t.status !== 'active') error('Only an active node can be confirmed interrupted')
          if (!c.reason?.trim()) error('Interruption reason is required')
          t.stop_requested = false; this.finish(t,'interrupted'); this.log('node.interrupted',{ reason:c.reason },t.id,'human',occurredAt)
        } else {
          const afterExit = t.stop_requested && t.status === 'active' && ['complete','fail'].includes(c.type)
          if (!afterExit && (t.control_done || this.s.control_status !== 'running')) error('This execution is no longer permitted to advance')
          if (!afterExit && d.prerequisite && this.expression(d.prerequisite,t) !== true) error('Node prerequisite is not satisfied')
          if (c.type === 'start') {
            if (t.status !== 'ready') error('Only a READY node can start')
            delete t.reopened; t.status = 'active'; t.started_at = occurredAt ?? this.s.now; t.started_time_source = occurredAt === null ? 'annotation' : 'reported'
            this.log('node.started',{ time_source:t.started_time_source },t.id,'human',occurredAt)
          } else {
            if (!['ready','active'].includes(t.status)) error('Node is already terminal')
            if ((d.lifecycle || 'completion') === 'explicit' && t.status !== 'active' && !(t.reopened&&t.started_at!=null)) error('START must be reported first')
            if (c.type === 'complete' && d.type === 'wait' && d.wait_seconds !== undefined && (this.s.now - t.started_at)/1000 < d.wait_seconds) error('Wait duration has not elapsed')
            if (c.type === 'complete' && d.outcomes && !d.outcomes.includes(c.outcome)) error('A declared outcome is required')
            if (c.type === 'fail' && !c.reason?.trim()) error('Failure reason is required')
            for (const update of c.updates || []) {
              if (!(d.writes || []).includes(update.name)) error(`${t.definition} does not declare write access to ${update.name}`)
              this.updateInformation(update,t,occurredAt)
            }
            for (const r of c.records || []) this.addRecord(r.spec,r.value,t.id,occurredAt)
            if (c.type === 'complete') for (const name of d.required_updates || []) if (!(c.updates || []).some(u=>u.name===name && Object.hasOwn(u,'value'))) error(`Required information update missing: ${name}`)
            if (c.type === 'complete') for (const name of d.records || []) {
              const spec = this.s.program.definitions[name]
              if (spec.required !== false && !this.s.records.some(r=>!r.withdrawn_by && r.task_id === t.id && r.spec === name)) error(`Required record missing: ${name}`)
            }
            t.outcome = c.outcome ?? null; t.failure_reason = c.reason || null; t.actual_ended_at = occurredAt
            this.finish(t,c.type === 'complete' ? 'completed' : 'failed'); t.stop_requested = false
            if (afterExit) this.log('node.reported_after_exit',{ control_effect:'none' },t.id,'human',occurredAt)
            this.log(c.type === 'complete' ? 'node.completed' : 'node.failed',{ outcome:t.outcome, reason:c.reason || null },t.id,'human',occurredAt)
          }
        }
      } else if (c.type === 'update') {
        if(t.type==='node'&&t.control_done&&!t.stop_requested&&!this.replaying)error('Use a correction for completed steps')
        if (t.type === 'node' && (c.updates||[]).some(u=>!this.s.program.definitions[u.name]?.writers?.length)) this.authorizeNode(t)
        for (const update of c.updates || []) this.updateInformation(update,t,occurredAt)
        if (!c.updates?.length) error('No information updates supplied')
      } else if (c.type === 'note') {
        if(t.type==='node'&&t.control_done&&!this.replaying){
          if(!c.reason?.trim())error('A correction reason is required')
          this.log('note.late',{reason:c.reason},t.id,'human',occurredAt)
        }
        if (typeof c.text !== 'string' || !c.text.trim()) error('Note text is required')
        const ev = this.log('note.submitted',{ text:c.text },t.id,'human',occurredAt)
        this.s.notes.push({ id:ev.id, task_id:t.id, text:c.text, actor:this.actor.name, received_at:this.s.now, occurred_at:occurredAt, time_context:ev.source_time_context, received_time_context:ev.received_time_context, revision:1 })
      } else if (c.type === 'record') {
        if(t.type==='node'&&t.control_done&&!this.replaying){
          if(!c.reason?.trim())error('A correction reason is required')
          this.log('record.late',{reason:c.reason,spec:c.spec},t.id,'human',occurredAt)
        }
        if (t.type === 'node') this.authorizeNode(t)
        this.addRecord(c.spec,c.value,t.id,occurredAt)
      } else if (c.type === 'mark') {
        if (typeof c.name !== 'string' || !/^[A-Za-z_][\w.-]*$/.test(c.name)) error('Invalid event mark name')
        if (this.s.marks[c.name]) error('Mark already exists; use a distinct name for another occurrence')
        const ev = this.log('event.marked',{ name:c.name },t.id,'human',occurredAt)
        this.s.marks[c.name] = { event_id:ev.id, time:occurredAt ?? this.s.now, time_source:occurredAt === null ? 'annotation' : 'reported' }
      } else if (c.type === 'attachment') {
        if (!c.name || typeof c.base64 !== 'string' || c.base64.length > 14_000_000) error('Attachment name and up to 10 MB of file content are required')
        if (['.','..',''].includes(String(c.name).split(/[\\/]/).at(-1))) error('Invalid attachment filename')
        const id = randomUUID(); this.s.attachments ||= {}
        const bytes = Buffer.from(c.base64,'base64')
        if (bytes.length > 10_000_000) error('Attachment exceeds 10 MB')
        this.s.attachments[id] = { id, name:String(c.name).split(/[\\/]/).at(-1).replace(/[<>:"|?*\x00-\x1f]/g,'_'), mime:c.mime || 'application/octet-stream', base64:bytes.toString('base64'), actor:this.actor.name, received_at:this.s.now }
        this.log('attachment.saved',{ id, name:this.s.attachments[id].name, bytes:bytes.length },t.id,'human',occurredAt)
      } else if (c.type === 'correct') {
        if (!c.reason?.trim()) error('A correction reason is required')
        const original = this.s.history.find(e=>e.id === c.event_id)
        if (!original) error('Original event not found')
        if (!this.actor.admin && !this.actor.permissions?.includes('correct') && original.actor_id !== (this.actor.id || this.actor.name)) error('Only the original participant or host can correct this entry')
        const record = this.s.records.find(r=>r.id === c.event_id), note = this.s.notes.find(n=>n.id === c.event_id)
        if(this.s.voided?.[original.id]||record?.withdrawn_by||note?.withdrawn_by)error('Entry was withdrawn')
        if (record || note) {
          const item = record || note
          if (c.expected_revision !== item.revision) error('Correction conflict: entry has changed')
          if (record) { const spec=this.s.program.definitions[record.spec];validateValue(spec,c.value,record.spec);if (spec.type === 'file' && !this.s.attachments?.[c.value] && !this.s.project.assets?.[c.value]) error('Corrected file record must reference a saved attachment or bundled asset') }
          else if (typeof c.value !== 'string' || !c.value.trim()) error('Corrected note must contain text')
          const ev = this.log('entry.corrected',{ original_event:c.event_id, previous_value:record ? item.value : item.text,previous_time:item.occurred_at, value:c.value, reason:c.reason },item.task_id,'human',occurredAt)
          if (record) item.value = clone(c.value); else item.text = c.value
          if(occurredAt!==null){item.occurred_at=occurredAt;item.time_context=this.sourceTimeContext}
          item.revision++; item.corrected_by = ev.id
        } else if (original.type === 'information.updated') {
          const spec = this.s.program.definitions[original.payload.name]; validateValue(spec,c.value,spec.title || original.payload.name)
          const slot = this.s.information[original.payload.key]
          if (!slot || c.expected_revision !== slot.revision) error('Correction conflict: information has changed')
          const current = slot.event_id === original.id || slot.original_event_id === original.id
          const ev = this.log('information.corrected',{ original_event:c.event_id, key:original.payload.key, previous_value:current?slot.value:original.payload.value, value:c.value, reason:c.reason, updates_current:current },original.task_id,'human',occurredAt)
          if (current) { slot.value = clone(c.value); slot.revision++; slot.original_event_id = original.id; slot.event_id = ev.id }
        } else error('This event type cannot be corrected as a value; add a note to explain it')
      } else error(`Unknown command ${c.type}`)
    }
    this.settle(); this.s.revision++; return this.s
  }
}
export function applyCommand(state,command,actor,now) {
  const draft = clone(state)
  if(command.type==='withdraw'&&!draft.frames) draft.frames=legacyFrames(state)
  new Engine(draft).command(command,actor,now)
  if(command.type!=='withdraw' && (command.type!=='tick'||draft.history.length>state.history.length+1)){
    draft.frames??=legacyFrames(state)
    draft.frames.push(undoFrame(state,draft,command))
  }
  return draft
}
export function publicState(state) {
  const { project, frames, ...result } = state
  return { ...result, attachments:Object.fromEntries(Object.entries(state.attachments || {}).map(([id,{base64,...meta}])=>[id,meta])) }
}
export function visibleInformation(state,taskId) {
  const e = new Engine(state), t = state.tasks[taskId || state.root]
  return Object.entries(state.program.definitions).filter(([,d])=>d.kind === 'information').map(([name,d])=>({ ...e.slot(name,t), definition:d }))
}
// Reversible control deltas. Evidence and the append-only event log are never rewound.
const tables = ['tasks','information','marks']
function undoFrame(before,after,c) {
  const frame={seq:before.history.length+1, type:c.type, task:c.task_id, control:before.control_status}
  for(const table of tables) {
    const changes=frame[table]=Object.create(null)
    for(const key of new Set([...Object.keys(before[table]),...Object.keys(after[table])])) {
      const old=Object.hasOwn(before[table],key)?before[table][key]:undefined
      if(JSON.stringify(old)!==JSON.stringify(after[table][key])) changes[key]=old??null
    }
  }
  return frame
}

// Older runs have an event stream but no deltas. Rebuild using the original
// command boundaries and timestamps, and require identical structural events.
function legacyFrames(s) {
  let prev=Engine.create(s.program,s.project,{id:s.id},s.created_at)
  const frames=[]
  const starts=s.history.filter(e=>['command.accepted','timer.observed'].includes(e.type))
  for(const [i,e] of starts.entries()){
    const events=s.history.slice(e.seq, (starts[i+1]?.seq??s.history.length+1)-1)
    const find=type=>events.find(x=>x.type===type)?.payload
    const c={type:e.payload.type||'tick',task_id:e.task_id,occurred_at:e.occurred_at}
    const end=find('node.completed')||find('node.failed')||find('node.interrupted')
    if(end) Object.assign(c,end)
    c.records=events.filter(x=>x.type==='record.submitted').map(x=>x.payload)
    c.updates=events.filter(x=>x.type==='information.updated').map(({payload:p})=>({name:p.name,expected_revision:p.previous_revision,...(p.value?.$state?{state:p.value.$state}:{value:p.value})}))
    if(c.type==='record') Object.assign(c,c.records[0])
    if(c.type==='note') c.text=find('note.submitted').text
    if(c.type==='mark') c.name=find('event.marked').name
    const fix=find('entry.corrected')||find('information.corrected')
    if(fix) Object.assign(c,{event_id:fix.original_event,reason:fix.reason,value:fix.value,expected_revision:fix.key?prev.information[fix.key].revision:[...prev.records,...prev.notes].find(x=>x.id===fix.original_event)?.revision})
    const next=clone(prev)
    next.attachments=s.attachments
    const engine=new Engine(next);engine.replaying=true
    let pos=e.seq-1
    engine.log=(type,payload={},task=null)=>{
      const original=s.history[pos++]
      if(!original||type!==original.type||task!==original.task_id) error('Historical execution diverged')
      next.history.push(original)
      return original
    }
    if(c.type==='attachment'){
      next.history.push(e,events[0]);pos+=2;next.now=e.received_at;engine.settle()
    } else engine.command(c,{id:e.actor_id,name:e.actor,roles:e.roles,admin:true},e.received_at)
    if(pos!==e.seq+events.length) error('Historical execution diverged')
    frames.push(undoFrame(prev,next,c))
    prev=next
  }
  return frames
}

function withdraw(engine,c,t) {
  const s=engine.s
  if(!engine.actor.admin&&!engine.actor.permissions?.includes('withdraw'))error('Withdrawal permission required')
  if(!c.reason?.trim()||!['amend','repeat'].includes(c.mode))error('A correction reason is required')
  if(c.expected_revision!==s.revision)error('Run changed. Review the impact again.')
  if(t.type!=='node'||!['completed','failed','interrupted'].includes(t.status))error('Select a finished step')
  if(s.pending_stops?.length)error('Confirm outstanding stops first')
  const at=s.frames.findLastIndex(f=>f.task===t.id&&['complete','fail','interrupt'].includes(f.type))
  if(at<0)error('No matching submission')
  const removed=s.frames.splice(at), from=removed[0].seq
  const current=s.tasks, slots=s.information, marks=s.marks
  for(const table of tables){
    const restored={...s[table]}
    for(const f of [...removed].reverse())for(const [key,value] of Object.entries(f[table])){
      if(value===null)delete restored[key]
      else restored[key]=clone(value)
    }
    s[table]=restored
  }
  const base={...s,history:{length:s.history.length},control_status:removed[0].control}
  for(const key of tables)base[key]=clone(s[key])
  const old=s.tasks[t.id]
  if(!old||old.control_done&&(!old.stop_requested||c.mode==='repeat'))error('This stop belongs to a closed path')
  const affected=[], stops=[]
  for(const node of Object.values(current).filter(x=>x.type==='node')){
    const back=s.tasks[node.id]
    if(node.id!==t.id && back && node.status===back.status && !!node.stop_requested===!!back.stop_requested)continue
    affected.push(node.id)
    if(node.status==='active'&&(!back||back.status!=='active'||node.stop_requested&&!back.stop_requested))stops.push(clone(node))
    if(back&&back!==old&&!back.control_done&&back.status==='active'&&(node.status!=='active'||node.stop_requested&&!back.stop_requested)){
      back.status='ready';back.reopened=true
    }
  }
  const replacement='t'+s.next_task++
  const parent=s.tasks[old.parent]
  for(const list of [parent.children,parent.steps])if(list)for(let i=0;i<list.length;i++)if(list[i]===t.id)list[i]=replacement
  if(parent.body===t.id)parent.body=replacement
  delete s.tasks[t.id]
  const fresh={...old,id:replacement,status:old.stop_requested?'active':'ready',replaces:t.id,reopened:c.mode==='amend',entered_at:s.now}
  if(c.mode==='repeat'){delete fresh.started_at;delete fresh.started_time_source;delete fresh.wait_satisfied}
  s.tasks[replacement]=fresh
  for(const [key,slot] of Object.entries(s.information)){
    if(slot.owner===t.id){
      delete s.information[key]
      if(c.mode==='amend')s.information[replacement+':'+slot.name]={...slot,owner:replacement}
    } else if(slots[key]&&slots[key].event_id!==slot.event_id)slot.revision=slots[key].revision+1
  }
  if(c.mode==='repeat')engine.initializeInformation('node',replacement)
  const superseded=s.history.slice(from-1).filter(e=>!s.voided?.[e.id]&&
    ['node.completed','node.failed','node.interrupted','information.updated','information.corrected','event.marked','conditioning.selected','monitoring.exit'].includes(e.type))
  s.pending_stops=stops
  s.control_status=removed[0].control
  s.epoch=(s.epoch||0)+1
  const ev=engine.log('node.withdrawn',{mode:c.mode,reason:c.reason,previous_value:t.outcome??t.status,original_seq:from,replacement,affected,stops:stops.map(x=>x.id),superseded:superseded.map(e=>e.seq)},t.id,'human')
  s.voided||={}
  for(const e of superseded)s.voided[e.id]=ev.id
  const archived=Object.values(current).filter(n=>!s.tasks[n.id]||affected.includes(n.id))
  s.archive||=[]
  s.archive.push({event:ev.id,tasks:archived,information:slots,marks:marks})
  for(const r of [...s.records,...s.notes]){
    if(!r.withdrawn_by&&(!s.tasks[r.task_id]||affected.includes(r.task_id)&&s.history.find(e=>e.id===r.id)?.seq>=from))r.withdrawn_by=ev.id
  }
  engine.log('node.ready',{definition:fresh.definition,replaces:t.id},replacement)
  engine.settle()
  if(s.tasks[replacement].status==='cancelled')error('An active monitor would immediately cancel the reopened step')
  s.frames.push(undoFrame(base,s,c))
  s.revision++
}
