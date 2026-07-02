# B4 完整编辑功能闭环 设计文档

## 状态
[未执行]

## 背景

B1（标准形式识别闭环）、B2（双模型协同与代码序列化闭环）、B3（画布渲染重设计闭环）已分别完成识别、序列化、渲染三层的对齐与重设计。B4 是 sequence 重设计的第四个 L1 模块，目标是**补全 5 件套编辑器、统一数据源、提供完整 UI 编辑入口**，使 sequence 画布达成"画布↔代码"双向编辑的完整闭环。

B4 依赖 B3（bounds 动态布局完成）作为前置条件——B4 中的"顺序调整""新增元素插入位置"等交互需要 B3 的 layout 计算支持。

## 现状分析

### 5 件套编辑器能力盘点

| 编辑器 | 完整度 | 核心缺口（P0/P1） |
|---|---|---|
| ParticipantEditor | 25% | **P0** 仅暴露 2/8 类型；写 `participantType` 但序列化读 `sequenceActorType`（数据流断裂）；无 alias/wrap |
| MessageEditor | 70% | **P1** central-connection 缺 AST 映射；无 create/destroy 编辑入口；activate/deactivate 可同时勾选 |
| NoteEditor | 60% | **P1** 不支持 `Note over A,B` 多参与者；messageIndex 只读 |
| BlockEditor | 30% | **P1** autonumber 错误归类；rect 颜色无专用 UI；无 else/and/option 中间分支编辑；startMessage/endMessage 只读 |
| BoxEditor | 60% | **P0** box 归属双向数据源（`box.actorKeys` vs `participant.sequenceBoxName`）；color 格式不一致；无 wrap |

### 横向架构问题

| 编号 | 等级 | 问题 | 影响 |
|---|---|---|---|
| A1 | P0 | ParticipantEditor 写 `participantType`，序列化读 `sequenceActorType` | 6 种参与者类型编辑不生效 |
| A2 | P0 | Box 归属双向数据源（`box.actorKeys` vs `participant.sequenceBoxName`） | 两端独立修改不同步，违反单一数据源 |
| A3 | P0 | central-connection 三种类型的 ARROW_SYNTAX 映射错误（全部映射为 `'--'`，丢失 `()` 标记） | central-connection 消息序列化为 `A--B`，无法还原为 `A-->()B` 等正确语法 |
| B1 | P1 | 新增入口缺失：message/note/block/box 完全无 UI 新增路径 | 只能写代码，画布编辑闭环断裂 |
| B2 | P1 | 顺序调整能力为零（消息/参与者/box/block 顺序均不可调整） | message.sequence 只读，无法重排 |
| B3 | P1 | 删除副作用未处理（box.actorKeys 不清理、message sequence 不重排、block 嵌套子块悬挂） | 删除后数据完整性破坏 |
| B4 | P1 | SequenceCanvas 旁路通用 PropertyPanel，与通用面板 sequence 分支数据源分裂（10 vs 30 种箭头） | 双套属性面板并存，违反单一数据源 |
| B5 | P1 | InlineEditor 仅覆盖 participant/message 的 label，note/block/box 不可内联编辑 | 内联编辑覆盖不全 |
| B6 | P1 | ActivationBar / Lifeline 完全不可交互 | 激活条不可选编辑 |
| C1 | P3 | noteIndex/blockIndex/boxIndex 冗余 prop 被忽略 | 非业务代码偏差 |

### 数据模型字段缺口（需扩 serializer 类型）

| 字段 | 所属类型 | 缺失原因 | 任务归属 |
|---|---|---|---|
| `SequenceNoteInfo.participantIds: string[]` | Note | `Note over A,B` 多参与者 | B4.1 |
| `SequenceBlockInfo.midBranches` | Block | else/and/option 中间分支列表 | B4.1 |
| `SequenceBlockInfo.color`（rect 专用） | Block | 当前复用 `label`，语义不清 | B4.1 |
| `MermaidEdgeData.create` / `destroy` | Edge | create/destroy 参与者与消息的绑定 | **B2（P1-1 修复：类型层扩展前置到 B2）** |
| `SequenceBoxInfo.wrap` | Box | box 自动换行 | B4.1 |

> **P1-1 修复说明**：`MermaidEdgeData.create/destroy` 字段扩展原归 B4.1，但 B2 的 `mapCanvasStateToAst` 需从 `edge.data.create/destroy` 派生 `createdActors/destroyedActors` Map。为避免 B2 阶段无法完整实现派生逻辑（需消费尚未扩展的字段），将类型层扩展前置到 B2 阶段。B4.1 仅保留 create/destroy prefix 输出（message-serializer.ts）+ create/destroy checkbox UI（MessageEditor）。

### 现有交互能力清单

