# Protocol 0.1 控制语义

适用于 Protocol Studio 3.0.1。本文解释一次运行中每个步骤何时可以推进、哪条规则决定后继，以及撤回会改变哪些状态。字段写法见[语言指南](language.md)，界面操作见[运行指南](runtime.md)。

## 1. 三种身份

- Definition ID：项目内稳定且唯一的可复用定义标识。
- Occurrence：结构中的一次引用位置，可用 `as` 命名。
- Execution instance：本次 Run 实际创建的独立实例，拥有唯一任务 ID、父范围和历史。

`use` 只描述引用；结构被激活时才建立执行实例。再次引用同一定义、再次进入循环或再次选择同一 candidate，都会建立新实例。不能以“某个定义以前完成过”满足当前依赖。

## 2. 唯一的推进权与保存的后继

Sequencing 是外层静态结构。它在激活一个 Module 使用位置时，保存自己的下一位置（continuation）。

Module 的执行分为两段：

1. 执行其 Node body。此期间它的 Monitoring 有效。
2. body 自然结束或由自身 Monitoring 退出后，求值一次 Conditioning。

Conditioning 选择一个目标：

| 目标 | 含义 |
|---|---|
| `resume` | 当前 Module 链正常返回保存的外层后继 |
| 一个 Module 或 Module-level 结构 | 在当前使用位置中执行 candidate；candidate 整条后继链返回后，再返回保存的外层后继 |
| `end_branch` | 结束最近的命名并发分支，放弃该分支剩余顺序步骤 |
| `terminate` | 终止整个 Run 的普通控制执行，保留未确认停止的实际操作 |

`resume`、`end_branch` 和 `terminate` 是 Conditioning 的结果，不是新 Node 类型或新的结构原语。

把下列内容单独保存为 `main.protocol`。主序列只列出 A 和 D，A 的后继是 B，B 的后继是 C。以主持人身份连续报告四次完成，应当依次看到 **A → B → C → D**。四个模块复用同一节点定义，每次都会生成新的执行实例。

```text
protocol {
  version: "0.1",
  title: "后继返回顺序",
  definitions: {
    operator: { kind: "role" },
    step: {
      kind: "node", type: "action", role: "operator",
      instruction: "确认当前模块名称后报告完成。"
    },
    A: {
      kind: "module", body: { use: "step" },
      conditioning: { default: { use: "B" } }
    },
    B: {
      kind: "module", body: { use: "step" },
      conditioning: { default: { use: "C" } }
    },
    C: {
      kind: "module", body: { use: "step" },
      conditioning: { default: "resume" }
    },
    D: {
      kind: "module", body: { use: "step" },
      conditioning: { default: "resume" }
    }
  },
  main: {
    body: { sequence: [{ use: "A" }, { use: "D" }] },
    conditioning: { default: "resume" }
  }
}
```

A.body 退出时，A 的 Monitoring 即停止；执行 B 时 B 自己及仍包含这条链的上层 Scope 的 Monitoring 生效。A 的 body 已退出，但 A 这个调用位置的 continuation 尚未返回。因此，应分开显示 Module body 的退出和整条调用链的完成。

如果作者在外层序列中将 B 放在 A 之后，同时让 A 的后继规则选择 B，那么 B 会执行两次，分别是两个明确的使用位置。系统不会按 Definition ID 合并它们。

candidate 是新调用，不是跳转到图中已有的实例，也不是隐式复用一个已结束实例。

Main 本身拥有 Scope 边界。Main 的 `resume` 表示根调用返回、控制执行结束。`end_branch` 仅在已有命名 Branch 的调用上下文合法；编译器检查所有可达使用位置。

## 3. Branching 与结构化生命周期

Branching 立即创建全部命名分支，每个分支拥有独立的控制位置。它不进行排他选择，也不假设物理操作同步开始。

