import {icon} from '/icons.js'
import { t, codeLabel, getLocale } from '/i18n.js'
import { esc } from './graph.js'
import { parse, rewrite, compile } from '/language.js'
import {
  extend,
  same,
  parent,
  indexOfStep,
  kindOf,
  levelOf,
  compatible,
  references,
  handles,
  block,
  transform,
  renameFork,
  History,
} from './designer-model.js'

const L = (zh, en) => (getLocale() === 'zh' ? zh : en)
const attr = (x) => esc(JSON.stringify(x))
const at = (action, ref) => `data-edit="${action}" data-loc="${attr(ref)}"`
const label = (s) => esc(codeLabel(s))
const isRef = (d) => ['module', 'node', 'structure', 'condition'].includes(d?.kind)
const symbols = new Map([['↶','undo'],['↷','redo'],['＋','plus'],['↑','up'],['↓','down'],['↗','drill'],['×','close']])
function buttonLabel(op,text){
  if(op==='back'||op==='jump')return esc(text)
  if(op==='open'&&text.endsWith(' ↗'))return esc(text.slice(0,-2))+icon('drill',15)
  if(symbols.has(text))return icon(symbols.get(text),op==='insert'?14:17)
  if(text.startsWith('＋ '))return icon('plus',15)+esc(text.slice(2))
  if(text.endsWith(' ↗'))return esc(text.slice(0,-2))+icon('drill',15)
  if(text.startsWith('← '))return icon('back',15)+esc(text.slice(2))
  return (op==='copy'?icon('copy'):'')+esc(text)
}
const button = (op, ref, text, title = text, extras = '') =>
  `<button type="button" ${at(op, ref)} title="${esc(title)}" aria-label="${esc(title)}" ${extras}>${buttonLabel(op,String(text))}</button>`
const badId = (id) =>
  !/^[A-Za-z_][\w.-]*$/.test(id) || ['main', 'constructor', 'prototype', '__proto__'].includes(id)
const locName = (ref) =>
  ref.path
    .slice(ref.path[0] === 'main' ? 1 : 2)
    .filter((k) => k !== 'body')
    .map((k) => (typeof k === 'number' ? k + 1 : codeLabel(k)))
    .join(' / ')
const key = (ref) => JSON.stringify([ref.file, ref.path])
const selectedWithin = (ref, child) =>
  child && ref.file === child.file && ref.path.every((k, i) => k === child.path[i])
const patternText = (value) => (typeof value === 'string' ? value : JSON.stringify(value))

// Only the collapsed preview uses these labels. The editable selector and
// pattern keep their original types, identifiers and evaluation order.
function patternLabel(v) {
  if (Array.isArray(v)) return '(' + v.map(patternLabel).join(', ') + ')'
  if (typeof v === 'boolean') return codeLabel(String(v))
  if (typeof v === 'string' && ['true', 'false', '*'].includes(v)) return JSON.stringify(v)
  if (!v || typeof v !== 'object') return patternText(v)
  if (v.any === true) return '∗'
  if (v.state) return codeLabel(v.state)
  const operators = { gte: '≥', gt: '>', lte: '≤', lt: '<', eq: '=', in: '∈' }
  return Object.entries(v)
    .map(([k, x]) => (operators[k] || k) + ' ' + patternLabel(x))
    .join(' ∧ ')
}

const option = (v, s, chosen) => `<option value="${esc(v)}"${chosen ? ' selected' : ''}>${esc(s)}</option>`

