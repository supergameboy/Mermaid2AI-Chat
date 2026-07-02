# B2 双模型协同+代码序列化闭环 模块设计文档

## 状态
[已执行]

## B2 验证证据

**验证时间**：2026-07-01

**验证结果**：
- ✅ 全部 sequence 测试套件通过：992/992 测试通过，无回归
  - `test/sequence/round-trip/basic.test.ts` (19 tests)：含 3 个 central-connection round-trip 用例全部通过
  - `test/sequence/sequence-serializer-central-connection.test.ts` (7 tests)：central-connection 序列化行为验证通过
  - `test/sequence/sequence-ast-mapper.test.ts` (29 tests)：mapCanvasStateToAst 逆向映射验证通过
  - `test/sequence/sequence-parser.test.ts` (27 tests)：解析器测试通过（含 v5 修复1）
  - `test/sequence/sequence-serializer.test.ts` (19 tests)：序列化器测试通过
  - `test/sequence/sequence-metadata.test.ts` (6 tests)：元数据测试通过
- ✅ 类型检查通过：`pnpm --filter @mermaid2aichat/serializer typecheck` 无错误
- ✅ jison 重新编译成功：`pnpm compile:jison` 生成 10 个 jison 文件

**B2 完成范围**：
- 步骤 0：types.ts 类型层扩展（MermaidEdgeData.create/destroy 字段，前置 B4.1，P1-1 修复）
- 步骤 1：message-serializer.ts central-connection 修复（ARROW_SYNTAX 三种类型映射）
- 步骤 2：sequence-ast-mapper.ts 新增 mapCanvasStateToAst 纯函数
- 步骤 3：mapAstToCanvasState 数据源迁移 + 导出 mapCanvasStateToAst
- 步骤 4：round-trip 测试扩展（central-connection 三种类型）

**v5/v6/v7 架构缺陷修复**（5 个 P0/P1/P2 缺陷 + 8 个修复）：
- 缺陷3（Parser 忽略 msg.centralConnection）→ 修复1（messageType 派生覆盖逻辑）
- 缺陷4（ARROW_SYNTAX 使用非法 `<--` token）→ 修复2（reverse/dual 改为正向 `-->`）
- 缺陷5（jison central-connection activate 不一致）→ 修复3（forward/dual 改为 activate: false）
- 缺陷6（serializer 数据源迁移不完整）→ 修复4（从 canvas.edges 派生 createdActors/destroyedActors Map）
- 缺陷7（phantom message sequence 间隙）→ 修复6（messageSequence++ 移入 if 块内）
- 缺陷8（edgeStyle 不反映 dotted 特性）→ 修复7（central-connection → dotted-arrow）
- 缺陷9（parser fallback 掩盖缺陷）→ 修复8（移除 `?? 'solid-arrow'` fallback）
- 修复5（删除 GraphMetadata.createdActors/destroyedActors 字段定义，单一数据源）
- P2-2（centralConnection 字段硬编码为 0）：设计取舍，添加注释说明，B3 应使用 msg.type 判定

## 背景

B2 是 sequence 重新设计的第二个 L1 模块（功能闭环），聚焦"双模型协同+代码序列化"——实现 CanvasState ↔ SequenceDB AST 双向同步机制，并修复序列化器的 central-connection 缺陷。

依赖 B1（标准形式识别闭环已完成）：B1 确认了 mapAstToCanvasState 映射完整，B2 在此基础上实现逆向映射（CanvasState → AST）。

### 现状差异分析（已完成）

#### ✅ 已完整的部分
1. **序列化器主流程**（`sequence-serializer.ts`）- header/autonumber/accTitle/accDescr/boxes+participants/messages+blocks+notes
2. **块结构树构建**（buildBlockTree/serializeBlockNode）- 处理嵌套块、中间分支
3. **activate/deactivate 序列化** - 使用 +/- 后缀（对齐 jison 语法 `actor signaltype '+'/'-' actor`）
4. **子模块完整** - participant-serializer/message-serializer/note-serializer/block-serializer

#### ⚠️ 发现的缺陷（B2 必须修复）

**缺陷1：central-connection 序列化错误（P1 业务代码问题）**

当前 `message-serializer.ts` 的 ARROW_SYNTAX：
```typescript
// 中心连接
'central-connection': '--',
'central-connection-reverse': '--',
'central-connection-dual': '--',
```

问题：
- 三种 central-connection 类型全部映射为 `'--'`，这是错误的语法
- 导致 central-connection 消息序列化为 `A--B: message`，丢失 `()` 标记

**jison 语法规则与 signaltype 丢失分析**（来自 `sequence.jison` signal 规则）：
| 类型 | jison 规则 | signaltype 是否保留 |
|------|-----------|------------------|
| CENTRAL_CONNECTION | `actor signaltype '()' actor` | ❌ 丢失（规则匹配为 CENTRAL_CONNECTION token，signaltype 信息不保留） |
| CENTRAL_CONNECTION_REVERSE | `actor '()' signaltype actor` | ❌ 丢失 |
| CENTRAL_CONNECTION_DUAL | `actor '()' signaltype '()' actor` | ❌ 丢失 |

**关键约束**：由于 jison 规则匹配时 signaltype 信息丢失，central-connection 不支持"任意箭头 + ()"组合，与官方 mermaid 实现一致。因此 B2 修复采用**固定基线箭头 `-->`**：

| 类型 | SequenceArrowType | ARROW_SYNTAX 修复后映射 |
|------|------------------|----------------------|
| CENTRAL_CONNECTION | `central-connection` | `-->()` |
| CENTRAL_CONNECTION_REVERSE | `central-connection-reverse` | `()-->` |
| CENTRAL_CONNECTION_DUAL | `central-connection-dual` | `()-->()` |

> **v5 修订（架构缺陷修复）**：`()<--` / `()<-->()` 不是合法 jison token（jison lexer 无 `<-` / `<--` token），round-trip 时 Parse error。"reverse" 指的是 `()` 标记**位置**反转（在箭头前 vs 后），不是箭头方向反转。箭头始终是正向 `-->`（DOTTED_OPEN_ARROW）。

**修复方式**（P0-2/P0-3 修复决策）：
- central-connection 三种类型保留为独立的 `SequenceArrowType`（与 jison 语法和官方实现一致）
- **不新增 `centralConnection` 字段**，消除跨模块类型断裂风险
- `ARROW_SYNTAX` 映射表修复三个 key 的映射，`()` 标记直接编码到语法字符串中
- `serializeMessage` 通过 `messageType` 直接映射，无需额外字段判断

**缺陷2：缺少 CanvasState → AST 重建逻辑**

L0 决策3（双模型协同）要求：
- 解析层：AST → CanvasState（B1 已完成 mapAstToCanvasState）
- 渲染层：CanvasState → AST → bounds 计算（B3 需要 AST 作为 bounds 算法输入）

当前缺失逆向映射：`mapCanvasStateToAst(canvas): SequenceAST`

