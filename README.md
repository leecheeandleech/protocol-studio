# Protocol Studio

**应用版本 3.0.1 · Protocol 文件格式 0.1**

Protocol Studio 用来编写实验流程、协调多人操作和保存执行记录。一台主机运行 Studio，其他人用浏览器加入同一次实验。操作员可以看当前任务和后续步骤，记录员可以代填表单，负责人可以回查某次判断如何改变了后续流程。

**项目**保存可复用的流程定义和资源。选择「开始实验」并确认后，Studio 会创建一次独立的**运行（Run）**，保存当时的项目快照、参数和后续事件。修改项目只影响之后创建的运行。Studio 根据人员报告和计时推进流程，不连接或控制仪器。

[安装与启动](#安装与启动) · [试跑示例](#试跑示例) · [多人协作](#多人协作) · [更正与撤回](#更正与撤回) · [编写项目](#编写项目) · [Protocol 语言规范](#protocol-语言规范) · [导出与打印](#导出与打印) · [维护与排错](#维护与排错)

## 安装与启动

| 使用场景 | 需要准备 |
| --- | --- |
| 主机前台运行 | Node.js **24 或以上**，含内置的 `node:sqlite`。使用 `npm` 命令时还需要 npm |
| 主机后台运行 | 在上述基础上安装 PM2 |
| 操作员、记录员和展示终端 | 能访问主机的现代浏览器。导入项目时需要支持选择文件夹 |

项目没有第三方运行库依赖，无需安装单独的数据库，也无需执行 `npm install` 或构建前端。下文命令均在包含 `package.json` 的仓库根目录执行。可以下载仓库 ZIP 后解压，或使用 Git 获取源码。

```sh
git clone https://github.com/leecheeandleech/protocol-studio.git
cd protocol-studio
node --version
```

### 第一次使用，前台启动

```sh
node server.mjs
```

也可以运行 `npm run dev`。保持终端打开，按以下步骤登录。

1. 在主机浏览器打开 [http://localhost:4310](http://localhost:4310)。
2. 将启动终端中 `Host key` 后的内容填入「主持人密钥或邀请代码」，点击「进入工作区」。默认也可从主机的 `data/host-key.txt` 读取密钥。
3. 打开「定义与流程」，选择内置的「协作采样 · 完整示例」。其他成员请使用[各自的邀请代码](#多人协作)。

按 `Ctrl+C` 可以停止前台服务。**前台与后台方式二选一**，同一数据目录只运行一个实例。

### 长期使用，PM2 后台启动

```sh
npm install -g pm2
npm start
pm2 list
npm run logs
```

已安装 PM2 时跳过第一行。Windows 也可双击 `Start.cmd`，它会在项目目录执行 `npm start`。关闭启动窗口或按 `Ctrl+C` 退出日志查看不会停止后台服务。开机自启需要另行配置。

[PM2 配置](ecosystem.config.cjs)使用单进程，配置名为 `protocol-studio`。可用 `npm run status` 查看状态、`npm run restart` 重启、`npm run stop` 停止。如果已有实例是用 `pm2 start pm2-entry.mjs` 启动的，`pm2 list` 里可能显示 `pm2-entry`。这时把列表里的实际名称或 ID 放在 `pm2 logs`、`pm2 restart` 或 `pm2 stop` 之后，避免重复启动。

### 地址与数据目录

| 环境变量 | 默认值 | 作用 |
| --- | --- | --- |
| `HOST` | `0.0.0.0` | 监听所有 IPv4 接口。仅本机使用时可设为 `127.0.0.1` |
| `PORT` | `4310` | 浏览器访问端口 |
| `PROTOCOL_DATA` | 项目下的 `data/` | 存放 SQLite 数据库和主持人密钥。建议使用绝对路径 |

例如，在 PowerShell 中只允许本机访问，并改用另一个端口。

```powershell
$env:HOST = '127.0.0.1'
$env:PORT = '4320'
node server.mjs
```

这些设置在当前 PowerShell 会话中生效。恢复默认值可另开终端。默认服务使用 HTTP，适合受信任的局域网。启动输出和 PM2 日志中包含主持人密钥，请勿将原始日志或密钥发给参与者。PM2 配置将日志写到项目下的 `data/logs/`，与 `PROTOCOL_DATA` 的取值无关。

## 试跑示例

页眉可以切换中文或英文、浅色或深色主题。切换语言会保留项目中原有的指令和选项文字。

先用主持人身份独自走一遍。主持人可以操作所有岗位，以下数值均为演示数据。

1. 在「定义与流程」选择「协作采样 · 完整示例」，点击「开始实验」，核对项目并为本次运行命名。
2. 在「实验运行」找到「准备装置」，依次点「报告开始」和「报告完成」。另一条并行分支的「观察员就绪」选择 `ready`，将信号状态设为 `good` 后提交。
3. 在「判断装置状态」选择 `correctable`。此时会先出现「纠正装置问题」。报告开始和完成，复查时选择 `ready`，再到「核对配置」选择 `pass`。
4. 让「持续观察并更新信号状态」保持在已开始状态。同时在采样分支逐轮报告开始、填写样本、报告完成，再提交该轮的目标判断。

| 轮次 | `sample_id` | `value` | `sample_quality` | 判断结果 | `target_reached` |
| --- | --- | --- | --- | --- | --- |
| 1 | `S1` | 0.82 | `usable` | `reported` | `false` |
| 2 | `S2` | 0.91 | `usable` | `reported` | `true` |

第二轮后应出现「复核记录」，此时观察分支仍可继续。填写复核意见，完成观察，再完成收尾与职责交接。打开「步骤历史」，可以看到两轮样本分别对应不同的步骤实例。

想验证次数上限、异常分支和停止确认，参见[完整示例操作说明](examples/collaborative/WALKTHROUGH.md)。

## 多人协作

主持人在「实验运行」中选中本次运行，点击「邀请实验人员」，为每个人填写姓名并分配岗位和权限。参与者用自己的设备打开主机启动输出中的 `LAN` 地址，例如 `http://192.168.1.20:4310`，输入邀请代码。其他设备上的 `localhost` 指向设备自身。

| 身份或权限 | 可以做什么 |
| --- | --- |
| 主持人 | 编辑项目、创建运行、分配邀请、操作所有岗位、处理更正和撤回 |
| 岗位 | 执行所绑定岗位的节点，按定义中的写入权限提交信息和记录 |
| 记录员 | 跨岗位报告开始、完成、失败或实际中断，代填数据。事件署名为实际登录者 |
| 可更正他人记录和信息 | 更正他人提交的记录、备注和信息。普通参与者只能更正自己的提交 |
| 可撤回、改判和重做 | 撤回步骤的终态报告。重新提交还需要相应岗位或记录员权限 |
| 仅展示 | 独立使用，不能和其他权限组合。可以查看本次运行和导出，服务器拒绝写入 |

**公用屏幕**建议使用单独的「仅展示」邀请。进入「现场展示」后可切换全屏，查看当前指令、责任岗位、计时、完成条件和下一步摘要。分支尚未确定时会显示可能的去向。切换到展示页面本身不会降低已登录账号的权限。

**记录终端**建议给记录员单独发码。如果还需纠正他人输入或撤回误选结果，分别勾选对应权限。一个代码对应一个身份，多人共用会使历史记录难以区分。当前步骤中可以填写结果、结构化记录和信息，也可以添加备注、上传附件或标记时间基准。用「实验地图」查看各模块进度。

## 更正与撤回

打开「步骤历史」，按步骤名、轮次和实例编号定位。先确认错误是否影响了后续路径。补录、更正或撤回时请填写原因。

| 情况 | 选择 | 结果 |
| --- | --- | --- |
| 漏了一项记录或解释 | 补录记录 / 补充说明 | 将内容追加到相应实例 |
| 数值、文字或发生时间写错 | 更正 | 保留原提交及更正理由。更正当前信息可能触发当前监测，已经走过的分支不会自动重选 |
| 实际操作已完成，选错结果或填错了决定路径的信息 | 撤回并改判 | 保留原开始时间，创建替代实例，重新报告结果并计算后继 |
| 确实需要从头执行 | 撤回并重做 | 新实例重置开始时间和本次输入 |

**撤回会把整次运行恢复到目标提交之前，包括此后其他并行分支的进展。** 先看影响预览，核对受影响的步骤、信息和待停止项，填写理由并确认。若其他人已提交新进展，需重新预览。撤回产生的待停止项必须逐一确认后才能继续推进。屏幕重新出现一个任务时，请先核实现场事实，避免重复实际操作。

例如，在示例中误把「判断装置状态」选成 `unavailable`，会使准备阶段的汇合受阻。若真实结果为 `ready`，对该判断执行「撤回并改判」，重新提交 `ready` 后应看到「核对配置」。原判断仍可在历史中查到。详见[现场展示、记录和撤回](docs/runtime.md)。

## 编写项目

### 用设计器编辑

1. 在「定义与流程」选择「新建项目」或「导入文件夹」。导入时选择直接包含 `main.protocol` 的目录。浏览器会将所选目录中的其他文件一并作为资源上传，请只放项目需要的文件。
2. 在左侧定义库准备岗位、节点和模块。点击画布步骤之间的 ＋ 插入引用或结构。可用 Shift 连选同一序列中的连续项，拖动手柄调整同级顺序。
3. 单击引用，在右侧修改这一次的别名或引用目标。点「打开定义」修改所有引用共享的内容。只想改其中一处时，选择「建立独立副本」。复制模块后，它内部引用的节点仍然共享。
4. 使用「项目源码」编辑时，点「解析并更新画布」，再点「校验并保存」。打印预览读取主机上已保存的版本。修改别名后，请核对表达式中的引用。

键盘操作、条件编辑和多层复用见[设计器指南](docs/designer.md)。

### 从一个文件开始

新建一个空文件夹，把以下内容保存为 UTF-8 编码的 `main.protocol`，再导入该文件夹。这个项目用两个模块演示如何让一次判断决定是否需要额外填写表单。

```text
protocol {
  version: "0.1",
  title: "交接核对",
  definitions: {
    operator: { kind: "role", title: "操作员" },
    explanation: { kind: "record", type: "string", title: "差异说明" },
    verify: {
      kind: "node", type: "check", role: "operator",
      title: "核对编号", instruction: "核对清单与标签上的编号。",
      outcomes: ["match", "mismatch"]
    },
    explain: {
      kind: "node", type: "record", role: "operator",
      title: "登记差异", instruction: "填写两个编号的差异。",
      records: ["explanation"]
    },
    Verify: {
      kind: "module", title: "核对",
      body: { use: "verify", as: "inspection" },
      conditioning: {
        select: "outcome(\"inspection\")",
        cases: [{ is: "mismatch", then: { use: "Explain" } }],
        default: "resume"
      }
    },
    Explain: {
      kind: "module", title: "差异登记",
      body: { use: "explain" },
      conditioning: { default: "resume" }
    }
  },
  main: {
    body: { use: "Verify" },
    conditioning: { default: "resume" }
  }
}
```

分别新建两次运行。第一次在「核对编号」选择 `match` 并报告完成，流程会直接结束。第二次选择 `mismatch`，Studio 会打开「登记差异」，填写「差异说明」后才能完成。`explanation` 定义要收集什么数据，`explain` 定义谁在什么时候填写。

## Protocol 语言规范

### 文件与命名

- 每个 `.protocol` 文件都是一个 `protocol { ... }` 文档，必须声明 `version: "0.1"`。升级 Studio 时不要把这里改为应用版本。只有入口文件声明 `main`。
- 对象成员和数组元素之间**必须用逗号**，末项后不加逗号。空白和换行只负责排版。字符串用双引号和 JSON 转义。支持 `//` 行注释和 `/* ... */` 块注释，不使用分号。
- 键可以是标识符或双引号字符串。值可以是字符串、有限数值、`true`、`false`、`null`、对象或数组。枚举值也要加引号。禁止重复键及 `__proto__`、`prototype`、`constructor`。
- 用 `imports: ["definitions/shared.protocol", "definitions/workflow.protocol"]` 拆分文件。导入路径相对当前文件，资源的 `file` 路径相对项目根目录。路径不能越出项目，导入不能形成循环。
- `definitions` 中的 ID 在入口及其所有依赖文件中唯一，匹配 `[A-Za-z_][A-Za-z0-9_.-]*`。`title` 可以使用中文。位置别名 `as` 和并行分支名使用 `[A-Za-z_][A-Za-z0-9_]*`。

### 定义、使用位置与执行实例

同一个步骤可以写一次、引用多次、执行多轮。上例中，`verify` 是定义 ID，`{ use: "verify", as: "inspection" }` 是一次使用位置。运行到该位置时才会产生有独立编号、状态和历史的执行实例。循环再次进入时会产生新实例。

因此，表达式 `outcome("inspection")` 按位置别名查找本次结果。无法唯一定位时会得到 `missing`。流程不会借用上次执行相同定义时的结果。

| 定义 `kind` | 用途与约束 |
| --- | --- |
| `role`、`resource` | 定义责任岗位及参考材料。节点用 `role` 和 `resources` 引用 |
| `parameter` | 固定参数，必须给出 `value`，每次运行按快照读取 |
| `information` | 会变化的当前信息，供条件读取。`scope` 可为 `run`（默认）、`module`、`iteration`、`node`。未给 `initial` 时为 `missing` |
| `record` | 一条需要保存的结构化记录。可多次提交，按规格分表导出。需要按最新值分流时，应显式更新 `information` |
| `node` | 人员可报告的具体步骤。必须有 `type`、`role` 和非空的 `instruction` |
| `module` | 组织节点，在主体退出时选择后继。必须有 `body` 和 `conditioning` |
| `structure` | 复用一段结构，`level` 为 `node` 或 `module`。不增加控制边界，禁止递归引用 |
| `condition` | 共享条件，`mode` 为 `monitoring` 或 `conditioning`，使用处可以用 ID 引用 |

**数据类型**支持 `string`、`number`、`integer`、`boolean`、`enum`、`object`、`array`、`file`、`timestamp`、`duration`。枚举用 `values` 列出可选字符串，对象用 `fields` 声明字段，默认必填，可用 `optional: true` 指定可选字段。`duration` 以非负秒数表示。数值可设 `min` 和 `max`，`unit` 只标注单位，不自动换算。

### 节点如何完成

节点类型有 `action`（操作）、`check`（核查）、`record`（登记）、`decision`（判断）、`wait`（等待）和 `monitor`（持续观察）。其中 `monitor` 是人工步骤，`monitoring` 是引擎求值的规则。

- 默认 `lifecycle: "completion"` 允许直接报告完成。`"explicit"` 要求先报告开始。`wait_seconds` 只适用于 `explicit` 的 `wait` 节点，时间到后仍需人员确认完成。
- `prerequisite` 必须求值为 `true` 才能正常推进。`completion_criteria` 用文字提示人员核对完成依据。
- `outcomes` 规定完成时必须选择的结果。「核查已完成，结果为 `fail`」与「无法完成核查，报告失败」有不同含义。前者是正常完成且带结果，后者会使所在顺序流程按失败退出。
- `records` 列出的记录默认在完成前必须已关联到该实例，也可随完成一起提交。记录定义可用 `required: false` 设为选填。
- `writes` 声明节点提交时可更新的信息。`required_updates` 必须是其子集，并要求在本次完成提交中显式给值。信息或记录定义上的 `writers` 限制可写入的普通岗位。

### 组织顺序、并行与循环

`main.body` 组合模块，`module.body` 组合节点。两层都可以引用同层级的 `structure`。模块内部不能直接嵌套模块。若需给一组模块共同设置监测和退出规则，可在模块层用 `scope` 包装。

下面是内置示例的主流程片段，引用的模块在[工作流定义文件](examples/collaborative/definitions/workflow.protocol)中。

```text
{
  sequence: [
    {
      as: "acquisition",
      branch: {
        collection: { use: "Acquire" },
        observation: { use: "Watch" }
      }
    },
    { converge: ["acquisition.collection"], accept: "completed" },
    { use: "Review" },
    { converge: ["acquisition.observation"], accept: "completed" },
    { use: "Closure" }
  ]
}
```

- `sequence` 按顺序推进。`branch` 同时展开所有命名分支，展开后外层序列就可以继续。上例的复核只等待采样，收尾还要等观察结束。
- `converge` 只引用同一序列中已展开的 `别名.分支名`，等待该分支及其后继链。默认 `completed` 要求正常返回，异常结束可能导致 `blocked`。`ended` 接受控制已结束的分支。父范围自然结束前还会等待未结束的分支。
- `iterate` 需要 `as`、循环体 `body` 和至少一条轮前监测规则。`before_iteration` 在第一轮及后续每轮开始前求值，`started_count()` 从 0 开始。若在轮前判断 `started_count() >= 3` 并退出，第三轮可以完整执行，第四轮不会启动。用 `on_event` 可以在轮内响应变化。

### 何时退出，下一步去哪

两类规则都按 `cases` 数组的顺序匹配 `select` 的值，首个匹配的 `is` 决定 `then`。每条规则必须有 `default`，只有默认出口时可以省略 `select` 和 `cases`。除了精确值，也可匹配集合 `{ in: ["a", "b"] }`、区间 `{ gte: 2, lt: 5 }` 或状态 `{ state: "missing" }`。

| 规则 | 何时求值 | 可选目标 |
| --- | --- | --- |
| `monitoring` | 进入范围、发生相关事件或计时变化时，上层优先。循环可指定检查时机 | `"continue"` 或 `{ exit: "operator_stop" }` |
| `conditioning` | 主体退出时选择一次后继，`main` 和每个模块都必须声明 | `"resume"`、`"end_branch"`、`"terminate"` 或一段模块层流程 |

`resume` 返回外层保存的下一位置，在主入口表示结束。`end_branch` 结束最近的命名分支，只能用在分支内。`terminate` 终止整次运行的常规推进。

**后继模块执行完后会返回。** 假设外层顺序是 A、D，A 的条件选择 B，B 选择 C，C 返回 `resume`，实际顺序就是 A → B → C → D。如果又把 B 作为 A 后面的序列项，B 会执行两次。

表达式写在字符串中，由内置解释器求值。比如 `select: "outcome(\"inspection\")"` 会读取别名为 `inspection` 的步骤结果。常用引用包括 `info("id")`、`param("id")`、`outcome("inspection")`、`status("inspection")`、`exit_reason`、`elapsed()` 和 `since("时间标记")`。支持算术、比较、布尔运算和数组。用 `available(...)` 或 `state(...)` 处理缺失值。表达式不能执行任意脚本。

更多细节见[控制语义](docs/semantics.md)和[语言字段与表达式参考](docs/language.md)。后者的部分早期示例省略了逗号，复制时请按本文的分隔规则补齐。可直接运行的多文件写法见[示例入口](examples/collaborative/main.protocol)、[岗位和数据定义](examples/collaborative/definitions/shared.protocol)及[工作流定义](examples/collaborative/definitions/workflow.protocol)。

## 导出与打印

进入「导出与打印」。准备下一次复用时导出**项目**，归档某次实际操作时导出**实验记录**。导出前核对项目名和运行名。

| 需要的内容 | 操作 |
| --- | --- |
| 可再次编辑的源文件与资源 | 主持人点击「导出项目文件夹 ZIP」。解压后选中包含 `main.protocol` 的目录重新导入 |
| 全部可能步骤和分支 | 打开「完整打印版 / PDF」查看目录、主流程导图、模块和操作说明，也可下载「SVG 图集」 |
| 某次运行实际走过的路径 | 在「实验运行」选中该次运行，再打开「实际执行报告 / PDF」 |
| 可供统计、复查和归档的数据 | 选中运行后点击「导出完整实验记录 ZIP」 |

打印文档在浏览器中按字体和内容分页。等待页码生成后选择「打印 / 保存 PDF」，使用 A4 纵向、100% 缩放，关闭浏览器自带页眉页脚。离线打开导出的 HTML 时需允许分页脚本运行。

### 如何读实验记录包

- `protocol-snapshot/` 保存运行时的源文件和资源。`node-map.html` 是该快照的完整定义图，`executed-workflow.html` 是执行报告。
- `records/records.json` 和 `records/*.csv` 提供当前有效的记录，CSV 按记录规格分表。嵌套数据优先读取 JSON。`notes.json` 保存备注，`attachments/` 存放上传的附件。
- `events.jsonl` 按事件顺序保留原始提交、条件决策、更正与撤回。`withdrawals.json` 保存撤回归档，`execution.json` 保存执行状态。追查一次改判时应查看事件历史，不能仅凭当前 CSV 还原。
- `manifest.json` 列出运行状态、修订号、未确认停止项，以及各文件的字节数和 SHA-256 摘要。

界面按使用者设备的时区显示时间。主机接收时间与人员填写的实际发生时间分开记录，内部使用 UTC 毫秒。CSV 包含 UTC 和本地时间相关列。跨设备整理数据时先确认使用哪一列。

## 维护与排错

### 命令行检查

以下命令可以在没有启动网页服务时运行。`check` 和 `map` 可将示例路径换成自己的项目目录。`demo` 使用内置协作示例的步骤 ID 和模拟输入，适合验证安装。导出时请选择单独的输出目录，重跑会覆盖同名文件。

```sh
npm run check
npm run demo
node cli.mjs map examples/collaborative output/map
node cli.mjs demo examples/collaborative output/demo
npm test
```

`npm run check` 会校验内置项目，等价于 `node cli.mjs check examples/collaborative`。`npm run demo` 在内存中模拟一次运行，预期得到 105 个事件、3 条记录和 2 轮采样。带输出目录的 `demo` 还会生成可查看的报告和 `complete-run.zip`。`npm test` 需要能写入临时目录并监听本机测试端口。

### 常见问题

| 现象 | 处理方式 |
| --- | --- |
| 启动报 `node:sqlite` 不可用 | 执行 `node --version`，确认当前终端使用的是 Node.js 24 或更新版本 |
| 端口被占用 | 先访问 [健康检查](http://localhost:4310/api/health) 并查看 `pm2 list`，确认是否已有服务 |
| 主机能打开，其他设备打不开 | 核对 `HOST`、端口和主机的局域网地址，检查设备间网络和主机防火墙 |
| 导入失败 | 确认入口文件在所选目录根部，路径用 `/`。单个资源或附件上限 10 MB，单次请求上限 32 MB，编码后的请求可能大于文件总大小 |
| 断线后提交结果不明 | 恢复连接后点击「重试确认」，核对步骤历史。同一请求会去重。若提示版本冲突，先核对最新值 |
| 已结束但显示「实际停止待确认」 | 逻辑退出时，已开始的操作可能仍在进行。核实实际状态后确认中断或补报完成、失败。补报不会恢复已经退出的路径 |

### 备份和升级

完整备份前，先确认没有正在进行的实验，停止服务，再复制整个数据目录，包括 `protocol.sqlite`、相关 SQLite 文件和 `host-key.txt`。恢复时在停服状态下还原目录，确认 `PROTOCOL_DATA` 指向正确位置后重新启动。实验记录 ZIP 用于归档，不能替代主机数据库备份。

升级前也请备份。启动时 Studio 会迁移可编辑项目中的早期无逗号语法，原文保存在数据库的 `project_source_backups` 表中。既有运行保留原快照和历史。停机期间没有实时提示，重新启动后计时会计入停机经过的时间。
