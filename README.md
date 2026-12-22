# Protocol Studio v1.0.0

一套可在局域网多人使用的 protocol 定义、执行与记录工具。源文件使用大括号和逗号：成员、元素之间必须使用逗号；缩进与换行只用于排版；不使用分号。运行时不控制仪器，所有实际操作和实验事实由人员标注。

v1.0.0 为流程定义和执行报告增加了可分页的矢量导图，统一了导航、设计器和运行界面的图标与深浅主题。版本包含 v0.3 的现场展示、记录员权限、步骤历史和可审计的撤回改判。请阅读[运行与撤回说明](docs/runtime.md)和[画布、共享定义与使用位置](docs/designer.md)。项目文件仍使用 Protocol 0.1。

## 启动

需要 Node.js 24 或更新版本（含 `node:sqlite`）及 PM2；在 Node.js 26.12.1 / PM2 7.1.2 / Windows 上验证。应用核心无需第三方库，PM2 用于进程管理。当前电脑已安装 PM2；其他电脑可先执行 `npm install -g pm2`。

```powershell
cd <本项目文件夹>
npm start
npm run status
npm run logs
```

Windows 也可双击 `Start.cmd`。`npm start` 使用 `ecosystem.config.cjs` 启动名称为 `protocol-studio` 的单个 fork 进程；不会启用 cluster 或文件变更自动重启。`pm2-entry.mjs` 提供明确的 PM2 入口，监听就绪后发送 ready，收到 shutdown 消息时先关闭事件连接和数据库。

打开 `http://localhost:4310`。主持人密钥保存在 `data/host-key.txt`，首次启动也会写入 `data/logs/studio-out.log`。日志中包含密钥，请按实验主机的访问范围保存。

主持人可以在“实验运行”中创建 Run，然后选择“邀请实验人员”，为姓名绑定一个或多个 Role。其他设备打开终端显示的主机局域网地址，输入邀请代码。所有浏览器共用主机上的状态；各设备不直接访问 SQLite 文件。

`PORT`、`HOST`、`PROTOCOL_DATA` 环境变量可分别指定端口、监听地址、数据目录。默认监听 `0.0.0.0:4310`。主机防火墙是否允许其他设备连接，需要在实际网络上确认；应用不会修改防火墙。

停止：`npm run stop`；重启：`npm run restart`。PM2 后台管理应用，关闭启动终端或日志查看器不会停止服务。再次启动会恢复数据、执行实例、事件历史和请求去重结果。执行中的计时会计入停机经过的时间，重启后重新求值；停机期间没有持续提示能力。

## 从完整示例开始

初次启动自动载入 `examples/collaborative`。

1. 页眉可切换中文 / 英文和浅色 / 深色主题，设置保存在当前浏览器。Protocol 中的标题、说明、枚举值和备注原文不会自动翻译。
2. “定义与流程”中，点击画布上的引用编辑此使用位置。点击 ↗ 打开共享定义，点击路径栏返回。点击步骤间的 ＋ 插入内容。
3. “校验并保存”：检查引用、类型、Module 边界、默认出口、Branch handles 等。
4. “开始实验”：以当前已保存版本创建独立的 Run。
5. 给操作员、观察员和负责人创建岗位邀请。Host 也可以执行所有岗位的验证操作，历史中明确标为 Host。
6. 按 [完整示例操作说明](examples/collaborative/WALKTHROUGH.md) 执行。
7. “导出与打印”：导出项目文件夹 ZIP、Node map、完整执行记录包。

文件夹导入会读取 `main.protocol` 及依赖的 `.protocol` 文件，并打包资源。ZIP 导出后解压，即可再次作为文件夹导入。单个资源或附件上限 10 MB，单次 HTTP 请求上限 32 MB。

## 本版包含

- 可视化结构编辑器、定义属性表单、源码编辑与文件夹导入/导出。
- 中文 / 英文切换，浅色 / 深色主题，导航默认折叠。
- 活动模块自适应排列。可打开步骤历史或实验地图，也可以在只读终端展示当前操作及后继。
- `sequence`、`branch`、`converge`、`iterate`，以及带控制边界的 `scope` 包装。
- 六种 Node、两种层级的可复用 Structure；Module 内部仅包含 Node 结构；多个 Module 可同时活动。
- 有序 switch–case、Monitoring、Conditioning、纯表达式解释器。
- 保存外层后继的 candidate 链、显式 `resume` / `end_branch` / `terminate`。
- 人工 START / COMPLETE / FAIL / INTERRUPT、按作用域保存的信息与计数、Wait 计时。
- 岗位绑定邀请、同字段版本冲突检查、请求去重、断线重连后的状态同步。
- SQLite 事务持久化、每次 Run 的定义快照、追加式更正历史。
- Notes、结构化 Records、附件上传与校验清单。
- 完整定义打印 HTML（浏览器可保存 PDF）、SVG 图集、实际执行报告、JSON、JSONL、分表 CSV、ZIP。

## 设计与语言

- [控制语义](docs/semantics.md)：Module 后继、candidate 返回和 Converging 等待边界。
- [语言规范](docs/language.md)：语法、字段、类型、表达式、条件及完整项目组织。
- [验证记录](docs/verification.md)：自动测试、实际浏览器操作及尚未验证的范围。

核心约定：`A` 的 Conditioning 选择 `B`，则执行 `A.body → B 的完整后继链 → 原 Sequence 的下一项`。B 不会同时被另一个调度者重复启动。若 Sequence 本身也显式安排了 B，那是两个不同的使用位置，将各执行一次。

## 命令行

```powershell
npm test
npm run check
node cli.mjs map examples/collaborative <输出目录>
node cli.mjs demo examples/collaborative <输出目录>
```