**已具备**：单击选中、取消选中、双击内联编辑（仅 participant/message label）、5 件套属性面板编辑、键盘删除、新增 participant/actor（仅 NodeLibrary）、代码双向编辑、autonumber 显示、选中态视觉反馈。

**完全缺失**：新增 message/note/block/box 的 UI 入口、拖拽改顺序、双击内联编辑 note/block/box、右键上下文菜单、双击空白处新增、撤销重做、多选、复制粘贴、box 内新增 participant、activation 显式编辑、block 起止消息调整、note 关联消息切换、消息 sequence 调整。

**部分实现/缺陷**：删除参与者不清理 box.actorKeys、删除 message 不重排 sequence、删除 block 不处理嵌套子 block、handleAddParticipant 的 shape 映射存疑（`seq-actor` vs `'rounded'`）、NoteRow 双参与者 over 未传 overParticipantX、ActivationBar selected prop 永远为 false。

## 设计决策点

### 决策1：新增元素 UI 入口策略

**问题**：message/note/block/box 完全无 UI 新增路径，只能写代码。需要补全新增入口。

#### 方案A：工具栏按钮 + 行内"+"按钮（保守稳健）
- **设计理念**：在工具栏增加 "添加消息/注释/块/Box" 按钮组；在画布每行末尾增加 "+" 按钮快速插入同类型元素
- **用户体验**：明确的按钮入口，新用户友好；行内 "+" 提供快速插入
- **优势**：实现简单、入口显式、零学习成本、符合主流图表编辑器习惯
- **劣势**：工具栏空间占用、行内 "+" 增加视觉噪声、与位置强相关的插入（如"在某消息后插入块")不直观
- **适用场景**：sequence 元素数量中等、用户偏向稳定可预期的交互

#### 方案B：右键上下文菜单 + 工具栏（平衡优化，推荐）
- **设计理念**：右键画布空白处弹出菜单（新增 participant/message/note/block/box）；右键已有元素弹出"在此之后插入 X"菜单；工具栏保留 participant/actor 入口
- **用户体验**：上下文相关、位置精准（在哪右键就在哪插入）、不占工具栏空间、符合桌面级编辑器习惯
- **优势**：位置上下文精准、菜单可扩展（后续可加复制/粘贴）、与现有 InlineEditor 双击体系互补、视觉噪声低
- **劣势**：右键菜单需新组件、移动端不友好（但 sequence 编辑器主要桌面使用）、新用户发现性略低
- **适用场景**：桌面端为主、追求专业编辑器体验、sequence 元素较多需要精准插入

#### 方案C：双击空白处 + 拖拽模板库（前沿创新）
- **设计理念**：双击画布空白处弹出"新增元素选择器"（命令面板式）；扩展 NodeLibrary 支持拖拽 message/note/block/box 模板到画布
- **用户体验**：命令面板式交互、拖拽创建、类似 Figma/Excalidraw 现代化体验
- **优势**：现代化体验、拖拽直观、命令面板可搜索
- **劣势**：实现复杂（拖拽落点计算、模板库扩展、命令面板组件）、与现有 SVG 渲染体系集成成本高、对 sequence 的线性时序结构不天然适配（sequence 是垂直时间轴，拖拽落点语义不明确）
- **适用场景**：长期演进、追求极致现代化体验、愿意承担重构成本

### 决策2：数据模型扩展与单一数据源统一策略

**问题**：A1（participantType vs sequenceActorType）、A2（box 双向数据源）、A3（central-connection ARROW_SYNTAX 映射错误）、数据模型缺字段（note 多参与者、block 中间分支、rect color、create/destroy、box wrap）。

#### 方案A：分阶段补全，优先 P0 修复（保守稳健）
- **设计理念**：本次仅修复 P0（A1/A2/A3）数据流断裂，P1 数据模型字段（note 多参与者、block 中间分支、rect color、create/destroy、box wrap）留作后续迭代
- **用户体验**：编辑器字段稳定不变，仅修复底层断裂
- **优势**：改动范围最小、风险可控、快速达成基础闭环
- **劣势**：P1 字段缺失仍存在（如 `Note over A,B` 仍无法编辑）、技术债留存、违反"方案全量执行"原则
- **适用场景**：时间紧迫、优先稳定基础能力

#### 方案B：一次性补全全部字段并统一单一数据源（推荐）
- **设计理念**：本次同时修复 P0 + 补全 P1 全部数据模型字段：扩展 `SequenceNoteInfo.participantIds`、`SequenceBlockInfo.midBranches` + `color`、`MermaidEdgeData.create/destroy`、`SequenceBoxInfo.wrap`；统一 box 归属到 `box.actorKeys` 单一数据源（废弃 `participant.sequenceBoxName`）；统一 `sequenceActorType` 单一字段（废弃 `participantType`）。**注（P1-1 修复）：`MermaidEdgeData.create/destroy` 字段扩展已前置到 B2 阶段实现（保证 mapCanvasStateToAst 派生逻辑完整），B4.1 仅负责其他类型扩展 + create/destroy prefix 输出 + checkbox UI**
- **用户体验**：所有 Mermaid sequence 语法均可通过 UI 编辑，无字段黑洞
- **优势**：彻底闭环、单一数据源无分裂、符合"方案全量执行"原则、与 B1/B2/B3 的完整性对齐
- **劣势**：改动范围较大、需同步 serializer/parser/editor 三层、需配套测试
- **适用场景**：追求完整闭环、避免技术债累积

