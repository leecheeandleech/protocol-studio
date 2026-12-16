# Protocol Language 0.1 · v0.1.1 修订

本规范对应本目录中可执行的 parser / compiler / runtime。控制语义见 semantics.md。

## 1. 文件语法

每个源文件为 UTF-8 `.protocol`，使用同一文件格式：

```text
protocol {
  version: "0.1"
  imports: ["definitions/common.protocol"]
  definitions: {
    operator: { kind: "role" title: "操作员" }
  }
  main: {
    body: { sequence: [] }
    conditioning: { default: "resume" }
  }
}
```

`main` 仅在入口文件中声明。一个文件可以混合任意合法定义，不按 Role / Node 等拆分文件类型。

对象中的成员、数组中的元素必须用逗号分隔。所有空白（包括换行和缩进）仅用于排版，不能替代逗号。不使用分号。与 JSON 一样，不接受开头、多余连续或末尾逗号。下面与上面的块式写法使用同一种语法：

```text
protocol{version:"0.1" definitions:{} main:{body:{sequence:[]} conditioning:{default:"resume"}}}
```

简化 EBNF：

```text
document = "protocol" object
object   = "{" [ member { "," member } ] "}"
member   = key ":" value
array    = "[" [ value { "," value } ] "]"
value    = object | array | string | number | "true" | "false" | "null"
key      = identifier | string
```

字符串使用 JSON 风格双引号与转义；例如 `"第一行\n第二行"`。identifier 以英文字母或下划线开始，后续允许数字、下划线、点和连字符。`__proto__`、`prototype`、`constructor` 为保留键。字符串值必须加引号，不把普通裸词解释为枚举值。

支持 `//` 与 `/* ... */` 注释。重复字段、未闭合块、不合法转义、非有限数值、分号等会报错，并给出源文件、行和列。

定义标识符在整个导入闭包中唯一。`use`、Role 和 Record 等引用使用稳定 ID。显示名称 `title` 可单独修改。v0.1 不提供 import alias；可用 `lab.acquire` 等带点 ID 组织命名空间。

imports 相对于当前文件解析，允许在项目内相对导航，不允许解析至项目根之外，也不读取外部文件或网络内容。资源路径相对于项目根。

## 2. 定义模型

```text
definitions: {
  identifier: {
    kind: "node"
    title: "显示名称"
    description: "可选说明"
    // type-specific fields
  }
}
```

支持 `role`、`resource`、`parameter`、`information`、`record`、`node`、`module`、`structure`、`condition`。每个实体可附带 `meta` 对象作为应用不解释的作者元数据。

## 3. Node

```text
measure: {
  kind: "node"
  type: "record"
  title: "登记本轮测量"
  role: "operator"
  instruction: "执行并登记测量结果。"
  completion_criteria: "要求的记录与质量信息均已报告。"
  lifecycle: "explicit"
  outcomes: ["valid" "invalid"]
  writes: ["quality"]
  required_updates: ["quality"]
  records: ["measurement"]
  resources: ["setup_reference"]
}
```

| 字段 | 规则 |
|---|---|
| type | action / check / record / decision / wait / monitor |
| role | 一个已定义的主要责任 Role |
| instruction | 必需的非空文本 |
| lifecycle | completion（默认）或 explicit |
| outcomes | 可选的允许结果字符串数组；声明后 COMPLETE 必须提供其中之一 |
| writes | Node 完成提交中允许更新的信息 |
| required_updates | COMPLETE 必须显式报告值的信息；必须是 writes 子集 |
| records | COMPLETE 所需 Record specifications，除非该 spec 的 required 为 false |
| resources | 资源定义引用 |
| prerequisite | 可选的纯表达式；必须求值得到 true 才允许 START / COMPLETE / FAIL 推进 |
| wait_seconds | 非负秒数，仅 explicit Wait 可用 |

`completion` 允许从 READY 直接报告完成，没有开始时间。`explicit` 需要先报告 START。所有实际推进由人员触发。

## 4. Module 与 Main

```text
Acquisition: {
  kind: "module"
  title: "采集"
  body: { use: "measure" as: "current_measurement" }
  monitoring: {
    select: "info(\"signal_status\")"
    cases: [{ is: "lost" then: { exit: "signal_lost" } }]
    default: "continue"
  }
  conditioning: {
    select: "exit_reason"
    cases: [{ is: "signal_lost" then: { use: "Recovery" } }]
    default: "resume"
  }
}
```

Module 的 body 是 Node-level flow，use Node 或 node-level Structure。Main 的 body 是 Module-level flow，use Module 或 module-level Structure。Conditioning candidates 也都是 Module-level flow。

Structure 是可 recall 的结构定义，例如 `Round: { kind: "structure" level: "node" body: { sequence: [...] } }`。它只复用执行组织，不引入 Module 边界或额外 Conditioning。Checklist 可表示为由 Check Nodes 组成的命名 Structure。Structure 的直接或间接自引用会静态拒绝。