export function createDesigner(host) {
  const {
    app,
    ui,
    dialog,
    get,
    set,
    allDefs,
    selectedRef,
    definitionRef,
    field,
    definitionInspector,
    render,
    openDialog,
    defaultDefinition,
    kinds,
  } = host
  let trail = [],
    anchor = null,
    history = new History(),
    saved,
    search = '',
    uses,
    defs,
    drag,
    sourceStart
  const files = () => ui.project.project.files
  const active = () => get(selectedRef())
  const cursor = () =>
    structuredClone({ selectedDef: ui.selectedDef, flow: ui.flow, trail, anchor, file: ui.file })
  const snapshot = () => ({ files: { ...files() }, cursor: cursor() })
  const isDirty = () => JSON.stringify(files()) !== saved
  const update = () => {
    ui.dirty = isDirty()
    try {
      ui.program = compile(ui.project.project)
      ui.error = ''
    } catch (e) {
      ui.error = e.message
    }
  }
  function reset() {
    trail = []
    anchor = null
    search = ''
    history = new History()
    sourceStart = null
    saved = JSON.stringify(files())
  }
  function savedNow(content) {
    saved = JSON.stringify(content)
    ui.dirty = isDirty()
  }
  function restore(s) {
    const c = s.cursor
    ui.project.project.files = { ...s.files }
    ui.docs = Object.fromEntries(Object.entries(files()).map(([file, text]) => [file, parse(text, file)]))
    ui.selectedDef = c.selectedDef
    ui.flow = c.flow
    ui.file = c.file
    trail = c.trail
    anchor = c.anchor
    normalize()
    update()
    render()
    reveal()
  }
  function normalize() {
    if (!selectedRef()) {
      ui.selectedDef = 'main'
      ui.flow = null
    }
    trail = trail.filter((x) => x.id === 'main' || definitionRef(x.id))
    if (ui.flow && (!get(ui.flow) || typeof get(ui.flow) !== 'object' || !kindOf(get(ui.flow))))
      ui.flow = null
    if (!ui.flow) anchor = null
  }
  function sourceInput(value) {
    sourceStart ??= snapshot()
    files()[ui.file] = value
    ui.dirty = isDirty()
    const status = app.querySelector('.inline-status')
    if (status) status.textContent = ui.dirty ? t('● 尚未保存') : t('✓ 已保存 · r') + ui.project.revision
  }
  function applySource() {
    const docs = Object.fromEntries(Object.entries(files()).map(([file, s]) => [file, parse(s, file)]))
    const program = compile(ui.project.project)
    ui.docs = docs
    ui.program = program
    ui.error = ''
    if (sourceStart) {
      ui.flow = null
      anchor = null
      trail = []
      normalize()
      if (JSON.stringify(sourceStart.files) !== JSON.stringify(files()))
        history.record(sourceStart, snapshot())
      sourceStart = null
    }
    update()
  }

  // One operation can modify the containing file and the definition file.
  // Capture them together so Undo never leaves an orphan or a dangling use.
  function touch(changed, redraw = true, before = snapshot()) {
    try {
      for (const file of new Set([changed].flat())) {
        files()[file] = rewrite(files()[file], ui.docs[file])
      }
    } catch (e) {
      restore(before)
      throw e
    }
    normalize()
    update()
    if (JSON.stringify(before.files) !== JSON.stringify(files())) history.record(before, snapshot())
    if (redraw) render()
    else {
      const stamp = app.querySelector('.inline-status')
      if (stamp) stamp.textContent = ui.dirty ? t('● 尚未保存') : t('✓ 已保存 · r') + ui.project.revision
      for (const el of app.querySelectorAll('[data-edit="undo"]')) el.disabled = !history.past.length
      for (const el of app.querySelectorAll('[data-edit="redo"]')) el.disabled = !history.future.length
      const status = app.querySelector('.check-result')
      if (status) status.innerHTML = host.validation()
      // A blur can precede a click in another pane. Replace only the
      // changed labels so the pending click still reaches its original target.
      prepare()
      const preview = document.createElement('template')
      preview.innerHTML = paper()
      for (const selector of [
        '.sheet-title',
        '.part-head .select-block',
        '.unit .select-block',
        '.rule summary',
        '.handles',
        '.preview',
        '.locations',
      ]) {
        const fresh = preview.content.querySelectorAll(selector)
        app.querySelectorAll('.workpaper ' + selector).forEach((el, i) => {
          if (fresh[i] && el.innerHTML !== fresh[i].innerHTML) el.innerHTML = fresh[i].innerHTML
        })
      }
      for (const el of app.querySelectorAll('[data-title-id]')) el.textContent = title(el.dataset.titleId)
      filterLibrary()
    }
  }
  function prepare() {
    defs = allDefs()
    uses = references(ui.docs)
  }
  const title = (id) => (id === 'main' ? t('Main') : defs[id]?.title || id)
  function range(ref) {
    const i = indexOfStep(ref)
    if (i === null) return null
    const a = anchor && same(parent(ref), parent(anchor)) ? (indexOfStep(anchor) ?? i) : i
    return [Math.min(i, a), Math.max(i, a)]
  }
  function highlighted(ref) {
    if (same(ui.flow, ref)) return true
    const span = range(ui.flow),
      i = indexOfStep(ref)
    return span && i !== null && same(parent(ui.flow), parent(ref)) && i >= span[0] && i <= span[1]
  }
  function reveal() {
    const el = app.querySelector('.workpaper .current')
    if (el) {
      for (let n = el.parentElement; n; n = n.parentElement) if (n.tagName === 'DETAILS') n.open = true
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      el.focus({ preventScroll: true })
    }
  }
  function select(ref, shift = false) {
    if (!shift || indexOfStep(ref) === null || !anchor || !same(parent(anchor), parent(ref))) anchor = ref
    ui.flow = ref
    render()
    app.querySelector('.inspector')?.scrollTo(0, 0)
    reveal()
  }
  function go(id, flow = null, back = null) {
    if (id !== 'main' && !definitionRef(id)) return
    const paper = app.querySelector('.canvas')
    const pos = back === null ? null : trail[back]
    if (pos) trail = trail.slice(0, back)
    else if (id !== ui.selectedDef) {
      // Return to an ancestor without accumulating Main › Module › Main.
      const ancestor = trail.findLastIndex((entry) => entry.id === id)
      if (ancestor !== -1) trail = trail.slice(0, ancestor)
      else {
        trail.push({ id: ui.selectedDef, ref: ui.flow, top: paper?.scrollTop || 0 })
        if (trail.length > 15) trail.shift()
      }
    }
    ui.selectedDef = id
    anchor = ui.flow = flow && get(flow) && kindOf(get(flow)) ? flow : null
    render()
    app.querySelector('.canvas')?.scrollTo(0, pos?.top || 0)
    app.querySelector('.inspector')?.scrollTo(0, 0)
    if (flow) reveal()
  }
  function links(id) {
    const entries = uses.get(id) || []
    return `<div class="locations"><b>${L('直接使用位置', 'Direct uses')} · ${entries.length}</b>${entries.map(({ owner, ref, alias, rule }) => button('jump', { owner, ref, rule }, title(owner) + ' › ' + locName(ref) + (alias ? ' · ' + alias : ''))).join('')}</div>`
  }
  function library() {
    return `<aside class="library"><div class="shelf-head"><div class="find-icon">${icon("search",16)}</div><input id="find-def" type="search" placeholder="${L('搜索定义或 ID', 'Find title or ID')}" aria-label="${L('搜索定义', 'Find definitions')}" value="${esc(search)}"><button class="small" data-action="new-definition">${icon('plus')}${t('＋ 新建定义').replace(/^[＋+]\s*/, '')}</button></div>
    <button class="entry ${ui.selectedDef === 'main' ? 'active' : ''}" ${at('open', 'main')}>${t('Main')}</button>
    ${Object.entries(kinds)
      .map(([kind, name]) => {
        const items = Object.entries(defs).filter(([, d]) => d.kind === kind)
        if (!items.length) return ''
        return `<section class="shelf-group" data-kind="${kind}"><h3>${icon(kind,16)}${t(name)} <span>${items.length}</span></h3>${items.map(([id, d]) => `<button class="entry ${id === ui.selectedDef ? 'active' : ''}" ${at('open', id)} title="${esc(id)}"><span data-title-id="${esc(id)}">${esc(title(id))}</span>${isRef(d) ? `<small>${uses.get(id)?.length || 0}</small>` : ''}</button>`).join('')}</section>`
      })
      .join('')}</aside>`
  }
  function filterLibrary() {
    for (const group of app.querySelectorAll('.shelf-group')) {
      for (const el of group.querySelectorAll('.entry'))
        el.hidden = !(el.title + ' ' + el.textContent).toLowerCase().includes(search.trim().toLowerCase())
      group.hidden = !group.querySelector('.entry:not([hidden])')
    }
  }
  function insert(ref, index) {
    return `<div class="gap" data-drop="${attr({ ref, index })}">${button('insert', { ref, index }, '＋', L('在此插入', 'Insert here') + ' · ' + (index + 1))}</div>`
  }
  function flow(f, ref) {
    const k = kindOf(f),
      d = defs[f.use],
      index = indexOfStep(ref)
    const pick = `${at('pick', ref)} class="select-block ${highlighted(ref) ? 'chosen' : ''} ${same(ui.flow, ref) ? 'current' : ''}" aria-pressed="${!!highlighted(ref)}"`
    const grip =
      index !== null
        ? `<span data-grip="${attr(ref)}" class="grip" title="${L('拖动排序', 'Drag to move')}">${icon('grip',16)}</span>`
        : ''
    const alias = f.as ? `<code>${esc(f.as)}</code>` : ''
    const wrap = (html) => `<div class="part type-${k}">${html}</div>`
    if (k === 'use') {
      const meta = [
        d?.role ? title(d.role) : '',
        d?.body?.sequence
          ? d.body.sequence.length + L(' 项', d.body.sequence.length === 1 ? ' step' : ' steps')
          : '',
        d?.monitoring ? codeLabel('monitoring') : '',
        d?.conditioning?.cases?.length
          ? d.conditioning.cases.length +
            L(' 条规则', d.conditioning.cases.length === 1 ? ' case' : ' cases')
          : '',
      ].filter(Boolean)
      return wrap(
        `<div class="unit">${grip}<button ${pick} title="${esc(f.use)}"><span class="tag">${icon(d?.kind==="node"?(d.type==="decision"?"condition":d.type):d?.kind,15)}${label(d?.kind === 'node' ? d.type : d?.kind || 'use')}</span><strong>${esc(title(f.use))}</strong>${alias}${meta.length ? `<small>${esc(meta.join(' · '))}</small>` : ''}</button>${d ? button('drill', ref, '↗', t('打开定义') + ' · ' + title(f.use), 'class="drill"') : ''}</div>`,
      )
    }
    const head = `<div class="part-head">${grip}<button ${pick}>${icon(k,17)}<b>${label(k)}</b> ${alias} <small>${f.sequence?.length ?? (f.branch ? Object.keys(f.branch).length : k === 'converge' ? label(f.accept || 'completed') : '')}</small></button></div>`
    if (f.sequence)
      return wrap(
        head +
          f.sequence.map((item, i) => insert(ref, i) + flow(item, extend(ref, 'sequence', i))).join('') +
          insert(ref, f.sequence.length),
      )
    if (f.branch)
      return wrap(
        head +
          `<div class="lanes">${Object.entries(f.branch)
            .map(
              ([name, lane]) =>
                `<div class="track"><div class="track-title">${icon("branch",14)}${esc(name)}</div>${flow(lane, extend(ref, 'branch', name))}</div>`,
            )
            .join('')}</div>`,
      )
    if (f.converge)
      return wrap(
        head + `<div class="handles">${f.converge.map((h) => `<code>${esc(h)}</code>`).join(' + ')}</div>`,
      )
    if (f.scope || f.iterate) return wrap(head + body(f[k], extend(ref, k), k === 'scope', true))
    return wrap(t('执行结构无效，请检查源码。'))
  }

  function matchField(c, ref) {
    const match = /^(info|outcome|param)\("([^"]+)"\)$/.exec(c.select || '')
    let choices = []
    if (match) {
      const [, fn, id] = match
      const spec = defs[id]
      if (fn === 'outcome') {
        for (const [name, spots] of uses)
          if (spots.some((x) => x.owner === ui.selectedDef && x.alias === id))
            choices = defs[name]?.outcomes || []
      } else choices = spec?.type === 'boolean' ? [true, false] : spec?.values || []
    }
    const value = get(ref)
    if (!Array.isArray(choices)) choices = []
    const pick = choices.length
      ? `<select aria-label="${L('选择匹配值', 'Choose value')}" data-match="${attr(ref)}">${option('', L('选择值…', 'Pick value…'))}${choices.map((v) => option(JSON.stringify(v), v, value === v)).join('')}</select>`
      : ''
    return pick + field(L('值或模式', 'Value or pattern'), ref, 'literal')
  }
  function readableSelector(source = '') {
    const words = {
      'started_count()': L('已启动轮数', 'Started rounds'),
      'elapsed()': L('经过秒数', 'Elapsed seconds'),
      exit_reason: L('退出原因', 'Exit reason'),
      '>=': '≥',
      '<=': '≤',
    }
    // Quoted literals are opaque even when they contain an expression name.
    const tokens =
      /\b(info|param|outcome)\("([\w.-]+)"\)|"(?:\\.|[^"\\])*"|\b(?:started_count|elapsed)\(\)|\bexit_reason\b|>=|<=/g
    return String(source).replace(tokens, (token, fn, id) => {
      if (!fn) return words[token] || token
      if (fn === 'outcome') return L('报告结果', 'Outcome') + ' · ' + id
      return title(id)
    })
  }
  function rules(ref, mode, standalone = false) {
    const raw = get(ref),
      monitor = mode === 'monitoring'
    const iteration =
      ref.path.at(-2) === 'iterate' ||
      (typeof ref.path.at(-1) === 'number' && ref.path.at(-3) === 'iterate')
    if (Array.isArray(raw))
      return (
        raw.map((_, i) => rules(extend(ref, i), mode)).join('') +
        button('monitor', ref, '＋ ' + label(mode))
      )
    if (!raw)
      return button(
        'monitor',
        ref,
        '＋ ' + label(mode),
        L('添加持续条件', 'Add monitoring'),
        'class="add-monitor"',
      )
    const c = raw
    const id = key(ref)
    const heading =
      label(mode) +
      (monitor
        ? ' · ' +
          label((typeof c === 'string' ? defs[c] : c)?.at || (iteration ? 'before_iteration' : 'on_event'))
        : '')
    const named = Object.entries(defs).filter(
      ([name, d]) =>
        d.kind === 'condition' &&
        d.mode === mode &&
        name !== ui.selectedDef &&
        (d.at !== 'before_iteration' || iteration),
    )
    const bindRule =
      named.length && !standalone
        ? `<label class="field">${L('引用共享条件', 'Use shared condition')}<select data-condition="${attr(ref)}">${option('', L('内联条件', 'Inline rule'))}${named.map(([id]) => option(id, title(id), raw === id)).join('')}</select></label>`
        : ''
    if (typeof raw === 'string')
      return `<div class="rule linked ${mode}" data-rule-link="${esc(key(ref))}">${heading} · ${button('open', raw, title(raw) + ' ↗')}${bindRule || button('inline', ref, L('转为内联', 'Make inline'))}</div>`
    const helpers = ['exit_reason', 'started_count()', 'elapsed()']
    for (const [name, d] of Object.entries(defs)) {
      if (['information', 'parameter'].includes(d.kind))
        helpers.push((d.kind === 'parameter' ? 'param' : 'info') + '("' + name + '")')
      if (d.outcomes)
        for (const spot of uses.get(name) || [])
          if (spot.owner === ui.selectedDef && spot.alias) helpers.push('outcome("' + spot.alias + '")')
    }
    const rows = (c.cases || [])
      .map((item, i) => {
        const row = extend(ref, 'cases', i)
        return `<div class="rule-row"><div class="order"><b>${i + 1}</b>${[-1, 1].map((delta) => button('order', { ref, i, delta }, delta === 1 ? '↓' : '↑', L('调整优先级', 'Change priority'), c.cases[i + delta] ? '' : 'disabled')).join('')}</div><div>${matchField(c, extend(row, 'is'))}</div><div>${host.targetForm(extend(row, 'then'), mode, 'Then')}</div>${button('remove-case', { ref, i }, '×', L('移除此项', 'Remove case'))}</div>`
      })
      .join('')
    const show = (target) =>
      target?.use
        ? title(target.use)
        : target?.exit || codeLabel(typeof target === 'string' ? target : kindOf(target))
    const desc = (c.cases || [])
      .map((x) => patternLabel(x.is) + ' → ' + show(x.then))
      .concat(t('Default') + ' → ' + show(c.default))
    const checkpoints = [
      ['on_event', L('事件更新时', 'On event')],
      ['before_iteration', L('每轮开始前', 'Before each iteration')],
    ]
    const candidates = [
      ...(c.cases || []).map((item, i) => [item.then, extend(ref, 'cases', i, 'then'), i + 1]),
      [c.default, extend(ref, 'default'), t('Default')],
    ]
    const autoOpen = standalone || candidates.some(([, r]) => selectedWithin(r, ui.flow))
    return `<details class="rule ${mode}" data-fold="${esc(id)}" ${autoOpen ? 'open' : ''}>
      <summary>
        <strong>${heading}</strong> <span title="${esc(c.select)}">${esc(readableSelector(c.select))}</span>
        ${desc.map((line) => `<small>${esc(line)}</small>`).join('')}
      </summary>
      <div class="rule-editor">${bindRule}${field(L('选择表达式', 'Selector'), extend(ref, 'select'), 'optional')}
      <select aria-label="Selector" data-helper="${attr(extend(ref, 'select'))}">${option('', L('选择表达式…', 'Choose expression…'))}${[...new Set(helpers)].map((h) => option(h, h)).join('')}</select>
      ${monitor && (standalone || iteration) ? field('求值时机', extend(ref, 'at'), 'select', { values: !c.at && !standalone ? checkpoints.slice().reverse() : checkpoints }) : ''}

      ${rows}${button('add-case', { ref, monitor }, '＋ Case')}
      <div class="default-rule">${host.targetForm(extend(ref, 'default'), mode, 'Default')}</div>
      ${
        !monitor
          ? candidates
              .filter(([v]) => typeof v === 'object')
              .map(
                ([v, r, name]) =>
                  `<section class="route"><b>${L('后继流程', 'Candidate')} · ${name}</b>${flow(v, { ...r, level: 'module' })}</section>`,
              )
              .join('')
          : ''
      }
      ${monitor && !standalone && typeof ref.path.at(-1) !== 'number' ? button('monitor', ref, '＋ ' + label('monitoring')) : ''}
      ${monitor && !standalone ? button('remove-monitor', ref, L('移除持续条件', 'Remove monitoring')) : ''}
      </div></details>`
  }
  function body(d, ref, route = true, monitor = true) {
    return (
      (monitor ? rules(extend(ref, 'monitoring'), 'monitoring') : '') +
      flow(d.body, extend(ref, 'body')) +
      (route ? rules(extend(ref, 'conditioning'), 'conditioning') : '')
    )
  }
  function paper() {
    const ref = selectedRef(),
      d = get(ref),
      shared = isRef(d)
    const count = uses.get(ui.selectedDef)?.length || 0
    const unit = L('处直接引用', count === 1 ? 'direct use' : 'direct uses')
    const heading = `<div class="sheet-title"><div><h2>${esc(title(ui.selectedDef))}</h2>${shared ? `<span>${L('共享定义', 'Shared definition')} · ${count} ${unit}</span>` : ''}</div>${d.body ? `<span class="level">${t(levelOf(d) === 'node' ? 'Node level' : 'Module level')}</span>` : ''}</div>`
    let content = ''
    if (d.body)
      content = body(d, { ...ref, level: levelOf(d) }, d.kind !== 'structure', d.kind !== 'structure')
    else if (d.kind === 'condition') content = rules({ ...ref, level: 'module' }, d.mode, true)
    else if (d.kind === 'node')
      content = `<article class="preview"><span class="tag">${label(d.type)} · ${esc(title(d.role))}</span><p>${esc(d.instruction)}</p>${d.completion_criteria ? `<p>${esc(d.completion_criteria)}</p>` : ''}${(d.outcomes || []).map((x) => `<code>${esc(x)}</code>`).join(' ')}${['writes', 'records', 'resources'].map((k) => (d[k] || []).map((id) => button('open', id, title(id) + ' ↗')).join('')).join('')}</article>`
    else
      content = `<article class="preview"><b>${label(d.kind)} · ${esc(ui.selectedDef)}</b><p>${esc(d.description)}</p>${Object.entries(
        d,
      )
        .filter(([k]) => !['kind', 'description', 'title'].includes(k))
        .map(([k, v]) => `<p><code>${esc(k)}</code> ${esc(patternText(v))}</p>`)
        .join('')}</article>`
    return heading + content + (shared ? links(ui.selectedDef) : '')
  }
  function inspector() {
    const ref = ui.flow
    if (!ref) return definitionInspector()
    const f = get(ref),
      kind = kindOf(f),
      level = ref.level
    const span = range(ref)
    const canWrap = !f.converge
    let html = `<div class="occ-head">${button('clear', null, '← ' + L('所属定义', 'Owner'))}<b>${L('此使用位置', 'This occurrence')}</b></div><p class="path">${esc(title(ui.selectedDef))} › ${esc(locName(ref))}</p>`
    if (span) {
      const total = get(parent(ref)).sequence.length
      html += `<div class="tools">${button('up', ref, '↑', L('上移', 'Move up'), span[0] ? '' : 'disabled')}${button('down', ref, '↓', L('下移', 'Move down'), span[1] + 1 < total ? '' : 'disabled')}${button('duplicate', ref, L('重复引用', 'Duplicate'))}${button('remove', ref, L('移除', 'Remove'))}</div>`
      html += `<p class="muted">${L('已选择', 'Selected')} ${span[1] - span[0] + 1} · ${L('Shift 连选同级项', 'Shift-select adjacent steps')}</p>`
    }
    if (canWrap || span?.[0] !== span?.[1])
      html += `<h3>${L('将所选内容放入', 'Wrap selection in')}</h3><div class="tools">${['sequence', 'branch', 'iterate', ...(level === 'module' ? ['scope'] : [])].map((k) => button('wrap', { ref, k }, codeLabel(k))).join('')}</div>`
    if (span && span[0] !== span[1]) return html
    if (kind === 'use') {
      html +=
        `<h3>${L('引用', 'Reference')}</h3>` +
        field('引用定义', extend(ref, 'use'), 'select', { values: choices(level, f.use) }) +
        field('使用位置名称 as（可选）', extend(ref, 'as'), 'optional')
      if (defs[f.use])
        html +=
          `<div class="shared-box"><b>${L('共享定义', 'Shared definition')}</b><p>${esc(f.use)}</p>${button('drill', ref, t('打开定义') + ' ↗')}${button('copy', ref, L('建立独立副本', 'Make independent copy'))}</div>` +
          links(f.use)
    } else {
      html += `<h3>${label(kind)}</h3>` + field('使用位置名称 as（可选）', extend(ref, 'as'), 'optional')
      if (kind === 'branch')
        html +=
          Object.keys(f.branch)
            .map(
              (name) =>
                `<div class="row between"><code>${esc(name)}</code>${button('lane-remove', { ref, name }, '×', L('移除分支', 'Remove lane'), Object.keys(f.branch).length === 1 ? 'disabled' : '')}</div>`,
            )
            .join('') +
          `<button data-action="add-lane" data-ref="${attr(ref)}">${t('＋ 命名分支')}</button>`
      if (kind === 'converge') {
        const available = handles(get(parent(ref)).sequence, indexOfStep(ref))
        html +=
          `<h3>${L('等待分支', 'Wait for lanes')}</h3>` +
          [...new Set([...available, ...f.converge])]
            .map(
              (h) =>
                `<label class="check"><input type="checkbox" value="${esc(h)}" data-array="${attr(extend(ref, 'converge'))}" ${f.converge.includes(h) ? 'checked' : ''}>${esc(h)}</label>`,
            )
            .join('') +
          field('等待边界', extend(ref, 'accept'), 'select', {
            applicationValues: true,
            values: [
              ['completed', '全部正常返回'],
              ['ended', '全部控制结束（允许中断等）'],
            ],
          })
      }
      if (kind === 'sequence' && f.sequence.length === 1 && !f.as && !f.sequence[0].branch)
        html += button('ungroup', ref, L('移除单项顺序外层', 'Unwrap single step'))
      if (kind === 'sequence')
        html += button('insert', { ref, index: f.sequence.length }, t('＋ 添加下一项'))
    }
    return html
  }
  function choices(level, current) {
    return Object.entries(defs)
      .filter(
        ([id, d]) =>
          compatible(d, level) && (id === current || id !== ui.selectedDef || d.kind !== 'structure'),
      )
      .map(([id]) => [id, title(id) + ' · ' + id])
  }
  function view() {
    normalize()
    prepare()
    const crumbs = trail
      .map((x, i) => button('back', i, title(x.id)))
      .slice(-3)
      .join(' › ')
    return `<div class="studio">${library()}<main class="canvas"><div class="crumbs">${crumbs}${crumbs ? ' › ' : ''}${button('clear', null, title(ui.selectedDef))}<span class="spacer"></span>${button('undo', null, '↶', L('撤销', 'Undo') + ' (Ctrl+Z)', history.past.length ? '' : 'disabled')}${button('redo', null, '↷', L('重做', 'Redo') + ' (Ctrl+Shift+Z)', history.future.length ? '' : 'disabled')}</div><div class="workpaper">${paper()}</div></main><aside class="inspector"><div class="check-result" aria-live="polite">${host.validation()}</div>${inspector()}</aside></div>`
  }

  function insertDialog({ ref, index }) {
    const ids = choices(ref.level)
    const available = handles(get(ref).sequence, index)
    const structures = [
      'sequence',
      'branch',
      'iterate',
      ...(ref.level === 'module' ? ['scope'] : []),
      ...(available.length ? ['converge'] : []),
    ]
    openDialog(
      L('插入步骤', 'Insert step'),
      `<label class="field">${L('插入类型', 'Insert')}<select name="kind" id="insert-kind">
    ${ids.length ? option('use', t('引用定义')) : ''}
    ${option('create', L('在此新建定义', 'Create definition here'))}
    ${structures.map((k) => option(k, codeLabel(k))).join('')}</select></label>
    <section data-choice="use"><label class="field">${t('引用定义')}<select name="definition">${ids.map(([id, name]) => option(id, name)).join('')}</select></label></section>
    <section data-choice="create"><label class="field">${L('定义类型', 'Definition type')}<select name="createKind">${[ref.level, 'structure'].map((k) => option(k, codeLabel(k))).join('')}</select></label>${nameFields()}</section>
    <section data-choice="converge">${available.map((h) => `<label class="check"><input type="checkbox" name="join" value="${esc(h)}">${esc(h)}</label>`).join('')}</section>`,
      'designer-insert',
      { ref, index },
    )
    const select = dialog.querySelector('#insert-kind')
    select.onchange = () => {
      for (const el of dialog.querySelectorAll('[data-choice]'))
        el.hidden = el.dataset.choice !== select.value
    }
    select.onchange()
  }
  function nameFields(id = '', name = '') {
    return `<label class="field">ID<input name="newId" value="${esc(id)}" placeholder="step_id"></label><label class="field">${t('显示名称')}<input name="newTitle" value="${esc(name)}"></label>`
  }
  function submit(op, fd, { ref, index }) {
    const before = snapshot(),
      changed = [ref.file]
    const kind = fd.get('kind')
    let value
    if (op === 'designer-copy' || kind === 'create') {
      const id = fd.get('newId').trim()
      if (badId(id) || Object.hasOwn(defs, id))
        throw Error(L('请输入唯一且有效的定义 ID', 'Enter a valid, unused definition ID'))
      const old = op === 'designer-copy' ? get(ref).use : null
      const file = old ? definitionRef(old).file : ref.file
      const d = old ? structuredClone(defs[old]) : defaultDefinition(fd.get('createKind'))
      if (!old && d.kind === 'structure') d.level = ref.level
      if (!old && d.body) d.body = { sequence: [] }
      d.title = fd.get('newTitle').trim() || id
      ui.docs[file].definitions ??= {}
      ui.docs[file].definitions[id] = d
      changed.push(file)
      value = { use: id }
    } else if (kind === 'use') value = { use: fd.get('definition') }
    else if (kind === 'converge') {
      const converge = fd.getAll('join')
      if (!converge.length) throw Error(L('至少选择一个分支', 'Select at least one lane'))
      value = { converge, accept: 'completed' }
    } else value = block(kind, active())
    if (op === 'designer-copy') get(ref).use = value.use
    else {
      get(ref).sequence.splice(index, 0, value)
      ui.flow = anchor = extend(ref, 'sequence', index)
    }
    touch(changed, true, before)
    dialog.close()
    reveal()
    if (kind === 'create' || op === 'designer-copy') go(value.use)
  }
  const joinError = () =>
    message(
      L(
        '汇合只能等待同一序列中先前展开的分支。请同时移动相关的展开与汇合。',
        'Move the fork and its joins together. A join needs an earlier fork in this sequence.',
      ),
    )
  function message(msg) {
    const box = dialog.open ? dialog.querySelector('.form-error') : app.querySelector('.check-result')
    if (box) box.innerHTML = `<div class="diagnostic" role="alert">${esc(msg)}</div>`
    else host.toast(msg)
  }
  function applyRange(ref, op, dest) {
    const before = snapshot()
    const span = range(ref)
    if (!span) {
      const p = { ...ref, path: ref.path.slice(0, -1) }
      get(p)[ref.path.at(-1)] = block(op, active(), [get(ref)])
      anchor = ui.flow = ref
    } else {
      const container = parent(ref),
        seq = get(container)
      const [first, last] = span
      const result = transform(seq.sequence, first, last, op, active(), dest)
      if (!result) return joinError()
      seq.sequence = result.result
      anchor = result.span ? extend(container, 'sequence', result.index) : container
      ui.flow = result.span ? extend(container, 'sequence', result.index + result.span - 1) : container
    }
    touch(ref.file, true, before)
    reveal()
  }
  function run(op, r, shift = false) {
    if (op === 'undo' || op === 'redo') {
      const s = history.step(op === 'redo')
      if (s) restore(s)
      return
    }
    if (op === 'open') return go(r)
    if (op === 'pick') return select(r, shift)
    if (op === 'clear') return select(null)
    if (op === 'drill') {
      ui.flow = anchor = r
      return go(get(r).use)
    }
    if (op === 'back') return go(trail[r].id, trail[r].ref, r)
    if (op === 'jump') {
      if (!r.rule) return go(r.owner, r.ref)
      go(r.owner)
      const link = [...app.querySelectorAll('[data-rule-link]')].find(
        (x) => x.dataset.ruleLink === key(r.ref),
      )
      if (link) {
        for (let n = link.parentElement; n; n = n.parentElement) if (n.tagName === 'DETAILS') n.open = true
        link.scrollIntoView({ block: 'center' })
        link.querySelector('button')?.focus({ preventScroll: true })
      }
      return
    }
    if (op === 'insert') return insertDialog(r)
    if (op === 'copy') {
      const id = get(r).use
      let next = id + '_copy',
        n = 2
      while (defs[next]) next = id + '_copy' + n++
      return openDialog(
        L('建立独立副本', 'Make independent copy'),
        `<p>${L('仅替换此处引用，内部引用仍共享。', 'Replace this occurrence only. Nested references stay shared.')}</p>` +
          nameFields(next, title(id) + L(' 副本', ' copy')),
        'designer-copy',
        { ref: r },
      )
    }
    if (op === 'wrap') return applyRange(r.ref, r.k)

    if (op === 'duplicate' || op === 'remove') return applyRange(r, op)
    if (op === 'up' || op === 'down') {
      const [a, b] = range(r)
      const dest = op === 'up' ? a - 1 : b + 2
      if (dest >= 0 && dest <= get(parent(r)).sequence.length) applyRange(r, 'move', dest)
      return
    }
    if (op === 'lane-remove') {
      const { ref, name } = r
      const f = get(ref)
      if (
        indexOfStep(ref) !== null &&
        get(parent(ref)).sequence.some((x) => x.converge?.includes(f.as + '.' + name))
      )
        return joinError()
      delete f.branch[name]
      touch(ref.file)
      return
    }
    if (op === 'ungroup') {
      const f = get(r)
      const before = snapshot()
      const owner = { ...r, path: r.path.slice(0, -1) }
      get(owner)[r.path.at(-1)] = f.sequence[0]
      anchor = ui.flow = r
      touch(r.file, true, before)
      reveal()
      return
    }
    if (op === 'inline') {
      const d = defs[get(r)]
      if (!d) return
      const { kind, mode, title, description, ...condition } = structuredClone(d)
      return set(r, condition)
    }
    if (op === 'monitor') {
      const existing = get(r)
      const item = {
        at: !existing && r.path.at(-2) === 'iterate' ? 'before_iteration' : 'on_event',
        default: 'continue',
      }
      return set(r, existing ? [existing, item].flat() : item)
    }
    if (op === 'remove-monitor') {
      if (typeof r.path.at(-1) === 'number') {
        const p = { ...r, path: r.path.slice(0, -1) }
        const items = get(p).filter((_, i) => i !== r.path.at(-1))
        return set(p, items.length ? items : undefined)
      }
      return set(r, undefined)
    }
    if (op === 'add-case') {
      const { ref, monitor } = r,
        c = get(ref)
      c.cases ??= []
      c.select ||= 'exit_reason'
      c.cases.push({ is: 'value', then: monitor ? 'continue' : 'resume' })
      touch(ref.file)
      return
    }
    if (op === 'remove-case' || op === 'order') {
      const before = snapshot()
      if (selectedWithin(extend(r.ref, 'cases'), ui.flow)) anchor = ui.flow = null
      const c = get(r.ref),
        list = c.cases
      const [item] = list.splice(r.i, 1)
      if (op === 'order') list.splice(r.i + r.delta, 0, item)
      if (!list.length) delete c.cases
      touch(r.ref.file, true, before)
    }
  }
  app.addEventListener('click', (e) => {
    const b = e.target.closest('[data-edit]')
    if (!b) return
    try {
      run(b.dataset.edit, JSON.parse(b.dataset.loc), e.shiftKey)
    } catch (err) {
      message(err.message)
    }
  })
  app.addEventListener('input', (e) => {
    if (e.target.id === 'find-def') {
      search = e.target.value
      filterLibrary()
    }
  })
  app.addEventListener('change', (e) => {
    if (e.target.dataset.condition) {
      const ref = JSON.parse(e.target.dataset.condition)
      if (e.target.value) set(ref, e.target.value)
      else run('inline', ref)
    }
    if (e.target.dataset.match && e.target.value)
      set(JSON.parse(e.target.dataset.match), JSON.parse(e.target.value))
  })
  // Capture on the handle so that release over a nested button, a touch
  // gesture or a cancelled drag all finish through the same path.
  function dropGap(e) {
    const gap = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-drop]')
    if (gap && same(parent(drag.ref), JSON.parse(gap.dataset.drop).ref)) return gap
  }
  function cancelDrag() {
    drag?.gap?.classList.remove('landing')
    drag?.el.classList.remove('moving')
    drag = null
  }
  app.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('[data-grip]')
    if (!el || !e.isPrimary || e.button !== 0) return
    const ref = JSON.parse(el.dataset.grip)
    const selected = highlighted(ref)
    drag = { el, id: e.pointerId, ref: selected ? ui.flow : ref, selected }
    el.setPointerCapture(e.pointerId)
    el.classList.add('moving')
    e.preventDefault()
  })
  app.addEventListener('pointermove', (e) => {
    if (drag?.id !== e.pointerId) return
    drag.gap?.classList.remove('landing')
    drag.gap = dropGap(e)
    drag.gap?.classList.add('landing')
    const canvas = drag.el.closest('.canvas')
    const bounds = canvas.getBoundingClientRect()
    if (e.clientY < bounds.top + 56) canvas.scrollTop -= 10
    if (e.clientY > bounds.bottom - 18) canvas.scrollTop += 10
  })
  app.addEventListener('pointerup', (e) => {
    if (drag?.id !== e.pointerId) return
    const gap = dropGap(e)
    const { ref, selected } = drag
    cancelDrag()
    if (gap) {
      if (!selected) anchor = ref
      applyRange(ref, 'move', JSON.parse(gap.dataset.drop).index)
    }
  })
  for (const event of ['lostpointercapture', 'pointercancel']) {
    app.addEventListener(event, (e) => {
      if (drag?.id === e.pointerId) cancelDrag()
    })
  }
  document.addEventListener('keydown', (e) => {
    if (drag && e.key === 'Escape') return cancelDrag()
    if (
      !app.querySelector('.workpaper') ||
      dialog.open ||
      e.isComposing ||
      e.target.closest('textarea,input,select,[contenteditable]')
    )
      return
    const mod = e.ctrlKey || e.metaKey,
      k = e.key.toLowerCase(),
      ref = ui.flow
    if (mod && (k === 'z' || k === 'y')) run(e.shiftKey || k === 'y' ? 'redo' : 'undo')
    else if (k === 'escape' && ref) select(null)
    else if (k === 'escape' && trail.length) run('back', trail.length - 1)
    else if (!e.target.closest('.workpaper')) return
    else if (mod && k === 'd' && indexOfStep(ref) !== null) run('duplicate', ref)
    else if (k === 'delete' && indexOfStep(ref) !== null) run('remove', ref)
    else if (k === 'arrowdown' || k === 'arrowup') {
      const down = k === 'arrowdown'
      if (e.altKey && indexOfStep(ref) !== null) run(down ? 'down' : 'up', ref)
      else {
        const els = [...app.querySelectorAll('.select-block')].filter((el) => el.getClientRects().length)
        const i = els.indexOf(e.target)
        if (i === -1) return
        const next = els[i + (down ? 1 : -1)]
        if (next) select(JSON.parse(next.dataset.loc), e.shiftKey)
      }
    } else return
    e.preventDefault()
  })
  function editField(ref, value, redraw) {
    if (ref.path.at(-1) === 'as') {
      const flow = { ...ref, path: ref.path.slice(0, -1) }
      if (get(flow)?.branch && indexOfStep(flow) !== null) {
        const sequence = get(parent(flow)).sequence
        if (
          !value ||
          !/^[A-Za-z_]\w*$/.test(value) ||
          sequence.some((x) => x !== get(flow) && x.as === value)
        ) {
          const input = app.querySelector('.inspector input[data-bind]')
          if (input) input.value = get(flow).as || ''
          return message(L('请为并行分支使用有效且唯一的名称。', 'Enter a valid, unique fork name.'))
        }
        renameFork(sequence, indexOfStep(flow), value)
      }
    }
    set(ref, value, redraw)
  }
  return {
    editField,
    view,
    reset,
    savedNow,
    touch,
    sourceInput,
    applySource,
    submit,
    filterLibrary,
    go,
    message,
  }
}