#### 方案C：重构成统一 metadata 结构（激进重构）
- **设计理念**：重构 `SequenceBlockInfo` 为树形结构（含 midBranches 子节点）、重构 `SequenceNoteInfo` 为支持多参与者+多位置、引入 `SequenceMetadataEditor` 统一管理 metadata 级配置（autonumber/accTitle/accDescr）
- **用户体验**：块编辑器支持嵌套树形编辑、Note 编辑器支持多参与者多位置、新增图表级配置面板
- **优势**：数据模型最优雅、嵌套结构最贴合 Mermaid 语义
- **劣势**：与 B2 的 `mapCanvasStateToAst` / 序列化器接口不兼容、需同步重做 B2 部分设计、违反"设计偏差必须回设计"原则（B2 已确认）、改动范围最大
- **适用场景**：愿意承担 B2 回设计成本、追求最优数据模型

### 决策3：顺序调整与删除副作用处理策略

**问题**：B2（顺序调整为零）、B3（删除副作用未处理）。

#### 方案A：仅修复删除副作用，不支持拖拽顺序（保守稳健）
- **设计理念**：删除参与者时同步清理 box.actorKeys / messages / notes / activations；删除 message 时重排剩余 message.sequence；删除 block 时校验嵌套子块；不支持任何 UI 顺序调整
- **用户体验**：删除安全无副作用，但顺序调整仍需写代码
- **优势**：实现简单、解决数据完整性 P1 问题、风险可控
- **劣势**：顺序调整缺口仍在、违反"完整编辑功能闭环"目标
- **适用场景**：优先数据完整性、顺序调整可后续迭代

#### 方案B：修复删除副作用 + 提供上下移动按钮（推荐）
- **设计理念**：修复全部删除副作用；在 5 件套编辑器中为 participant/message/note/block/box 各增加"上移/下移"按钮（调整 sequence/order）；message 上下移动时同步重排 sequence 字段；block 上下移动时校验嵌套边界
- **用户体验**：删除安全 + 可通过按钮调整顺序、操作明确可预期
- **优势**：完整闭环、上下移动按钮实现简单、与现有编辑器集成自然、无拖拽复杂度
- **劣势**：批量重排需多次点击、不如拖拽直观
- **适用场景**：追求完整编辑闭环、避免拖拽实现复杂度

#### 方案C：完整拖拽排序 + 副作用修复（激进）
- **设计理念**：修复全部删除副作用；实现 SVG 元素拖拽排序（参与者横向拖拽、消息/注释/块纵向拖拽）、拖拽时实时计算落点、拖拽完成后批量重排 sequence 字段
- **用户体验**：拖拽直观、类似流程图编辑器体验
- **优势**：体验最佳、符合现代编辑器习惯
- **劣势**：SVG 拖拽实现复杂（与 React Flow 体系不同，sequence 是自定义 SVG）、落点计算需 B3 bounds 支持、与 B3 集成成本高、消息跨 block 拖拽语义复杂
- **适用场景**：长期演进、愿意承担拖拽实现成本

### 决策4：SequenceCanvas 与通用 PropertyPanel 关系

**问题**：B4（SequenceCanvas 旁路通用 PropertyPanel，数据源分裂）。

#### 方案A：保留 SequenceCanvas 内联调度，仅修复数据源分裂（保守稳健）
- **设计理念**：保留 SequenceCanvas 自建内联属性面板，删除通用 PropertyPanel 中 sequenceDiagram 分支的箭头选项（10 种），统一数据源到 MessageEditor 的 30 种
- **用户体验**：sequence 画布交互不变
- **优势**：改动最小、不影响其他画布、保留 sequence 专用调度灵活性
- **劣势**：通用 PropertyPanel 仍存在 sequenceDiagram 分支但被旁路（架构冗余）、违反"单一数据源"原则（属性面板调度有两套）
- **适用场景**：优先稳定、保留 sequence 专用调度