Main 和每个 Module 都有显式 Conditioning，至少包含 default。Monitoring 可省略、给出一个 Condition，或按优先顺序给出 Condition 数组。

## 5. 四种基本结构

### Sequencing

```text
{ sequence: [{ use: "A" } { use: "B" }] }
```

按顺序执行。Module 使用位置的完整 candidate 链返回后才进入下一项。

### Branching

```text
{
  as: "setup"
  branch: {
    instrument: { use: "PrepareInstrument" }
    observer: { use: "PrepareObserver" }
  }
}
```

`as` 为 fork 的位置名，分支名在该 fork 内唯一。所有分支都会展开。

### Converging

```text
{ converge: ["setup.instrument" "setup.observer"] accept: "completed" }
```

只能引用同一 Sequence 中已声明的 fork。`accept` 可选 completed / ended，语义见 semantics.md。等待的是本次 fork 的 lane 实例及其所有后继，不是定义。

### Iterating

```text
{
  as: "rounds"
  iterate: {
    body: { sequence: [{ use: "measure" } { use: "assess_target" }] }
    monitoring: [
      {
        at: "before_iteration"
        select: "info(\"target_reached\")"
        cases: [{ is: true then: { exit: "target_reached" } }]
        default: "continue"
      }
      {
        at: "before_iteration"
        select: "started_count() >= param(\"max_rounds\")"
        cases: [{ is: true then: { exit: "count_limit" } }]
        default: "continue"
      }
    ]
  }
}
```

至少一个 before_iteration Monitoring 是必需的。它仍由作者定义，不引入独立的 loop condition 或内部 Conditioning。可额外添加 on_event Monitoring。

### Scope 包装

```text
{
  as: "session"
  scope: {
    body: { sequence: [{ use: "A" } { use: "B" }] }
    monitoring: { /* Condition */ }
    conditioning: { default: "resume" }
  }
}
```

Scope 是附加在 Module-level 结构上的控制边界，不是第五种结构。它允许作者同时约束一组 Modules。Module body 内不允许这种含 Conditioning 的包装。

## 6. Switch–case

```text
{
  select: "outcome(\"inspection\")"
  cases: [
    { is: "ready" then: "resume" }
    { is: "correctable" then: { use: "Correction" } }
  ]
  default: { use: "Closure" }
}
```

Cases 总是按数组顺序匹配，第一个匹配者生效。对象字段的排版和顺序不决定优先级。每次只选择一个 target。

可仅提供 default，此时省略 select / cases。Default 始终必需。

匹配模式：

| 模式 | 语义 |
|---|---|
| 字符串、数值、Boolean、null | 精确值匹配 |
| `[p1, p2, ...]` | 等长 tuple / array，逐项匹配 |
| `{ any: true }` | 任意值，包括 unavailable |
| `{ in: ["a", "b"] }` | 匹配集合中任一模式 |
| `{ gte: 2 lt: 5 }` | 数值区间（可组合 gte / gt / lte / lt） |
| `{ eq: value }` | 对给定 JSON 值进行相等匹配 |
| `{ state: "missing" }` | 匹配信息可用性；也支持 available / invalidated / conflict |

Conditioning 的 target 为 resume / end_branch / terminate 或一个 Module-level flow。

Monitoring 的 target 为 `"continue"` 或 `{ exit: "作者定义的原因" }`。Monitoring 从多值输入选择控制结果，并保留具体退出原因。

可复用 Condition：

```text
stop_check: {
  kind: "condition"
  mode: "monitoring"
  select: "info(\"halt_requested\")"
  cases: [{ is: true then: { exit: "operator_stop" } }]
  default: "continue"
}
// 使用：monitoring: "stop_check"
```

## 7. 纯表达式

表达式是双引号包裹的字符串，由本项目解释器解析，不经过 eval、Function 或 JavaScript VM。

支持常量、括号、tuple 数组、函数调用，以及：

```text
!  -                     unary
*  /  %                  arithmetic
+  -                     arithmetic
<  <=  >  >=             numeric comparison
==  !=  ===  !==         strict JSON-value equality / inequality
&&  ||                   Boolean operations with left short-circuiting
```

加减乘除及顺序比较只接受数值；不隐式把字符串转换成数值。错误类型、零除等不可求值结果成为 missing，由 case / default 处理。

