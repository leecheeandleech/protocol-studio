import {icon,mark} from '/icons.js'
import { reviewAction, submitReview, changeEditor } from '/review.js'
import { systemTimeZone, offsetLabel, offsetMinutes, localTimeToUTC, timeContext } from '/time.js'
import { parse, print, compile, migrateProject } from '/language.js'
import { esc } from '/graph.js'
import { createDesigner } from '/designer.js'
import { t, setLocale, getLocale, codeLabel, actorLabel, diagnostic } from '/i18n.js'
import { L, renderRuntime, runtimeValue, inputValue, taskCommandFromForm } from '/runtime.js'
import { scopedInformation } from '/runtime-view.js'
const app = document.querySelector('#app'),
  dialog = document.querySelector('#dialog')
const preferences = (() => {
  try {
    return JSON.parse(localStorage.getItem('protocol.preferences') || '{}')
  } catch {
    return {}
  }
})()
setLocale(preferences.locale || 'zh')
document.documentElement.dataset.theme = preferences.theme === 'dark' ? 'dark' : 'light'
const ui = {
  locale: getLocale(),
  theme: document.documentElement.dataset.theme,
  moduleTabs: {},
  selectedModule: null,
  mapExpanded: false,
  sidebarExpanded: preferences.sidebarExpanded === true,
  tab: 'design',
  mode: 'visual',
  actor: null,
  projects: [],
  runs: [],
  project: null,
  docs: {},
  program: null,
  selectedDef: 'main',
  file: 'main.protocol',
  flow: null,
  run: null,
  runId: null,
  taskId: null,
  dirty: false,
  error: '',
  online: true,
  filter: 'mine',
  stream: null,
  pending: null,
}
const kinds = {
  structure: 'Structures',
  module: 'Modules',
  node: 'Nodes',
  information: 'Information',
  record: 'Records',
  parameter: 'Parameters',
  role: 'Roles',
  resource: 'Resources',
  condition: 'Conditions',
}
const randomId = () =>
  globalThis.crypto?.randomUUID?.() ||
  'req-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)
const jsonAttr = (x) => esc(JSON.stringify(x))
async function api(url, options = {}) {
  const r = await fetch(url, {
    ...options,
    headers: { 'Content-Type': 'application/json', 'Accept-Language': ui.locale, ...options.headers },
    ...(options.body && typeof options.body !== 'string' ? { body: JSON.stringify(options.body) } : {}),
  })
  const data = await r.json()
  if (!r.ok) throw Object.assign(new Error(data.error || r.statusText), { status: r.status })
  return data
}
function toast(message) {
  const t = document.querySelector('#toast')
  t.textContent = diagnostic(message, ui.locale)
  t.style.display = 'block'
  clearTimeout(toast.timer)
  toast.timer = setTimeout(() => (t.style.display = 'none'), 6500)
}
const get = (ref) => ref.path.reduce((o, k) => o?.[k], ui.docs[ref.file])
function set(ref, value, redraw = true) {
  let o = ui.docs[ref.file]
  for (const k of ref.path.slice(0, -1)) o = o[k]
  if (value === undefined) delete o[ref.path.at(-1)]
  else o[ref.path.at(-1)] = value
  touch(ref.file, redraw)
}
const validation = () =>
  ui.error
    ? '<div class="diagnostic">' + esc(diagnostic(ui.error, ui.locale)) + '</div>'
    : '<div class="success">' + icon('valid') + ' ' + t('定义校验通过') + '</div>'