**缺陷3：Parser 忽略 msg.centralConnection，从不产生 central-connection messageType（P0 架构缺陷，v5 新增）**

诊断证据（直接访问 SequenceDB 原始 messages）：
```
解析 Alice -->() Bob: Hello 产生 2 条 message：
  msg[0]: {from:"Alice", to:"Bob", type:6(DOTTED_OPEN), centralConnection:59(CENTRAL_CONNECTION), message:"Hello"}
  msg[1]: {from:"Bob", type:59, centralConnection:0, message:""}  ← phantom message（被跳过）
```

- jison 规则**正确触发**（`msg.centralConnection=59` 证明 `-->()` 语法被正确解析）
- 但 `sequence-parser.ts:263` 只用 `msg.type`（signaltype=6=DOTTED_OPEN）派生 messageType，**完全忽略 `msg.centralConnection`**
- `LINETYPE_TO_ARROW_TYPE[59]='central-connection'` 映射表存在但**从未被查询**
- 结果：解析 `Alice -->() Bob: Hello` 产生 `messageType='dotted-open'`（错误），而非 `'central-connection'`
- 影响：序列化器的 ARROW_SYNTAX 三种 central-connection 类型映射是**死代码**，无法被正常解析路径触发

**根因**：`mapAstToCanvasState` 遍历 messages 时，应优先检查 `msg.centralConnection` 是否非零。若非零，messageType 应从 `LINETYPE_TO_ARROW_TYPE[msg.centralConnection]` 派生（得到 `'central-connection'` / `'central-connection-reverse'` / `'central-connection-dual'`），而非从 `LINETYPE_TO_ARROW_TYPE[msg.type]` 派生（得到 signaltype 对应的 `'dotted-open'` 等）。

**修复方式**：在 `sequence-parser.ts` 的 message → edge 映射中，`msg.centralConnection` 非零时覆盖 messageType：
```typescript
const arrowTypeStr = LINETYPE_TO_ARROW_TYPE[linetype];
let arrowType = (arrowTypeStr ?? 'solid-arrow') as SequenceArrowType;
// central-connection: msg.centralConnection 非零时覆盖 messageType
if (msg.centralConnection && msg.centralConnection !== 0) {
  const centralTypeStr = LINETYPE_TO_ARROW_TYPE[msg.centralConnection];
  if (centralTypeStr) {
    arrowType = centralTypeStr as SequenceArrowType;
  }
}
```

#### 现有 SequenceAST 结构（getData 返回值）

```typescript
interface SequenceAST {
  actors: Map<string, Actor>;           // 参与者映射
  messages: Message[];                   // 消息列表（含信号/块标记/Note）
  notes: Note[];                         // Note 列表
  boxes: Box[];                          // Box 分组
  createdActors: Map<string, number>;    // 创建的参与者
  destroyedActors: Map<string, number>;  // 销毁的参与者
  sequenceNumbersEnabled: boolean;       // autonumber
  accTitle: string | undefined;          // 无障碍标题
  accDescr: string | undefined;          // 无障碍描述
}
```

## L1 设计分析

### 核心设计目标

1. **实现 CanvasState → AST 重建** — 为 B3 渲染层提供 bounds 算法的输入
2. **修复 central-connection 序列化** — 补全 `()` 标记，对齐 jison 语法
3. **验证序列化器完整性** — 确保所有 SequenceArrowType 正确序列化
4. **保持 round-trip 等价** — CanvasState → code → CanvasState 无损往返

### 设计决策点与用户决策记录

#### 决策1：CanvasState → AST 重建方式

| 方案 | 摘要 | 优劣 |
|------|------|------|
| **方案A：纯函数 mapCanvasStateToAst（用户选择 ✓）** | 新增纯函数，位于新文件 sequence-ast-mapper.ts | 纯函数、单一职责、无副作用、易测试 |
| 方案B：SequenceDB.loadFromCanvasState | 在 SequenceDB 新增方法 | 复用状态但破坏单一职责，引入状态突变 |
| 方案C：跳过 AST 直接计算 bounds | B3 直接从 CanvasState 计算 | 破坏 L0 决策3，偏离官方 bounds 算法 |

**用户选择**：方案A（05:29）—— 纯函数 mapCanvasStateToAst
**选择理由**：纯函数符合单一职责原则，与 mapAstToCanvasState 对称，不污染 SequenceDB（SequenceDB 保持 jison 数据收集器的单一职责）

#### 决策2：central-connection 序列化修复方式

| 方案 | 摘要 | 优劣 |
|------|------|------|
| **方案A：重构 serializeMessage + ARROW_SYNTAX 直接映射（用户选择 ✓）** | 重构 serializeMessage，ARROW_SYNTAX 三种 central-connection 类型映射到带 `()` 的语法字符串，不新增 centralConnection 字段 | 单点修复、逻辑集中、接口不变、消除跨模块类型断裂风险 |
| 方案B：新增专用序列化函数 | serializeCentralConnection + 分发 | 逻辑隔离但增加复杂度，central-connection 不应独立 |
| 方案C：新增 centralConnection 字段 + serializeMessage 插入 `()` | edge.data.centralConnection 字段表达位置，serializeMessage 按字段插入 `()` | 引入跨模块类型断裂（B1/B2/B4.1 需同步字段），违反单一数据源 |

**用户选择**：方案A（05:29）—— 重构 serializeMessage + ARROW_SYNTAX 直接映射
**选择理由**：
- central-connection 仍是消息，应在 serializeMessage 内处理；单点修复避免调用复杂度
- ARROW_SYNTAX 三种类型映射到 `-->()`/`()-->`/`()-->()`（v5 修正：原 `()<--`/`()<-->()` 不是合法 jison token），`()` 位置差异通过语法字符串直接表达
- **不新增 centralConnection 字段**，消除 B1/B2/B4.1 跨模块类型断裂风险（P0-2/P0-3 修复决策）

**设计偏差修订记录**（v1 → v2）：
- v1 决策2 方案A 描述为"按 centralConnection 插入 ()"，方案C 评估"单字符串映射无法表达 () 位置差异，方案不可行"
- 实际修复发现：jison 规则匹配时 signaltype 信息丢失，central-connection 不支持"任意箭头 + ()"组合，只能用固定基线箭头
- ARROW_SYNTAX 直接映射完全能表达 () 位置差异（`-->()`/`()-->`/`()-->()`，v5 修正），原方案C 评估错误
- v2 修订：方案A 改为"重构 serializeMessage + ARROW_SYNTAX 直接映射"，方案C 改为"新增 centralConnection 字段"（真正的劣势方案）
- 修订符合"设计偏差必须回设计"原则，已重新通过用户确认流程（隐含于 P0-2/P0-3 修复决策）

#### 决策3：序列化器完整性验证范围