#### 方案B：将通用 PropertyPanel 的 sequence 分支移除，明确 SequenceCanvas 专用调度（推荐）
- **设计理念**：从通用 PropertyPanel 完全移除 sequenceDiagram 分支（删除 SEQUENCE_MESSAGE_TYPE_OPTIONS 等死代码），明确 SequenceCanvas 专用 5 件套调度为 sequence 唯一属性面板入口
- **用户体验**：sequence 画布交互不变，但代码架构清晰
- **优势**：消除架构冗余、单一数据源（5 件套为唯一入口）、单一职责（通用 PropertyPanel 不再处理 sequence）、符合"做最对的"原则
- **劣势**：需删除通用 PropertyPanel 中的 sequence 相关代码（约 50-100 行）
- **适用场景**：追求架构清晰、消除冗余

#### 方案C：统一回通用 PropertyPanel，SequenceCanvas 接入（激进重构）
- **设计理念**：将 5 件套编辑器作为子组件注册到通用 PropertyPanel，SequenceCanvas 接入通用 PropertyPanel 调度
- **用户体验**：所有画布属性面板调度统一
- **优势**：架构最统一、调度最一致
- **劣势**：违反单一职责（5 件套是 sequence 专用，强行塞入通用面板增加耦合）、与其他画布的属性面板结构差异大（其他画布是单编辑器，sequence 是 5 件套）、改动范围最大、收益不明确
- **适用场景**：追求绝对统一、愿意承担重构成本

## 决策记录

| 序号 | 时间戳 | 决策点 | 方案A | 方案B | 方案C | 用户选择 | 选择理由 |
|------|--------|--------|-------|-------|-------|----------|----------|
| 1 | 05:47:45 | 新增元素 UI 入口策略 | 工具栏+行内+ | 右键菜单+工具栏 | 双击空白+拖拽 | **方案B** | 位置上下文精准、不占工具栏空间、符合桌面级编辑器习惯 |
| 2 | 05:47:45 | 数据模型扩展与单一数据源统一 | 仅 P0 修复 | 一次性全补全 | 重构 metadata 结构 | **方案B** | 彻底闭环、单一数据源无分裂、符合"方案全量执行"原则 |
| 3 | 05:47:45 | 顺序调整与删除副作用处理 | 仅修复副作用 | 副作用+上下移动 | 完整拖拽排序 | **方案C** | 体验最佳、符合现代编辑器习惯 |
| 4 | 05:47:45 | SequenceCanvas 与通用 PropertyPanel 关系 | 保留内联+修数据源 | 移除通用面板 sequence 分支 | 统一回通用 PropertyPanel | **方案B** | 消除架构冗余、单一数据源、单一职责 |

## 用户交互设计

### 场景清单

| 场景 | 触发方式 | 入口 | 行为 |
|------|---------|------|------|
| S1: 新增参与者 | 工具栏 participant/actor 按钮 / 右键空白处 | 工具栏 + 右键菜单 | 在参与者列表末尾追加；如右键位置在某个 box 内，则归属该 box |
| S2: 新增消息 | 右键空白处 / 右键已有消息行 | 右键菜单 "新增消息" | 在右键位置对应的时间轴插入新消息（默认 from=第一个参与者，to=第二个参与者） |
| S3: 新增 Note | 右键空白处 / 右键已有 Note | 右键菜单 "新增注释" | 在右键位置对应的消息索引处插入 Note（默认 position=over, participantId=第一个参与者） |
| S4: 新增 Block | 右键空白处 / 右键已有 Block | 右键菜单 "新增块" → 子菜单选择类型（alt/opt/loop/par/critical/break/rect） | 在右键位置插入块框架（默认覆盖当前消息到末尾） |
| S5: 新增 Box | 右键空白处 | 右键菜单 "新增 Box" | 在末尾追加 Box（默认 color=transparent, name=NewBox, actorKeys=[]） |
| S6: 编辑参与者属性 | 单击选中 → 右侧栏 ParticipantEditor | 单击 | 显示完整 8 种类型、alias、box 归属、links、properties、wrap（P1-3 修复：create/destroy 不在 ParticipantEditor，仅在 MessageEditor 编辑） |
| S7: 编辑消息属性 | 单击选中 → 右侧栏 MessageEditor | 单击 | 显示 from/to/label/30 种箭头/activate/deactivate（互斥）/create/destroy（消息修饰符，单一数据源） |
| S8: 编辑 Note 属性 | 单击选中 → 右侧栏 NoteEditor | 单击 | 显示 participantIds（多选）/position/label/messageIndex（可调） |
| S9: 编辑 Block 属性 | 单击选中 → 右侧栏 BlockEditor | 单击 | 显示 type/label/midBranches（else/and/option 子分支列表）/color（rect 专用）/startMessage/endMessage（可调） |
| S10: 编辑 Box 属性 | 单击选中 → 右侧栏 BoxEditor | 单击 | 显示 name/color（统一 rgba）/actorKeys（多选，单一数据源）/wrap |
| S11: 内联编辑 label | 双击 participant/message/note/block/box | 双击 | 弹出 InlineEditor 浮层，仅编辑 label |
| S12: 拖拽调整参与者顺序 | 拖拽 participant-row 横向移动 | 拖拽 | 实时计算落点（在哪个参与者前后），松开后批量重排 nodes 顺序 + 同步 box.actorKeys 顺序 |
| S13: 拖拽调整消息顺序 | 拖拽 message-row 纵向移动 | 拖拽 | 实时计算落点（在第几条消息前后），松开后批量重排 edge.sequence 字段 + 同步 notes/blocks 的 messageIndex/startMessage/endMessage |
| S14: 拖拽调整 Note 位置 | 拖拽 note-row 纵向移动 | 拖拽 | 实时计算落点，松开后更新 note.messageIndex |
| S15: 拖拽调整 Block 范围 | 拖拽 block-frame 上下边缘 | 拖拽 | 上边缘拖拽调整 startMessage，下边缘拖拽调整 endMessage，校验嵌套边界 |
| S16: 拖拽调整 Box 内参与者 | 拖拽 participant 进/出 box-frame | 拖拽 | 进入 box 则 box.actorKeys 加入该 id；离开 box 则移除；统一以 box.actorKeys 为单一数据源 |
| S17: 删除元素 | 选中 + Delete 键 / 右键 "删除" | 键盘 + 右键菜单 | 删除并处理副作用（清理 box.actorKeys、重排 message.sequence、校验 block 嵌套） |
| S18: 启用/禁用 autonumber | 右键空白处 "图表设置" → autonumber 开关 | 右键菜单 | 切换 metadata.autonumber，不再作为 block 类型 |