| 引用 | 内容 |
|---|---|
| `info("id")` | 当前上下文中对应作用域的信息值 |
| `param("id")` | 固定的参数值 |
| `outcome("alias")` | 当前可唯一定位的使用位置的结果 |
| `status("alias")` | 相应使用位置的执行状态 |
| `elapsed()` | 自当前逻辑执行范围进入后的秒数 |
| `elapsed("node_alias")` | 自该 Node 已报告开始后的秒数；没有 START 时 missing |
| `since("mark_name")` | 自人员标记事件后的秒数 |
| `started_count()` | 最近 Iterating 已启动的 round 数 |
| `completed_count()` | 其中正常结束的 round 数 |
| `ended_count()` | 其中逻辑控制已结束的 round 数 |
| `failed_count()` | 其中失败的 round 数 |
| `interrupted_count()` | 其中中断或取消的 round 数 |
| 上述 count 的 `("loop_alias")` 参数 | 指定祖先 Iterating |
| `index` | 当前 round 的一基编号；round 外 missing |
| `exit_reason` | 正在进行 Conditioning 的范围的退出原因 |
| `available(value)` | 此值是否可用 |
| `state(value)` | available / missing / invalidated / conflict |

`outcome` / `status` 使用 Occurrence alias，不接受“某定义最近一次”的隐式查询。查找从当前 round、Module、Scope 向外进行；若出现多个可能实例，返回 missing，不猜测是哪一轮。

没有网络、文件、随机数、任意函数、赋值或副作用。条件读取的“现在”来自已提交的事件时间基准；时间触发变化也记入历史。

## 8. 信息、参数、记录、资源

```text
max_rounds: { kind: "parameter" type: "integer" value: 3 min: 1 }
quality: {
  kind: "information"
  type: "enum"
  values: ["usable" "unusable"]
  scope: "iteration"
  writers: ["operator"]
}
measurement: {
  kind: "record"
  type: "object"
  unit: "mV"
  fields: {
    sample_id: { type: "string" }
    value: { type: "number" }
    comment: { type: "string" optional: true }
  }
}
setup_reference: { kind: "resource" file: "assets/setup.txt" }
```

类型为 string / number / integer / boolean / enum / object / array / file / timestamp / duration。

- enum 需要非空 values 字符串数组。
- number 必须有限；integer 必须是安全整数；duration 是非负秒数。
- timestamp 为可解析的时间戳字符串。
- object 的 fields 支持递归字段说明；字段默认必需，optional true 或 required false 表示可选。
- min / max 对数值生效。unit 保存为元数据。
- file 的值为已上传的附件 ID，或项目内已打包资源路径；不能以不存在的外部文件冒充已保存附件。
- Parameter 必须有 value；本次 Run 的快照将其固定。
- Information 的 scope 为 run（默认）/ module / iteration / node。
- Information 的 initial 只有作者明确声明时才采用，否则为 missing。
- Information 的 writers 非空时，只有相应 Role 或 Host 可以更新。
- required_updates 要求本次 COMPLETE 显式报告，不能仅依赖上次的当前值。
- Record 可设置 writers 限定独立提交的岗位。
- Record specification 的 required 默认为 true；Node 的 records 引用它时用于完成校验。

当前信息槽拥有 revision、来源事件和作者。更新需提交读到的 revision。冲突不会被静默覆盖。失效与冲突通过明确事件标记；没有自动推断的现实有效期。

## 9. 操作与输出

人机事件包括 START、COMPLETE、FAIL、INTERRUPT、UPDATE、RECORD、NOTE、MARK、CORRECT、ATTACHMENT。界面通过服务端会话提供 actor 与 Role。一次 COMPLETE 可以同时提交结果、信息和记录。

Records / Notes 可附于任意合法上下文，不必创建独立 Record Node。更正通过新事件关联原事件，不删除原输入，也不回滚已经发生的路径。

项目导出是可移植源文件夹 ZIP。Run 导出包含：

```text
manifest.json                 revision、状态、未确认停止及文件 SHA-256
protocol-snapshot/            当时的源文件与资源
execution.json                完整执行快照
events.jsonl                 原始事件与条件决策
executed-workflow.html         可打印实际执行报告
node-map.html                 本次定义完整打印图
records/records.json           全部 Records 的当前更正视图
records/<spec>.csv             按 specification 分表的记录
notes.json                    Notes 的当前更正视图
attachments/<id>/<name>        实际保存的附件
```

CSV 带来源字段与 UTF-8 BOM。嵌套字段在 JSON 中完整保留；有显式 fields 的 object record 在 CSV 中展开直接字段。字符串形式的电子表格公式前缀会转义；数值保持数值。

## 10. 从早期 v0.1 草案迁移

普通解析、源码编辑和保存都严格要求逗号。导入旧项目时会调用独立的迁移器，将此前允许空白分隔的内容规范化为带逗号的文件。服务启动时也会迁移数据库中可编辑的旧项目，并在 `project_source_backups` 表中保存转换前的完整项目。迁移增加项目修订号。

已经执行的 Run 不会被改写：原始源文件快照、参数、事件和引擎版本全部保留。新 Run 使用迁移后的定义。
