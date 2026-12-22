let activeLocale = 'zh'
export const setLocale = locale => { activeLocale = locale === 'en' ? 'en' : 'zh'; return activeLocale }
export const getLocale = () => activeLocale
export const messages = {
  'app.title':['实验流程工作台','Protocol Studio'],
  'app.designer':['定义与流程','Protocol designer'],
  'app.runtime':['实验运行','Experiment runtime'],
  'app.exports':['导出与打印','Export and print'],
  'app.workspace':['局域网工作区','Local network workspace'],
  'app.version':['版本 1.0.0','Version 1.0.0'],
  '可视化编辑':['可视化编辑','Visual editor'],
  '项目源码':['项目源码','Project source'],
  '打印预览':['打印预览','Print preview'],
  'app.connected':['已连接主机','Connected to host'],
  'app.reconnecting':['正在重连','Reconnecting'],
  'app.host':['主持人','Host'],
  'app.system':['运行系统','Runtime'],
  'app.language':['界面语言','Interface language'],
  'app.chinese':['中文','Chinese'],
  'app.english':['英文','English'],
  'app.theme':['外观主题','Appearance'],
  'app.light':['浅色','Light'],
  'app.dark':['深色','Dark'],
  'app.logout':['退出登录','Sign out'],
  'login.title':['登录工作区','Sign in'],
  'login.help':['主持人输入启动日志中的登录密钥。实验人员使用主持人提供的岗位邀请代码。','Hosts enter the key from the startup log. Experimenters use a role invitation supplied by the host.'],
  'login.key':['主持人密钥或邀请代码','Host key or invitation code'],
  'login.enter':['进入工作区','Enter workspace'],
  'runtime.map':['实验地图','Experiment map'],
  'runtime.thumbnail':['缩略视图','Thumbnail'],
  'runtime.expand':['展开地图','Expand map'],
  'runtime.collapse':['收起地图','Collapse map'],
  'runtime.definitionMap':['完整定义图','Full definition map'],
  'runtime.modules':['当前模块','Current modules'],
  'runtime.exec':['执行信息','Execution'],
  'runtime.records':['记录','Records'],
  'runtime.notes':['备注','Notes'],
  'runtime.next':['后继摘要','Next summary'],
  'runtime.selector':['选择依据','Selector'],
  'runtime.default':['默认出口','Default'],
  'runtime.noTasks':['此模块正在等待内部结构完成。','This module is waiting for its internal structure.'],
  'runtime.noModules':['暂无活动模块。','No active modules.'],
  'runtime.noRun':['选择或创建实验。','Select or create a run.'],
  'runtime.run':['实验状态','Run status'],
  'runtime.moduleCount':['活动模块','Active modules'],
  'runtime.activeReady':['执行中 / 可开始','In progress / Ready'],
  'runtime.evidence':['记录 / 事件','Records / Events'],
  'runtime.selectRun':['选择实验记录…','Select a run…'],
  'runtime.newRun':['新建实验','New run'],
  'runtime.invite':['邀请实验人员','Invite participants'],
  'runtime.export':['导出本次记录','Export this run'],
  'runtime.choose':['请选择','Choose a value'],
  'runtime.outcome':['报告结果','Reported outcome'],
  'runtime.occurrence':['实际发生时间（可选）','Occurrence time (optional)'],
  'runtime.reason':['失败或中断原因','Failure or interruption reason'],
  'runtime.reasonHelp':['报告失败或中断时必填','Required for failure or interruption'],
  'runtime.start':['报告开始','Report start'],
  'runtime.complete':['报告完成','Report completion'],
  'runtime.fail':['报告失败','Report failure'],
  'runtime.interrupt':['确认实际中断','Confirm actual interruption'],
  'runtime.lateComplete':['补报实际完成','Report actual completion'],
  'runtime.stopHelp':['此范围已停止推进。请报告实际停止、完成或失败状态；补报不会恢复原流程。','This scope no longer advances. Report actual interruption, completion or failure; a late report does not resume the old flow.'],
  'runtime.otherRole':['此操作由其他岗位负责。','This operation belongs to another role.'],
  'runtime.criteria':['完成依据','Completion criteria'],
  'runtime.elapsed':['已经过','Elapsed'],
  'runtime.information':['当前信息','Current information'],
  'runtime.update':['更新','Update'],
  'runtime.saveNote':['保存备注','Save note'],
  'runtime.noteHelp':['记录观察、职责交接或更正说明','Record observations, handovers or correction details'],
  'runtime.addRecord':['添加记录','Add record'],
  'runtime.attachment':['上传附件','Upload attachment'],
  'runtime.mark':['标记时间事件','Mark a time reference'],
  'runtime.noRecords':['此模块尚无记录。','No records for this module yet.'],
  'runtime.noNotes':['此模块尚无备注。','No notes for this module yet.'],
  'runtime.history':['执行时间线','Execution timeline'],
  'runtime.runEvidence':['实验记录与附件','Run records and attachments'],
  'runtime.context':['上下文','Context'],
  'runtime.correct':['更正','Correct'],
  'runtime.revision':['版本','Revision'],
  'runtime.unknown':['尚未报告','Not reported'],
  'runtime.pending':['有请求尚待主机确认。请重试原请求以避免重复记录。','A request is awaiting confirmation. Retry the original request to avoid duplicate entries.'],
  'runtime.retry':['重试确认','Retry confirmation'],
  'runtime.endedModules':['查看已结束模块','View ended modules'],
  'runtime.noNext':['未声明后继','No next target declared'],
  'runtime.nextChosen':['已选择','Selected'],
  'runtime.case':['匹配','Match'],
  'runtime.round':['轮次','Round'],
  'runtime.branch':['并行展开','Branching'],
  'runtime.join':['汇合','Converging'],
  'runtime.loop':['重复','Iterating'],
  'runtime.scope':['执行范围','Scope'],
  'runtime.structure':['复用结构','Reusable structure'],
  'runtime.mapLimit':['地图过大，请打开完整定义图。','Open the full map to view this large structure.'],
  'runtime.moduleId':['模块实例','Module instance'],
  'runtime.taskId':['节点实例','Node instance'],
  'runtime.saved':['已保存到主机','Saved on the host'],
  'runtime.migrated':['旧项目已转换为逗号分隔格式。历史实验快照保持原样。','Legacy project sources were converted to comma separators. Historical run snapshots are unchanged.'],
  'code.pending':['尚未激活','Not activated'], 'code.ready':['可以开始','Ready'], 'code.active':['执行中','In progress'],
  'code.running':['运行中','Running'], 'code.completed':['已完成','Completed'], 'code.failed':['执行失败','Failed'],
  'code.interrupted':['已中断','Interrupted'], 'code.cancelled':['已取消','Cancelled'], 'code.ended':['已结束','Ended'],
  'code.blocked':['等待条件未满足','Blocked'], 'code.candidate':['后继执行中','Candidate running'],
  'code.completed_pending_ack':['已结束，实际停止待确认','Completed; actual stop unconfirmed'],
  'code.terminated':['已终止','Terminated'], 'code.terminated_pending_ack':['已终止，实际停止待确认','Terminated; actual stop unconfirmed'],
  'code.stop_requested':['实际停止待确认','Actual stop unconfirmed'],
  'code.action':['操作','Action'], 'code.check':['核查','Check'], 'code.record':['记录','Record'], 'code.decision':['判断','Decision'],
  'code.wait':['等待','Wait'], 'code.monitor':['观察','Monitor'], 'code.module':['模块','Module'], 'code.node':['节点','Node'],
  'code.structure':['结构','Structure'], 'code.condition':['条件','Condition'], 'code.role':['岗位','Role'], 'code.resource':['资源','Resource'],
  'code.information':['信息','Information'], 'code.parameter':['参数','Parameter'],
  'code.sequence':['顺序执行','Sequencing'], 'code.branch':['并行展开','Branching'], 'code.converge':['汇合','Converging'], 'code.iterate':['重复执行','Iterating'], 'code.scope':['执行范围','Scope'],
  'code.resume':['返回外层后继','Resume outer continuation'], 'code.end_branch':['结束当前分支','End current branch'], 'code.terminate':['终止本次实验','Terminate the run'],
  'code.continue':['继续','Continue'], 'code.exit':['退出范围','Exit scope'], 'code.flow':['执行后继结构','Execute a candidate flow'],
  'code.monitoring':['持续条件','Monitoring'], 'code.conditioning':['后继选择','Conditioning'],
  'code.on_event':['进入或收到事件时','On entry or events'], 'code.before_iteration':['每轮开始前','Before each iteration'],
  'code.completion':['仅报告完成','Completion only'], 'code.explicit':['分别报告开始和结束','Explicit start and end'],
  'code.run':['整次实验','Run'], 'code.iteration':['本轮执行','Iteration'],
  'code.string':['文本','Text'], 'code.number':['数值','Number'], 'code.integer':['整数','Integer'], 'code.boolean':['布尔值','Boolean'],
  'code.enum':['枚举','Enumeration'], 'code.object':['对象','Object'], 'code.array':['数组','Array'], 'code.file':['文件','File'], 'code.timestamp':['时间点','Timestamp'], 'code.duration':['时长','Duration'],
  'code.missing':['尚未报告','Not reported'], 'code.available':['有效','Available'], 'code.invalidated':['已失效','Invalidated'], 'code.conflict':['存在冲突','Conflicting'],
  'code.true':['是','True'], 'code.false':['否','False']
}
export const register = entries => Object.assign(messages, entries)
export function t(key, locale = activeLocale) { const entry=messages[key];return entry ? entry[locale==='en'?1:0] : key }
export function codeLabel(code,locale=activeLocale){return t('code.'+code,locale).replace(/^code\./,'')}
export function actorLabel(actor,locale=activeLocale){return actor==='Host'?t('app.host',locale):actor==='Runtime'?t('app.system',locale):actor}
const eventNames = {
 'run.created':['实验已建立','Run created'], 'node.ready':['节点可开始','Node ready'], 'node.started':['已报告开始','Start reported'],
 'node.completed':['已报告完成','Completion reported'], 'node.failed':['已报告失败','Failure reported'], 'node.interrupted':['已确认中断','Interruption confirmed'],
 'node.stop_requested':['已请求停止','Stop requested'], 'node.reported_after_exit':['已补报实际状态','Actual state reported after exit'],
 'module.entered':['模块已进入','Module entered'], 'module.exited':['模块已退出','Module exited'], 'scope.entered':['范围已进入','Scope entered'], 'scope.exited':['范围已退出','Scope exited'],
 'information.updated':['信息已更新','Information updated'], 'information.corrected':['信息已更正','Information corrected'],
 'record.submitted':['记录已提交','Record submitted'], 'note.submitted':['备注已保存','Note saved'], 'entry.corrected':['已追加更正','Correction appended'],
 'event.marked':['时间事件已标记','Time reference marked'], 'attachment.saved':['附件已保存','Attachment saved'],
 'monitoring.exit':['持续条件触发退出','Monitoring ended the scope'], 'conditioning.selected':['后继已选择','Next target selected'],
 'branches.opened':['并行分支已展开','Branches opened'], 'branches.converged':['分支已汇合','Branches converged'], 'branch.ended':['分支已结束','Branch ended'],
 'convergence.blocked':['汇合条件未满足','Convergence blocked'], 'iteration.started':['新轮次已开始','Iteration started'], 'iteration.ended':['轮次已结束','Iteration ended'],
 'iteration_scope.exited':['重复范围已退出','Iteration scope exited'], 'lane.ended':['分支执行已结束','Branch execution ended'],
 'wait.satisfied':['等待时长已满足','Wait duration reached'], 'timer.observed':['计时已更新','Time observed'], 'command.accepted':['输入已接收','Input received'],
 'node.withdrawn':['已撤回步骤','Step withdrawn'],'stop.confirmed':['已确认停止','Stop confirmed'],'record.late':['补录记录','Late record'],'note.late':['补录备注','Late note'],
 'run.control_ended':['执行流程已结束','Run control ended'], 'run.terminated':['本次实验已终止','Run terminated']
}
export function eventLabel(code,locale=activeLocale){const v=eventNames[code];return v?v[locale==='en'?1:0]:(locale==='en'?'Execution event':'执行事件')}
const diagnostics = [
 [/^An active monitor/, '当前监测条件会立即取消该步骤。请核对持续条件及当前信息，原路径未变。'],
 [/^Use a correction/, '步骤已完成，请从历史中更正。'],
 [/^Run changed/, '流程已更新，请重新核对影响范围。'],
 [/^Confirm outstanding stops/, '请先确认撤回路径中的实际操作已停止。'],
 [/^Read-only access/, '此终端只有查看权限。'],
 [/^Withdrawal permission/, '需要撤回权限。'],
 [/^This stop belongs/, '该操作属于已退出的路径，请从导致退出的步骤撤回。'],
 [/^Historical execution diverged/, '历史事件与重建结果不一致，未提交更改。'],
 [/^Entry was withdrawn/, '此条目已撤回。'],
 [/^Expected comma between object entries$/, '对象成员之间必须使用逗号。'],
 [/^Expected comma between array entries$/, '数组元素之间必须使用逗号。'],
 [/^Trailing comma is not allowed$/, '最后一个成员或元素后不能添加逗号。'],
 [/^Expected protocol \{ \.\.\. \}$/, '文件必须以 protocol { ... } 开始。'],
 [/^Expected : after field name$/, '字段名后需要冒号。'],
 [/^Duplicate field: (.+)$/, '字段重复：$1'],
 [/^Reserved field name: (.+)$/, '字段名不可使用：$1'],
 [/^Expected a field name or \}$/, '此处需要字段名或右大括号。'],
 [/^Unclosed (.+)$/, '$1未闭合。'],
 [/^Invalid string escape$/, '字符串转义无效。'],
 [/^Unexpected trailing input$/, '文件末尾包含多余内容。'],
 [/^Expected a value.*$/, '此处需要有效值；字符串使用双引号，不使用分号。'],
 [/^Number must be finite$/, '数值必须为有限数。'],
 [/^Host login required$/, '请先使用主持人密钥登录。'],
 [/^Join this run with an invitation code$/, '请使用此实验的邀请代码登录。'],
 [/^Invalid host key or invitation code$/, '主持人密钥或邀请代码无效。'],
 [/^Project revision changed; reload before saving$/, '项目已被更新，请重新载入后再保存。'],
 [/^Project not found$/, '找不到项目。'], [/^Run not found$/, '找不到实验记录。'],
 [/^Request exceeds 32 MB$/, '请求内容超过 32 MB。'], [/^Request body must be JSON$/, '请求内容必须为有效的 JSON。'],
 [/^Cross-origin mutation rejected$/, '不允许从其他来源修改数据。'],
 [/^Participant name and valid roles are required$/, '请填写实验人员姓名并选择有效岗位。'],
 [/^request_id was already used for another command$/, '此请求标识已用于其他输入，请重新提交。'],
 [/^A request_id and a human command are required$/, '请提供请求标识和有效的人工输入。'],
 [/^Information conflict for (.+): expected revision (\d+)$/, '信息 $1 已更新至版本 $2，请重新读取后提交。'],
 [/^This operation requires role (.+)$/, '此操作需要岗位 $1。'],
 [/^Not authorized to (?:update|submit) (.+)$/, '当前岗位无权提交 $1。'],
 [/^Required record missing: (.+)$/, '缺少必需记录：$1'],
 [/^Required information update missing: (.+)$/, '缺少本次必须报告的信息：$1'],
 [/^A declared outcome is required$/, '请选择流程定义中声明的操作结果。'],
 [/^START must be reported first$/, '请先报告开始。'],
 [/^Only a READY node can start$/, '只有可以开始的节点才能报告开始。'],
 [/^Node is already terminal$/, '此节点已经结束。'],
 [/^Node state changed: now (.+)$/, '节点状态已变化，请重新查看当前状态。'],
 [/^This execution is no longer permitted to advance$/, '此执行范围已停止推进。'],
 [/^Node prerequisite is not satisfied$/, '节点的前置条件尚未满足。'],
 [/^Wait duration has not elapsed$/, '规定的等待时长尚未达到。'],
 [/^Failure reason is required$/, '请填写失败原因。'], [/^Interruption reason is required$/, '请填写中断原因。'],
 [/^Only an active node can be confirmed interrupted$/, '只有实际执行中的节点才能确认中断。'],
 [/^A correction reason is required$/, '请填写更正原因。'],
 [/^Correction conflict.*$/, '此条目已被更新，请重新读取后更正。'],
 [/^Only the original participant or host can correct this entry$/, '只有原提交人员或主持人可以更正此条目。'],
 [/^Note text is required$/, '请填写备注。'], [/^No information updates supplied$/, '没有可提交的信息更新。'],
 [/^Invalid occurrence time$/, '实际发生时间无效。'],
 [/^(.+): expected (\w+)$/, '字段 $1 的值不符合 $2 类型。'],
 [/^(.+): required field missing$/, '缺少必填字段：$1'],
 [/^(.+): outside allowed range$/, '字段 $1 超出允许范围。'],
 [/^Expected (.+) definition: (.+)$/, '引用 $2 不存在或定义类型不匹配。'],
 [/^Missing source file: (.+)$/, '缺少源文件：$1'], [/^Duplicate definition: (.+)$/, '定义标识重复：$1'],
 [/^(.+): explicit default is required$/, '条件必须包含明确的默认出口。'],
 [/^(.+): version must be "0.1"$/, '文件 $1 的语言版本必须为 "0.1"。'],
 [/^The entry file needs main \{ body: \.\.\. \}$/, '入口文件需要声明主流程及其执行体。'],
 [/^Converging cannot see branch handle (.+);.*$/, '此汇合位置不能引用分支句柄 $1，请使用同一顺序结构中先前声明的分支。'],
 [/^Recursive structure reference: (.+)$/, '结构引用存在循环：$1'],
 [/^before_iteration Monitoring can only be attached to Iterating$/, '每轮开始前的检查只能设置在重复结构上。'],
 [/^end_branch target requires.*$/, '结束分支的出口只能出现在命名分支的执行上下文中。'],
 [/^Invalid expression near (.+)$/, '表达式在 $1 附近无效。'],
 [/^Unknown function (.+)$/, '不支持表达式函数：$1'], [/^Unknown expression identifier (.+)$/, '表达式标识符未定义：$1'],
 [/^Expression must be a string$/, '表达式必须为字符串。']
]
export function diagnostic(message,locale=activeLocale){
  message=String(message||'')
  const location=/^(.*?:\d+:\d+:)\s*(.*)$/s.exec(message)
  if(location)return location[1]+' '+diagnostic(location[2],locale)
  const translated=t(message,locale)
  if(translated!==message)return translated
  if(locale==='en')return /[\u3400-\u9fff]/.test(message)?'Unable to complete this action. Check the input and current state.':message
  const expected=/^(.+): expected (\w+)$/.exec(message)
  if(expected)return '字段 '+expected[1]+' 的值必须为'+codeLabel(expected[2],'zh')+'类型。'
  const unclosed=/^Unclosed (.+)$/.exec(message)
  if(unclosed)return ({string:'字符串',comment:'注释','expression string':'表达式字符串'}[unclosed[1]]||'内容')+'未闭合。'
  for(const [regex,zh] of diagnostics)if(regex.test(message))return message.replace(regex,zh)
  if(/[\u3400-\u9fff]/.test(message))return message
  return '无法完成操作，请检查输入和当前执行状态。'
}