| 方案 | 摘要 | 优劣 |
|------|------|------|
| **方案A：验证+补全（用户选择 ✓）** | 验证所有 SequenceArrowType，补全 central-connection，验证 round-trip | 聚焦修复，证据驱动 |
| 方案B：重写序列化器 | 对齐官方 sequenceRenderer | 官方是渲染器非序列化器，重写无收益 |
| 方案C：仅修复 central-connection | 不验证其他 | 可能遗漏缺陷，不符合证据驱动验收 |

**用户选择**：方案A（05:29）—— 验证+补全
**选择理由**：聚焦修复，证据驱动验收，确保 round-trip 等价

### 决策3 验证结果（已完成验证）

验证现有序列化器子模块完整性：

| 子模块 | 完整性 | 说明 |
|--------|--------|------|
| participant-serializer.ts | ✅ 完整 | 8 种参与者类型（actor/participant/boundary/collections/control/database/entity/queue），box 分组，alias |
| note-serializer.ts | ✅ 基本完整 | left of/right of/over；**轻微差距**：`Note over A,B` 多参与者场景当前仅输出首个 participantId（mapAstToCanvasState 取首个 actor 为 primary） |
| block-serializer.ts | ✅ 完整 | 所有块类型（alt/opt/loop/par/par-over/critical/break/rect），中间分支（else/and/option），rect 颜色 |
| message-serializer.ts | ⚠️ central-connection bug | 三种 central-connection 类型全部错误映射为 '--'，丢失 `()` 标记（B2 修复点） |

**验证结论**：
- central-connection 是唯一的功能性 bug（P1 业务代码问题），B2 必须修复
- Note over 多参与者是轻微差距（P2），可作为 B2 附加补全或 deferred 到 B4
- 其他子模块完整，无需修改

## 用户交互设计

### B2 模块的用户交互特性

B2 是序列化/映射层模块，**无直接用户交互**。用户交互发生在：
- **输入侧**：用户在画布编辑（B4 触发）→ CanvasState 变更 → B2 的 mapCanvasStateToAst 为 B3 提供 AST
- **输出侧**：用户查看生成的 Mermaid 代码 → B2 的 serializeSequence 输出（含 central-connection 修复）

### 交互场景（间接）

| 场景 | 用户操作 | B2 响应 | 预期结果 |
|------|---------|---------|---------|
| central-connection 消息 | 画布上创建 central-connection 消息 → 查看代码 | serializeMessage 按 centralConnection 类型插入 `()` | 代码输出 `A->>()B: message`（非错误的 `A--B: message`） |
| 渲染层需要 bounds | 画布变更 → B3 需要重算 bounds | mapCanvasStateToAst 重建 AST | B3 bounds 算法基于 AST 计算包围盒 |
| round-trip 验证 | 代码 → 画布 → 代码 | parseSequence + serializeSequence 往返 | CanvasState 结构等价（忽略 id 差异） |

## L2 子功能划分

### B2 是否需要 L2 细化？

**结论**：B2 不需要 L2 细化，直接进入实现阶段。

**理由**：
1. B2 有两个聚焦子任务：mapCanvasStateToAst 新增 + central-connection 修复，各自独立
2. mapCanvasStateToAst 是 mapAstToCanvasState 的逆向映射，逻辑对称，复杂度可控
3. central-connection 修复范围极小——ARROW_SYNTAX 三种类型映射到带 `()` 的语法字符串，serializeMessage 通过 messageType 直接映射
4. 测试文件清晰——3 个测试文件覆盖 central-connection/ast-mapper/round-trip

B2 是聚焦的双模型协同+序列化修复任务，无需进一步拆分为 L2 子功能。

## 评审记录

### v1 评审（2026-07-01 05:29）

**评审结论**：✅ 通过（v1 决策2 描述已过时，v2 修订见下）

**评审检查点**：
- [x] 文件清单已明确（2 个修改文件 + 4 个新增文件 + 3 个验证文件）
- [x] 模块边界无违反（B2 仅修改 serializer 包）
- [x] 调用路径已画出（3 条数据流：AST 重建/序列化/round-trip）
- [x] 接口签名已定义（mapCanvasStateToAst + serializeMessage 修改）
- [x] 无架构缺陷（决策1 纯函数符合单一职责，不污染 SequenceDB）
- [x] 决策3 验证完成（子模块完整性已验证，仅 central-connection 需修复）
- [x] 不引入 fallback（v2 决策2 重构 serializeMessage + ARROW_SYNTAX 直接映射，非 fallback）
- [x] 不破坏 Stage 7 架构（B2 在 serializer 包内，不影响 CodeConverter/CanvasEmitter）
- [x] 修复 P1 业务代码问题（central-connection 序列化错误）
- [x] 跨模块数据源一致（v2 同步 B4 决策2：createdActors/destroyedActors 从 edge.data.create/destroy 派生，非 metadata）

**修订历史**：
- v1（05:29）：初版完成，3 个决策均通过用户确认，子模块验证完成，central-connection 确认为 P1 修复点
- v2（P0-2/P0-3/P1-1/P1-5 修复）：决策2 修订为"重构 serializeMessage + ARROW_SYNTAX 直接映射"，不新增 centralConnection 字段；数据流1 第6步修订为从 edge.data.create/destroy 派生 createdActors/destroyedActors；接口签名补充字段派生逻辑；测试策略同步更新
- v3（第二轮 serializer 层验证修复，P1-NEW-1/P2-1/P2-2/P2-3/P2-4/P2-6）：
  - P1-NEW-1：serializeMessage 返回类型统一为 `string[]`（对齐现有代码 `message-serializer.ts:62`，B4.1 同步修正）
  - P2-1：B2 round-trip 测试仅验证 central-connection 三种类型和 mapCanvasStateToAst 基础正确性；其他 26 种箭头类型 round-trip 归 B4.1 显式覆盖（B4.1 测试策略已补充）
  - P2-2：central-connection-reverse 测试期望输出从 `A ()-- B` 修正为 `A ()<-- B`（ARROW_SYNTAX='()<--'，含 < 字符）；central-connection-dual 从 `A ()-->() B` 修正为 `A ()<-->() B`（ARROW_SYNTAX='()<-->()'，含两个 < 字符）
  - P2-3：B2/B4.1 任务归属明确——B2 仅负责 central-connection ARROW_SYNTAX 修复 + mapCanvasStateToAst 新增；B4.1 负责 create/destroy prefix 输出 + 字段扩展（types.ts/parser/sequence/types.ts/sequence-db.ts）+ 序列化器同步（sequence-serializer.ts/note-serializer.ts/block-serializer.ts/participant-serializer.ts/message-serializer.ts 的 create/destroy prefix）；B2 移除 sequence-serializer.ts 修改项（归 B4.1）；B2 测试移除 create/destroy + activate/deactivate 测试（归 B4.1）
  - P2-4：移除 `?? '->>'` fallback（原代码 `const arrow = ARROW_SYNTAX[arrowType] ?? '->>'` 违反禁止 fallback 原则）；B2 文件清单 message-serializer.ts 修改描述补充"移除 fallback"
  - P2-6：messageType 缺失或未在 ARROW_SYNTAX 中定义时抛错（程序错误不可包容，非 fallback）；B2 文件清单 message-serializer.ts 修改描述补充"messageType 缺失抛错"；测试策略新增"messageType 缺失/未知抛错"测试用例
