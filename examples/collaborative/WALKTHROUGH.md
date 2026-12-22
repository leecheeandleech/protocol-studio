# 完整示例操作说明

本项目为通用协作采样示例，不含具体动物操作或给药要求。所有演示数值均为虚构测试数据。

## 定义与导入

- main.protocol：主结构、Main Monitoring 与全局退出后的收尾。
- definitions/shared.protocol：岗位、参数、信息、Record specifications、资源。
- definitions/workflow.protocol：Nodes 与 Modules。
- assets/setup.txt：可打包的示例资源。

在“导入文件夹”中选取本目录；也可使用启动时自动载入的同名项目。

## 运行页面

运行页按当前任务排列模块，可展开记录、备注和信息，用「实验地图」检查全局结构。误选分支后可在「步骤历史」中预览影响、填写理由并撤回改判。操作范围详见[运行与撤回说明](../../docs/runtime.md)。

## 正常路径与一次纠正

1. 操作员 START“准备装置”，完成后报告 COMPLETE。
2. 观察员可同时完成“观察员就绪”，结果 ready，并报告 signal_status = good。
3. 操作员“判断装置状态”报告 correctable。PrepareEquipment.body 退出，但 instrument 分支还没结束。
4. 纠正 Module 的“纠正装置问题”START / COMPLETE；“判断装置状态”复查报告 ready。
5. 纠正链 resume 后，原 Sequence 中“核对配置”才变为 READY。报告 pass。
6. setup 两条分支均正常返回后，采样 Module 和持续观察 Module 同时激活。

## 两轮采样与分段汇合

7. 观察员 START“持续观察并更新信号状态”。此 Node 保持 active，过程中可更新 signal_status。
8. 操作员 START“采集并登记本轮样本”，提交 sample_id = S1、value = 0.82、sample_quality = usable；然后 COMPLETE。
9. “报告目标是否达到”选择 reported，提交 target_reached = false。
10. 第二轮自动建立新的执行实例与 iteration-scoped 信息。START 样本节点，提交 S2、0.91、usable 并 COMPLETE。
11. 第二次目标报告将 target_reached 更新为 true。before_iteration Monitoring 结束循环，不再建立第三轮。
12. collection 分支完整返回后，负责人“复核记录”变为 READY。此时持续观察仍可 active，说明此 Converging 只等待 collection。
13. 提交 review_text。观察员完成职责交接后 COMPLETE 观察 Node。
14. 第二个 Converging 满足，负责人完成收尾。Run 控制状态 completed。

## 更正、Note 与附件

选择第一轮 Record 的“更正”，把 value 改成 0.83 并填写原因。原 0.82 的事件仍存在，当前 Record 视图为 0.83。更正不会重新执行采样或重选已发生的 Conditioning。

可在 Node 下保存 Note，也可提交独立 Record。上传附件后得到文件 ID，可以用于 file 类型 Record。完整导出会包含附件内容和清单。

## 次数上限路径

新建另一个 Run，每次目标检查均报告 false。最多启动 3 轮；第三轮仍可完整执行。第三轮结束后的 before_iteration Monitoring 产生 count_limit，不启动第四轮。

## 中断路径

实际观察 Node 与采样 Node 已 START 时，由负责人把 halt_requested 更新为 true。Main Monitoring 退出原 body：

- 普通子流程不再推进；子 Module 不各自启动普通 next。
- 原来 active 的实际 Node 显示停止待确认。
- Main 的 Conditioning 仅启动 Closure。
- 人员处理现场后，对每项实际已停止的 Node 报告 INTERRUPT。
- 若先完成 Closure 但仍有未确认项，状态保留 completed_pending_ack。

signal_status = lost 则只结束 Acquire 范围；本例的 Acquire Conditioning 明确 resume，使负责人进入记录复核。此行为是示例作者的规则，用户可以在可视化编辑器中改为专门的处理 Module。

unavailable 或纠正复查失败会 end_branch。后续 setup 的 completed 汇合将 blocked，负责人可通过 halt_requested 进入收尾。系统不会把非正常分支当作正常完成。

## 可重复的命令行演示

```powershell
node cli.mjs demo examples/collaborative <输出目录>
```

会完整执行一次纠正、两轮采样、数值更正、复核与收尾，输出 105 条事件、3 条结构化 Records、2 个 round，以及一份 Note。输出有明确的演示标题。