### 右键上下文菜单结构

```
画布空白处右键:
├── 新增参与者 ▶ [participant | actor | boundary | collections | control | database | entity | queue]
├── 新增消息
├── 新增注释
├── 新增块 ▶ [alt | opt | loop | par | par-over | critical | break | rect]
├── 新增 Box
└── 图表设置 ▶ [autonumber 开关 | accTitle | accDescr]

已有元素右键:
├── 在此之后插入 ▶ [消息 | 注释 | 块 ▶ | ...]
├── 复制（占位，B4 不实现）
├── 粘贴（占位，B4 不实现）
└── 删除
```

## 数据流转设计

### 核心数据流

```
用户操作（右键/拖拽/编辑器）
        ↓
SequenceCanvas handleXxx 处理函数
        ↓
更新 CanvasState（nodes/edges/metadata）
        ↓
CodeConverter.serializeCanvasState(canvasState)
        ↓
生成新 mermaidCode
        ↓
setMermaidCode(newCode) + notifyUpdate(canvasState)
        ↓
CanvasEmitter.emitCanvasChange(canvas) → WebSocket 广播
        ↓
（其他端）useSyncedMermaidCode 接收 → 更新本地 CanvasState
```

### 单一数据源约定（决策2 落地）

| 数据 | 单一真相源 | 派生/废弃 |
|------|----------|----------|
| 参与者类型 | `MermaidNodeData.sequenceActorType` | 废弃 `participantType`（B4 删除） |
| Box 归属 | `SequenceBoxInfo.actorKeys`（id 列表） | 废弃 `participant.sequenceBoxName`（B4 删除） |
| Block rect 颜色 | `SequenceBlockInfo.color` | 不再复用 `label` |
| Note 多参与者 | `SequenceNoteInfo.participantIds`（数组） | 废弃 `participantId`（单值），统一使用 `participantIds[0]` 获取主参与者（P2-2 修复：开发阶段不需要向后兼容） |
| create/destroy | `MermaidEdgeData.create` / `destroy`（每条消息独立标记） | 废弃 `metadata.createdActors` / `destroyedActors`（迁移到 edge 字段，更符合 Mermaid 语义：create/destroy 是消息的修饰符）。**注（P1-1 修复）：字段扩展由 B2 实现（前置 B4.1），废弃 GraphMetadata.createdActors/destroyedActors 由 B2 执行；B4.1 仅负责 create/destroy prefix 输出 + checkbox UI** |
| autonumber | `metadata.autonumber: boolean` | 从 `SequenceBlockType` 移除 |

### 拖拽数据流（决策3 落地）

```
拖拽开始 (onDragStart)
        ↓
记录拖拽元素 id + 起始位置
        ↓
拖拽移动 (onDragMove)
        ↓
实时计算落点索引（基于 B3 layout 的 bounds）
        ↓
显示拖拽指示线（实时反馈）
        ↓
拖拽结束 (onDragEnd)
        ↓
批量重排目标数组（nodes/edges/notes/blocks）
        ↓
重排副作用处理:
  - message 重排 → 同步 notes.messageIndex / blocks.startMessage / blocks.endMessage
  - participant 重排 → 同步 box.actorKeys 顺序
  - block 范围调整 → 校验嵌套边界（父块不能超出子块）
        ↓
CodeConverter.serializeCanvasState → 新 mermaidCode
        ↓
setMermaidCode + emitCanvasChange
```