const designer = createDesigner({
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
  targetForm,
  validation,
  toast,
})
function touch(...args) {
  designer.touch(...args)
}
function allDefs() {
  return Object.assign({}, ...Object.values(ui.docs).map((d) => d.definitions || {}))
}
function definitionRef(id) {
  for (const [file, d] of Object.entries(ui.docs))
    if (d.definitions?.[id]) return { file, path: ['definitions', id] }
  return null
}
function selectedRef() {
  return ui.selectedDef === 'main'
    ? { file: ui.project.project.entry, path: ['main'] }
    : definitionRef(ui.selectedDef)
}
const extend = (ref, ...path) => ({ ...ref, path: [...ref.path, ...path] })
const bind = (ref, type = 'text') => `data-bind="${jsonAttr(ref)}" data-value-type="${type}"`
function field(label, ref, type = 'text', options = {}) {
  const value = get(ref)
  let control
  if (type === 'textarea')
    control = `<textarea ${bind(ref)} rows="${options.rows || 4}">${esc(value)}</textarea>`
  else if (type === 'select')
    control = `<select ${bind(ref)}>${(options.values || [])
      .map((x) => {
        const authored = Array.isArray(x) && !options.applicationValues
        const [v, l] = Array.isArray(x) ? x : [x, codeLabel(x)]
        return `<option value="${esc(v)}"${value === v ? ' selected' : ''}>${esc(authored ? l : t(l))}</option>`
      })
      .join('')}</select>`
  else if (type === 'checkbox')
    return `<label class="check"><input type="checkbox" ${bind(ref, 'bool')}${value ? ' checked' : ''}>${esc(t(label))}</label>`
  else {
    const v = ['json', 'optional-json', 'literal'].includes(type)
      ? JSON.stringify(value)
      : Array.isArray(value)
        ? value.join(', ')
        : value
    control = `<input ${bind(ref, type)} value="${esc(v ?? '')}" ${type === 'number' ? 'type="number" step="any"' : ''} ${options.placeholder ? `placeholder="${esc(t(options.placeholder))}"` : ''}>`
  }
  return `<label class="field">${esc(t(label))}${control}</label>`
}
function checks(label, ref, values) {
  const selected = get(ref) || []
  return `<h3>${esc(t(label))}</h3><div class="tagset">${values.map(([v, l]) => `<label class="check"><input type="checkbox" data-array="${jsonAttr(ref)}" value="${esc(v)}"${selected.includes(v) ? ' checked' : ''}>${esc(l)}</label>`).join('') || `<span class="muted small-text">${t('暂无可引用定义')}</span>`}</div>`
}
function flowLabel(f) {
  return (
    f.use ||
    codeLabel(
      f.sequence
        ? 'sequence'
        : f.branch
          ? 'branch'
          : f.converge
            ? 'converge'
            : f.iterate
              ? 'iterate'
              : 'scope',
    )
  )
}
function targetForm(ref, mode, label) {
  const value = get(ref)
  if (mode === 'monitoring')
    return `<label class="field">${t(label)}<select data-monitor-target="${jsonAttr(ref)}"><option value="continue"${value === 'continue' ? ' selected' : ''}>${codeLabel('continue')}</option><option value="exit"${value !== 'continue' ? ' selected' : ''}>${codeLabel('exit')}</option></select></label>${value?.exit !== undefined ? field('退出原因', extend(ref, 'exit')) : ''}`
  const type = typeof value === 'string' ? value : 'flow'
  return `<label class="field">${t(label)}<select data-target="${jsonAttr(ref)}">${['resume', 'end_branch', 'terminate', 'flow'].map((v) => `<option value="${v}"${v === type ? ' selected' : ''}>${codeLabel(v)}</option>`).join('')}</select></label>${type === 'flow' ? `<span class="path">${t('编辑 candidate：')}${esc(flowLabel(value))} ↓</span>` : ''}`
}
function definitionInspector() {
  const ref = selectedRef(),
    d = get(ref),
    defs = allDefs()
  if (!d) return `<div class="empty">${t('选择定义或流程结构。')}</div>`
  let s = `<h2>${ui.selectedDef === 'main' ? t('Main') : esc(ui.selectedDef)}</h2><p class="path">${esc(ref.file)}</p>`
  if (ui.selectedDef !== 'main')
    s += field('显示名称', extend(ref, 'title')) + `<span class="pill">${esc(codeLabel(d.kind))}</span>`
  if (ui.selectedDef === 'main') s += field('项目名称', { file: ref.file, path: ['title'] })
  if (d.kind === 'structure')
    s +=
      field('结构层级', extend(ref, 'level'), 'select', {
        applicationValues: true,
        values: [
          ['node', 'Node-level structure'],
          ['module', 'Module-level structure'],
        ],
      })
  if (d.kind === 'node') {
    s +=
      field('Node 类型', extend(ref, 'type'), 'select', {
        values: ['action', 'check', 'record', 'decision', 'wait', 'monitor'],
      }) +
      field('主要责任岗位', extend(ref, 'role'), 'select', {
        values: Object.entries(defs)
          .filter(([, x]) => x.kind === 'role')
          .map(([id, x]) => [id, x.title || id]),
      }) +
      field('操作说明', extend(ref, 'instruction'), 'textarea') +
      field('标注方式', extend(ref, 'lifecycle'), 'select', {
        applicationValues: true,
        values: [
          ['completion', '仅报告完成 / 失败'],
          ['explicit', 'START + 结束标注'],
        ],
      }) +
      field('允许结果（逗号分隔，空表示不要求 outcome）', extend(ref, 'outcomes'), 'optional-list') +
      field('前置条件表达式（可选）', extend(ref, 'prerequisite'), 'optional') +
      field('完成依据（可选）', extend(ref, 'completion_criteria'), 'textarea')
    s += checks(
      '完成时必须报告的信息',
      extend(ref, 'required_updates'),
      Object.entries(defs)
        .filter(([id, x]) => x.kind === 'information' && (d.writes || []).includes(id))
        .map(([id, x]) => [id, x.title || id]),
    )
    if (d.type === 'wait')
      s += field('等待秒数（需要 explicit lifecycle）', extend(ref, 'wait_seconds'), 'number')
    for (const [key, kind, label] of [
      ['writes', 'information', '可提交的信息'],
      ['records', 'record', '要求的 Records'],
      ['resources', 'resource', '引用资源'],
    ])
      s += checks(
        label,
        extend(ref, key),
        Object.entries(defs)
          .filter(([, x]) => x.kind === kind)
          .map(([id, x]) => [id, x.title || id]),
      )
  }
  if (['information', 'parameter', 'record'].includes(d.kind)) {
    s += field('数据类型', extend(ref, 'type'), 'select', {
      values: [
        'string',
        'number',
        'integer',
        'boolean',
        'enum',
        'object',
        'array',
        'file',
        'timestamp',
        'duration',
      ],
    })
    if (d.type === 'enum') s += field('枚举值（逗号分隔）', extend(ref, 'values'), 'list')
    s += field('单位（可选）', extend(ref, 'unit'), 'optional')
    if (['number', 'integer', 'duration'].includes(d.type))
      s +=
        field('最小值（可选）', extend(ref, 'min'), 'optional-number') +
        field('最大值（可选）', extend(ref, 'max'), 'optional-number')
    if (d.kind === 'parameter') s += field('参数值（JSON）', extend(ref, 'value'), 'json')
    if (d.kind === 'information') {
      s +=
        field('作用域', extend(ref, 'scope'), 'select', {
          values: ['run', 'module', 'iteration', 'node'],
        }) +
        field('作者明确提供的初值（JSON，空表示未报告）', extend(ref, 'initial'), 'optional-json') +
        checks(
          '允许更新的岗位',
          extend(ref, 'writers'),
          Object.entries(defs)
            .filter(([, x]) => x.kind === 'role')
            .map(([id, x]) => [id, x.title || id]),
        )
    }
    if (d.kind === 'record' && d.type === 'object')
      s += `<h3>${t('记录字段')}</h3>${Object.entries(d.fields || {})
        .map(
          ([name, x]) =>
            `<div class="editor-condition"><div class="row between"><b>${esc(name)}</b><button class="small" data-action="remove-value" data-ref="${jsonAttr(extend(ref, 'fields', name))}">${t('删除')}</button></div>${field('类型', extend(ref, 'fields', name, 'type'), 'select', { values: ['string', 'number', 'integer', 'boolean', 'enum', 'object', 'array', 'file', 'timestamp', 'duration'] })}${x.type === 'enum' ? field('枚举值', extend(ref, 'fields', name, 'values'), 'list') : ''}${field('可选字段（false 时必填）', extend(ref, 'fields', name, 'optional'), 'checkbox')}</div>`,
        )
        .join(
          '',
        )}<button class="small" data-action="add-field" data-ref="${jsonAttr(ref)}">${t('＋ 字段')}</button>`
  }
  if (d.kind === 'resource') s += field('项目内文件路径', extend(ref, 'file'), 'optional')
  if (d.kind === 'condition')
    s += field('用于', extend(ref, 'mode'), 'select', { values: ['monitoring', 'conditioning'] })
  if (!['node', 'module'].includes(d.kind)) s += field('说明', extend(ref, 'description'), 'optional')
  if (ui.selectedDef !== 'main')
    s += `<details><summary>${t('定义操作')}</summary><button class="small danger" data-action="delete-definition" data-id="${esc(ui.selectedDef)}">${t('删除此定义')}</button></details>`
  return s
}
function designView() {
  if (!ui.project) return `<div class="empty">${t('正在载入项目…')}</div>`
  const defs = allDefs(),
    ref = selectedRef(),
    d = get(ref)
  const toolbar = `<div class="toolbar"><select id="project-select">${ui.projects.map((p) => `<option value="${esc(p.id)}"${p.id === ui.project.id ? ' selected' : ''}>${esc(p.title)}</option>`).join('')}</select><button data-action="new-project">${icon('project',17)}${t('新建项目')}</button><button data-action="import">${icon('import',17)}${t('导入文件夹')}</button><input class="file-input" id="folder-input" type="file" webkitdirectory multiple><span class="spacer"></span><span class="inline-status">${ui.dirty ? t('● 尚未保存') : t('✓ 已保存 · r') + ui.project.revision}</span><button class="primary" data-action="save">${icon('save',17)}${t('校验并保存')}</button><button data-action="start-run">${icon('play',17)}${t('开始实验')}</button></div>`
  const tabs = `<div class="tabs">${[
    ['visual', '可视化编辑'],
    ['source', '项目源码'],
    ['map', '打印预览'],
  ]
    .map(
      ([id, label]) =>
        `<button data-action="mode" data-mode="${id}" class="${ui.mode === id ? 'active' : ''}">${icon(id)}${t(label)}</button>`,
    )
    .join('')}</div>`
  if (ui.mode === 'map')
    return (
      toolbar +
      tabs +
      `<iframe class="map-frame" title="${t('完整 Node map 打印预览')}" src="/api/projects/${ui.project.id}/map?lang=${ui.locale}"></iframe>`
    )
  if (ui.mode === 'source')
    return (
      toolbar +
      tabs +
      `<div class="source-wrap"><aside class="file-list">${Object.keys(ui.project.project.files)
        .map(
          (file) =>
            `<button class="entry" data-action="file" data-file="${esc(file)}">${esc(file)}</button>`,
        )
        .join(
          '',
        )}<button class="small" data-action="new-file">${t('＋ 文件')}</button></aside><section class="source-pane"><div class="row between"><code>${esc(ui.file)}</code><button data-action="apply-source">${t('解析并更新画布')}</button></div><textarea id="source" spellcheck="false" aria-label="${t('Protocol source')}">${esc(ui.project.project.files[ui.file])}</textarea><div id="source-error">${ui.error ? `<div class="diagnostic">${esc(diagnostic(ui.error, ui.locale))}</div>` : ''}</div></section></div>`
    )
  return toolbar + tabs + designer.view()
}
const activeTasks = (s) =>
  Object.values(s.tasks).filter((t) => t.type === 'node' && ['ready', 'active'].includes(t.status))
