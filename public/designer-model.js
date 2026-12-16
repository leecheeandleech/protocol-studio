// Source paths identify authored locations. Never expand a referenced definition
// here: a shared substructure can run many times but has one authored body.
export const extend = (ref, ...path) => ({ ...ref, path: [...ref.path, ...path] })
export const same = (a, b) =>
  !!a && !!b && a.file === b.file && JSON.stringify(a.path) === JSON.stringify(b.path)
export const parent = (ref) => ({ ...ref, path: ref.path.slice(0, -2) })
export const indexOfStep = (ref) => (ref?.path.at(-2) === 'sequence' ? ref.path.at(-1) : null)
export const kindOf = (f) =>
  ['use', 'sequence', 'branch', 'converge', 'iterate', 'scope'].find((k) => Object.hasOwn(f, k))
export const levelOf = (d) => (d.kind === 'structure' ? d.level : d.kind === 'module' ? 'node' : 'module')
export const compatible = (d, level) => d.kind === level || (d.kind === 'structure' && d.level === level)

export function references(docs) {
  const uses = new Map()
  function conditionUse(value, ref, owner) {
    if (Array.isArray(value)) return value.forEach((v, i) => conditionUse(v, extend(ref, i), owner))
    if (typeof value !== 'string') return
    if (!uses.has(value)) uses.set(value, [])
    uses.get(value).push({ owner, ref, rule: true })
  }
  function walk(flow, ref, owner) {
    if (!flow || typeof flow !== 'object') return
    if (flow.use) {
      if (!uses.has(flow.use)) uses.set(flow.use, [])
      uses.get(flow.use).push({ owner, ref, alias: flow.as })
    }
    flow.sequence?.forEach((child, i) => walk(child, extend(ref, 'sequence', i), owner))
    for (const [name, lane] of Object.entries(flow.branch || {}))
      walk(lane, extend(ref, 'branch', name), owner)
    if (flow.iterate) {
      conditionUse(flow.iterate.monitoring, extend(ref, 'iterate', 'monitoring'), owner)
      walk(flow.iterate.body, extend(ref, 'iterate', 'body'), owner)
    }
    if (flow.scope) boundary(flow.scope, extend(ref, 'scope'), owner)
  }
  function boundary(d, ref, owner) {
    conditionUse(d.monitoring, extend(ref, 'monitoring'), owner)
    conditionUse(d.conditioning, extend(ref, 'conditioning'), owner)
    if (d.body) walk(d.body, extend(ref, 'body'), owner)
    const standalone = d.kind === 'condition' && d.mode === 'conditioning'
    const c = standalone ? d : d.conditioning
    if (!c || typeof c === 'string') return
    const base = { ...(standalone ? ref : extend(ref, 'conditioning')), level: 'module' }
    c.cases?.forEach((item, i) => walk(item.then, extend(base, 'cases', i, 'then'), owner))
    walk(c.default, extend(base, 'default'), owner)
  }
  for (const [file, doc] of Object.entries(docs)) {
    if (doc.main) boundary(doc.main, { file, path: ['main'], level: 'module' }, 'main')
    for (const [owner, d] of Object.entries(doc.definitions || {}))
      boundary(d, { file, path: ['definitions', owner], level: levelOf(d) }, owner)
  }
  return uses
}

export function handles(sequence, until) {
  return sequence
    .slice(0, until)
    .flatMap((x) => (x.branch && x.as ? Object.keys(x.branch).map((name) => x.as + '.' + name) : []))
}

// Keep both ends of a join inside the same sequence during moves and wraps.
export function joinsValid(sequence) {
  return sequence.every((x, i) => !x.converge || x.converge.every((h) => handles(sequence, i).includes(h)))
}

export function freshName(root, base) {
  const used = new Set()
  function visit(x) {
    if (!x || typeof x !== 'object') return
    if (x.as) used.add(x.as)
    Object.values(x).forEach(visit)
  }
  visit(root)
  let name = base,
    n = 2
  while (used.has(name)) name = base + n++
  return name
}

export function block(kind, root, items = []) {
  const body = items.length === 1 ? items[0] : { sequence: items }
  switch (kind) {
    case 'sequence':
      return { sequence: items }
    case 'branch':
      return { as: freshName(root, 'fork'), branch: { first: body, second: { sequence: [] } } }
    case 'scope':
      return { scope: { body, conditioning: { default: 'resume' } } }
    case 'iterate':
      return {
        as: freshName(root, 'rounds'),
        iterate: {
          body,
          monitoring: {
            at: 'before_iteration',
            select: 'started_count()',
            cases: [{ is: { gte: 3 }, then: { exit: 'count_limit' } }],
            default: 'continue',
          },
        },
      }
    default:
      throw Error('Unknown structure')
  }
}

export function transform(sequence, first, last, op, root, destination) {
  const result = sequence.slice(),
    items = result.splice(first, last - first + 1)
  let index = first,
    span = items.length
  if (op === 'move') {
    if (destination >= first && destination <= last + 1) return { result: sequence, index: first, span }
    index = destination > last ? destination - span : destination
    result.splice(index, 0, ...items)
  } else if (op === 'duplicate') {
    // Only duplicate references, never the definitions. Keep join handles local.
    const copies = structuredClone(items)
    // Nested sequences share the parent's alias namespace. Branch lanes,
    // iteration bodies and scopes have independent namespaces.
    function renameSiblings(siblings) {
      const names = new Map()
      for (const copy of siblings) {
        if (copy.as) {
          const alias = freshName([root, copies], copy.as + '_copy')
          if (copy.branch) names.set(copy.as, alias)
          copy.as = alias
        }
        if (copy.sequence) renameSiblings(copy.sequence)
        if (copy.converge)
          copy.converge = copy.converge.map((h) => {
            const [id, lane] = h.split('.')
            return names.has(id) ? names.get(id) + '.' + lane : h
          })
      }
    }
    renameSiblings(copies)
    result.splice(first, 0, ...items, ...copies)
    index += span
  } else if (op === 'remove') {
    span = 0
  } else {
    if (!joinsValid(items)) return null
    result.splice(first, 0, block(op, root, items))
    span = 1
  }
  if (!joinsValid(result)) return null
  return { result, index, span }
}

// The snapshot stores source strings only. Attachments, credentials and run
// state are never copied into the editor's undo stack.
export class History {
  past = []
  future = []
  record(before, after) {
    this.past.push({ before, after })
    if (this.past.length > 80) this.past.shift()
    this.future = []
  }
  step(redo = false) {
    const entry = (redo ? this.future : this.past).pop()
    if (!entry) return
    ;(redo ? this.past : this.future).push(entry)
    return redo ? entry.after : entry.before
  }
}

// A fork handle is local to its immediate sequence. A sibling branch or an
// iteration may legitimately reuse the same alias, so never replace globally.
export function renameFork(sequence, index, alias) {
  const old = sequence[index].as
  if (!alias || !old || alias === old || sequence.some((f) => f.as === alias)) return
  for (const item of sequence.slice(index + 1)) {
    if (item.converge)
      item.converge = item.converge.map((h) => (h.startsWith(old + '.') ? alias + h.slice(old.length) : h))
  }
}