register({
  "Branching": [
    "并行展开",
    "Branching"
  ],
  "Case": [
    "分支",
    "Case"
  ],
  "Conditioning": [
    "后继选择",
    "Conditioning"
  ],
  "Conditions": [
    "条件",
    "Conditions"
  ],
  "Converging": [
    "汇合",
    "Converging"
  ],
  "DEFINITION": [
    "定义",
    "DEFINITION"
  ],
  "EXPERIMENT": [
    "实验记录",
    "EXPERIMENT"
  ],
  "Information": [
    "信息",
    "Information"
  ],
  "Iterating": [
    "重复执行",
    "Iterating"
  ],
  "Main": [
    "主入口",
    "Main"
  ],
  "Modules": [
    "模块",
    "Modules"
  ],
  "Monitoring": [
    "持续条件",
    "Monitoring"
  ],
  "Node 类型": [
    "节点类型",
    "Node type"
  ],
  "Nodes": [
    "节点",
    "Nodes"
  ],
  "PROTOCOL": [
    "流程定义",
    "PROTOCOL"
  ],
  "PROTOCOL FLOW": [
    "实验流程",
    "PROTOCOL FLOW"
  ],
  "Parameters": [
    "参数",
    "Parameters"
  ],
  "Protocol source": [
    "流程源文件",
    "Protocol source"
  ],
  "Records": [
    "记录",
    "Records"
  ],
  "Resources": [
    "资源",
    "Resources"
  ],
  "Roles": [
    "岗位",
    "Roles"
  ],
  "SVG 图集": [
    "矢量图集（SVG）",
    "SVG atlas"
  ],
  "Scope": [
    "执行范围",
    "Scope"
  ],
  "Selector（留空时仅 default）": [
    "选择表达式（留空时仅使用默认出口）",
    "Selector (leave empty for default only)"
  ],
  "Sequencing": [
    "顺序执行",
    "Sequencing"
  ],
  "Structures": [
    "结构",
    "Structures"
  ],
  "conflict · 存在冲突": [
    "存在冲突",
    "Conflicting"
  ],
  "invalidated · 已失效": [
    "已失效",
    "Invalidated"
  ],
  "。仍然引用它的位置会产生校验错误。": [
    "。仍然引用它的位置会产生校验错误。",
    ". Remaining references will produce validation errors."
  ],
  "为实验人员创建邀请": [
    "为实验人员创建邀请",
    "Invite a participant"
  ],
  "主持人登录后可导出项目。": [
    "主持人登录后可导出项目。",
    "Sign in as host to export a project."
  ],
  "主要责任岗位": [
    "主要责任岗位",
    "Responsible role"
  ],
  "作用域": [
    "作用域",
    "Scope"
  ],
  "作者明确提供的初值（JSON，空表示未报告）": [
    "作者提供的初值（JSON；留空表示未报告）",
    "Author-provided initial value (JSON; empty means unreported)"
  ],
  "使用位置名称 as（可选）": [
    "使用位置名称（可选）",
    "Occurrence alias (optional)"
  ],
  "保存到文件": [
    "保存到文件",
    "Save to file"
  ],
  "信息值": [
    "信息值",
    "Information value"
  ],
  "值（JSON；字符串包含双引号）": [
    "值（JSON；字符串包含双引号）",
    "Value (JSON; quote strings)"
  ],
  "允许更新的岗位": [
    "允许更新的岗位",
    "Roles allowed to update"
  ],
  "允许结果（逗号分隔，空表示不要求 outcome）": [
    "允许结果（逗号分隔；留空表示不要求结果）",
    "Allowed outcomes (comma-separated; empty means none required)"
  ],
  "先导入或创建项目。": [
    "请先导入或创建项目。",
    "Import or create a project first."
  ],
  "分支名称": [
    "分支名称",
    "Branch name"
  ],
  "分支名称无效或重复。": [
    "分支名称无效或重复。",
    "The branch name is invalid or already in use."
  ],
  "删除": [
    "删除",
    "Delete"
  ],
  "删除定义": [
    "删除定义",
    "Delete definition"
  ],
  "删除此定义": [
    "删除此定义",
    "Delete this definition"
  ],
  "前置条件表达式（可选）": [
    "前置条件表达式（可选）",
    "Prerequisite expression (optional)"
  ],
  "匹配值 / 模式（字符串可直接填写）": [
    "匹配值或模式（可直接填写字符串）",
    "Match value or pattern (plain strings are allowed)"
  ],
  "单个资源文件上限为 10 MB。": [
    "单个资源文件上限为 10 MB。",
    "A resource file cannot exceed 10 MB."
  ],
  "单位（可选）": [
    "单位（可选）",
    "Unit (optional)"
  ],
  "原事件": [
    "原事件",
    "Original event"
  ],
  "参数值（JSON）": [
    "参数值（JSON）",
    "Parameter value (JSON)"
  ],
  "取消": [
    "取消",
    "Cancel"
  ],
  "可选字段（false 时必填）": [
    "可选字段（未勾选时必填）",
    "Optional field (required when unchecked)"
  ],
  "同一邀请代码对应同一实验人员和岗位；主机登录密钥仅供主持人使用。": [
    "同一邀请代码对应同一实验人员和岗位；主机登录密钥仅供主持人使用。",
    "An invitation identifies one participant and their roles. Keep the host key with the host."
  ],
  "在另一台设备打开主机的局域网地址，并输入：": [
    "在另一台设备打开主机的局域网地址，并输入：",
    "Open the host's LAN address on another device and enter:"
  ],
  "在右侧编辑类型、字段、岗位与引用。": [
    "在右侧编辑类型、字段、岗位与引用。",
    "Edit the type, fields, roles and references on the right."
  ],
  "在范围边界选择后继": [
    "在范围边界选择后继",
    "Next target selected at the boundary"
  ],
  "在运行页面选择一个 Run 后导出。": [
    "请在运行页面选择一次实验后导出。",
    "Select a run in the runtime view before exporting."
  ],
  "填写具体操作与完成依据。": [
    "填写具体操作与完成依据。",
    "Describe the operation and its completion criteria."
  ],
  "填写操作说明与完成依据。": [
    "填写操作说明与完成依据。",
    "Describe the operation and its completion criteria."
  ],
  "字段名称": [
    "字段名称",
    "Field name"
  ],
  "字段名称无效。": [
    "字段名称无效。",
    "Invalid field name."
  ],
  "字段已经存在。": [
    "字段已经存在。",
    "The field already exists."
  ],
  "完成": [
    "完成",
    "Done"
  ],
  "完成依据（可选）": [
    "完成依据（可选）",
    "Completion criteria (optional)"
  ],
  "完成时必须报告的信息": [
    "完成时必须报告的信息",
    "Information required on completion"
  ],
  "完整 Node map 打印预览": [
    "完整节点地图打印预览",
    "Full node map print preview"
  ],
  "完整打印版 / PDF": [
    "完整打印版 / PDF",
    "Printable map / PDF"
  ],
  "完整项目与 Node map": [
    "完整项目与节点地图",
    "Complete project and node map"
  ],
  "定义、执行与证据": [
    "定义、执行与证据",
    "Definitions, execution and evidence"
  ],
  "定义操作": [
    "定义操作",
    "Definition actions"
  ],
  "定义标识符无效。": [
    "定义标识符无效。",
    "Invalid definition identifier."
  ],
  "定义校验通过": [
    "定义校验通过",
    "Definition validation passed"
  ],
  "定义校验通过，项目已保存": [
    "定义校验通过，项目已保存",
    "Validation passed; project saved"
  ],
  "定义类型": [
    "定义类型",
    "Definition kind"
  ],
  "实际发生时间（可选）": [
    "实际发生时间（可选）",
    "Occurrence time (optional)"
  ],
  "实际执行与 Records": [
    "实际执行与记录",
    "Executed workflow and records"
  ],
  "实际执行报告 / PDF": [
    "实际执行报告 / PDF",
    "Execution report / PDF"
  ],
  "实验人员姓名": [
    "实验人员姓名",
    "Participant name"
  ],
  "实验记录名称": [
    "实验记录名称",
    "Run title"
  ],
  "导入文件夹": [
    "导入文件夹",
    "Import folder"
  ],
  "导出完整实验记录 ZIP": [
    "导出完整实验记录 ZIP",
    "Export complete run ZIP"
  ],
  "导出项目文件夹 ZIP": [
    "导出项目文件夹 ZIP",
    "Export project folder ZIP"
  ],
  "将从项目草稿中删除": [
    "将从项目草稿中删除",
    "Remove from the project draft:"
  ],
  "尚未定义执行结构": [
    "尚未定义执行结构",
    "No flow defined yet"
  ],
  "已保存到主机": [
    "已保存到主机",
    "Saved on the host"
  ],
  "已创建岗位邀请": [
    "已创建岗位邀请",
    "Role invitation created"
  ],
  "并发": [
    "并发",
    "Concurrent"
  ],
  "开始": [
    "开始",
    "Start"
  ],
  "开始实验": [
    "开始实验",
    "Start run"
  ],
  "开始新的实验": [
    "开始新的实验",
    "Start a new run"
  ],
  "引用定义": [
    "引用定义",
    "Referenced definition"
  ],
  "引用条件": [
    "引用条件",
    "Referenced condition"
  ],
  "我的 Protocol": [
    "我的实验流程",
    "My protocol"
  ],
  "或标记可用性": [
    "或标记可用性",
    "Or mark availability"
  ],
  "打开定义": [
    "打开定义",
    "Open definition"
  ],
  "执行结构": [
    "执行结构",
    "Execution structure"
  ],
  "执行结构无效，请检查源码。": [
    "执行结构无效，请检查源码。",
    "Invalid flow structure. Check the source."
  ],
  "控制边界": [
    "控制边界",
    "Control boundary"
  ],
  "提交上述值": [
    "提交上述值",
    "Submit the value above"
  ],
  "提交独立 Record": [
    "提交独立记录",
    "Submit an independent record"
  ],
  "插入信息 / 状态引用…": [
    "插入信息或状态引用…",
    "Insert an information or state reference…"
  ],
  "操作员": [
    "操作员",
    "Operator"
  ],
  "操作说明": [
    "操作说明",
    "Instructions"
  ],
  "数据类型": [
    "数据类型",
    "Data type"
  ],
  "文件已存在。": [
    "文件已存在。",
    "The file already exists."
  ],
  "新 Module": [
    "新模块",
    "New module"
  ],
  "新信息": [
    "新信息",
    "New information"
  ],
  "新参数": [
    "新参数",
    "New parameter"
  ],
  "新岗位": [
    "新岗位",
    "New role"
  ],
  "新建 Definition 文件": [
    "新建定义文件",
    "New definition file"
  ],
  "新建 Protocol 项目": [
    "新建流程项目",
    "New protocol project"
  ],
  "新建可引用定义": [
    "新建可引用定义",
    "New reusable definition"
  ],
  "新建项目": [
    "新建项目",
    "New project"
  ],
  "新操作": [
    "新操作",
    "New operation"
  ],
  "新结构": [
    "新结构",
    "New structure"
  ],
  "新记录": [
    "新记录",
    "New record"
  ],
  "新资源": [
    "新资源",
    "New resource"
  ],
  "显示名称": [
    "显示名称",
    "Display title"
  ],
  "暂无可引用定义": [
    "暂无可引用定义",
    "No matching definitions yet"
  ],
  "更正原因": [
    "更正原因",
    "Correction reason"
  ],
  "更正后的值（Record 使用 JSON；Note 直接写文本）": [
    "更正后的值（记录使用 JSON，备注直接写文本）",
    "Corrected value (JSON for records, plain text for notes)"
  ],
  "最大值（可选）": [
    "最大值（可选）",
    "Maximum (optional)"
  ],
  "最小值（可选）": [
    "最小值（可选）",
    "Minimum (optional)"
  ],
  "本次 Run 内唯一名称": [
    "本次实验内唯一的名称",
    "Name unique within this run"
  ],
  "本次定义快照图": [
    "本次定义快照图",
    "Run definition snapshot map"
  ],
  "枚举值": [
    "枚举值",
    "Enumeration values"
  ],
  "枚举值（逗号分隔）": [
    "枚举值（逗号分隔）",
    "Enumeration values (comma-separated)"
  ],
  "标注方式": [
    "标注方式",
    "Annotation policy"
  ],
  "标记时间基准": [
    "标记时间基准",
    "Mark a time reference"
  ],
  "校验并保存": [
    "校验并保存",
    "Validate and save"
  ],
  "正在载入项目…": [
    "正在载入项目…",
    "Loading project…"
  ],
  "求值时机": [
    "求值时机",
    "Evaluation checkpoint"
  ],
  "添加 Record 字段": [
    "添加记录字段",
    "Add a record field"
  ],
  "添加并发分支": [
    "添加并发分支",
    "Add a concurrent branch"
  ],
  "点击顺序结构以添加步骤": [
    "点击顺序结构以添加步骤",
    "Select the sequence to add a step"
  ],
  "用于": [
    "用于",
    "Used for"
  ],
  "确定": [
    "确定",
    "Confirm"
  ],
  "移除 Monitoring": [
    "移除持续条件",
    "Remove monitoring"
  ],
  "稳定标识符（英文、数字、下划线）": [
    "稳定标识符（英文、数字、下划线）",
    "Stable identifier (letters, digits and underscores)"
  ],
  "第一个操作": [
    "第一个操作",
    "First operation"
  ],
  "等待 handles（逗号分隔，如 setup.instrument）": [
    "等待的分支句柄（逗号分隔，如 setup.instrument）",
    "Branch handles to wait for (comma-separated, e.g. setup.instrument)"
  ],
  "等待秒数（需要 explicit lifecycle）": [
    "等待秒数（需要分别报告开始和结束）",
    "Wait duration in seconds (requires explicit lifecycle)"
  ],
  "等待边界": [
    "等待边界",
    "Convergence boundary"
  ],
  "类型": [
    "类型",
    "Type"
  ],
  "绑定职责岗位": [
    "绑定职责岗位",
    "Assigned roles"
  ],
  "结构层级": [
    "结构层级",
    "Structure level"
  ],
  "结构类型": [
    "结构类型",
    "Structure type"
  ],
  "统一执行入口": [
    "统一执行入口",
    "Unified entry point"
  ],
  "编辑": [
    "编辑",
    "Edit"
  ],
  "编辑 candidate：": [
    "编辑后继：",
    "Edit candidate:"
  ],
  "编辑循环体": [
    "编辑循环体",
    "Edit iteration body"
  ],
  "编辑条件定义": [
    "编辑条件定义",
    "Edit condition definition"
  ],
  "编辑范围内流程": [
    "编辑范围内流程",
    "Edit scoped flow"
  ],
  "解析并更新画布": [
    "解析并更新画布",
    "Parse and update canvas"
  ],
  "记录字段": [
    "记录字段",
    "Record fields"
  ],
  "该定义已经存在。": [
    "该定义已经存在。",
    "This definition already exists."
  ],
  "语言解析与校验通过": [
    "语言解析与校验通过",
    "Parsing and validation passed"
  ],
  "说明": [
    "说明",
    "Description"
  ],
  "请先保存当前项目后再切换。": [
    "请先保存当前项目后再切换。",
    "Save the current project before switching."
  ],
  "请先重试确认尚未收到结果的请求。": [
    "请先重试确认尚未收到结果的请求。",
    "First retry the request that is awaiting confirmation."
  ],
  "请填写必填项。": [
    "请填写必填项。",
    "Fill in all required fields."
  ],
  "请输入有效的必填值。": [
    "请输入有效的必填值。",
    "Enter a valid value for this required field."
  ],
  "请输入有效数字。": [
    "请输入有效数字。",
    "Enter a valid number."
  ],
  "请输入项目内的 .protocol 文件路径。": [
    "请输入项目内的 .protocol 文件路径。",
    "Enter a project-relative .protocol path."
  ],
  "请重新选择结构。": [
    "请重新选择结构。",
    "Select the structure again."
  ],
  "返回定义": [
    "返回定义",
    "Back to definition"
  ],
  "追加更正记录": [
    "追加更正记录",
    "Append a correction"
  ],
  "退出原因": [
    "退出原因",
    "Exit reason"
  ],
  "选择定义或流程结构。": [
    "选择定义或流程结构。",
    "Select a definition or flow structure."
  ],
  "选择等待的分支实例": [
    "选择等待的分支实例",
    "Choose the branch instances to wait for"
  ],
  "附件上限为 10 MB。": [
    "附件上限为 10 MB。",
    "Attachments cannot exceed 10 MB."
  ],
  "项": [
    "项",
    "items"
  ],
  "项目": [
    "项目",
    "Project"
  ],
  "项目内文件路径": [
    "项目内文件路径",
    "Project-relative file path"
  ],
  "项目内相对路径": [
    "项目内相对路径",
    "Project-relative path"
  ],
  "项目名称": [
    "项目名称",
    "Project title"
  ],
  "项目已导入": [
    "项目已导入",
    "Project imported"
  ],
  "项目没有 Record specification。": [
    "项目没有记录规范。",
    "The project has no record specifications."
  ],
  "预览使用已保存版本。打印版包含总览、每个 Module、所有条件和定义索引。": [
    "预览使用已保存版本。打印版包含总览、每个模块、所有条件和定义索引。",
    "The preview uses the saved version, with an overview, every module, all conditions and the definition index."
  ],
  "＋ 命名分支": [
    "＋ 命名分支",
    "+ Named branch"
  ],
  "＋ 字段": [
    "＋ 字段",
    "+ Field"
  ],
  "＋ 文件": [
    "＋ 文件",
    "+ File"
  ],
  "＋ 新建定义": [
    "＋ 新建定义",
    "+ Definition"
  ],
  "＋ 添加下一项": [
    "＋ 添加下一项",
    "+ Next item"
  ],
  "＋ Case": [
    "＋ 分支",
    "+ Case"
  ],
  "＋ Monitoring": [
    "＋ 持续条件",
    "+ Monitoring"
  ],
  "添加 Monitoring": [
    "添加持续条件",
    "Add monitoring"
  ],
  "进入前 / 信息与时间事件": [
    "进入前或信息与时间事件发生后",
    "On entry, information or time events"
  ],
  "启动新一轮之前": [
    "启动新一轮之前",
    "Before starting a new iteration"
  ],
  "仅报告完成 / 失败": [
    "仅报告完成或失败",
    "Completion or failure only"
  ],
  "START + 结束标注": [
    "分别报告开始和结束",
    "Explicit start and end"
  ],
  "全部正常返回": [
    "全部正常返回",
    "All return normally"
  ],
  "全部控制结束（允许中断等）": [
    "全部控制结束（允许中断等）",
    "All control has ended (including interruption)"
  ],
  "Node-level structure": [
    "节点层结构",
    "Node-level structure"
  ],
  "Module-level structure": [
    "模块层结构",
    "Module-level structure"
  ],
  "● 尚未保存": [
    "● 尚未保存",
    "● Unsaved changes"
  ],
  "✓ 已保存 · r": [
    "✓ 已保存 · 版本",
    "✓ Saved · r"
  ],
  "Node level": [
    "节点层级",
    "Node level"
  ],
  "Module level": [
    "模块层级",
    "Module level"
  ],
  "Then": [
    "结果",
    "Then"
  ],
  "Default": [
    "默认出口",
    "Default"
  ],
  "START": [
    "报告开始",
    "Report start"
  ],
  "FAIL": [
    "报告失败",
    "Report failure"
  ],
  "revision": [
    "版本",
    "revision"
  ],
  "默认": [
    "默认",
    "Default"
  ]
})