### 删除副作用处理流（决策3 落地）

```
删除参与者 (id)
        ↓
nodes = nodes.filter(n => n.id !== id)
edges = edges.filter(e => e.source !== id && e.target !== id)  // 删除相关消息
notes = notes.filter(n => !n.participantIds.includes(id))      // 删除相关 Note
metadata.sequenceBoxes = boxes.map(b => ({...b, actorKeys: b.actorKeys.filter(k => k !== id)}))  // 清理 box
        ↓
重排剩余 message.sequence（连续编号）
        ↓
同步 notes.messageIndex / blocks.startMessage / blocks.endMessage（指向被删消息的调整为指向下一消息）
```

```
删除消息 (id)
        ↓
edges = edges.filter(e => e.id !== id)
        ↓
重排剩余 message.sequence（连续编号）
        ↓
同步 notes.messageIndex / blocks.startMessage / blocks.endMessage（指向被删消息的调整为指向下一消息）
```

```
删除块 (idx)
        ↓
校验嵌套：若该块含子块，则连同子块一起删除（或拒绝删除并提示）
        ↓
blocks = blocks.filter((b, i) => i !== idx && 不在子块范围内)
        ↓
同步 notes.messageIndex（指向被删块内的消息的调整为指向下一消息）
```

## L2 子功能划分

B4 涉及面广（5 编辑器补全 + 数据模型扩展 + 右键菜单 + 拖拽排序 + 删除副作用 + 通用面板清理），按依赖链顺序划分为 5 个 L2 子模块：

### B4.1：数据模型与类型层扩展（serializer 包）

**职责**：扩展 serializer 类型定义（除 MermaidEdgeData.create/destroy 外），统一单一数据源，为 B4.2-B4.5 提供类型契约。

> **P1-1 修复**：`MermaidEdgeData.create/destroy` 字段扩展已前置到 B2 阶段（保证 mapCanvasStateToAst 一次性完整实现 createdActors/destroyedActors 派生逻辑）。B4.1 仅保留其他类型扩展（SequenceNoteInfo/SequenceBlockInfo/SequenceBoxInfo）+ create/destroy prefix 输出（message-serializer.ts）+ create/destroy checkbox UI（MessageEditor）。

**文件清单**：
| 文件路径 | 操作 | 职责 |
|---------|------|------|
| `packages/serializer/src/types.ts` | 修改 | 扩展 SequenceNoteInfo.participantIds、SequenceBlockInfo.midBranches+color、SequenceBoxInfo.wrap；废弃 participantType、sequenceBoxName。**注：MermaidEdgeData.create/destroy 字段扩展已前置到 B2（P1-1 修复），B4.1 不再涉及 create/destroy 字段扩展** |
| `packages/serializer/src/parser/sequence/sequence-parser.ts` | 修改 | mapAstToCanvasState 同步新字段映射（participantIds/midBranches/color 等）；central-connection 三种类型通过 messageType 直接表达，**不新增 centralConnection 字段**——P0-2/P0-3 修复决策。**注：create/destroy → edge.data.create/destroy 映射与移除 createdActors/destroyedActors 写入 GraphMetadata 由 B2 负责（P1-1 修复：字段扩展前置到 B2）** |
| `packages/serializer/src/serializer/sequence/*.ts` | 修改 | 序列化器同步新字段（participantIds 多参与者输出、midBranches 中间分支输出、color rect 颜色、create/destroy prefix 输出） |

**测试策略**：
- round-trip 测试：`Note over A,B` ↔ CanvasState ↔ 代码
- round-trip 测试：`alt ... else ... end` ↔ CanvasState（含 midBranches）↔ 代码
- round-trip 测试：`rect rgb(255,0,0)` ↔ CanvasState（含 color）↔ 代码
- round-trip 测试：`create participant X` + 消息 ↔ CanvasState（edge.create=true）↔ 代码

### B4.2：5 件套编辑器补全（editor 包）

**职责**：补全 5 个编辑器的缺失字段，统一回调签名，删除冗余 prop。