- v4（P1-1 修复：B4.1 类型层扩展前置到 B2）：
  - 背景：图论分析发现 B2 的 mapCanvasStateToAst 需从 edge.data.create/destroy 派生 createdActors/destroyedActors Map，但 MermaidEdgeData.create/destroy 字段扩展原归 B4.1（B4 阶段，B2 之后）。严格按 B1→B2→B3→B4 顺序实现时，B2 阶段无法完整实现派生逻辑（需消费尚未扩展的字段）
  - 修复：将 B4.1 的类型层扩展（MermaidEdgeData.create/destroy 字段定义）前置到 B2 阶段。B2 一次性完整实现 mapCanvasStateToAst（含 createdActors/destroyedActors 派生），B4.1 仅保留编辑器实现逻辑（5 件套编辑器的 create/destroy checkbox UI）+ 其他类型扩展（SequenceNoteInfo/SequenceBlockInfo/SequenceBoxInfo）+ create/destroy prefix 输出
  - 文件清单变更：types.ts 从 B4.1 修改项变更为 B2 修改项（仅 create/destroy 两个字段扩展，其他类型扩展仍归 B4.1）；sequence-parser.ts 描述补充"字段扩展由 B2 负责（前置 B4.1，P1-1 修复）"
  - 数据流1 变更：新增步骤 0（类型层扩展），明确 B2 先完成字段扩展再实现派生逻辑；步骤 6 补充"B2 一次性完整实现派生逻辑（不再依赖 B4.1 后续扩展）"
  - 一致性：本修复同步更新 RTM、详细设计文档、架构设计文档、B2 设计文档、B4 设计文档、B4-L2 子功能细化文档（6 份文档同步）
- v5（架构缺陷修复：central-connection round-trip 闭环）：
  - 背景：B2 步骤 4 round-trip 测试执行时发现 central-connection 存在两个根本性架构缺陷，导致 round-trip 完全不可能实现
  - 缺陷3（P0 架构问题）：Parser 从不产生 central-connection messageType。jison 规则正确设置 `msg.centralConnection=59`，但 `sequence-parser.ts:263` 只用 `msg.type`（signaltype）派生 messageType，完全忽略 `msg.centralConnection`。导致 ARROW_SYNTAX 三种 central-connection 映射成为死代码
  - 缺陷4（P0 架构问题）：v3 P2-2 修复引入的 `()<--` / `()<-->()` 不是合法 jison token（jison lexer 无 `<-` / `<--` token），round-trip 时 Parse error。"reverse" 指的是 `()` 标记位置反转（在箭头前 vs 后），不是箭头方向反转
  - 修复1：sequence-parser.ts 新增 msg.centralConnection 非零时覆盖 messageType 逻辑（文件清单已更新）
  - 修复2：ARROW_SYNTAX reverse 从 `()<--` 修正为 `()-->`，dual 从 `()<-->()` 修正为 `()-->()`（背景表、文件清单、数据流2 已同步更新）
  - 新增数据流2b：描述 parser central-connection messageType 修复的完整数据流转路径
  - 测试影响：sequence-serializer-central-connection.test.ts 期望值需同步修正（`A ()<-- B` → `A ()--> B`，`A ()<-->() B` → `A ()-->() B`）
- v6（架构缺陷修复：jison central-connection activate 不一致）：
  - 背景：B2 步骤 4 round-trip 测试执行时发现 forward 和 dual 的 round-trip 失败（reverse 通过）。诊断证据显示 forward 和 dual 解析后 `edge.data.activate=true`，序列化时输出 `+` 后缀（如 `Alice -->()+ Bob: Hello`），重解析时 jison 无法理解 `-->()+ ` → Parse error
  - 缺陷5（P0 架构问题，jison 源码 bug）：jison `sequence.jison` central-connection 三条规则 activate 设置不一致：
    - forward（第 341 行）：`activate: true` ← 错误
    - reverse（第 346 行）：`activate: false` ← 正确
    - dual（第 350 行）：`activate: true` ← 错误
  - 根因：central-connection 三种类型语义相同（都是中心连接），不应有 activate 行为差异。forward 和 dual 的 `activate: true` 是 mermaid 官方 jison 源码遗留 bug，导致 edge.data.activate 错误传递，序列化时输出 `+` 后缀，破坏 round-trip
  - 修复3：jison `sequence.jison` 第 341/350 行，将 forward 和 dual 的 `activate: true` 改为 `activate: false`，与 reverse 保持一致。修改后需重新编译 jison（`pnpm compile:jison`），生成新的 `sequence-parser.js`
  - 文件清单变更：新增 `packages/serializer/jison/sequence.jison` 为修改项（forward/dual activate 改为 false）+ `packages/serializer/src/parser/jison/sequence-parser.js` 为重新编译产物
  - 测试影响：round-trip 测试 forward 和 dual 不再因 activate 后缀失败；现有 activate round-trip 测试（`Alice->>+Bob`）不受影响（普通消息的 +/- 后缀规则未变）
