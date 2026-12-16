import posix from 'node:path/posix'

export class ProtocolError extends Error {
  constructor(message, details = {}) { super(message); this.name = 'ProtocolError'; Object.assign(this, details) }
}
const fail = (message, details) => { throw new ProtocolError(message, details) }
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k)
const unsafe = k => ['__proto__', 'prototype', 'constructor'].includes(k)

export function parse(source, filename = 'main.protocol', options = {}) {
  let i = 0
  function error(message) {
    const before = source.slice(0, i).split('\n')
    fail(`${filename}:${before.length}:${before.at(-1).length + 1}: ${message}`, { file: filename, line: before.length, column: before.at(-1).length + 1 })
  }
  function skip() {
    while (i < source.length) {
      if ((options.legacy ? /\s|,/ : /\s/).test(source[i])) { i++; continue }
      if (source.slice(i, i + 2) === '//') { while (i < source.length && source[i] !== '\n') i++; continue }
      if (source.slice(i, i + 2) === '/*') { const end = source.indexOf('*/', i + 2); if (end < 0) error('Unclosed comment'); i = end + 2; continue }
      break
    }
  }
  function string() {
    const start = i++
    while (i < source.length) {
      if (source[i] === '\\') { i += 2; continue }
      if (source[i++] === '"') { try { return JSON.parse(source.slice(start, i)) } catch { error('Invalid string escape') } }
    }
    error('Unclosed string')
  }
  // Optional spans let the visual editor replace a value without rewriting
  // unrelated definitions or losing the surrounding source comments.
  function value(depth = 0, path = []) {
    skip()
    const start = i
    const v = readValue(depth, path)
    options.onValue?.(path, start, i)
    return v
  }
  function readValue(depth, path) {
    if (depth > 100) error('Maximum nesting depth exceeded')
    skip()
    if (source[i] === '"') return string()
    if (source[i] === '{') {
      i++; const result = {}
      while (true) {
        skip(); if (source[i] === '}') { i++; return result }
        let key
        if (source[i] === '"') key = string()
        else { const m = /^[A-Za-z_][\w.-]*/.exec(source.slice(i)); if (!m) error('Expected a field name or }'); key = m[0]; i += key.length }
        if (unsafe(key)) error(`Reserved field name: ${key}`)
        if (own(result, key)) error(`Duplicate field: ${key}`)
        skip(); if (source[i++] !== ':') error('Expected : after field name')
        result[key] = value(depth + 1, options.onValue ? [...path, key] : path)
        if (!options.legacy) { skip(); if (source[i] === ',') { i++; skip(); if (source[i] === '}') error('Trailing comma is not allowed') } else if (source[i] !== '}') error('Expected comma between object entries') }
      }
    }
    if (source[i] === '[') {
      i++; const result = []
      while (true) { skip(); if (source[i] === ']') { i++; return result }; result.push(value(depth + 1, options.onValue ? [...path, result.length] : path)); if (!options.legacy) { skip(); if (source[i] === ',') { i++; skip(); if (source[i] === ']') error('Trailing comma is not allowed') } else if (source[i] !== ']') error('Expected comma between array entries') } }
    }
    const m = /^(?:-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true\b|false\b|null\b)/.exec(source.slice(i))
    if (!m) error('Expected a value (strings use double quotes; semicolons are not used)')
    i += m[0].length
    const result = JSON.parse(m[0]); if (typeof result === 'number' && !Number.isFinite(result)) error('Number must be finite')
    return result
  }
  skip(); if (source.slice(i, i + 8) !== 'protocol') error('Expected protocol { ... }')
  i += 8; const doc = value(); skip(); if (i !== source.length) error('Unexpected trailing input')
  if (!doc || Array.isArray(doc) || typeof doc !== 'object') error('Protocol document must be a block')
  return doc
}