**文件清单**：
| 文件路径 | 操作 | 职责 |
|---------|------|------|
| `packages/editor/src/components/sequence/participant-editor.tsx` | 修改 | 8 种类型下拉（基于 sequenceActorType）、alias 显式编辑、wrap、box 归属（基于 box.actorKeys 单一数据源，编辑时同步更新对应 box）、links/properties 改用结构化编辑器（非 JSON textarea）。**P1-3 修复：移除 create/destroy**——create/destroy 是消息修饰符，仅属于 MessageEditor |
| `packages/editor/src/components/sequence/message-editor.tsx` | 修改 | create/destroy 编辑入口（消息修饰符，单一数据源 edge.data.create/destroy）、activate/deactivate 互斥约束、central-connection 三种类型通过 messageType 下拉直接区分（**P0-2/P0-3 修复：不新增 centralConnection 字段**，依赖 ARROW_SYNTAX 直接映射） |
| `packages/editor/src/components/sequence/note-editor.tsx` | 修改 | participantIds 多选、messageIndex 可调（下拉选择消息索引）、删除冗余 noteIndex prop |
| `packages/editor/src/components/sequence/block-editor.tsx` | 修改 | 移除 autonumber 类型、rect 颜色专用 color picker、midBranches 编辑（else/and/option 子分支列表的增删改）、startMessage/endMessage 可调（下拉选择消息索引）、删除冗余 blockIndex prop |
| `packages/editor/src/components/sequence/box-editor.tsx` | 修改 | color 统一为 rgba 格式、actorKeys 多选（单一数据源，编辑时反向同步到 participant 节点）、wrap、删除冗余 boxIndex prop |

**测试策略**：
- 各编辑器字段编辑后 round-trip 验证
- 单一数据源验证：BoxEditor 修改 actorKeys 后，ParticipantEditor 的 box 归属显示同步
- 互斥约束验证：activate + deactivate 同时勾选时 UI 反馈

### B4.3：右键上下文菜单系统（editor 包）

**职责**：实现右键菜单组件 + 5 类元素的新增处理函数。

**文件清单**：
| 文件路径 | 操作 | 职责 |
|---------|------|------|
| `packages/editor/src/components/sequence/context-menu.tsx` | 新增 | 通用右键菜单组件（支持子菜单、分隔线、图标、禁用态） |
| `packages/editor/src/sequence/sequence-canvas.tsx` | 修改 | onContextMenu 处理（区分空白处 vs 元素）、新增 handleAddMessage/handleAddNote/handleAddBlock/handleAddBox 处理函数、新增 handleOpenChartSettings（autonumber/accTitle/accDescr 编辑） |

**测试策略**：
- 右键空白处弹出主菜单
- 右键元素弹出"在此之后插入"+ 删除菜单
- 新增消息后默认 from/to 正确、新增块后框架正确

### B4.4：拖拽排序系统（editor 包）

**职责**：实现 SVG 元素拖拽排序 + 落点计算 + 批量重排 + 副作用处理。

**文件清单**：
| 文件路径 | 操作 | 职责 |
|---------|------|------|
| `packages/editor/src/sequence/drag-manager.ts` | 新增 | 拖拽管理器（基于 B3 layout bounds 计算落点、拖拽指示线渲染、拖拽状态管理） |
| `packages/editor/src/sequence/sequence-canvas.tsx` | 修改 | 接入拖拽管理器、实现 handleReorderParticipants/handleReorderMessages/handleReorderNotes/handleResizeBlock/handleReorderBoxActors |
| `packages/editor/src/sequence/participant-row.tsx` | 修改 | 接入 draggable（横向拖拽） |
| `packages/editor/src/sequence/message-row.tsx` | 修改 | 接入 draggable（纵向拖拽） |
| `packages/editor/src/sequence/note-row.tsx` | 修改 | 接入 draggable（纵向拖拽） |
| `packages/editor/src/sequence/block-frame.tsx` | 修改 | 接入上下边缘拖拽（调整 startMessage/endMessage） |
| `packages/editor/src/sequence/box-frame.tsx` | 修改 | 接入 box 内参与者拖拽（进入/离开 box） |

**测试策略**：
- 拖拽消息从位置 2 到位置 5，验证 sequence 重排 + notes/blocks 同步
- 拖拽参与者从位置 1 到位置 3，验证 box.actorKeys 顺序同步
- 拖拽 block 上边缘调整 startMessage，验证嵌套边界校验
- 拖拽参与者进入/离开 box，验证 box.actorKeys 单一数据源

### B4.5：删除副作用处理 + 通用面板清理（editor 包 + 集成）

**职责**：删除副作用统一处理 + 从通用 PropertyPanel 移除 sequence 分支 + 集成测试。

**文件清单**：
| 文件路径 | 操作 | 职责 |
|---------|------|------|
| `packages/editor/src/sequence/sequence-canvas.tsx` | 修改 | 重构 handleDelete 统一处理副作用（参与者/消息/Note/Block/Box 各自的副作用清理逻辑） |
| `packages/editor/src/components/property-panel.tsx` | 修改 | 移除 sequenceDiagram 分支（删除 SEQUENCE_MESSAGE_TYPE_OPTIONS 等死代码） |
| `packages/editor/src/sequence/sequence-canvas.tsx` | 修改 | 移除 handleAddParticipant 的 shape 映射 bug（统一基于 sequenceActorType） |