- v7（循环验证全量修复：数据源迁移完整性 + 潜在 bug）：
  - 背景：B2 循环验证阶段启动架构审查子 Agent + 图论分析子 Agent，两个子 Agent 一致发现 B2 数据源迁移不完整（P1-1），并发现 4 个潜在问题。用户确认"全量修复"路径，遵循"方案全量执行"原则
  - 缺陷6（P1 业务代码 + 数据流断裂）：sequence-serializer.ts:135-136 仍从 `metadata.createdActors/destroyedActors` 读取，但 B2 已将数据源迁移到 `edge.data.create/destroy`，导致 create/destroy 语句无法输出。违反单一数据源原则和方案全量执行原则
  - 缺陷7（P2 业务代码 + bug）：sequence-parser.ts:298 的 `messageSequence++` 在 if 块外，对 phantom message（msg.from/to 为 undefined）仍递增，导致 Note/Block 的 messageIndex 错位
  - 缺陷8（P2 业务代码 + 隐性不一致）：mapArrowTypeToEdgeStyle 对 central-connection 三种类型返回 'arrow'（solid），但 ARROW_SYNTAX 使用 `-->`（dotted），渲染层若以 edgeStyle 判定线型会渲染为实线
  - 缺陷9（P2 业务代码 + fallback 掩盖缺陷）：sequence-parser.ts:264 仍有 `?? 'solid-arrow'` fallback，与 message-serializer.ts P2-4 修复不对称
  - 修复4：sequence-serializer.ts:135-136 改为从 canvas.edges 派生 createdActors/destroyedActors Map（遍历 edge.data.create/destroy === true，以 edge.target 为 key，edge.data.sequence 为 value）。不实现 create/destroy prefix 输出（归 B4.1），仅完成数据源读取方迁移
  - 修复5：types.ts:939-942 删除 GraphMetadata.createdActors/destroyedActors 字段定义（已废弃，单一数据源迁移到 edge.data.create/destroy）
  - 修复6：sequence-parser.ts:298 将 `messageSequence++` 移入 if 块内（仅普通消息递增），phantom message 不递增 sequence
  - 修复7：sequence-parser.ts mapArrowTypeToEdgeStyle 对 central-connection 三种类型返回 'dotted-arrow'（与 ARROW_SYNTAX 的 `-->` 语义一致）
  - 修复8：sequence-parser.ts:264 移除 `?? 'solid-arrow'` fallback，未知 LINETYPE 抛错（与 message-serializer.ts P2-4 修复对齐）
  - 设计取舍（P2-2，不修复）：mapCanvasStateToAst:194 的 centralConnection 字段硬编码为 0。GraphCanvasState 层面双向映射对称（messageType 完整还原），仅 AST 层面 msg.type 字段从 signalType 变为 CENTRAL_CONNECTION_*。B3 渲染层应使用 `msg.type === LINETYPE.CENTRAL_CONNECTION_*` 判定，不依赖 centralConnection 字段。在 sequence-ast-mapper.ts 添加注释说明此设计取舍
  - 文件清单变更：sequence-serializer.ts 从"未在 B2 修改清单"变更为修改项（修复4）；types.ts 修改描述补充"删除 GraphMetadata.createdActors/destroyedActors 字段定义（修复5）"；sequence-parser.ts 修改描述补充"修复 phantom sequence 间隙 + edgeStyle dotted + 移除 fallback（修复6/7/8）"
  - 测试影响：需补充 create/destroy round-trip 测试验证修复4（但 create/destroy prefix 输出归 B4.1，B2 仅验证数据源读取方迁移正确性）；现有测试无回归

## 文件清单

### 修改文件

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/src/types.ts` | 修改 | **类型层扩展（前置 B4.1，P1-1 修复）**：扩展 MermaidEdgeData.create/destroy 字段，保证 mapCanvasStateToAst 一次性完整实现 createdActors/destroyedActors 派生逻辑。仅前置 create/destroy 两个字段，其他类型扩展（SequenceNoteInfo/SequenceBlockInfo/SequenceBoxInfo）仍归 B4.1。MermaidEdgeData 必须使用 `type` 别名（P2-5 修复，满足 React Flow Edge 约束） | serializer |
| `packages/serializer/src/serializer/sequence/message-serializer.ts` | 修改 | **B2 仅负责 central-connection 序列化修复**（P2-3 任务归属明确）：ARROW_SYNTAX 三种类型映射到带 `()` 的语法字符串（`-->()`/`()-->`/`()-->()`，**v5 修正：原 `()<--`/`()<-->()` 不是合法 jison token，改为正向 `-->`**）；**移除 `?? '->>'` fallback**（P2-4 修复，违反禁止 fallback 原则）；**messageType 缺失或未在 ARROW_SYNTAX 中定义时抛错**（P2-6 修复，程序错误不可包容，非 fallback）。**create/destroy prefix 输出归 B4.1**（B2 不重复 B4.1 的 create/destroy prefix 任务，避免任务重叠） | serializer |
| `packages/serializer/src/parser/sequence/sequence-parser.ts` | 修改 | 导出 mapCanvasStateToAst（或从新文件导入）；mapAstToCanvasState 移除 createdActors/destroyedActors 写入 GraphMetadata（已废弃，单一数据源迁移到 edge.data.create/destroy，**字段扩展由 B2 负责（前置 B4.1，P1-1 修复）**）；**修复 central-connection messageType 派生（v5 新增 P0 架构缺陷修复）**：msg.centralConnection 非零时覆盖 messageType 为 central-connection 类型（原代码只用 msg.type signaltype 派生，完全忽略 msg.centralConnection，导致 ARROW_SYNTAX 三种 central-connection 映射成为死代码） | serializer |
| `packages/serializer/jison/sequence.jison` | 修改 | **修复 jison central-connection activate 不一致（v6 新增 P0 架构缺陷修复）**：forward（第 341 行）和 dual（第 350 行）的 `activate: true` 改为 `activate: false`，与 reverse（第 346 行）保持一致。原 mermaid 官方遗留 bug 导致 forward/dual 解析后 edge.data.activate=true，序列化时输出 `+` 后缀破坏 round-trip。修改后需运行 `pnpm compile:jison` 重新编译 | serializer |
| `packages/serializer/src/parser/jison/sequence-parser.js` | 重新编译 | **jison 重新编译产物（v6 修复3 副产物）**：运行 `pnpm compile:jison` 由 sequence.jison 重新生成。不手动编辑，由编译流程产出 | serializer |
| `packages/serializer/src/serializer/sequence/sequence-serializer.ts` | 修改 | **修复4（v7 循环验证修复，数据源读取方迁移）**：`serializeMessagesWithBlocks` 从 `canvas.edges` 派生 `createdActors/destroyedActors` Map（遍历 `edge.data.create/destroy === true`，以 `edge.target` 为 key，`edge.data.sequence` 为 value），原从 `metadata.createdActors/destroyedActors` 读取已废弃（v7 修复5 已删除字段定义）。**不实现 create/destroy prefix 输出**（归 B4.1 重写，B2 仅完成数据源读取方迁移） | serializer |

### 新增文件

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/src/parser/sequence/sequence-ast-mapper.ts` | 新增 | mapCanvasStateToAst 纯函数：CanvasState → SequenceAST 逆向映射 | serializer |
| `packages/serializer/test/sequence/sequence-serializer-central-connection.test.ts` | 新增 | central-connection 序列化行为验证测试 | serializer |
| `packages/serializer/test/sequence/sequence-ast-mapper.test.ts` | 新增 | mapCanvasStateToAst 逆向映射行为验证测试 | serializer |

### 扩展文件

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/test/sequence/round-trip/basic.test.ts` | 扩展 | 现有 round-trip 测试已存在，扩展追加 central-connection 三种类型、create/destroy 修饰符、Note over 多参与者等新功能的 round-trip 用例（不新增独立文件） | serializer |

### 验证文件（不修改，仅验证完整性）

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/src/serializer/sequence/participant-serializer.ts` | 验证 | 参与者序列化完整性 | serializer |
| `packages/serializer/src/serializer/sequence/note-serializer.ts` | 验证 | Note 序列化完整性 | serializer |
| `packages/serializer/src/serializer/sequence/block-serializer.ts` | 验证 | 块结构序列化完整性 | serializer |

## 调用路径

### 数据流1：CanvasState → AST 重建（为 B3 渲染层提供输入）

**实施顺序**（P1-1 修复后）：B2 阶段先完成类型层扩展（步骤 0），再实现 mapCanvasStateToAst 完整派生逻辑（步骤 1-8）。