export function print(doc) {
  const key = s => /^[A-Za-z_][\w.-]*$/.test(s) && !unsafe(s) ? s : JSON.stringify(s)
  function emit(v, depth) {
    const pad = '  '.repeat(depth)
    if (Array.isArray(v)) return v.length ? '[\n' + v.map(x => pad + '  ' + emit(x, depth + 1)).join(',\n') + '\n' + pad + ']' : '[]'
    if (v && typeof v === 'object') return Object.keys(v).length ? '{\n' + Object.entries(v).map(([k, x]) => pad + '  ' + key(k) + ': ' + emit(x, depth + 1)).join(',\n') + '\n' + pad + '}' : '{}'
    return JSON.stringify(v)
  }
  return 'protocol ' + emit(doc, 0) + '\n'
}

export function migrateProject(project) {
  const result = structuredClone(project), changed = []
  for (const [file, source] of Object.entries(result.files || {})) {
    try { parse(source, file) }
    catch (strictError) {
      let doc
      try { doc = parse(source, file, { legacy: true }) } catch { throw strictError }
      result.files[file] = print(doc); changed.push(file)
    }
  }
  return { project: result, changed }
}

export const MISSING = Object.freeze({ $state: 'missing' })
export const sameValue = (a,b) => { if (a===b) return true; if (!a || !b || typeof a!=='object' || typeof b!=='object' || Array.isArray(a)!==Array.isArray(b)) return false; const keys=Object.keys(a); return keys.length===Object.keys(b).length && keys.every(k=>Object.hasOwn(b,k)&&sameValue(a[k],b[k])) }
export const isUnavailable = v => Boolean(v && typeof v === 'object' && typeof v.$state === 'string')
const expressionCache = new Map()
const functions = new Set(['info','param','outcome','status','elapsed','since','started_count','completed_count','ended_count','failed_count','interrupted_count','available','state'])
export function expression(source) {
  if (typeof source !== 'string') fail('Expression must be a string')
  if (expressionCache.has(source)) return expressionCache.get(source)
  let i = 0, token
  function next() {
    while (/\s/.test(source[i] || '') && i < source.length) i++
    if (i === source.length) return token = { type: 'eof' }
    if (source[i] === '"') {
      const start = i++
      while (i < source.length) { if (source[i] === '\\') { i += 2; continue }; if (source[i++] === '"') return token = { type: 'literal', value: JSON.parse(source.slice(start, i)) } }
      fail('Unclosed expression string')
    }
    const n = /^(?:\d+(?:\.\d+)?)/.exec(source.slice(i))
    if (n) { i += n[0].length; return token = { type: 'literal', value: Number(n[0]) } }
    const id = /^[A-Za-z_]\w*/.exec(source.slice(i))
    if (id) { i += id[0].length; return token = ['true','false','null'].includes(id[0]) ? { type: 'literal', value: JSON.parse(id[0]) } : { type: 'id', value: id[0] } }
    const op = /^(===|!==|==|!=|<=|>=|&&|\|\||[+*/%!<>()\[\],-])/.exec(source.slice(i))
    if (!op) fail(`Invalid expression near ${source.slice(i, i + 16)}`)
    i += op[0].length; return token = { type: op[0] }
  }
  const precedence = { '||':1, '&&':2, '==':3, '!=':3, '===':3, '!==':3, '<':4, '>':4, '<=':4, '>=':4, '+':5, '-':5, '*':6, '/':6, '%':6 }
  function take(t) { if (token.type !== t) fail(`Expected ${t} in expression`); next() }
  function term(depth = 0) {
    if (depth > 80) fail('Expression too deeply nested')
    if (token.type === 'literal') { const value = token.value; next(); return { type:'literal', value } }
    if (['!','-'].includes(token.type)) { const op = token.type; next(); return { type:'unary', op, value: term(depth + 1) } }
    if (token.type === '(') { next(); const v = binary(0, depth + 1); take(')'); return v }
    if (token.type === '[') { next(); const values = []; while (token.type !== ']') { values.push(binary(0, depth + 1)); if (token.type !== ']') take(',') }; next(); return { type:'array', values } }
    if (token.type === 'id') {
      const name = token.value; next()
      if (token.type !== '(') { if (!['exit_reason','index'].includes(name)) fail(`Unknown expression identifier ${name}`); return { type:'variable', name } }
      if (!functions.has(name)) fail(`Unknown function ${name}`)
      next(); const args = []; while (token.type !== ')') { args.push(binary(0, depth + 1)); if (token.type !== ')') take(',') }; next()
      const required = ['info','param','outcome','status','since','available','state'].includes(name) ? 1 : 0
      if (args.length < required || args.length > 1) fail(`${name} expects ${required ? 'one argument' : 'zero or one argument'}`)
      return { type:'call', name, args }
    }
    fail('Expected expression operand')
  }
  function binary(min, depth = 0) {
    let left = term(depth)
    while ((precedence[token.type] || 0) > min) { const op = token.type, p = precedence[op]; next(); left = { type:'binary', op, left, right:binary(p, depth + 1) } }
    return left
  }
  next(); const result = binary(0); if (token.type !== 'eof') fail('Unexpected expression suffix')
  if (expressionCache.size > 4096) expressionCache.clear()
  expressionCache.set(source, result); return result
}