register({
  "图块": [
    "图块",
    "Tile"
  ],
  "按顺序匹配": [
    "按顺序匹配",
    "Cases in order"
  ],
  "后继目标": [
    "后继目标",
    "Target"
  ],
  "打印 / 保存 PDF": [
    "打印 / 保存 PDF",
    "Print / Save PDF"
  ],
  "完整定义索引与节点说明": [
    "完整定义索引与节点说明",
    "Complete definition index and node details"
  ],
  "节点地图": [
    "节点地图",
    "Node map"
  ],
  "范围边界或事件时": [
    "范围边界或事件时",
    "At the boundary or on events"
  ],
  "仅默认出口": [
    "仅默认出口",
    "Default only"
  ],
  "重复结构持续条件": [
    "重复结构持续条件",
    "Iteration monitoring"
  ],
  "范围持续条件": [
    "范围持续条件",
    "Scope monitoring"
  ],
  "范围后继选择": [
    "范围后继选择",
    "Scope conditioning"
  ],
  "主入口持续条件": [
    "主入口持续条件",
    "Main monitoring"
  ],
  "主入口后继选择": [
    "主入口后继选择",
    "Main conditioning"
  ],
  "模块持续条件": [
    "模块持续条件",
    "Module monitoring"
  ],
  "实际执行报告": [
    "实际执行报告",
    "Execution report"
  ],
  "实际实验记录": [
    "实际实验记录",
    "Executed experiment record"
  ],
  "实验标识": [
    "实验标识",
    "Run ID"
  ],
  "引擎版本": [
    "引擎版本",
    "Engine version"
  ],
  "实际执行实例": [
    "实际执行实例",
    "Execution instances"
  ],
  "定义": [
    "定义",
    "Definition"
  ],
  "上层范围": [
    "上层范围",
    "Parent scope"
  ],
  "岗位": [
    "岗位",
    "Role"
  ],
  "已报告开始时间": [
    "已报告开始时间",
    "Reported start"
  ],
  "实际结束时间": [
    "实际结束时间",
    "Actual end"
  ],
  "未报告": [
    "未报告",
    "Not reported"
  ],
  "时间来源.annotation": [
    "标注时间",
    "Annotation time"
  ],
  "时间来源.reported": [
    "人员报告时间",
    "Reported occurrence time"
  ],
  "全部记录（包含节点外记录）": [
    "全部记录（包含节点外记录）",
    "All records (including records outside nodes)"
  ],
  "全部备注": [
    "全部备注",
    "All notes"
  ],
  "当前信息及来源": [
    "当前信息及来源",
    "Current information and sources"
  ],
  "完整事件、条件选择与更正历史": [
    "完整事件、条件选择与更正历史",
    "Complete event, routing and correction history"
  ],
  "接收时间": [
    "接收时间",
    "Reception time"
  ],
  "实际发生时间": [
    "实际发生时间",
    "Occurrence time"
  ]
})