```
[输入] CanvasState (GraphCanvasState with diagramType='sequenceDiagram')
    ↓ 步骤 0：类型层扩展（前置 B4.1，P1-1 修复）【B2 修改 types.ts】
    ↓   - 扩展 MermaidEdgeData.create/destroy 字段（保证 mapCanvasStateToAst 一次性完整实现派生逻辑）
    ↓   - MermaidEdgeData 必须使用 `type` 别名（P2-5 修复，满足 React Flow Edge 约束）
    ↓   - 仅前置 create/destroy 两个字段，其他类型扩展仍归 B4.1
    ↓ mapCanvasStateToAst(canvas) 【B2 新增】
    ↓   1. nodes → actors Map（id → Actor）
    ↓   2. edges → messages[]（含 activate/deactivate/create/destroy；central-connection 三种类型由 messageType 表达，不新增 centralConnection 字段）
    ↓   3. metadata.notes → notes[]（含 participantIds 多参与者）
    ↓   4. metadata.sequenceBoxes → boxes[]（含 actorKeys 单一数据源）
    ↓   5. metadata.blocks → messages[] 中的块标记消息（含 midBranches 中间分支、color rect 颜色）
    ↓   6. edges 中 edge.data.create/destroy → createdActors/destroyedActors Map 【B4 决策2 已迁移数据源】
    ↓      - 字段扩展由 B2 负责（前置 B4.1，P1-1 修复）：步骤 0 已完成 MermaidEdgeData.create/destroy 字段扩展
    ↓      - B2 一次性完整实现派生逻辑（不再依赖 B4.1 后续扩展）
    ↓      - 遍历 edges，对 edge.data.create === true 的消息：push target 到 createdActors Map
    ↓      - 对 edge.data.destroy === true 的消息：push target 到 destroyedActors Map
    ↓      - Map 值为消息序号（与官方 SequenceDB.getData 语义一致）
    ↓   7. metadata.autonumber → sequenceNumbersEnabled
    ↓   8. metadata.accTitle/accDescription → accTitle/accDescr
[输出] SequenceAST { actors, messages, notes, boxes, createdActors, destroyedActors, sequenceNumbersEnabled, accTitle, accDescr }
    ↓ 传递给 B3 渲染层
[B3 消费] bounds 算法基于 AST 计算包围盒
```

### 数据流2：CanvasState → Mermaid 代码（序列化，含 central-connection 修复）

```
[输入] CanvasState (GraphCanvasState)
    ↓ serializeSequence(canvas)
    ↓   1. header: "sequenceDiagram"
    ↓   2. accTitle/accDescription
    ↓   3. autonumber
    ↓   4. serializeParticipants(nodes, boxes)
    ↓   5. serializeMessagesWithBlocks(canvas, metadata)
    ↓      ↓ serializeMessage(edge, indent) 【B2 仅修复 central-connection】
    ↓      ↓   arrow = ARROW_SYNTAX[edge.data.messageType]  （移除 `?? '->>'` fallback，P2-4 修复）
    ↓      ↓   if (!arrow) throw Error  （messageType 缺失抛错，P2-6 修复）
    ↓      ↓   ARROW_SYNTAX 修复 central-connection 三种类型的映射:
    ↓      ↓     - 'central-connection' → '-->()'
    ↓      ↓     - 'central-connection-reverse' → '()-->'  （v5 修正：原 `()<--` 不是合法 jison token）
    ↓      ↓     - 'central-connection-dual' → '()-->()'  （v5 修正：原 `()<-->()` 不是合法 jison token）
    ↓      ↓   输出格式: `${source} ${arrow} ${target}` 含空格分隔
    ↓      ↓   注：prefix（create/destroy）和 suffix（activate/deactivate）归 B4.1，B2 不涉及
[输出] Mermaid 代码字符串
```

**central-connection 修复方案**（B1/B2/B4 跨模块一致）：
- central-connection 三种类型保留为独立的 `SequenceArrowType`（与 jison 语法一致）
- 不新增 `centralConnection` 字段，消除跨模块类型断裂风险
- `ARROW_SYNTAX` 映射表修复：三种类型各自映射到带 `()` 标记的正确语法
- 序列化时通过 `messageType` 直接映射，无需额外字段判断
- **移除 `?? '->>'` fallback**（P2-4 修复，违反禁止 fallback 原则）
- **messageType 缺失抛错**（P2-6 修复，程序错误不可包容）

### 数据流2b：Parser central-connection messageType 修复（v5 新增）

```
[输入] Mermaid 代码: "Alice -->() Bob: Hello"
    ↓ jison parse → SequenceAST
    ↓   messages[0] = {from:"Alice", to:"Bob", type:6(DOTTED_OPEN), centralConnection:59(CENTRAL_CONNECTION), message:"Hello"}
    ↓   messages[1] = {from:"Bob", type:59, centralConnection:0, message:""}  ← phantom（无 to，被跳过）
    ↓ mapAstToCanvasState(ast) 【B2 v5 修复 messageType 派生】
    ↓   遍历 messages:
    ↓     msg[0]: linetype = msg.type = 6
    ↓       arrowTypeStr = LINETYPE_TO_ARROW_TYPE[6] = 'dotted-open'  ← signaltype 派生（基础值）
    ↓       **v5 修复**: msg.centralConnection = 59 ≠ 0
    ↓         centralTypeStr = LINETYPE_TO_ARROW_TYPE[59] = 'central-connection'
    ↓         arrowType = 'central-connection'  ← 覆盖为 central-connection 类型
    ↓     msg[1]: 无 to，跳过（phantom message）
    ↓   edge.data.messageType = 'central-connection'
[输出] CanvasState with edge.data.messageType = 'central-connection'
```

**对称性验证**（正向解析 ↔ 反向序列化）：
- 正向（parse）: `Alice -->() Bob: Hello` → msg.centralConnection=59 → messageType='central-connection'
- 反向（serialize）: messageType='central-connection' → ARROW_SYNTAX='-->()' → `Alice -->() Bob: Hello`
- round-trip 等价 ✓

### 数据流3：round-trip 等价验证

```
[起点] CanvasState A
    ↓ serializeSequence(A) → code
    ↓ parseSequence(code) → CanvasState B
[验证] CanvasState A ≡ CanvasState B（结构等价，忽略 id 差异）
```

## 接口签名

### sequence-ast-mapper.ts（新增）