export function evaluate(source, environment) {
  function run(n) {
    if (n.type === 'literal') return n.value
    if (n.type === 'array') return n.values.map(run)
    if (n.type === 'variable') return environment.variable(n.name)
    if (n.type === 'call') {
      const args = n.args.map(run)
      if (n.name === 'available') return !isUnavailable(args[0])
      if (n.name === 'state') return isUnavailable(args[0]) ? args[0].$state : 'available'
      return environment.call(n.name, args)
    }
    if (n.type === 'unary') { const v = run(n.value); if (isUnavailable(v)) return v; if (n.op === '!') return typeof v === 'boolean' ? !v : MISSING; return typeof v === 'number' ? -v : MISSING }
    const a = run(n.left)
    if (n.op === '&&' && a === false) return false
    if (n.op === '||' && a === true) return true
    const b = run(n.right)
    if (isUnavailable(a) || isUnavailable(b)) return isUnavailable(a) ? a : b
    if (['==','===','!=','!=='].includes(n.op)) { const equal = sameValue(a,b); return ['==','==='].includes(n.op) ? equal : !equal }
    if (n.op === '&&' || n.op === '||') return typeof a === 'boolean' && typeof b === 'boolean' ? (n.op === '&&' ? a && b : a || b) : MISSING
    if (typeof a !== 'number' || typeof b !== 'number') return MISSING
    const ops = { '+':()=>a+b, '-':()=>a-b, '*':()=>a*b, '/':()=>a/b, '%':()=>a%b, '<':()=>a<b, '>':()=>a>b, '<=':()=>a<=b, '>=':()=>a>=b }
    const result = ops[n.op](); return typeof result === 'number' && !Number.isFinite(result) ? MISSING : result
  }
  return run(expression(source))
}

export function matches(pattern, value) {
  if (Array.isArray(pattern)) return Array.isArray(value) && value.length === pattern.length && pattern.every((p, i) => matches(p, value[i]))
  if (pattern && typeof pattern === 'object') {
    if (pattern.any === true) return true
    if (own(pattern, 'state')) return (isUnavailable(value) ? value.$state : 'available') === pattern.state
    if (isUnavailable(value)) return false
    if (own(pattern, 'in')) return pattern.in.some(p => matches(p, value))
    return ['gte','gt','lte','lt','eq'].every(k => !own(pattern,k) || (k === 'eq' ? sameValue(value,pattern[k]) : typeof value === 'number' && ({gte:()=>value>=pattern[k],gt:()=>value>pattern[k],lte:()=>value<=pattern[k],lt:()=>value<pattern[k]})[k]()))
  }
  return !isUnavailable(value) && sameValue(pattern,value)
}