`demo` 生成明确标记为演示的完整执行记录：并行准备、一次纠正、两轮采样、一次数值更正、复核与收尾。

## 文件与数据

```text
server.mjs          HTTP 服务、身份、事务、同步
src/language.mjs    解析器、表达式解释器、编译与校验
src/engine.mjs      执行内核（可独立于 UI 使用）
src/export.mjs      SVG、CSV、ZIP、manifest
src/print.mjs       人类可读的纵向 A4 地图与执行报告
src/time.mjs        UTC 存储、系统时区显示与夏令时输入处理
src/i18n.mjs        双语界面、状态、事件及诊断文本
src/runtime-view.mjs 按精确实例投影模块面板与地图
ecosystem.config.cjs PM2 单进程配置
pm2-entry.mjs       PM2 入口与优雅退出
public/             浏览器界面
examples/           可导入的完整项目
tests/              执行与 HTTP 集成测试
data/               运行后生成，不随源码分发
```

`data/host-key.txt` 是主持人登录密钥。`data/protocol.sqlite` 及 SQLite 的 WAL 文件共同承担运行中持久化。备份整个数据目录时请先停止服务；正常实验导出使用应用的“导出完整实验记录 ZIP”。

## v0.1 的实际边界

- 一台主机统一推进同一 Run；没有多主机写入、离线合并或云同步。
- 网络中断时保留待确认请求；恢复后重发同一 request ID。断线设备不能自行确认全局执行状态。
- 默认使用局域网 HTTP。正式跨网络部署的 TLS、组织账号和权限管理尚未实现。
- 画布按结构自动排布。支持同序列拖动与连续多选、分组、独立副本和撤销重做。跨序列拖动不受支持。
- 可视化编辑尽量局部更新源码。重建集合时会重新排版并将其内部注释放在集合前。调整顺序后应核对注释所指的步骤。
- PDF 通过浏览器打印生成；服务端直接输出可打印 HTML 和 SVG。
- 单位是 Record / Information 元数据；当前没有量纲推导与自动单位换算。
- 不提供任意脚本、外部进程或设备控制。有效性与事实判断由实验人员负责。
- 文本引用、类型、结构和部分控制约束会静态校验；没有证明任意表达式覆盖、现实资源调度或实验科学有效性的功能。
- 默认记录“已结束的逻辑范围”和“尚待确认的实际停止”两种信息。Run 可能为 `completed_pending_ack`，不会把未确认停止的实际操作静默改为 INTERRUPTED。

## 运行界面

记录员可在当前步骤中填写表单，从步骤历史中补录、更正或撤回。撤回将恢复目标提交之前的全局流程状态，包含此后并行分支的进展。操作和权限详见[运行与撤回说明](docs/runtime.md)。

## A4 打印

“打印预览”与导出的 `node-map.html` 使用相同的纵向 A4 文档。内容包括带页码的模块目录、主流程、每个模块的操作步骤、完成依据、记录要求、持续条件、后继选择以及配套定义。主流程和各模块的导图按顺序展示步骤、并行分支、汇合、循环与后继选择。执行路径图只展示当前有效路径，撤回历史仍可在事件记录中查阅。表达式中的信息与参数引用显示为可读名称。执行报告按操作实例、记录、备注、当前信息和完整事件历史组织。

打开 HTML 后会等待字体就绪，按实际文字高度分页，采用 210 × 297mm 页面、9.5–10pt 常规文字、12pt 分节标题和 17pt 文档标题；页内留白已包含在页面中。点击“打印 / 保存 PDF”，选择 A4、纵向、100% 或实际大小，并关闭浏览器自带页眉页脚。导出的 HTML 可离线使用，但浏览器必须允许运行其中的分页脚本。

已使用 Edge 将协作示例的流程定义和执行报告导出为 PDF，并检查了导图与分页。未验证实体打印。

## 时间与时区

所有时刻仍保存为 UTC epoch 毫秒，JSONL / CSV 的时间戳使用 UTC。页眉显示当前设备的系统 IANA 时区和 UTC 偏移；时间线、记录时间及本地时间输入均按当前设备时区显示和换算。

新事件保存接收主机的时区，同时保存标注设备报告的时区、发送时偏移与实际发生时的偏移。设备时区属于来源信息，不替代主机接收时间或参与身份校验。夏令时跳过的不存在时刻会拒绝；同一本地时刻出现两次时，需要填写明确的 UTC 偏移。API 的实际发生时间必须带 Z 或明确偏移，也接受 UTC epoch 毫秒。

CSV 保留原有 UTC 列，并新增主机本地时间、主机时区、发生地本地时间与来源设备时区。执行报告默认使用该 Run 已记录的主机时区；旧 Run 未记录原时区的部分会明确标记，不补写或推测历史时区。

## 旧项目与升级

现有可编辑项目会转换为带逗号的格式，转换前内容备份在数据库的 `project_source_backups` 表。已经执行的实验仍保留当时的原始源文件和历史，不改写旧 Run。

## PM2 运维

```powershell
npm start              # 启动
npm run status         # 查看本应用状态
npm run restart        # 优雅重启本应用
npm run logs           # 查看日志，Ctrl+C 只退出日志查看
npm run stop           # 停止本应用
npm run dev            # 开发时直接启动 Node（先停止 PM2 实例）
```

`pm2 save` 可以保存当前 PM2 进程清单供 `pm2 resurrect` 恢复。Windows 系统开机自动启动服务是独立配置，本项目未安装系统服务或计划任务。参考 [PM2 配置文档](https://pm2.keymetrics.io/docs/usage/application-declaration/) 与 [启动文档](https://pm2.keymetrics.io/docs/usage/startup/)。