register({"记录规范": ["记录规范", "Record specification"]})

register({"runtime.recordAlready": ["已有本节点记录；留空表示沿用，重新填写可追加一条记录。", "This node already has a record. Leave these fields empty to keep it, or fill them to append another."]})

register({"执行上下文": ["执行上下文", "Execution context"]})

register({
'app.expandSidebar':['展开导航','Expand navigation'], 'app.collapseSidebar':['收起导航','Collapse navigation'],
'runtime.definitionIndex':['候选与可复用定义','Candidates and reusable definitions'],
'runtime.linkedDefinition':['参见定义','See definition'],
'runtime.channels':['执行、记录与备注','Execution, records and notes'],
'time.system':['本机时区','System time zone'],
'time.offset':['UTC 偏移（重叠时段可填）','UTC offset (for repeated local times)'],
'time.invalid':['请输入有效的本地日期与时间。','Enter a valid local date and time.'],
'time.offsetInvalid':['偏移格式应为 +09:00 或 -05:00。','Use an offset such as +09:00 or -05:00.'],
'time.nonexistent':['此时间在所选系统时区中不存在，或与偏移不符。','This local time does not exist in the system time zone, or does not match the offset.'],
'time.ambiguous':['此时间因夏令时调整出现两次，请填写 UTC 偏移。','This local time occurs twice. Enter its UTC offset.'],
'print.preview':['打印预览','Print preview'],
'print.page':['页','Page'], 'print.of':['共','of'],
'print.moduleIndex':['模块目录','Module index'], 'print.main':['主流程','Main flow'],
'print.instructions':['节点与操作说明','Nodes and instructions'], 'print.reference':['配套定义','Supporting definitions'],
'print.steps':['流程步骤','Flow steps'], 'print.source':['定义位置','Definition location'],
'print.parallel':['并行启动以下分支','Start these branches in parallel'],
'print.repeat':['重复以下流程，由持续条件决定是否开始下一轮','Repeat this flow while its continuation condition permits another round'],
'print.continuation':['持续条件','Continuation condition'], 'print.route':['后继选择','Next selection'],
'print.scope':['执行范围','Execution scope'], 'print.fields':['字段要求','Field requirements'],
'print.value':['内容','Value'], 'print.required':['必填','Required'], 'print.optional':['可选','Optional'],
'print.input':['须报告的信息','Information to report'], 'print.record':['须提交的记录','Required records'],
'print.outcomes':['允许的结果','Allowed outcomes'], 'print.lifecycle':['标注方式','Reporting method'],
'print.explicit':['分别报告开始与结束','Report start and end separately'], 'print.completion':['报告完成或失败','Report completion or failure'],
'print.none':['无','None'], 'print.wait':['等待时长（秒）','Wait duration (seconds)'],
'print.match':['匹配结果','Match'], 'print.target':['执行后继','Next action'],
'print.unknownZone':['原始时区未记录','Original time zone was not recorded'],
'print.eventDetail':['事件详情','Event details'], 'print.annotationZone':['标注设备时区','Reporting device time zone'],
'print.reportZone':['报告显示时区','Report display time zone'], 'print.date':['日期与时间','Date and time'],
'print.all':['任意值','Any value'], 'print.range':['范围','Range'], 'print.conditionRef':['条件定义','Condition definition']
})