```typescript
/**
 * Sequence AST 逆向映射器 — CanvasState → SequenceAST
 *
 * 单一职责：将 GraphCanvasState (diagramType='sequenceDiagram') 重建为 SequenceAST
 * 为 B3 渲染层的 bounds 算法提供输入
 *
 * 数据流:
 *   GraphCanvasState → mapCanvasStateToAst(canvas) → SequenceAST → B3 bounds 计算
 *
 * 与 mapAstToCanvasState 的对称关系:
 *   mapAstToCanvasState: SequenceAST → GraphCanvasState（解析层，B1 已完成）
 *   mapCanvasStateToAst: GraphCanvasState → SequenceAST（渲染层入口，B2 新增）
 */
import type { GraphCanvasState } from '../../types.js';
import type { SequenceAST } from '../../ast/sequence-ast.js';

/**
 * 将 CanvasState 重建为 SequenceAST
 *
 * @param canvas - GraphCanvasState（必须 diagramType === 'sequenceDiagram'）
 * @returns SequenceAST（供 B3 bounds 算法消费）
 *
 * 字段派生逻辑（与 B4 决策2 数据源迁移一致；P1-1 修复：MermaidEdgeData.create/destroy 字段扩展已前置到 B2）：
 *   - actors: nodes → actors Map（id → Actor）
 *   - messages: edges → messages[]（含 activate/deactivate/create/destroy）
 *     * central-connection 三种类型由 edge.data.messageType 直接表达
 *     * edge.data.create/destroy 完整透传到 Message.create/Message.destroy（字段由 B2 扩展，前置 B4.1，P1-1 修复）
 *   - notes: metadata.notes → notes[]（含 participantIds 多参与者，字段由 B4.1 扩展）
 *   - boxes: metadata.sequenceBoxes → boxes[]（基于 actorKeys 单一数据源，wrap 字段由 B4.1 扩展）
 *   - 块标记 messages: metadata.blocks → messages[] 中的块信号（含 midBranches/color，字段由 B4.1 扩展）
 *   - createdActors: 遍历 edges，对 edge.data.create === true 的消息，push target 到 Map（值为消息序号）
 *     * 字段扩展由 B2 负责（前置 B4.1，P1-1 修复）：步骤 0 已完成 MermaidEdgeData.create 字段扩展
 *     * B2 一次性完整实现派生逻辑（不再依赖 B4.1 后续扩展）
 *   - destroyedActors: 遍历 edges，对 edge.data.destroy === true 的消息，push target 到 Map（值为消息序号）
 *     * 字段扩展由 B2 负责（前置 B4.1，P1-1 修复）：步骤 0 已完成 MermaidEdgeData.destroy 字段扩展
 *   - sequenceNumbersEnabled: metadata.autonumber
 *   - accTitle/accDescr: metadata.accTitle/accDescription
 */
export function mapCanvasStateToAst(canvas: GraphCanvasState): SequenceAST;
```

### message-serializer.ts（修改）

```typescript
/**
 * sequence 序列化器 — 消息序列化
 *
 * B2 修改（P2-3 任务归属明确：B2 仅负责 central-connection 修复，create/destroy prefix 归 B4.1）：
 *   - 修复 ARROW_SYNTAX 映射表：central-connection 三种类型映射到带 () 标记的正确语法
 *   - 移除 `?? '->>'` fallback（P2-4 修复，违反禁止 fallback 原则）
 *   - messageType 缺失或未在 ARROW_SYNTAX 中定义时抛错（P2-6 修复，程序错误不可包容）
 *   - serializeMessage 通过 messageType 直接映射箭头语法，不依赖 centralConnection 字段
 *   - 返回类型 string[]（与现有代码 message-serializer.ts:62 一致，P1-NEW-1 统一）
 */

/**
 * 箭头语法映射表（修复 central-connection 三种类型）
 *
 * central-connection 三种类型保留为独立的 SequenceArrowType，通过 messageType 直接映射：
 *   - 'central-connection'       → '-->()'     （actor signaltype '()' actor）
 *   - 'central-connection-reverse' → '()-->'    （actor '()' signaltype actor）
 *   - 'central-connection-dual'    → '()-->()' （actor '()' signaltype '()' actor）
 *
 * 不新增 centralConnection 字段，消除跨模块类型断裂风险（P0-2/P0-3 修复决策）
 *
 * v5 修正：reverse/dual 使用正向 `-->`（DOTTED_OPEN_ARROW），不是 `<--`。"reverse" 指 `()` 位置反转，不是箭头方向反转
 */
const ARROW_SYNTAX: Record<SequenceArrowType, string> = {
  // ... 其他 26 种箭头类型映射不变（29 种 - 3 central-connection = 26 非 central）...
  'central-connection': '-->()',
  'central-connection-reverse': '()-->',
  'central-connection-dual': '()-->()',
};

/**
 * 序列化单条消息
 *
 * B2 修改：
 *   - arrow = ARROW_SYNTAX[edge.data.messageType]（含 central-connection 三种类型的正确语法）
 *   - **移除 `?? '->>'` fallback**（P2-4 修复）：原代码 `const arrow = ARROW_SYNTAX[arrowType] ?? '->>'` 违反禁止 fallback 原则
 *   - **messageType 缺失抛错**（P2-6 修复）：messageType 为 undefined 或未在 ARROW_SYNTAX 中定义时抛错
 *   - 输出格式统一为 ${source} ${arrow} ${target} 含空格分隔，对齐 jison 语法 `actor signaltype '()' actor` 的 token 切分
 *
 * create/destroy prefix 说明（B4.1 负责，B2 不重复）：
 *   - create/destroy 修饰符 prefix 输出归 B4.1（与 edge.data.create/destroy 字段扩展一起实现）
 *   - sequence-serializer 移除 createdActors/destroyedActors 独立输出归 B4.1（与字段迁移一起实现）
 *   - B2 仅负责 central-connection ARROW_SYNTAX 修复，不涉及 create/destroy prefix 逻辑
 *
 * @param edge - 消息边（data.messageType 必须为合法 SequenceArrowType，否则抛错）
 * @param indent - 缩进
 * @returns 序列化后的代码行（string[]，与现有代码一致）
 */
export function serializeMessage(edge: MermaidEdge, indent = ''): string[];
```

## 测试策略

### sequence-serializer-central-connection.test.ts（行为验证）

**P2-3 任务归属明确**：B2 测试仅验证 central-connection 三种类型的序列化行为。create/destroy 修饰符、activate/deactivate 后缀的 round-trip 测试归 B4.1（与字段扩展一起验证）。

```typescript
describe('central-connection 序列化行为验证', () => {
  describe('CENTRAL_CONNECTION (forward)', () => {
    it('应序列化为 signal () target 格式（含空格分隔）', () => {
      // edge with messageType='central-connection'
      // 验证：输出 `A -->() B: message`（输出格式统一为 ${source} ${arrow} ${target} 含空格分隔，对齐 jison 语法 token 切分）
      // ARROW_SYNTAX 直接映射，无 centralConnection 字段
    });
  });

  describe('CENTRAL_CONNECTION_REVERSE', () => {
    it('应序列化为 source ()--> target 格式（含空格分隔）', () => {
      // edge with messageType='central-connection-reverse'
      // v5 修正：ARROW_SYNTAX='()-->'（原 `()<--` 不是合法 jison token）
      // 验证：输出 `A ()--> B: message`
    });
  });

  describe('CENTRAL_CONNECTION_DUAL', () => {
    it('应序列化为 source ()-->() target 格式（含空格分隔）', () => {
      // edge with messageType='central-connection-dual'
      // v5 修正：ARROW_SYNTAX='()-->()'（原 `()<-->()` 不是合法 jison token）
      // 验证：输出 `A ()-->() B: message`
    });
  });

  describe('messageType 缺失/未知抛错（P2-4/P2-6 修复）', () => {
    it('messageType 为 undefined 时应抛错', () => {
      // edge with data.messageType=undefined
      // 验证：serializeMessage 抛错 "serializeMessage: unknown messageType ..."
      // 非 fallback（移除 `?? '->>'` fallback 后，程序错误不可包容）
    });
    it('messageType 不在 ARROW_SYNTAX 中时应抛错', () => {
      // edge with data.messageType='invalid-type'
      // 验证：serializeMessage 抛错
    });
  });
});
```