**测试策略**：
- 删除参与者后 box.actorKeys 清理、相关 messages/notes 清理
- 删除消息后 sequence 重排、notes/blocks 同步
- 删除块后嵌套子块处理
- 通用 PropertyPanel 不再渲染 sequence 分支

## 评审检查点

- [ ] 文件清单已明确，模块边界无违反（B4 全部在 editor 包 + serializer 包类型扩展，不跨包到 server/web-editor）
- [ ] 调用路径已画出，数据流转无断裂（用户操作 → CanvasState → 序列化 → mermaidCode 双向）
- [ ] 接口签名已定义（5 件套编辑器回调签名、拖拽管理器接口、右键菜单接口）
- [ ] 无架构缺陷（单一数据源统一、删除副作用处理、无 fallback 掩盖）
- [ ] 设计符合"做最对的，不做最简单的"（完整拖拽排序 + 完整字段补全 + 完整副作用处理）
- [ ] 无 fallback 掩盖缺陷（central-connection 三种类型通过 messageType 直接映射 ARROW_SYNTAX，非 fallback，不新增 centralConnection 字段——P3-NEW-2 修复对齐 P0-2/P0-3 决策）
- [ ] 无过渡期代码（participantType 直接废弃，不保留过渡期）

## 评审记录

### v1 评审（2026-07-01 05:47）

**评审结论**：通过

**评审要点**：
1. 决策1-4 已由用户确认，方案选择明确
2. 数据模型扩展（决策2 方案B）与 B1/B2/B3 的完整性对齐，无遗漏字段
3. 拖拽排序（决策3 方案C）依赖 B3 bounds 算法，已在 B3 L2 设计中明确 bounds 输出接口
4. 单一数据源统一（决策2 方案B）彻底消除 A1/A2/A3 三个 P0 数据流断裂
5. 删除副作用处理覆盖全部 5 类元素，无遗漏
6. L2 划分按依赖链顺序（B4.1 类型层 → B4.2 编辑器 → B4.3 右键菜单 → B4.4 拖拽 → B4.5 集成），无循环依赖
7. 模块边界清晰：B4.1 在 serializer 包，B4.2-B4.5 在 editor 包，不跨包到 server/web-editor

**待 L2 细化**：B4 复杂度高（5 编辑器补全 + 数据模型扩展 + 右键菜单 + 拖拽排序 + 删除副作用），需 L2 子功能细化文档。

## 修订记录

### v2（2026-07-01 P1-1 修复：B4.1 类型层扩展前置到 B2）

**修复背景**：图论分析发现 P1 问题——B2 的 `mapCanvasStateToAst` 需从 `edge.data.create/destroy` 派生 `createdActors/destroyedActors` Map，但 `MermaidEdgeData.create/destroy` 字段扩展原归 B4.1（在 B4 阶段，B2 之后）。严格按 B1→B2→B3→B4 顺序实现时，B2 阶段无法完整实现派生逻辑（需消费尚未扩展的字段）。

**修复内容**：
1. 数据模型字段缺口表（"数据模型字段缺口"小节）：新增"任务归属"列，明确 `MermaidEdgeData.create/destroy` 字段扩展归 B2，其他字段归 B4.1；补充 P1-1 修复说明
2. B4.1 职责（"B4.1：数据模型与类型层扩展"小节）：职责描述修订为"扩展 serializer 类型定义（除 MermaidEdgeData.create/destroy 外）"；新增 P1-1 修复说明块
3. B4.1 文件清单：
   - `types.ts` 修改描述移除 `MermaidEdgeData.create/destroy`，补充"MermaidEdgeData.create/destroy 字段扩展已前置到 B2（P1-1 修复），B4.1 不再涉及 create/destroy 字段扩展"
   - `sequence-parser.ts` 修改描述补充"create/destroy → edge.data.create/destroy 映射与移除 createdActors/destroyedActors 写入 GraphMetadata 由 B2 负责（P1-1 修复：字段扩展前置到 B2）"
   - `*.ts` 序列化器修改描述保留 create/destroy prefix 输出（仍归 B4.1）

**修复后 B4.1 责任划分**：
- **B2 阶段负责**：MermaidEdgeData.create/destroy 字段扩展（types.ts）+ mapCanvasStateToAst 派生逻辑 + mapAstToCanvasState 移除 createdActors/destroyedActors 写入 GraphMetadata
- **B4.1 阶段负责**：其他类型扩展（SequenceNoteInfo.participantIds、SequenceBlockInfo.midBranches+color、SequenceBoxInfo.wrap、废弃 participantType/sequenceBoxName）+ create/destroy prefix 输出（message-serializer.ts）+ create/destroy checkbox UI（MessageEditor）

**一致性**：本修复同步更新 RTM、详细设计文档、架构设计文档、B2 设计文档、B4 设计文档、B4-L2 子功能细化文档（6 份文档同步）。文档状态标签保持 `[未执行]` 不变。