const infoSlot = (s, name, task) => scopedInformation(s, name, task)
function runtimeView() {
  return renderRuntime(ui)
}
function exportView() {
  return `<div class="export-grid"><section class="export-card"><span class="pill">${t('PROTOCOL')}</span><h2>${t('完整项目与 Node map')}</h2>${ui.project ? `<div class="button-group"><a class="button primary" href="/api/projects/${ui.project.id}/export?lang=${ui.locale}">${icon('exports',17)}${t('导出项目文件夹 ZIP')}</a><a class="button" target="_blank" href="/api/projects/${ui.project.id}/map?lang=${ui.locale}">${icon('print',17)}${t('完整打印版 / PDF')}</a><a class="button" href="/api/projects/${ui.project.id}/map.svg?lang=${ui.locale}">${t('SVG 图集')}</a></div>` : `<p>${t('主持人登录后可导出项目。')}</p>`}</section><section class="export-card"><span class="pill green">${t('EXPERIMENT')}</span><h2>${t('实际执行与 Records')}</h2>${ui.run ? `<p class="small-text">${esc(ui.run.title)} · r${ui.run.revision} · ${esc(codeLabel(ui.run.status))}</p><div class="button-group"><a class="button primary" href="/api/runs/${ui.run.id}/export?lang=${ui.locale}">${icon('exports',17)}${t('导出完整实验记录 ZIP')}</a><a class="button" target="_blank" href="/api/runs/${ui.run.id}/report?lang=${ui.locale}">${icon('print',17)}${t('实际执行报告 / PDF')}</a><a class="button" target="_blank" href="/api/runs/${ui.run.id}/map?lang=${ui.locale}">${t('本次定义快照图')}</a></div>` : `<p>${t('在运行页面选择一个 Run 后导出。')}</p>`}</section></div>`
}
function render() {
  const folds = new Map(
    [...app.querySelectorAll('details[data-fold]')].map((el) => [el.dataset.fold, el.open]),
  )
  const runKey = app.dataset.runKey
  let drafts = [...app.querySelectorAll('form[data-task][id]')].map((f) => ({
    id: f.id,
    task: f.dataset.task,
    wasReady:!!f.querySelector('[data-node-command=start]'),
    values: [...f.querySelectorAll('[name]')].map((x) => ({
      name: x.name,
      value: x.value,
      revision: x.dataset.revision,
      dirty:x.dataset.dirty,
    })),
  }))
  if(drafts.length&&ui.display)ui.displayDrafts={key:runKey,drafts}
  if(!ui.display&&ui.displayDrafts){
    if(ui.displayDrafts.key===runKey)drafts=ui.displayDrafts.drafts
    ui.displayDrafts=null
  }
  const active = document.activeElement,
    focus = {
      name: active?.name,
      form: active?.form?.id,
      start: active?.selectionStart,
      end: active?.selectionEnd,
    }
  const scroll = [
    ...app.querySelectorAll(
      '.canvas,.inspector,.library,.module-content,.next-scroll,.module-board,[data-scroll-id]',
    ),
  ].map((x) => ({
    selector: x.dataset.scrollId
      ? '[data-scroll-id="' + x.dataset.scrollId + '"]'
      : x.classList.contains('module-content')
        ? '#' + x.closest('.module-panel').id + ' .module-content'
        : x.classList.contains('next-scroll')
          ? '#' + x.closest('.module-panel').id + ' .next-scroll'
          : '.' + x.classList[0],
    top: x.scrollTop,
    left: x.scrollLeft,
  }))
  const titles = {
    design: 'app.designer',
    runtime: 'app.runtime',
    exports: 'app.exports',
  }
  document.documentElement.lang = ui.locale === 'zh' ? 'zh-CN' : 'en'
  document.documentElement.dataset.theme = ui.theme
  document.documentElement.style.colorScheme = ui.theme
  document.title = t('app.title')
  app.dataset.runKey = ui.run ? ui.run.id+'-'+(ui.run.epoch||0) : ''
  app.classList.toggle('editing', !!ui.actor && ui.tab === 'design')
  app.classList.toggle('presenting',!!(ui.display&&ui.tab==='runtime'&&ui.run))
  app.innerHTML = `<div class="shell${ui.sidebarExpanded ? ' sidebar-expanded' : ' sidebar-collapsed'}"><aside class="sidebar"><button class="sidebar-toggle" data-action="toggle-sidebar" title="${t(ui.sidebarExpanded ? 'app.collapseSidebar' : 'app.expandSidebar')}" aria-label="${t(ui.sidebarExpanded ? 'app.collapseSidebar' : 'app.expandSidebar')}" aria-expanded="${ui.sidebarExpanded}">${icon(ui.sidebarExpanded?'collapse':'panel',20)}</button><div class="brand"><span class="brand-symbol" aria-hidden="true">${mark}</span><div class="brand-label">${t('app.title')}<small>${t('app.version')}</small></div></div><nav class="nav">${[
    ['design', 'app.designer'],
    ['runtime', 'app.runtime'],
    ['exports', 'app.exports'],
  ]
    .filter(([id]) => !ui.actor || ui.actor.admin || id !== 'design')
    .map(
      ([id, key]) =>
        `<button data-action="tab" data-tab="${id}" title="${t(key)}" aria-label="${t(key)}" class="${ui.tab === id ? 'active' : ''}"><span class="nav-icon" aria-hidden="true">${icon(id,22)}</span><span class="nav-label">${t(key)}</span></button>`,
    )
    .join(
      '',
    )}</nav><div class="sidebar-foot">${t('app.workspace')}</div></aside><main class="workspace"><header class="topbar"><div><h1>${t(titles[ui.tab])}</h1><p class="system-zone">${t('time.system')} · ${esc(systemTimeZone())} ${offsetLabel(offsetMinutes(Date.now()))}</p></div><div class="header-controls"><label class="preference"><span>${t('app.language')}</span><select id="locale-select" aria-label="${t('app.language')}"><option value="zh"${ui.locale === 'zh' ? ' selected' : ''}>${t('app.chinese')}</option><option value="en"${ui.locale === 'en' ? ' selected' : ''}>${t('app.english')}</option></select></label><label class="preference"><span>${t('app.theme')}</span><select id="theme-select" aria-label="${t('app.theme')}"><option value="light"${ui.theme === 'light' ? ' selected' : ''}>${t('app.light')}</option><option value="dark"${ui.theme === 'dark' ? ' selected' : ''}>${t('app.dark')}</option></select></label><div class="identity"><span><i class="dot ${ui.online ? '' : 'off'}"></i>${t(ui.online ? 'app.connected' : 'app.reconnecting')}</span>${ui.actor ? `<span class="pill">${esc(actorLabel(ui.actor.name))}${ui.actor.admin && ui.actor.name !== 'Host' ? ' · ' + t('app.host') : ''}</span><button class="small" data-action="logout">${icon('logout',17)}${t('app.logout')}</button>` : ''}</div></div></header><div class="content">${!ui.actor ? `<section class="welcome"><div class="panel"><div class="welcome-brand"><span class="brand-symbol">${mark}</span>Protocol Studio</div><h2>${t('login.title')}</h2><p>${t('login.help')}</p><form class="login-form" id="login-form" novalidate><label class="field"><span>${t('login.key')}</span><input type="password" name="key" aria-label="${t('login.key')}" placeholder="${t('login.key')}" required autocomplete="off"></label><button class="primary">${t('login.enter')}</button></form></div></section>` : ui.tab === 'design' ? designView() : ui.tab === 'runtime' ? runtimeView() : exportView()}</div></main></div>`
  for (const el of app.querySelectorAll('details[data-fold]'))
    if (app.dataset.runKey===runKey && folds.has(el.dataset.fold) && !el.querySelector('.current')) el.open = folds.get(el.dataset.fold)
  if (ui.tab === 'design' && ui.actor) designer.filterLibrary()
  if (runKey === app.dataset.runKey)
    for (const draft of drafts) {
      const form = document.getElementById(draft.id)
      if (form?.dataset.task === draft.task)
        for (const field of draft.values) {
          const input = form.elements.namedItem(field.name)
          if (input) {
            if(draft.wasReady&&!form.querySelector('[data-node-command=start]')&&['occurred_at','utc_offset'].includes(field.name))continue
            if(field.revision!==undefined && input.dataset.revision!==field.revision){
              if(field.dirty)input.closest('label')?.insertAdjacentHTML('beforeend','<small class="ps-alert">'+L('此信息已更新，请重新核对后填写。','Value changed. Check the latest input.')+'</small>')
              continue
            }
            if(field.dirty)input.dataset.dirty='1'
            input.value = field.value
            if (field.revision !== undefined) input.dataset.revision = field.revision
          }
        }
    }
  for (const pos of scroll) {
    const x = document.querySelector(pos.selector)
    if (x) {
      x.scrollTop = pos.top
      x.scrollLeft = pos.left
    }
  }
  updateClocks()
  if (focus.name && focus.form) {
    const x = document.getElementById(focus.form)?.elements.namedItem(focus.name)
    if (x) {
      x.focus({ preventScroll: true })
      try {
        x.setSelectionRange(focus.start, focus.end)
      } catch {}
    }
  }
}
function openDialog(title, html, op, data = {}) {
  data={...data,dialogRun:ui.runId,dialogEpoch:ui.run?.epoch??0}
  dialog.innerHTML = `<form novalidate id="dialog-form" data-op="${op}" data-context="${jsonAttr(data)}"><h2>${esc(t(title))}</h2>${html}<div class="form-error" role="alert"></div><div class="actions"><button type="button" data-action="close-dialog">${t('取消')}</button><button class="primary">${t('确定')}</button></div></form>`
  dialog.showModal()
}
function simpleInput(label, name, value = '', type = 'text') {
  return `<label class="field">${esc(t(label))}<input name="${name}" value="${esc(value)}" type="${type}" required></label>`
}
async function bootstrap() {
  const b = await api('/api/bootstrap')
  ui.actor = b.actor
  ui.projects = b.projects
  ui.runs = b.runs
  if (ui.actor && !ui.actor.admin) {
    ui.tab = 'runtime'
    if (!ui.runId && ui.runs[0]) await loadRun(ui.runs[0].id)
  }
  if (ui.actor?.admin && !ui.project && ui.projects[0]) await loadProject(ui.projects[0].id)
  render()
}
async function loadProject(id) {
  ui.project = await api('/api/projects/' + id)
  ui.docs = Object.fromEntries(Object.entries(ui.project.project.files).map(([f, s]) => [f, parse(s, f)]))
  ui.program = ui.project.program
  ui.file = ui.project.project.entry
  ui.selectedDef = 'main'
  ui.flow = null
  ui.dirty = false
  ui.error = ''
  designer.reset()
  render()
}
async function loadRun(id) {
  ui.stream?.close()
  Object.assign(ui,{review:false,inspect:null,display:!!ui.actor.readonly,changeNotice:'',online:true})
  ui.runId = id
  ui.taskId = null
  ui.pending = JSON.parse(localStorage.getItem('protocol.pending.' + id) || 'null')
  await refreshRun()
  ui.stream = new EventSource('/api/runs/' + id + '/stream')
  ui.stream.addEventListener('change', () => {
    refreshRun().catch((e) => {ui.online=false;render();toast(e.message)})
  })
  ui.stream.onerror = () => {
    ui.online = false
    render()
  }
  render()
}
async function refreshRun() {
  if (!ui.runId) return
  const id = ui.runId,
    b = await api('/api/runs/' + id)
  if (id !== ui.runId) return
  if (ui.run && ui.run.id === id && b.state.revision < ui.run.revision) return
  const live=s=>Object.values(s.tasks).filter(n=>n.type==='node'&&['active','ready'].includes(n.status))
  const active=live(b.state),prior=ui.run?.id===id?live(ui.run):[]
  const added=active.filter(n=>!prior.some(p=>p.id===n.id))
  const changed=ui.run?.id===id&&prior.map(n=>n.id+n.status+!!n.stop_requested).join()!==active.map(n=>n.id+n.status+!!n.stop_requested).join()
  if(changed){
    ui.changeNotice=L('任务已更新','Tasks changed')+(active.length?' · '+active.map(n=>b.state.program.definitions[n.definition].title||n.definition).join(' / '):'')
    clearTimeout(ui.changeTimer)
    ui.changeTimer=setTimeout(()=>{ui.changeNotice='';document.querySelector('.ps-change')?.remove()},4500)
  }
  ui.online=true
  ui.lastSync=Date.now()
  ui.serverNow=b.server_now??b.state.now
  ui.run = b.state
  ui.loadedPerf = performance.now()
  if (!ui.taskId) {
    const task = activeTasks(ui.run).find(
      (t) => ui.actor.admin || ui.actor.roles.includes(ui.run.program.definitions[t.definition].role),
    )
    ui.taskId = task?.id || null
  }
  ui.runs = ui.runs.map((r) =>
    r.id === id ? { ...r, status: ui.run.status, revision: ui.run.revision } : r,
  )
  if (ui.tab !== 'design') render()
  if(added.length&&ui.display)window.scrollTo(0,0)
  if(added.length&&ui.tab==='runtime'&&!ui.display&&!dialog.open){
    const card=document.getElementById('task-card-'+added[0].id)
    if(card&&(card.getBoundingClientRect().top<0||card.getBoundingClientRect().top>innerHeight-160))card.scrollIntoView({block:'start'})
  }
}
function savePreferences() {
  localStorage.setItem(
    'protocol.preferences',
    JSON.stringify({ locale: ui.locale, theme: ui.theme, sidebarExpanded: ui.sidebarExpanded }),
  )
}
async function sendCommand(command, retry = false) {
  if(!retry&&ui.submitting)throw Error(t('runtime.pending'))
  if (ui.pending && !retry) throw new Error('请先重试确认尚未收到结果的请求。')
  const packet = retry
    ? ui.pending
    : { request_id: randomId(), command: { ...command, epoch:ui.run.epoch||0, time_context: timeContext() } }
  const requestRun=ui.runId
  ui.pending = packet
  localStorage.setItem('protocol.pending.' + ui.runId, JSON.stringify(packet))
  try {
    ui.submitting=true
    await api('/api/runs/' + requestRun + '/commands', { method: 'POST', body: packet })
    if(requestRun!==ui.runId){localStorage.removeItem('protocol.pending.'+requestRun);return}
    ui.pending = null
    localStorage.removeItem('protocol.pending.' + ui.runId)
    if (packet.command.type === 'note') {
      const input = document.querySelector('#note-' + packet.command.task_id + ' textarea')
      if (input) input.value = ''
    }
    await refreshRun()
    toast('已保存到主机')
  } catch (e) {
    if(requestRun!==ui.runId)throw e
    if (e.status) {
      ui.pending = null
      localStorage.removeItem('protocol.pending.' + ui.runId)
    }
    render()
    throw e
  } finally {ui.submitting=false}
}
async function saveProject() {
  if (ui.mode === 'source') designer.applySource()
  const savedFiles = { ...ui.project.project.files }
  const result = await api('/api/projects/' + ui.project.id, {
    method: 'PUT',
    body: { project: ui.project.project, expected_revision: ui.project.revision },
  })
  ui.project.revision = result.revision
  ui.program = result.program
  designer.savedNow(savedFiles)
  if (!ui.dirty) ui.error = ''
  const b = await api('/api/bootstrap')
  ui.projects = b.projects
  render()
  toast('定义校验通过，项目已保存')
}
function blankFlow() {
  return { sequence: [] }
}
function defaultDefinition(kind) {
  const defs = allDefs(),
    role = Object.keys(defs).find((id) => defs[id].kind === 'role')
  if (kind === 'structure') return { kind, level: 'node', title: t('新结构'), body: blankFlow('node') }
  if (kind === 'role') return { kind, title: t('新岗位') }
  if (kind === 'node')
    return {
      kind,
      type: 'action',
      title: t('新操作'),
      role: role || 'operator',
      lifecycle: 'completion',
      instruction: t('填写具体操作与完成依据。'),
    }
  if (kind === 'module')
    return { kind, title: t('新 Module'), body: blankFlow('node'), conditioning: { default: 'resume' } }
  if (kind === 'information')
    return { kind, type: 'string', scope: 'run', title: t('新信息'), writers: role ? [role] : [] }
  if (kind === 'record') return { kind, type: 'string', title: t('新记录') }
  if (kind === 'parameter') return { kind, type: 'number', value: 1, title: t('新参数') }
  if (kind === 'condition') return { kind, mode: 'conditioning', default: 'resume' }
  return { kind, title: t('新资源') }
}
async function action(button) {
  const a = button.dataset.action,
    ref = button.dataset.ref ? JSON.parse(button.dataset.ref) : null
  if(a==='display'){
    window.scrollTo(0,0)
    ui.display=!ui.display
    if(!ui.display&&document.fullscreenElement)await document.exitFullscreen()
    render();return
  }
  if(a==='fullscreen'){
    if(document.fullscreenElement)await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
    return
  }
  if(await reviewAction(button,{ui,api,render,openDialog}))return
  if (a === 'toggle-sidebar') {
    ui.sidebarExpanded = !ui.sidebarExpanded
    savePreferences()
    render()
    return
  }
  if (['new-project', 'import'].includes(a) && ui.dirty) await saveProject()
  if (a === 'module-tab') {
    ui.moduleTabs[button.dataset.module] = button.dataset.panelTab
    render()
    return
  }
  if (a === 'toggle-map') {
    ui.review=false
    ui.mapExpanded = !ui.mapExpanded
    render()
    return
  }
  if (a === 'focus-module') {
    ui.selectedModule = button.dataset.module
    render()
    document
      .getElementById('module-' + ui.selectedModule)
      ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    return
  }
  if (a === 'close-dialog') {
    dialog.close()
    return
  }
  if (a === 'tab') {
    ui.tab = button.dataset.tab
    render()
    return
  }
  if (a === 'mode') {
    if (ui.mode === 'source') {
      try {
        designer.applySource()
      } catch (e) {
        ui.error = e.message
        render()
        return
      }
    }
    ui.mode = button.dataset.mode
    render()
    return
  }
  if (a === 'logout') {
    await api('/api/logout', { method: 'POST' })
    ui.stream?.close()
    Object.assign(ui, {
      actor: null,
      project: null,
      run: null,
      runId: null,
      projects: [],
      runs: [],
      tab: 'design',
    })
    render()
    return
  }
  if (a === 'save') {
    await saveProject()
    return
  }
  if (a === 'apply-source') {
    try {
      designer.applySource()
      toast('语言解析与校验通过')
    } catch (e) {
      ui.error = e.message
    }
    render()
    return
  }
  if (a === 'file') {
    ui.file = button.dataset.file
    render()
    return
  }
  if (a === 'new-project') {
    openDialog('新建 Protocol 项目', simpleInput('项目名称', 'title', t('我的 Protocol')), 'new-project')
    return
  }
  if (a === 'new-definition') {
    openDialog(
      '新建可引用定义',
      simpleInput('稳定标识符（英文、数字、下划线）', 'id') +
        `<label class="field">${t('定义类型')}<select name="kind">${Object.entries(kinds)
          .map(([k, v]) => `<option value="${k}">${t(v)}</option>`)
          .join(
            '',
          )}</select></label><label class="field">${t('保存到文件')}<select name="file">${Object.keys(
          ui.docs,
        )
          .map((f) => `<option>${esc(f)}</option>`)
          .join('')}</select></label>`,
      'new-definition',
    )
    return
  }
  if (a === 'new-file') {
    designer.applySource()
    openDialog(
      '新建 Definition 文件',
      simpleInput('项目内相对路径', 'path', 'definitions/new.protocol'),
      'new-file',
    )
    return
  }
  if (a === 'delete-definition') {
    openDialog(
      '删除定义',
      `<p>${t('将从项目草稿中删除')} ${esc(button.dataset.id)}${t('。仍然引用它的位置会产生校验错误。')}</p>`,
      'delete-definition',
      { id: button.dataset.id },
    )
    return
  }
  if (a === 'add-lane') {
    openDialog('添加并发分支', simpleInput('分支名称', 'name'), 'add-lane', { ref })
    return
  }
  if (a === 'remove-value') {
    set(ref, undefined)
    return
  }
  if (a === 'add-field') {
    openDialog('添加 Record 字段', simpleInput('字段名称', 'name'), 'add-field', { ref })
    return
  }
  if (a === 'import') {
    document.querySelector('#folder-input').click()
    return
  }
  if (a === 'start-run') {
    if (ui.dirty) await saveProject()
    const project = ui.project?.id || ui.projects[0]?.id
    if (!project) throw new Error('先导入或创建项目。')
    openDialog(
      '开始新的实验',
      simpleInput('实验记录名称', 'title', ui.program?.title || '新实验') +
        `<label class="field">${t('项目')}<select name="project_id">${ui.projects.map((p) => `<option value="${esc(p.id)}"${p.id === project ? ' selected' : ''}>${esc(p.title)}</option>`).join('')}</select></label>`,
      'start-run',
    )
    return
  }
  if (a === 'task') {
    ui.taskId = button.dataset.id
    render()
    return
  }
  if (a === 'retry-pending') {
    await sendCommand(null, true)
    return
  }
  if (a === 'invite') {
    const roles = Object.entries(ui.run.program.definitions).filter(([, d]) => d.kind === 'role')
    const permissionRows=[['record',L('记录员 · 可代所有岗位推进和填写','Recorder · all roles')],['correct',L('可更正他人记录和信息','Correct others’ entries')],['withdraw',L('可撤回、改判和重做','Withdraw and repeat')]].map(([key,label])=>'<label class="check"><input type="checkbox" name="permissions" value="'+key+'">'+label+'</label>').join('')
    openDialog(
      '为实验人员创建邀请',
      simpleInput('实验人员姓名', 'name') +
        `<h3>${t('绑定职责岗位')}</h3>${roles.map(([id, d]) => `<label class="check"><input type="checkbox" name="roles" value="${esc(id)}">${esc(d.title || id)}</label>`).join('')}`,
      'invite',
    )
    const actions=dialog.querySelector('.form-error')
    actions.insertAdjacentHTML('beforebegin',permissionRows+'<label class="check"><input type="checkbox" name="readonly">'+L('仅展示（独立使用）','View only (exclusive)')+'</label>')
    dialog.querySelector('[name=readonly]').onchange=e=>{for(const x of dialog.querySelectorAll('[name=permissions],[name=roles]'))x.disabled=e.target.checked}
    return
  }
  if (a === 'update-info') {
    const s = ui.run,
      task = s.tasks[button.dataset.task],
      name = button.dataset.name,
      d = s.program.definitions[name],
      slot = infoSlot(s, name, task)
    openDialog(
      t('runtime.update') + ' ' + (d.title || name),
      `<p class="path">${esc(name)} · ${esc(codeLabel(slot.scope))} · revision ${slot.revision}</p><label class="field">${t('信息值')}${runtimeValue(d, 'value', slot.value)}</label><label class="field">${t('或标记可用性')}<select name="state"><option value="">${t('提交上述值')}</option><option value="invalidated">${t('invalidated · 已失效')}</option><option value="conflict">${t('conflict · 存在冲突')}</option></select></label>`,
      'update-info',
      { name, task_id: task.id, revision: slot.revision },
    )
    return
  }
  if (a === 'attachment') {
    ui.attachmentTask = button.dataset.task || ui.run.root
    document.querySelector('#attachment-input').click()
    return
  }
  if (a === 'mark') {
    openDialog(
      '标记时间基准',
      simpleInput('本次 Run 内唯一名称', 'name') +
        `<label class="field">${t('实际发生时间（可选）')}<input name="occurred_at" type="datetime-local" step="1"><span class="metadata">${esc(systemTimeZone())}</span></label><label class="field">${t('time.offset')}<input name="utc_offset" placeholder="${offsetLabel(offsetMinutes(Date.now()))}"></label>`,
      'mark',
    )
    return
  }
}
const typedValue = inputValue
app.addEventListener('click', async (e) => {
  try {
    const command = e.target.closest('[data-node-command]')
    if (command) {
      const cmd=taskCommandFromForm(command.dataset.nodeCommand,command.closest('form'),ui.run)
      if(cmd.type==='start')await sendCommand(cmd)
      else openDialog(command.textContent,'<label class="field">'+t('runtime.reason')+'<textarea required name="reason"></textarea></label>','exception',{command:cmd,run:ui.run.id,epoch:ui.run.epoch||0})
      return
    }
    const b = e.target.closest('[data-action]')
    if (b) await action(b)
  } catch (e) {
    toast(e.message)
  }
})
dialog.addEventListener('change',e=>changeEditor(ui,e.target))
dialog.addEventListener('click', (e) => {
  if (e.target.closest('[data-action="close-dialog"]')) dialog.close()
})
app.addEventListener('input', (e) => {
  if(e.target.hasAttribute('data-write'))e.target.dataset.dirty='1'
  if (e.target.id === 'source') {
    designer.sourceInput(e.target.value)
  }
})
app.addEventListener('change', async (e) => {
  try {
    const el = e.target
    if (el.id === 'locale-select' || el.id === 'theme-select') {
      if (el.id === 'locale-select') {
        ui.locale = setLocale(el.value)
      } else ui.theme = el.value
      savePreferences()
      render()
      return
    }
    if (el.dataset.bind) {
      const ref = JSON.parse(el.dataset.bind),
        type = el.dataset.valueType
      let value = el.value
      if (type === 'bool') value = el.checked
      else if (type === 'number' || type === 'optional-number')
        value = value === '' && type === 'optional-number' ? undefined : Number(value)
      else if (type === 'json' || type === 'optional-json')
        value = value.trim() === '' && type === 'optional-json' ? undefined : JSON.parse(value)
      else if (type === 'list' || type === 'optional-list') {
        value = value
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean)
        if (type === 'optional-list' && !value.length) value = undefined
      } else if (type === 'literal') {
        try {
          value = JSON.parse(value)
        } catch {}
      } else if (type === 'optional' && value === '') value = undefined
      if (typeof value === 'number' && !Number.isFinite(value)) throw Error(t('请输入有效数字。'))
      designer.editField(ref, value, el.tagName === 'SELECT' || el.type === 'checkbox')
      return
    }
    if (el.dataset.array) {
      const ref = JSON.parse(el.dataset.array),
        v = get(ref) || []
      set(ref, el.checked ? [...new Set([...v, el.value])] : v.filter((x) => x !== el.value))
      return
    }
    if (el.dataset.target) {
      const ref = JSON.parse(el.dataset.target)
      set(ref, el.value === 'flow' ? { sequence: [] } : el.value)
      return
    }
    if (el.dataset.monitorTarget) {
      set(
        JSON.parse(el.dataset.monitorTarget),
        el.value === 'continue' ? 'continue' : { exit: 'condition_ended' },
      )
      return
    }
    if (el.dataset.helper && el.value) {
      set(JSON.parse(el.dataset.helper), el.value)
      return
    }
    if (el.id === 'project-select') {
      if (ui.dirty) throw new Error('请先保存当前项目后再切换。')
      await loadProject(el.value)
      return
    }
    if (el.id === 'run-select') {
      if (el.value) await loadRun(el.value)
      return
    }
    if (el.id === 'task-filter') {
      ui.filter = el.value
      render()
      return
    }
    if (el.id === 'folder-input') {
      const files = {},
        assets = {}
      for (const file of el.files) {
        const raw = file.webkitRelativePath || file.name,
          p = raw.includes('/') ? raw.slice(raw.indexOf('/') + 1) : raw
        if (p.endsWith('.protocol')) files[p] = await file.text()
        else {
          if (file.size > 10_000_000) throw new Error('单个资源文件上限为 10 MB。')
          const bytes = new Uint8Array(await file.arrayBuffer())
          let binary = ''
          for (let j = 0; j < bytes.length; j += 32768)
            binary += String.fromCharCode(...bytes.subarray(j, j + 32768))
          assets[p] = { base64: btoa(binary), mime: file.type || 'application/octet-stream' }
        }
      }
      const migration = migrateProject({ entry: 'main.protocol', files, assets }),
        project = migration.project
      compile(project)
      const r = await api('/api/projects', { method: 'POST', body: { project } })
      await bootstrap()
      await loadProject(r.id)
      toast(migration.changed.length ? t('runtime.migrated') : t('项目已导入'))
      return
    }
    if (el.id === 'attachment-input' && el.files[0]) {
      const file = el.files[0]
      if (file.size > 10_000_000) throw new Error('附件上限为 10 MB。')
      const bytes = new Uint8Array(await file.arrayBuffer())
      let binary = ''
      for (let j = 0; j < bytes.length; j += 32768)
        binary += String.fromCharCode(...bytes.subarray(j, j + 32768))
      await sendCommand({
        type: 'attachment',
        name: file.name,
        mime: file.type,
        base64: btoa(binary),
        task_id: ui.attachmentTask || ui.run.root,
      })
      return
    }
  } catch (e) {
    toast(e.message)
  }
})
app.addEventListener('submit', async (e) => {
  e.preventDefault()
  try {
    for (const x of e.target.querySelectorAll('[required]'))
      if (!x.value.trim()) throw new Error(t('请填写必填项。'))
    if (e.target.id === 'login-form') {
      await api('/api/login', { method: 'POST', body: { key: new FormData(e.target).get('key') } })
      await bootstrap()
    } else if (e.target.matches('.node-form'))
      await sendCommand(taskCommandFromForm('complete', e.target, ui.run))
    else if (e.target.matches('.module-note'))
      await sendCommand({
        type: 'note',
        task_id: e.target.dataset.task,
        text: new FormData(e.target).get('text'),
      })
  } catch (e) {
    toast(e.message)
  }
})
dialog.addEventListener('submit', async (e) => {
  e.preventDefault()
  try {
    for (const x of e.target.querySelectorAll('[required]'))
      if (!x.value.trim()) throw new Error(t('请填写必填项。'))
    const form = e.target,
      fd = new FormData(form),
      op = form.dataset.op,
      ctx = JSON.parse(form.dataset.context || '{}')
    if(['mark','update-info'].includes(op)&&(ctx.dialogRun!==ui.runId||ctx.dialogEpoch!==(ui.run?.epoch??0)))throw Error('Run changed. Review the impact again.')
    if(await submitReview(ui,op,ctx,fd,sendCommand)){
      dialog.close()
      if(op==='withdraw'){
        ui.review=false;ui.inspect=null;render()
        const next=ui.run.history.findLast(e=>e.type==='node.withdrawn')?.payload.replacement
        document.getElementById('task-card-'+next)?.scrollIntoView({block:'nearest'})
      }
      return
    }
    if (op.startsWith('designer-')) {
      try {
        designer.submit(op, fd, ctx)
      } catch (err) {
        designer.message(err.message)
      }
      return
    }
    if (op === 'new-project') {
      const project = {
        entry: 'main.protocol',
        files: {
          'main.protocol': print({
            version: '0.1',
            title: fd.get('title'),
            definitions: {
              operator: { kind: 'role', title: t('操作员') },
              first_step: {
                kind: 'node',
                type: 'action',
                role: 'operator',
                title: t('第一个操作'),
                instruction: t('填写操作说明与完成依据。'),
              },
              Start: {
                kind: 'module',
                title: t('开始'),
                body: { sequence: [{ use: 'first_step' }] },
                conditioning: { default: 'resume' },
              },
            },
            main: { body: { sequence: [{ use: 'Start' }] }, conditioning: { default: 'resume' } },
          }),
        },
        assets: {},
      }
      const result = await api('/api/projects', { method: 'POST', body: { project } })
      await bootstrap()
      await loadProject(result.id)
    }
    if (op === 'new-definition') {
      const id = fd.get('id')
      if (!/^[A-Za-z_][\w.-]*$/.test(id) || ['main', 'constructor', 'prototype', '__proto__'].includes(id))
        throw new Error('定义标识符无效。')
      if (allDefs()[id]) throw new Error('该定义已经存在。')
      const file = fd.get('file')
      ui.docs[file].definitions ||= {}
      ui.docs[file].definitions[id] = defaultDefinition(fd.get('kind'))
      touch(file)
      designer.go(id)
    }
    if (op === 'new-file') {
      const name = fd.get('path')
      if (
        !name.endsWith('.protocol') ||
        name.includes('..') ||
        name.startsWith('/') ||
        name.includes('\\') ||
        name.includes(':')
      )
        throw new Error('请输入项目内的 .protocol 文件路径。')
      if (ui.docs[name]) throw new Error('文件已存在。')
      ui.docs[name] = { version: '0.1', definitions: {} }
      const entry = ui.project.project.entry
      ui.docs[entry].imports ||= []
      ui.docs[entry].imports.push(name)
      touch([entry, name])
      ui.file = name
    }
    if (op === 'delete-definition') {
      const ref = definitionRef(ctx.id)
      delete ui.docs[ref.file].definitions[ctx.id]
      touch(ref.file)
    }
    if (op === 'add-lane') {
      const name = fd.get('name')
      if (
        !/^[A-Za-z_]\w*$/.test(name) ||
        ['constructor', 'prototype', '__proto__'].includes(name) ||
        Object.hasOwn(get(ctx.ref).branch, name)
      )
        throw new Error('分支名称无效或重复。')
      get(ctx.ref).branch[name] = { sequence: [] }
      touch(ctx.ref.file)
    }
    if (op === 'add-field') {
      const name = fd.get('name')
      if (!/^[A-Za-z_]\w*$/.test(name) || ['constructor', 'prototype', '__proto__'].includes(name))
        throw new Error('字段名称无效。')
      const d = get(ctx.ref)
      d.fields ||= {}
      if (d.fields[name]) throw new Error('字段已经存在。')
      d.fields[name] = { type: 'string' }
      touch(ctx.ref.file)
    }
    if (op === 'start-run') {
      const result = await api('/api/runs', {
        method: 'POST',
        body: { project_id: fd.get('project_id'), title: fd.get('title') },
      })
      ui.tab = 'runtime'
      const b = await api('/api/bootstrap')
      ui.runs = b.runs
      await loadRun(result.id)
    }
    if (op === 'invite') {
      const result = await api('/api/runs/' + ui.runId + '/invitations', {
        method: 'POST',
        body: { name: fd.get('name'), roles: fd.getAll('roles'), permissions:fd.getAll('permissions'), readonly:fd.has('readonly') },
      })
      dialog.innerHTML = `<h2>${t('已创建岗位邀请')}</h2><p>${esc(result.name)} · ${result.roles.map(esc).join(' / ')}</p><p>${t('在另一台设备打开主机的局域网地址，并输入：')}</p><pre style="font-size:20px;user-select:all">${esc(result.code)}</pre><p class="small-text muted">${t('同一邀请代码对应同一实验人员和岗位；主机登录密钥仅供主持人使用。')}</p><button data-action="close-dialog">${t('完成')}</button>`
      return
    }
    if (op === 'update-info') {
      const spec = ui.run.program.definitions[ctx.name],
        state = fd.get('state'),
        update = { name: ctx.name, expected_revision: ctx.revision }
      if (state) update.state = state
      else update.value = typedValue(spec, fd.get('value'))
      await sendCommand({ type: 'update', task_id: ctx.task_id, updates: [update] })
    }
    if (op === 'mark') {
      const c = { type: 'mark', name: fd.get('name'), task_id: ctx.task_id || ui.run.root }
      if (fd.get('occurred_at'))
        c.occurred_at = localTimeToUTC(fd.get('occurred_at'), systemTimeZone(), fd.get('utc_offset') || '')
      await sendCommand(c)
    }
    dialog.close()
  } catch (e) {
    const msg=dialog.querySelector('.form-error');if(msg)msg.textContent=diagnostic(e.message,ui.locale);else toast(e.message)
  }
})
function updateClocks() {
  if (!ui.run) return
  const now = (ui.serverNow??ui.run.now) + (performance.now() - (ui.loadedPerf || performance.now()))
  for (const el of document.querySelectorAll('[data-clock-start]'))
    el.textContent = Math.max(0, Math.floor((now - Number(el.dataset.clockStart)) / 1000)) + ' s'
  for(const el of document.querySelectorAll('[data-until]')){
    const left=Math.ceil((Number(el.dataset.until)-now)/1000)
    el.disabled=left>0
    el.textContent=left>0?L('等待 ','Wait ')+left+' s':t('runtime.complete')
  }
}
setInterval(updateClocks,500)
bootstrap().catch((e) => {
  toast(e.message)
  render()
})