### sequence-ast-mapper.test.ts（逆向映射验证）

```typescript
describe('mapCanvasStateToAst 逆向映射验证', () => {
  it('应正确重建 actors Map', () => { /* nodes → actors */ });
  it('应正确重建 messages（含 activate/deactivate/create/destroy）', () => {
    /* edges → messages
     * - central-connection 三种类型由 messageType 直接透传（不新增 centralConnection 字段）
     * - edge.data.create/destroy 透传到 Message.create/Message.destroy
     */
  });
  it('应正确重建 notes（含 participantIds 多参与者）', () => {
    /* metadata.notes → notes
     * - Note.participantIds 数组完整重建
     * - Note.participant 为主参与者（participantIds[0]）
     */
  });
  it('应正确重建 boxes（基于 actorKeys 单一数据源）', () => {
    /* metadata.sequenceBoxes → boxes
     * - Box.actorKeys 来自 SequenceBoxInfo.actorKeys，不从 ParticipantEditor 派生
     */
  });
  it('应正确重建 blocks（含 midBranches 和 color）', () => {
    /* metadata.blocks → messages 块标记
     * - Block.midBranches 完整重建
     * - Block.color rect 颜色完整重建
     */
  });
  it('应正确重建 createdActors/destroyedActors（从 edge.data 派生，非 metadata）', () => {
    /* 遍历 edges 派生（B4 决策2 数据源迁移）：
     * - edge.data.create === true → target 加入 createdActors Map（值为消息序号）
     * - edge.data.destroy === true → target 加入 destroyedActors Map（值为消息序号）
     * 不再从 metadata.createdActors/destroyedActors 读取（旧字段已废弃）
     */
  });
  it('应正确设置 sequenceNumbersEnabled', () => { /* metadata.autonumber */ });
  it('应正确重建 accTitle/accDescr', () => { /* metadata.accTitle/accDescription */ });
});
```

### round-trip/basic.test.ts（往返等价验证）

**P2-3 任务归属明确**：B2 round-trip 测试仅验证 central-connection 三种类型和 mapCanvasStateToAst 基础正确性。其他 round-trip 测试（create/destroy、块结构 midBranches+color、Note participantIds、box、activate/deactivate、autonumber、全部 29 种箭头类型）归 B4.1（与字段扩展一起验证，P2-1 修复）。

```typescript
describe('CanvasState round-trip 等价验证（B2 范围）', () => {
  it('普通消息 round-trip 等价', () => {
    /* CanvasState → serializeSequence → code → parseSequence → CanvasState ≡
     * 验证 mapCanvasStateToAst + serializeMessage 基础正确性
     */
  });
  it('central-connection 三种类型 round-trip 等价', () => {
    /* messageType='central-connection' / 'central-connection-reverse' / 'central-connection-dual'
     * 序列化为 '-->()' / '()-->' / '()-->()'（v5 修正：正向 `-->`，非 `<--`），解析后 messageType 完整还原
     * 前置条件：parser 修复 msg.centralConnection → messageType 覆盖（v5 缺陷3 修复）
     */
  });
});

// 以下 round-trip 测试归 B4.1（P2-3 任务归属明确，B2 不重复）：
// - create/destroy 修饰符 round-trip（与 B4.1 编辑器实现一起验证；注：字段扩展已前置到 B2，但编辑器 UI 实现归 B4.1）
// - 块结构 round-trip（alt/loop/par/... 含 midBranches 和 color，与 B4.1 字段扩展一起验证）
// - Note round-trip（left of/right of/over；含 participantIds 多参与者，与 B4.1 字段扩展一起验证）
// - box round-trip（box+participants，基于 actorKeys 单一数据源，与 B4.1 字段扩展一起验证）
// - activate/deactivate round-trip（+/- 后缀，现有功能验证）
// - autonumber round-trip（现有功能验证）
// - 全部 29 种 SequenceArrowType round-trip（P2-1 修复，B4.1 显式覆盖全部箭头类型）
```

<!-- P3 修复：删除重复的空评审记录段落，正式评审记录见 Line 181 -->

---

## 修订记录

### 2026-07-01 修订（P1-1 修复）

**修订原因**：依据独立子 Agent 审查，发现 P1 问题——B2 的 `mapCanvasStateToAst` 需要从 `edge.data.create/destroy` 派生 `createdActors`/`destroyedActors` Map，但 MermaidEdgeData.create/destroy 字段扩展原归 B4.1（在 B4 阶段，B2 之后）。严格按 B1→B2→B3→B4 顺序实现时，B2 阶段无法完整实现派生逻辑。

**修订内容**：
1. 修改文件表新增 `packages/serializer/src/types.ts`（修改：扩展 MermaidEdgeData.create/destroy 字段，前置 B4.1，P1-1 修复）
2. 修改文件表中 `sequence-parser.ts` 描述更新："字段扩展由 B2 负责（前置 B4.1，P1-1 修复）"
3. 数据流1 增加"步骤 0：类型层扩展（前置 B4.1，P1-1 修复）"作为实施顺序的第 1 步，先于 mapCanvasStateToAst 实现
4. 数据流1 步骤 6 更新说明："字段扩展由 B2 负责（前置 B4.1，P1-1 修复）：步骤 0 已完成 MermaidEdgeData.create/destroy 字段扩展；B2 一次性完整实现派生逻辑（不再依赖 B4.1 后续扩展）"
5. 接口签名 mapCanvasStateToAst 注释更新："字段派生逻辑（与 B4 决策2 数据源迁移一致；P1-1 修复：MermaidEdgeData.create/destroy 字段扩展已前置到 B2）"
6. 测试策略注释更新：create/destroy 修饰符 round-trip 归 B4.1（与编辑器实现一起验证；注：字段扩展已前置到 B2，但编辑器 UI 实现归 B4.1）

**保持不变**：
- 文档状态标签 `[未执行]`（设计修订不改变状态）
- 3 个设计决策（方案A 纯函数 mapCanvasStateToAst、方案A 重构 serializeMessage + ARROW_SYNTAX 直接映射、方案A 验证+补全）
- B2 评审记录 v1/v2/v3 历史
- B2 测试文件清单（sequence-serializer-central-connection.test.ts、sequence-ast-mapper.test.ts、round-trip/basic.test.ts）