在 Sequence 内，Branching 完成“展开”后，Sequence 可以推进至下一结构项。作者通过 Converging 在所需位置同步部分或全部分支。

在[分段汇合示例](language.md#并行与汇合)中，`work.list` 和 `work.observation` 同时展开。前者完成就允许复核，此时观察仍可继续。复核之后的第二次汇合等待观察结束，之后才允许归档。

在[完整协作项目](../examples/collaborative/main.protocol)里，同样的结构用在模块层。采样分支要等 `Acquire` 的全部轮次和所选后继链返回，才允许 `Review` 开始。

所有分支均由创建它们的结构范围拥有。范围自然结束前隐式等待其所有未结束的分支；不存在自动脱离父范围、在 Run 结束后继续调度的后台分支。

一个上层 Sequence 正在等待前一项时，不能提前执行后续项中的 Converging。没有独立的第二个“next 调度器”。

## 4. Converging 的精确边界

Converging 等待指定 fork 实例创建的指定 lane 实例。每个 lane 的边界包含：

- lane 中的全部顺序结构；
- 所有被选中的 candidate 及其后续 candidate 链；
- lane 内继续展开的、尚未结束的子分支。

例如，instrument 分支中的准备 Module 选择了纠正 Module，准备 body 已退出仍不足以使 instrument 汇合。纠正及其后继必须先返回。

分支句柄采用 `forkAlias.branchName`。v0.1 中 Converging 只能引用同一 Sequence 中此前已声明的 fork。跨轮次、跨调用、跨兄弟分支、向前引用均不允许，因此句柄不会误用另一代实例。

| accept | 满足条件 |
|---|---|
| `completed`（默认） | 所有指定 lane 正常返回 |
| `ended` | 所有指定 lane 的控制均结束，允许显式结束等非正常状态 |

若 lane 已全部结束，但其中存在非正常返回，`completed` 型汇合进入 `blocked`。它不会偷偷切换至 `ended`，也不会自行选择异常路径。作者可通过上层 Monitoring 和人员报告的信息处理该状态。

控制范围已结束不证明物理操作已停止。如果后续操作需要“实际停止已经确认”，应引用人员报告的相应信息，并设置明确的前置条件或 Monitoring。

## 5. Module 内部结构与失败

Module body 只能引用 Nodes，以及由 Nodes 组成的四种结构（含可 recall 的 node-level Structure 定义）。body 不能调用另一个 Module，不能包含 Conditioning Scope。Module 的下一路径统一在其边界选择。

Check / Decision 的 outcome 不改变 Node 的执行状态：完成的 Check 可以报告 `fail` outcome，随后顺序执行继续。

实际 Node 执行失败或中断则结束相应顺序执行，Module body 以该原因退出，进入其 Conditioning。Conditioning 的 `resume` 是作者明确允许该链返回的出口；它不抹除 Node 的失败事实。若需要专门处理，作者应显式选择相应 candidate。

## 6. Iterating

Iterating 每次建立独立的 round 实例。它自身不选择新的内部路径。

- `before_iteration` Monitoring：每次启动一轮之前求值，包括第一轮。
- `on_event` Monitoring：进入时、信息和时间事件之后求值，可结束当前 Iterating 范围。
- 轮次正常结束后，再检查是否允许下一轮。
- body 非正常结束，Iterating 相应结束；不隐含重试。
- Iterating 退出后，外层 Sequence 可以继续；不会必然结束整个 Module。

`started_count()` 为已启动的 round 数，第一轮开始前是 0。上限判据放在 `before_iteration`，所以启动最后一轮以后不会因达到上限而中断这一轮。

作用域为 `iteration` 的信息每轮重新建立，没有作者明确初值时为 missing。作用域为 `run` 的信息会保留至下一轮。

## 7. Monitoring 优先级与退出

每次事件先验证并整体更新信息，再从上层到下层求值适用的 Monitoring，之后才进行普通结构推进。自动结构变化之间也重新允许上层 Monitoring 求值。

上层退出时：

1. 禁止其原 body 内新的普通 Node START / COMPLETE 推进。
2. 取消尚未开始的执行实例和所有尚未返回的 candidate 链。
3. 已经 START 的实际 Node 保持 active，标记 `stop_requested`。
4. 被上层取消的内部 Module 不启动自己的普通 Conditioning。
5. 仅由触发退出的边界选择处理 candidate。

处理 candidate 可以立即变为 READY；不会一概等待物理停止确认后才出现。若某个处理步骤必须等待确认，作者应明确建立依赖。

人员确认实际停止后提交 INTERRUPT；若原操作实际已经完成或失败，也可补报 COMPLETE / FAIL，记为 after-exit 报告，仅更新该实际操作状态，不恢复原控制路径。根控制执行已结束但仍有 active 的停止待确认项时，Run 状态为 `completed_pending_ack` 或 `terminated_pending_ack`。

## 8. 事件一致性与多设备输入

主机为同一 Run 串行处理提交。不同设备可以并发发出请求，但同一次求值只读取一份一致的信息状态。

- 人员身份、岗位来自主机签发的邀请会话，客户端 payload 不能伪造 actor 或 admin。
- 同一次 COMPLETE 的 outcome、information updates、records 原子提交。
- 对同一信息槽的更新必须匹配 `expected_revision`；不存在统一的 last-write-wins。
- 写命令带有 `request_id`。同一身份原样重试已成功的命令会得到原修订号和重复标记，不再产生事件。复用该编号提交不同命令会引发冲突。
- 事件、控制决策、状态快照、去重凭据在同一 SQLite 事务中保存。
- Run 持有不可被后续项目编辑修改的源文件、资源和定义快照。

更正追加新事件。当前 Record / Note 视图可以显示更正值，原事件保留。更正历史信息不会重排已提交事件或撤销已执行的路径。

更正旧信息时，如果之后已有新的有效报告，旧信息的更正只补充历史，不取代较新的当前值。

## 9. 时间与恢复

事件区分 `occurred_at`（人员报告，可为空）与 `received_at`（主机接收）。未提供实际时间时，不虚构精确发生时间。

显式 START 未提供实际时间时，计时使用标注时间并记录 `annotation` 来源。仅完成标注的 Node 没有开始时间。

主机在进程内使用单调经过时间驱动观察；持久时间使用 UTC 毫秒。重启后按持久的时间基准及当前主机时间恢复，因此受主机时钟准确性影响。

时间求值触发实际变化时记录 `timer.observed` 及派生事件。Wait 达到规定时长只产生 `wait.satisfied`，仍需人员 COMPLETE。

## 10. 撤回对控制状态的影响

更正数据会追加事件，已选中的后继保持原状。如果误选的节点结果已经改变路径，要撤回该节点的完成、失败或中断报告。

1. 主机按目标提交之前的状态恢复整次运行的控制位置、信息和时间标记。此后的并行进展也在影响范围内，原始事件仍留在时间线中。
2. 目标步骤获得新的实例 ID。改判沿用原有开始时间，重做清除开始时间和等待满足标记。属于已退出路径的实际停止报告只能改判，不能用重做恢复旧路径。
3. 如果撤回导致仍在现场执行的操作脱离原路径，系统列出待停止项。核实并确认之前，不能启动或提交新的就绪步骤。普通监测退出的处理流程遵循第 7 节，两者的等待规则不同。
4. 撤回要求预览时的修订号和非空理由。提交时运行已改变就需重新预览。撤回成功后，旧路径上的新写入请求会因版本不符而被拒绝。

重新报告结果时，引擎以当前时间和恢复后的信息重新求值。回退不会让主机时钟倒转，也不能撤销现场已经发生的操作。查看[更正与撤回操作](runtime.md#选择合适的修正方式)了解具体流程。