export function safePath(p) {
  if (typeof p !== 'string' || p.includes('\\') || p.includes(':') || p.startsWith('/') || p.split('/').some(x => x === '..' || x === '' || x === '.')) fail(`Unsafe project path: ${p}`)
  return p
}
export const conditionList = x => !x ? [] : Array.isArray(x) ? x : [x]
export function resolveCondition(program, c) { return typeof c === 'string' ? program.definitions[c] : c }
export function compile(project) {
  if (!project || !project.files || typeof project.files !== 'object') fail('Project files are required')
  const entry = safePath(project.entry || 'main.protocol'), definitions = {}, docs = {}, sources = {}, visiting = new Set(), loaded = new Set()
  Object.keys(project.files).forEach(safePath); Object.keys(project.assets || {}).forEach(safePath)
  function load(file) {
    if (visiting.has(file)) fail(`Import cycle at ${file}`)
    if (loaded.has(file)) return
    if (typeof project.files[file] !== 'string') fail(`Missing source file: ${file}`)
    if (project.files[file].length > 2_000_000) fail(`Source file too large: ${file}`)
    const doc = parse(project.files[file], file); docs[file] = doc
    if (file !== entry && doc.main) fail(`${file}: Main may only be declared in the entry file`)
    if (doc.version !== '0.1') fail(`${file}: version must be "0.1"`)
    visiting.add(file)
    if (doc.imports && !Array.isArray(doc.imports)) fail(`${file}: imports must be an array`)
    for (const ref of doc.imports || []) {
      if (typeof ref !== 'string' || ref.includes('\\') || ref.includes(':') || ref.startsWith('/')) fail(`Unsafe import: ${ref}`); const path = safePath(posix.join(posix.dirname(file), ref)); load(path)
    }
    for (const [id, def] of Object.entries(doc.definitions || {})) {
      if (unsafe(id) || !/^[A-Za-z_][\w.-]*$/.test(id)) fail(`Invalid definition id: ${id}`)
      if (own(definitions, id)) fail(`Duplicate definition: ${id}`)
      definitions[id] = def; sources[id] = file
    }
    visiting.delete(file); loaded.add(file)
  }
  load(entry)
  const doc = docs[entry]
  if (!doc.main?.body) fail('The entry file needs main { body: ... }')
  const program = { version:'0.1', title:doc.title || project.name || 'Untitled protocol', definitions, main:doc.main, sources, entry }
  function ref(id, kind) { const d = definitions[id]; if (!d || !kind.includes(d.kind)) fail(`Expected ${kind.join('/')} definition: ${id}`); return d }
  const types = ['string','number','integer','boolean','enum','object','array','file','timestamp','duration']
  function dataSpec(d, label) {
    if (!types.includes(d.type)) fail(`${label}: unsupported data type ${d.type}`)
    if (d.fields) { if (d.type !== 'object' || typeof d.fields !== 'object' || Array.isArray(d.fields)) fail(`${label}: fields require an object specification`); for (const [key,field] of Object.entries(d.fields)) dataSpec(field,`${label}.${key}`) }
    if (d.type === 'enum' && (!Array.isArray(d.values) || !d.values.length || !d.values.every(x=>typeof x === 'string'))) fail(`${label}: enum values must be nonempty strings`)
  }
  function checkExpression(s) {
    function visit(n) {
      if (n.type === 'call' && ['info','param'].includes(n.name)) {
        const a = n.args[0]; if (a.type !== 'literal' || typeof a.value !== 'string') fail(`${n.name} reference must be a literal identifier`)
        ref(a.value, [n.name === 'info' ? 'information' : 'parameter'])
      }
      for (const v of Object.values(n)) { if (Array.isArray(v)) v.forEach(x=>x && typeof x === 'object' && visit(x)); else if (v && typeof v === 'object') visit(v) }
    }
    visit(expression(s))
  }
  function pattern(p) {
    if (Array.isArray(p)) return p.forEach(pattern)
    if (p && typeof p === 'object') {
      if (Object.hasOwn(p,'any') && (p.any !== true || Object.keys(p).length !== 1)) fail('Wildcard pattern must be { any: true }')
      if (Object.hasOwn(p,'state') && (!['missing','invalidated','conflict','available'].includes(p.state) || Object.keys(p).length !== 1)) fail('Invalid availability-state pattern')
      if (!Object.keys(p).length || Object.keys(p).some(k=>!['any','state','in','gte','gt','lte','lt','eq'].includes(k))) fail('Invalid case pattern')
      if (Object.hasOwn(p,'in')) { if (!Array.isArray(p.in) || !p.in.length || Object.keys(p).length !== 1) fail('Pattern in needs an array'); p.in.forEach(pattern) }
      for (const k of ['gte','gt','lte','lt']) if (own(p,k) && typeof p[k] !== 'number') fail(`${k} requires a number`)
    }
  }
  function condition(c, mode, place = 'scope') {
    c = resolveCondition(program, c)
    if (!c || typeof c !== 'object' || !own(c,'default')) fail(`${mode}: explicit default is required`)
    if (mode === 'monitoring' && c.at === 'before_iteration' && !['iteration','definition'].includes(place)) fail('before_iteration Monitoring can only be attached to Iterating')
    if (mode === 'conditioning' && c.at) fail('Conditioning runs only at its boundary and has no at checkpoint')
    if (c.mode && c.mode !== mode) fail('Condition mode does not match its use')
    if (c.select !== undefined) checkExpression(c.select)
    if (c.cases && (!Array.isArray(c.cases) || c.select === undefined)) fail('Cases require a selector and an array')
    for (const item of c.cases || []) { if (!own(item,'is') || !own(item,'then')) fail('Case requires is and then'); pattern(item.is); target(item.then, mode) }
    target(c.default, mode)
    if (mode === 'monitoring' && c.at && !['on_event','before_iteration'].includes(c.at)) fail('Invalid Monitoring checkpoint')
  }
  function target(t, mode) {
    if (mode === 'monitoring') { if (t !== 'continue' && !(t && typeof t.exit === 'string' && t.exit)) fail('Monitoring target must be continue or { exit: "reason" }'); return }
    if (['resume','end_branch','terminate'].includes(t)) return
    flow(t, 'module', new Map())
  }
  function flow(f, level, visible = new Map(), aliases = new Set()) {
    if (!f || typeof f !== 'object' || Array.isArray(f)) fail('Flow must be a block')
    const keys = ['use','sequence','branch','converge','iterate','scope'].filter(k=>own(f,k))
    if (keys.length !== 1) fail('Flow needs exactly one of use/sequence/branch/converge/iterate/scope')
    if (Object.keys(f).some(k=>!['as',keys[0],...(keys[0]==='converge'?['accept']:[])].includes(k))) fail('Unexpected flow field; attach conditional control only at its declared boundary')
    if (f.as) { if (typeof f.as !== 'string' || !/^[A-Za-z_]\w*$/.test(f.as) || aliases.has(f.as)) fail(`Invalid or duplicate occurrence alias: ${f.as}`); aliases.add(f.as) }
    if (own(f,'use')) { const d=ref(f.use,[level === 'node' ? 'node' : 'module','structure']);if(d.kind==='structure'&&d.level!==level)fail(`Structure ${f.use} has level ${d.level}, expected ${level}`) }
    if (own(f,'sequence')) {
      if (!Array.isArray(f.sequence)) fail('Sequence requires an array')
      const local = new Map()
      for (const item of f.sequence) {
        flow(item, level, local, aliases)
        if (item.branch) { if (!item.as) fail('Branching requires as'); local.set(item.as, Object.keys(item.branch)) }
      }
    }
    if (own(f,'branch')) {
      if (!f.branch || Array.isArray(f.branch) || !Object.keys(f.branch).length) fail('Branching needs named branches')
      for (const [name,b] of Object.entries(f.branch)) { if (!/^[A-Za-z_]\w*$/.test(name)) fail('Invalid branch name'); flow(b, level, new Map(), new Set()) }
    }
    if (own(f,'converge')) {
      if (!Array.isArray(f.converge) || !f.converge.length) fail('Converging needs branch handles')
      for (const handle of f.converge) { const [fork, name, extra] = typeof handle === 'string' ? handle.split('.') : []; if (extra || !visible.get(fork)?.includes(name)) fail(`Converging cannot see branch handle ${handle}; use a prior fork in the same sequence`) }
      if (f.accept && !['completed','ended'].includes(f.accept)) fail('Converging accept must be completed or ended')
    }
    if (own(f,'iterate')) {
      const it = f.iterate
      if (!f.as) fail('Iterating requires as')
      if (!conditionList(it?.monitoring).some(x=>(resolveCondition(program,x)?.at || 'before_iteration') === 'before_iteration')) fail('Iterating requires before_iteration Monitoring')
      conditionList(it.monitoring).forEach(x=>condition(x,'monitoring','iteration')); flow(it.body,level,new Map(),new Set())
    }
    if (own(f,'scope')) {
      if (level === 'node') fail('Module bodies cannot contain conditional scopes')
      const s = f.scope; flow(s.body,level,new Map(),new Set()); conditionList(s.monitoring).forEach(x=>condition(x,'monitoring')); condition(s.conditioning,'conditioning')
    }
  }
  for (const [id,d] of Object.entries(definitions)) {
    if (!d || typeof d !== 'object' || !['role','resource','parameter','information','record','node','module','condition','structure'].includes(d.kind)) fail(`${id}: invalid definition kind`)
    if (['parameter','information','record'].includes(d.kind)) dataSpec(d,id)
    if (d.kind === 'parameter' && !own(d,'value')) fail(`${id}: parameter needs value`)
    if (d.kind === 'information') {
      if (!['run','module','iteration','node'].includes(d.scope || 'run')) fail(`${id}: invalid information scope`)
      for (const r of d.writers || []) ref(r,['role'])
    }
    if (d.kind === 'resource' && d.file && !project.assets?.[safePath(d.file)]) fail(`${id}: missing bundled asset ${d.file}`)
    if (d.kind === 'node') {
      if (d.conditioning || d.monitoring) fail(`${id}: Node cannot contain Monitoring or Conditioning control`);
      if (d.prerequisite !== undefined) checkExpression(d.prerequisite)
      for (const name of d.required_updates || []) if (!(d.writes || []).includes(name)) fail(`${id}: required_updates must be declared in writes`)
      if (!['action','check','record','decision','wait','monitor'].includes(d.type)) fail(`${id}: invalid node type`)
      ref(d.role,['role'])
      if (typeof d.instruction !== 'string' || !d.instruction.trim()) fail(`${id}: instruction is required`)
      if (d.lifecycle && !['explicit','completion'].includes(d.lifecycle)) fail(`${id}: invalid lifecycle`)
      if (d.outcomes && (!Array.isArray(d.outcomes) || !d.outcomes.length || !d.outcomes.every(x=>typeof x === 'string'))) fail(`${id}: outcomes must be an array of strings`)
      if (d.wait_seconds !== undefined && (d.type !== 'wait' || typeof d.wait_seconds !== 'number' || d.wait_seconds < 0 || d.lifecycle !== 'explicit')) fail(`${id}: wait_seconds requires explicit Wait lifecycle and nonnegative seconds`)
      for (const r of d.records || []) ref(r,['record'])
      for (const w of d.writes || []) ref(w,['information'])
      for (const r of d.resources || []) ref(r,['resource'])
    }
    if (d.kind === 'condition') { if (!['monitoring','conditioning'].includes(d.mode)) fail(`${id}: condition mode is required`); condition(d,d.mode,'definition') }
    if (d.kind === 'structure') { if (d.conditioning || d.monitoring) fail(`${id}: pure structures have no control boundary; use a scope wrapper`);if (!['node','module'].includes(d.level)) fail(`${id}: structure level must be node or module`);flow(d.body,d.level) }
    if (d.kind === 'module') { flow(d.body,'node'); conditionList(d.monitoring).forEach(c=>condition(c,'monitoring')); condition(d.conditioning,'conditioning') }
  }
  flow(program.main.body,'module'); conditionList(program.main.monitoring).forEach(c=>condition(c,'monitoring')); condition(program.main.conditioning,'conditioning')
  for (const [id,d] of Object.entries(definitions)) {
    if (own(d,'initial')) validateValue(d,d.initial,id)
    if (d.kind === 'parameter') validateValue(d,d.value,id)
  }
  const completedStructures=new Set(),openStructures=new Set()
  function checkStructure(id){if(completedStructures.has(id))return;if(openStructures.has(id))fail(`Recursive structure reference: ${id}`);openStructures.add(id);function scan(f){if(f.use&&definitions[f.use].kind==='structure')checkStructure(f.use);for(const x of f.sequence||Object.values(f.branch||{}))scan(x);if(f.iterate)scan(f.iterate.body);if(f.scope)scan(f.scope.body)}scan(definitions[id].body);openStructures.delete(id);completedStructures.add(id)}
  for(const [id,d]of Object.entries(definitions))if(d.kind==='structure')checkStructure(id)
  const checked = new Set()
  function reachableTarget(target,inBranch) {
    if (target === 'end_branch' && !inBranch) fail('end_branch target requires a containing named branch at every reachable use')
    if (target && typeof target === 'object') reachableFlow(target,inBranch)
  }
  function reachableCondition(raw,inBranch) {
    const c=resolveCondition(program,raw); for(const x of c.cases || []) reachableTarget(x.then,inBranch); reachableTarget(c.default,inBranch)
  }
  function reachableFlow(f,inBranch) {
    if(f.use) { const key=f.use+':'+inBranch; if(!checked.has(key)){checked.add(key);const d=definitions[f.use];if(d.kind==='structure')reachableFlow(d.body,inBranch);else reachableCondition(d.conditioning,inBranch)} }
    if(f.sequence)f.sequence.forEach(x=>reachableFlow(x,inBranch))
    if(f.branch)Object.values(f.branch).forEach(x=>reachableFlow(x,true))
    if(f.iterate)reachableFlow(f.iterate.body,inBranch)
    if(f.scope){reachableFlow(f.scope.body,inBranch);reachableCondition(f.scope.conditioning,inBranch)}
  }
  reachableFlow(program.main.body,false); reachableCondition(program.main.conditioning,false)
  return program
}

