import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { readProject } from '../src/export.mjs'
import { compile, parse, rewrite } from '../src/language.mjs'
import {
  references,
  compatible,
  transform,
  handles,
  block,
  renameFork,
  History,
} from '../public/designer-model.js'

function demo() {
  const project = readProject(fileURLToPath(new URL('../examples/collaborative/', import.meta.url)))
  const docs = Object.fromEntries(Object.entries(project.files).map(([file, s]) => [file, parse(s, file)]))
  const main = docs['main.protocol'].main
  const defs = docs['definitions/workflow.protocol'].definitions
  return { project, docs, main, defs }
}

test('use counts describe authored positions, including candidates and nested structures', () => {
  const { docs } = demo(),
    uses = references(docs)
  assert.deepEqual(
    uses.get('inspect_equipment').map((x) => x.alias),
    ['inspection', 'recheck'],
  )
  assert.equal(uses.get('take_sample').length, 1)
  assert.equal(uses.get('Closure').length, 2)
  assert.equal(uses.get('Repair')[0].ref.level, 'module')
  for (const [id, items] of uses)
    for (const { ref } of items) assert.equal(ref.path.reduce((o, k) => o[k], docs[ref.file]).use, id)
})

test('shared condition uses include loop monitors and successor cases', () => {
  const { docs, defs } = demo()
  defs.again = { ...defs.PrepareEquipment.conditioning, kind: 'condition', mode: 'conditioning' }
  defs.PrepareEquipment.conditioning = 'again'
  defs.Acquire.body.iterate.monitoring = ['pre', 'during']
  const uses = references(docs)
  assert.equal(uses.get('again')[0].rule, true)
  assert.equal(uses.get('Repair')[0].owner, 'again')
  assert.equal(uses.get('during')[0].ref.path.at(-1), 1)
})

test('insertion respects structural level and only sees earlier fork handles', () => {
  const { main, defs } = demo()
  assert.equal(compatible(defs.SampleRound, 'module'), false)
  assert.equal(compatible(defs.SampleRound, 'node'), true)
  assert.equal(compatible(defs.Repair, 'node'), false)
  assert.deepEqual(handles(main.body.sequence, 0), [])
  assert.deepEqual(handles(main.body.sequence, 1), ['setup.instrument', 'setup.observer'])
})

test('wrap, move and remove protect joins while preserving complete pairs', () => {
  const { main } = demo(),
    seq = main.body.sequence
  assert.equal(transform(seq, 0, 0, 'move', main, 2), null)
  assert.equal(transform(seq, 1, 1, 'iterate', main), null)
  assert.equal(transform(seq, 0, 0, 'remove', main), null)
  assert.equal(transform(seq, 0, 0, 'branch', main), null)
  assert.deepEqual(transform(seq, 0, 1, 'iterate', main).result[0].iterate.body.sequence, seq.slice(0, 2))
  assert.deepEqual(transform(seq, 0, 1, 'move', main, seq.length).result.slice(-2), seq.slice(0, 2))
  assert.equal(seq.length, 7)
})

test('duplicate keeps shared IDs, assigns distinct aliases and rewrites local handles', () => {
  const { main, project, docs } = demo()
  const { result } = transform(main.body.sequence, 0, 1, 'duplicate', main)
  assert.equal(result[2].as, 'setup_copy')
  assert.deepEqual(result[3].converge, ['setup_copy.instrument', 'setup_copy.observer'])
  renameFork(result, 2, 'other')
  result[2].as = 'other'
  assert.deepEqual(result[3].converge, ['other.instrument', 'other.observer'])
  assert.equal(result[1].converge[0], 'setup.instrument')
  main.body.sequence = result
  project.files['main.protocol'] = rewrite(project.files['main.protocol'], docs['main.protocol'])
  assert.doesNotThrow(() => compile(project))
})

test('iteration preserves selected body and monitors before each new round', () => {
  const { defs } = demo()
  const body = defs.PrepareEquipment.body
  const loop = block('iterate', defs, [body])
  assert.equal(loop.iterate.monitoring.at, 'before_iteration')
  assert.equal(loop.iterate.body, body)
  assert.equal(loop.as, 'rounds2')
  assert.equal(loop.iterate.conditioning, undefined)
})

test('source edits preserve surrounding format and comments even when a collection grows', () => {
  const text =
    '// file\nprotocol { version: "0.1", /* doc */ title: "A", items: [// note\n "https://x/*q*/", /* nested */ 12] }'
  const d = parse(text)
  d.title = 'B'
  assert.equal(rewrite(text, d), text.replace('"A"', '"B"'))
  d.items.push(false)
  const next = rewrite(text, d)
  assert.deepEqual(parse(next), d)
  for (const s of ['// file', '/* doc */', '// note', '/* nested */', 'https://x/*q*/'])
    assert.equal(next.split(s).length, 2)
  assert.equal(rewrite(next, d), next)
})

test('one undo transaction restores both files and a new edit clears redo', () => {
  const { project, docs, defs, main } = demo()
  const history = new History(),
    original = { ...project.files }
  defs.ClosureCopy = structuredClone(defs.Closure)
  main.body.sequence.at(-1).use = 'ClosureCopy'
  for (const [file, doc] of Object.entries(docs)) project.files[file] = rewrite(original[file], doc)
  const program = compile(project)
  assert.equal(program.main.conditioning.cases[0].then.use, 'Closure')
  assert.equal(program.main.body.sequence.at(-1).use, 'ClosureCopy')
  history.record(original, project.files)
  assert.deepEqual(history.step(), original)
  assert.deepEqual(history.step(true), project.files)
  history.step()
  history.record(original, {})
  assert.equal(history.step(true), undefined)
})
