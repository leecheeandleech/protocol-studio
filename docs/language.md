# Protocol 0.1 语言指南

适用于 Protocol Studio 3.0.1。应用版本与文件格式分开编号。每份源文件仍写 `version: "0.1"`。

**如何试用本文示例**　每个代码块都是一份完整的单文件项目。选取其中一个，保存到空目录中的 `main.protocol`，不要把几个代码块拼接在一起。在「定义与流程」中点击「导入文件夹」，或在仓库根目录运行 `node cli.mjs check ./my-project`（将 `./my-project` 换成所建目录）。本文所有示例均可直接使用，无需补逗号或迁移。

[最小项目](#最小项目) · [文件和引用](#文件和引用) · [节点与数据](#节点与数据) · [并行与汇合](#并行与汇合) · [循环与计时](#循环与计时) · [监测与后继](#监测与后继) · [表达式参考](#表达式参考) · [校验与迁移](#校验与迁移)

## 最小项目

从一次核对开始。`definitions` 声明可复用的内容，`main` 安排从哪里进入，`use` 引用已定义的 ID。

```text
protocol {
  version: "0.1",
  title: "首次核对",
  definitions: {
    operator: { kind: "role", title: "操作员" },
    checkLabel: {
      kind: "node", type: "check", role: "operator",
      title: "核对标签", instruction: "核对标签上的编号。",
      outcomes: ["match", "mismatch"]
    },
    Verify: {
      kind: "module",
      body: { use: "checkLabel", as: "inspection" },
      conditioning: { default: "resume" }
    }
  },
  main: {
    body: { use: "Verify" },
    conditioning: { default: "resume" }
  }
}
```

选择 `match` 或 `mismatch` 并报告完成，运行都会结束。这里保存了判断结果，但没有按结果分流。[监测与后继](#监测与后继)展示如何让不同结果走不同路径。

理解这三个名字就能区分复用和执行。

| 概念 | 在示例中的含义 |
| --- | --- |
| 定义 ID | `checkLabel` 定义一个检查节点，可在多个地方引用。改 `title` 不必改引用 |
| 使用位置 | `as: "inspection"` 为这次引用命名，条件通过 `outcome("inspection")` 读取它的结果 |
| 执行实例 | 每次真正执行这个位置时创建的任务，有独立的实例编号、状态和历史。即使定义和别名相同，再进一轮也会创建新实例 |

### 层级与复用

- `main.body` 使用模块层流程。`module.body` 使用节点层流程。每个模块和主入口都要有 `conditioning`，最简单的出口是 `{ default: "resume" }`。
- 一段流程对象从 `use`、`sequence`、`branch`、`converge`、`iterate`、`scope` 中选一个。可用 `as` 命名，`accept` 只用于汇合。不要把 `monitoring` 和 `conditioning` 直接附到 `use` 或 `sequence` 上。
- `kind: "structure"` 用来复用结构。`level` 为 `"node"` 或 `"module"`，`body` 与其层级一致，只能在同层引用。结构不能递归引用，也不自带监测或后继规则。
- 需要在一个模块之后调用另一个模块时，使用模块层的顺序结构或后继规则。需要同时约束一组模块时，用 `scope` 包装它们。

## 文件和引用

| 项目 | 写法 |
| --- | --- |
| 文件 | UTF-8 编码的 `.protocol` 文件。每个文件由 `protocol` 和一个对象组成，根目录的 `main.protocol` 是入口。只有入口可声明 `main` |
| 对象与数组 | 对象成员为键、冒号和值。相邻成员、相邻数组元素之间必须有一个逗号。禁止开头逗号、连续逗号及末项后的逗号。换行和缩进只用于排版，不使用分号 |
| 值 | 对象、数组、双引号字符串、有限数值、`true`、`false`、`null`。枚举值和 ID 引用都用双引号。字符串使用 JSON 转义，如 `"第一行\n第二行"` |
| 键与注释 | 键可用标识符或双引号字符串。不能重复，也不能用 `__proto__`、`prototype`、`constructor`。字符串外可用 `//` 行注释和 `/* ... */` 块注释 |
| 定义 ID | 匹配 `[A-Za-z_][A-Za-z0-9_.-]*`，在入口及其全部导入文件中唯一。区分大小写，显示名称可用中文 |
| 别名与分支名 | 匹配 `[A-Za-z_][A-Za-z0-9_]*`。同一序列中的别名不可重复。分支句柄中的点分隔展开别名与分支名 |

### 多文件项目

打开[协作示例入口](../examples/collaborative/main.protocol)，对照[共享定义](../examples/collaborative/definitions/shared.protocol)和[节点与模块](../examples/collaborative/definitions/workflow.protocol)。可以直接用 `node cli.mjs check examples/collaborative` 校验整个项目。

- `imports` 是路径字符串数组。每个引用相对**写下这条导入的文件**解析。使用 `/`，允许在项目内通过 `..` 返回上级目录，禁止越出根目录和循环导入。
- 各文件可混合声明不同种类的定义，导入不产生独立命名空间。用稳定的定义 ID 引用，必要时用点区分名称。
- `resource` 的 `file` 相对**项目根目录**，文件必须随项目打包。也可以只提供标题和文字说明。定义可带 `meta` 保存作者的附加信息。

## 节点与数据

下例把一条登记结果分成两部分。`entry` 是将来要逐行导出的记录，`quality` 是模块要立即读取的当前信息。

```text
protocol {
  version: "0.1",
  title: "登记与复核",
  definitions: {
    clerk: { kind: "role", title: "登记员" },
    guide: { kind: "resource", title: "登记要求", description: "按原始编号登记。" },
    quality: {
      kind: "information", type: "enum", values: ["clear", "uncertain"],
      scope: "run", writers: ["clerk"]
    },
    entry: {
      kind: "record", type: "object", writers: ["clerk"],
      fields: {
        code: { type: "string" },
        count: { type: "integer", min: 0 },
        comment: { type: "string", optional: true }
      }
    },
    register: {
      kind: "node", type: "record", role: "clerk",
      instruction: "登记编号和数量，报告字迹是否清楚。",
      completion_criteria: "已登记并选择字迹状态。",
      lifecycle: "explicit", resources: ["guide"],
      records: ["entry"], writes: ["quality"], required_updates: ["quality"]
    },
    review: {
      kind: "node", type: "action", role: "clerk",
      instruction: "对照原始清单复核登记内容。"
    },
    Register: {
      kind: "module", body: { use: "register" },
      conditioning: {
        select: "info(\"quality\")",
        cases: [{ is: "uncertain", then: { use: "Review" } }],
        default: "resume"
      }
    },
    Review: {
      kind: "module", body: { use: "review" },
      conditioning: { default: "resume" }
    }
  },
  main: { body: { use: "Register" }, conditioning: { default: "resume" } }
}
```

点击「报告开始」后，填入编号和非负整数数量，备注可以留空。选择 `clear` 后报告完成，流程直接结束。选择 `uncertain` 则会先进入 `Review`。缺少登记记录或本次未明确提交 `quality` 时，系统拒绝完成。

### 节点字段

| 字段 | 规则 |
| --- | --- |
| `kind`、`type` | `kind` 为 `"node"`。`type` 可取 `action`（操作）、`check`（核查）、`record`（登记）、`decision`（判断）、`wait`（等待）、`monitor`（人工持续观察） |
| `role`、`instruction` | 必填。指定一个已定义的岗位和非空的操作说明。可用 `completion_criteria` 描述人工确认的完成依据 |
| `lifecycle` | 默认 `completion`，可直接报告完成或失败。`explicit` 要求先报告开始，适用于需要记录开始时间的操作 |
| `outcomes` | 非空字符串数组。声明后报告完成时必须选其中一项。选了名为 `fail` 的结果仍属于已完成，实际执行失败要另行报告失败并填写原因 |
| `prerequisite` | 可选的表达式，正常报告开始、完成或失败时必须求值得到 `true` |
| `resources` | 参考资源 ID 数组 |
| `writes`、`required_updates` | 前者声明可随节点结果写入的信息，后者是其子集。后者列出的值必须在本次完成提交中明确给出，即使信息已有当前值 |
| `records` | 引用记录规格。除非该规格声明 `required: false`，否则完成时当前实例必须已有有效记录，也可与完成一起提交 |
| `wait_seconds` | 非负秒数，只能用于 `lifecycle: "explicit"` 的 `wait` 节点。计时满足后仍须人工确认 |

### 参数、信息和记录

| 定义 | 有效范围和写入方式 |
| --- | --- |
| `parameter` | 必须声明 `value`。每次运行从项目快照读取固定值 |
| `information` | 可更新的当前值。`scope` 可为 `run`（默认）、`module`、`iteration` 或 `node`，分别随运行、模块实例、轮次、节点实例建立。没有 `initial` 时为 `missing` |
| `record` | 每次提交保存一条记录，允许同一规格多次登记。记录和备注可附在步骤上，也能独立提交。更正保留原事件 |

信息和记录可用非空 `writers` 数组限定普通参与者的写入岗位。节点负责岗位和数据写入岗位需要相互匹配。主持人和具有记录员权限的人可以跨岗位代填。更正他人数据、撤回步骤分别授权，详见[运行指南](runtime.md)。

### 数据类型

| `type` | 值与约束 |
| --- | --- |
| `string`、`boolean` | 字符串、布尔值。`"false"` 是字符串，`false` 才是布尔值 |
| `number`、`integer`、`duration` | 分别为有限数值、安全整数、非负秒数。数值可设置包含边界的 `min` 和 `max`。`unit` 仅标注单位 |
| `enum` | 用非空的字符串数组 `values` 列举允许的选项 |
| `object` | `fields` 可嵌套字段规格。字段默认必需，`optional: true` 或 `required: false` 表示可选 |
| `array` | 数组。当前校验器检查数组类型，不逐项推导元素类型 |
| `timestamp` | 可解析的时间戳字符串。跨设备交换时建议明确写入时区偏移 |
| `file` | 顶层文件记录填写已上传的附件 ID 或已打包的资源路径。不能用主机外部文件的绝对路径代替附件 |

## 并行与汇合

`sequence` 按顺序推进。`branch` 一次展开全部命名分支，展开后外层序列可以继续。用 `converge` 指定后面的步骤必须等哪些分支返回。

```text
protocol {
  version: "0.1",
  title: "分段汇合",
  definitions: {
    clerk: { kind: "role" },
    observer: { kind: "role" },
    enter: {
      kind: "node", type: "action", role: "clerk", instruction: "登记清单。"
    },
    watch: {
      kind: "node", type: "monitor", role: "observer",
      lifecycle: "explicit", instruction: "开始观察，交接后报告完成。"
    },
    review: {
      kind: "node", type: "check", role: "clerk", instruction: "复核清单。"
    },
    close: {
      kind: "node", type: "action", role: "clerk", instruction: "归档。"
    },
    Work: {
      kind: "module",
      body: {
        sequence: [
          {
            as: "work",
            branch: {
              list: { use: "enter" },
              observation: { use: "watch" }
            }
          },
          { converge: ["work.list"], accept: "completed" },
          { use: "review" },
          { converge: ["work.observation"] },
          { use: "close" }
        ]
      },
      conditioning: { default: "resume" }
    }
  },
  main: { body: { use: "Work" }, conditioning: { default: "resume" } }
}
```

先给 `watch` 报告开始，再完成 `enter`。此时可以复核，但复核完成后仍需等待 `watch` 完成才可归档。

- 序列中的并行展开需要 `as`。汇合使用非空的句柄数组，只能引用同一序列中此前展开的分支。可等待一条、多条或全部分支。
- 默认 `accept: "completed"` 要求指定的分支正常返回。分支都已结束但有非正常返回时，汇合进入 `blocked`。`accept: "ended"` 接受已结束的控制状态。
- 模块层的汇合还要等待分支内选中的整条后继链。逻辑结束与实际操作停止是两件事，参见[控制语义](semantics.md)。

## 循环与计时

`iterate` 需要位置名 `as`、内部的 `body` 和至少一条轮前监测。下例用 `Round` 复用节点序列，以 `limit` 限制轮数。

```text
protocol {
  version: "0.1",
  title: "两轮计时确认",
  definitions: {
    operator: { kind: "role" },
    limit: { kind: "parameter", type: "integer", min: 1, value: 2 },
    pause: {
      kind: "node", type: "wait", role: "operator",
      lifecycle: "explicit", wait_seconds: 2,
      instruction: "报告开始，等待两秒后报告完成。"
    },
    confirm: {
      kind: "node", type: "decision", role: "operator",
      instruction: "报告是否提前结束后续轮次。",
      writes: ["stopEarly"], required_updates: ["stopEarly"]
    },
    stopEarly: {
      kind: "information", type: "boolean", scope: "run", initial: false
    },
    Round: {
      kind: "structure", level: "node",
      body: { sequence: [{ use: "pause" }, { use: "confirm" }] }
    },
    Repeat: {
      kind: "module",
      body: {
        as: "rounds",
        iterate: {
          body: { use: "Round" },
          monitoring: [
            {
              at: "before_iteration", select: "info(\"stopEarly\")",
              cases: [{ is: true, then: { exit: "requested" } }],
              default: "continue"
            },
            {
              at: "before_iteration", select: "started_count() >= param(\"limit\")",
              cases: [{ is: true, then: { exit: "limit_reached" } }],
              default: "continue"
            }
          ]
        }
      },
      conditioning: { default: "resume" }
    }
  },
  main: { body: { use: "Repeat" }, conditioning: { default: "resume" } }
}
```

每轮先报告开始，满两秒后才可以报告完成。在确认步骤中将 `stopEarly` 设为 `true`，不会再开启下一轮。如果一直填 `false`，两轮都能完成，第三轮不会开始。

- `before_iteration` 在每轮开始前检查，包括第一轮。此时尚未创建新一轮的局部信息，跨轮的退出标志可放在 `run` 或外层模块。
- `on_event` 可以对轮次进行中的变化作出响应。循环上省略 `at` 默认为 `before_iteration`，模块、主入口和 `scope` 上默认为 `on_event`。
- 轮次正常结束才继续检查下一轮。监测让循环退出后，外层序列可以继续。循环本身不设 `conditioning`。

## 监测与后继

`monitoring` 决定正在执行的范围是否应提前退出。`conditioning` 在主体退出时决定接下来执行什么。两者都可以内联，或引用 `kind: "condition"` 的同模式定义。`monitor` 节点仍由人员操作。

```text
protocol {
  version: "0.1",
  title: "带退出规则的交接",
  definitions: {
    operator: { kind: "role" },
    halt: {
      kind: "information", type: "boolean", initial: false, writers: ["operator"]
    },
    stopRule: {
      kind: "condition", mode: "monitoring",
      select: "info(\"halt\")",
      cases: [{ is: true, then: { exit: "requested" } }],
      default: "continue"
    },
    verify: {
      kind: "node", type: "check", role: "operator",
      instruction: "核对材料，选择结果。", outcomes: ["ok", "uncertain"]
    },
    handover: {
      kind: "node", type: "action", role: "operator",
      instruction: "记录本次交接。"
    },
    Check: {
      kind: "module", body: { use: "verify", as: "inspection" },
      conditioning: {
        select: "outcome(\"inspection\")",
        cases: [{ is: "uncertain", then: { use: "Handover" } }],
        default: "resume"
      }
    },
    Handover: {
      kind: "module", body: { use: "handover" },
      conditioning: { default: "resume" }
    }
  },
  main: {
    body: {
      as: "session",
      scope: {
        body: { use: "Check" },
        monitoring: "stopRule",
        conditioning: {
          select: "exit_reason",
          cases: [{ is: "requested", then: { use: "Handover" } }],
          default: "resume"
        }
      }
    },
    conditioning: { default: "resume" }
  }
}
```

可以分三次运行观察区别。

1. `verify` 报告 `ok`，核对模块和外层范围均正常返回。
2. 报告 `uncertain`，`Check` 根据位置 `inspection` 的结果先调用 `Handover`，再返回原位置。
3. 在核对尚未完成时，展开「当前信息」，把 `halt` 更新为 `true`。外层 `session` 先退出，在自己的后继规则中根据 `exit_reason` 进入 `Handover`。已被取消的核对模块不再自行分流。

### 选择规则

`select` 是表达式字符串。`cases` 为按优先级排列的数组，每项包含 `is` 和 `then`，第一个匹配的目标生效。所有规则都必须有 `default`。只设置默认出口时可同时省去 `select` 和 `cases`。

| `is` 匹配模式 | 含义 |
| --- | --- |
| `"ok"`、`2`、`true`、`null` | 精确匹配，值的类型也要一致 |
| `["ok", true]` | 等长数组，逐项匹配 |
| `{ in: ["ok", "uncertain"] }` | 匹配非空数组中的任一模式 |
| `{ gte: 2, lt: 5 }` | 数值区间，可组合 `gt`、`gte`、`lt`、`lte` |
| `{ eq: { code: "A" } }` | 按值比较对象等数据 |
| `{ state: "missing" }` | 匹配可用性，也支持 `available`、`invalidated`、`conflict` |
| `{ any: true }` | 匹配任意值，包括不可用值。放在前面会遮住后面的规则 |

### 出口

- **监测**可写成一条规则或有序数组。目标是 `"continue"` 或带退出原因的对象，如 `{ exit: "requested" }`。上层优先检查，同一范围内按数组顺序检查到首个退出决定。
- **后继**不能指定 `at`。目标可以是模块层流程、`"resume"`（返回外层保存的下一位置）、`"end_branch"`（结束最近的命名分支）或 `"terminate"`（终止整次运行的普通推进）。`end_branch` 的所有可达使用位置都必须位于分支内。
- 模块选中的后继链返回之后，外层序列才会继续。若又在外层序列显式安排了同一个模块，两处引用都会执行。详见[后继返回示例](semantics.md)。

## 表达式参考

表达式写在字符串中。源文件内用 `select: "outcome(\"inspection\")"`，设计器的表达式输入框中直接写 `outcome("inspection")`。表达式支持常量、括号、数组、函数调用和下列运算，不能赋值、读写文件或调用任意脚本。

| 从高到低的优先级 | 运算符 |
| --- | --- |
| 一元运算 | `!`、`-` |
| 乘除与余数 | `*`、`/`、`%` |
| 加减 | `+`、`-` |
| 数值比较 | `<`、`<=`、`>`、`>=` |
| 严格值比较 | `==`、`!=`、`===`、`!==` |
| 逻辑与、逻辑或 | `&&` 优先于 `\|\|` |

算术和数值比较不把字符串自动转成数字。类型错误、除零等无法求值的情况可产生 `missing`。`missing` 区别于 `false`、`0` 和 `null`，可单独匹配其状态。

| 引用 | 含义 |
| --- | --- |
| `info("quality")`、`param("limit")` | 读取当前位置可见的信息或固定参数。参数必须是对应定义的字符串 ID |
| `outcome("inspection")`、`status("inspection")` | 读取使用位置的结果或状态。从当前轮次、模块、范围逐层向外找。找不到或不能唯一确定时为 `missing` |
| `elapsed()`、`elapsed("inspection")` | 当前执行上下文或指定位置经过的秒数。节点从报告开始时计时，没有开始时间时不可用 |
| `since("handover")` | 自人员设置同名时间标记起经过的秒数，未标记时不可用 |
| `started_count()`、`completed_count()`、`ended_count()` | 最近循环已开始、正常完成、控制已结束的轮数 |
| `failed_count()`、`interrupted_count()` | 失败轮数、中断或取消轮数。所有计数函数都可以用循环别名指定祖先循环，例如 `started_count("rounds")` |
| `index`、`exit_reason` | 当前轮次编号从 1 开始。后者用于读取退出原因 |
| `available(info("quality"))`、`state(info("quality"))` | 返回可用性布尔值或具体状态名 |

## 校验与迁移

- **语法错误**先按文件、行和列定位。检查前一项是否缺逗号、最后一项后是否多了逗号、字符串内部的引号是否正确转义。
- **编译错误**检查引用 ID、层级、默认出口、循环监测和汇合句柄。编译成功后仍需试跑各条路径，特别是更名后的别名、轮次范围和规则优先级。
- **旧格式**的文件夹导入和主机升级有独立的迁移步骤。普通源码编辑、保存和命令行校验采用严格语法。主机转换可编辑项目时将旧源文件备份在 `project_source_backups` 表中，既有运行的原始快照保持不变。

下一步可阅读[设计器操作](designer.md)、[运行与撤回](runtime.md)、[导出文件说明](../README.md#导出与打印)和[验证记录](verification.md)。