export function validateValue(spec, value, label = 'Value') {
  const valid = ({string:()=>typeof value === 'string',number:()=>typeof value === 'number' && Number.isFinite(value),integer:()=>Number.isSafeInteger(value),boolean:()=>typeof value === 'boolean',enum:()=>spec.values.includes(value),object:()=>Boolean(value) && typeof value === 'object' && !Array.isArray(value),array:()=>Array.isArray(value),file:()=>typeof value === 'string',timestamp:()=>typeof value === 'string' && Number.isFinite(Date.parse(value)),duration:()=>typeof value === 'number' && Number.isFinite(value) && value>=0})[spec.type]
  if (!valid || !valid()) fail(`${label}: expected ${spec.type}`)
  if (typeof value === 'number' && ((spec.min !== undefined && value < spec.min) || (spec.max !== undefined && value > spec.max))) fail(`${label}: outside allowed range`)
  if (spec.type === 'object' && spec.fields) for (const [key,field] of Object.entries(spec.fields)) { if (!Object.hasOwn(value,key)) { if (field.required !== false && !field.optional) fail(`${label}.${key}: required field missing`) } else validateValue(field,value[key],`${label}.${key}`) }
  return value
}

// Replace the smallest changed values. A changed collection may need new
// separators. Retain any internal comments above that collection in order.
export function rewrite(source, doc) {
  if (source === undefined) return print(doc)
  const spans = new Map()
  const prev = parse(source, 'draft', {
    onValue: (path, start, end) => spans.set(JSON.stringify(path), { start, end }),
  })
  const edits = []
  function diff(a, b, path) {
    if (a === b) return
    if (a && b && typeof a === 'object' && typeof b === 'object' &&
        Array.isArray(a) === Array.isArray(b) &&
        JSON.stringify(Object.keys(a)) === JSON.stringify(Object.keys(b))) {
      for (const k of Object.keys(a)) diff(a[k], b[k], [...path, Array.isArray(a) ? Number(k) : k])
      return
    }
    const { start, end } = spans.get(JSON.stringify(path))
    const indent = source.slice(source.lastIndexOf('\n', start - 1) + 1, start).match(/^\s*/)[0]
    const tokens = source.slice(start, end).match(/"(?:\\.|[^"\\])*"|\/\/[^\r\n]*|\/\*[\s\S]*?\*\//g) || []
    const notes = tokens.filter(x => x.startsWith('/'))
    const rendered = print(b).slice('protocol '.length, -1)
    const replacement = [...notes, rendered.replaceAll('\n', '\n' + indent)].join('\n' + indent)
    edits.push({ start, end, replacement })
  }
  diff(prev, doc, [])
  for (const { start, end, replacement } of edits.sort((a,b) => b.start - a.start))
    source = source.slice(0, start) + replacement + source.slice(end)
  return source
}
