# B4 L2 子功能细化 设计文档

## 状态
[已执行] — B4.1 已完成（114 测试通过，图论分析验证通过）；B4.2 已完成（448 editor 测试 + 1065 serializer 测试通过，独立子 Agent 验证通过 2026-07-26）；B4.3 已完成（图论分析独立审查 + 448 editor 测试 + 1065 serializer 测试 + 双端 typecheck 通过 2026-07-26）；B4.4 已完成（图论分析独立审查 + 448 editor 测试 + 1065 serializer 测试 + 四端 typecheck 通过 2026-07-26）；B4.5 已完成（图论分析独立审查 8 维度通过 + 448 editor 测试 + 1065 serializer 测试 + 四端 typecheck 通过 2026-07-26）。B2 实施期发现设计偏差并修订（见"设计偏差修订记录"）。

## 背景

B4 L1 已通过评审（2026-07-01 05:47），确认 4 个决策：
- 决策1 方案B：右键菜单+工具栏（新增入口）
- 决策2 方案B：一次性全补全（数据模型+单一数据源）
- 决策3 方案C：完整拖拽排序（顺序调整+副作用）
- 决策4 方案B：移除通用面板 sequence 分支（架构清理）

L2 按依赖链顺序划分为 B4.1-B4.5 五个子模块。本文档细化每个子模块的接口签名、实现细节、文件清单、测试策略。

## 设计偏差修订记录

### 偏差1：B2 实际使用 SequenceMessage.create/destroy（非 MermaidEdgeData.create/destroy）

**原设计**：B2 在 `MermaidEdgeData` 上扩展 `create/destroy` 字段，B4.1 MessageEditor 消费 `MermaidEdge`。

**实际实现**（B2 已完成）：B2 引入独立的 `SequenceMessage` 数据模型（SequenceCanvasState.messages），`create/destroy` 字段定义在 `SequenceMessage` 上，不再使用 `MermaidEdge` 表示 sequence 消息。

**修订原因**：
- SequenceCanvasState 已独立于 GraphCanvasState（M0 决策）
- sequence 消息使用 `SequenceMessage`（独立数据源）比 `MermaidEdge`（通用边）更符合单一职责原则
- `MermaidEdgeData.create/destroy` 字段扩展已无必要（MermaidEdge 不再用于 sequence）

**对 B4.1 的影响**：
- 不再扩展 `MermaidEdgeData.create/destroy`（B2 未扩展，B4.1 也不扩展）
- B4.1 仍负责 `message-serializer.ts` 的 create/destroy prefix 输出（消费 `SequenceMessage.create/destroy`）
- B4.2 MessageEditor 接口签名从 `message: MermaidEdge` 修订为 `message: SequenceMessage`（B4.2 实施期处理）

**对 B4.2-B4.5 的影响**：所有引用 `MermaidEdge`/`MermaidEdgeData` 的 editor 接口签名需修订为 `SequenceMessage`/`SequenceParticipant`/`SequenceNoteInfo`/`SequenceBlockInfo`/`SequenceBoxInfo`。各编辑器在 B4.2 实施期统一修订。

## L2 子模块划分

```
B4.1 类型层扩展（serializer 包）
    ↓ 提供类型契约
B4.2 5 件套编辑器补全（editor 包）
    ↓ 提供编辑能力
B4.3 右键上下文菜单系统（editor 包）
    ↓ 提供新增入口
B4.4 拖拽排序系统（editor 包）
    ↓ 提供顺序调整
B4.5 删除副作用 + 通用面板清理（editor 包 + 集成）
    ↓ 提供副作用处理 + 架构清理
完成 B4 完整编辑功能闭环
```

---

## B4.1：数据模型与类型层扩展

### 职责
扩展 serializer 类型定义，统一单一数据源，为 B4.2-B4.5 提供类型契约。

### 文件清单

| 文件路径 | 操作 | 职责 |
|---------|------|------|
| `packages/serializer/src/types.ts` | 修改 | **扩展 4 个类型接口字段**（SequenceNoteInfo.participantIds、SequenceBlockInfo.midBranches+color、SequenceBoxInfo.wrap），废弃 4 个旧字段（含 GraphMetadata.createdActors/destroyedActors）。**注：MermaidEdgeData.create/destroy 字段扩展已前置到 B2（P1-1 修复），B4.1 不再涉及 create/destroy 字段扩展** |
| `packages/serializer/src/parser/sequence/constants.ts` | 修改 | **P3-8 修复：LINETYPE_TO_BLOCK_TYPE 中 PAR_OVER_START 映射从 `'par'` 修正为 `'par-over'`**（对齐 `SequenceBlockType` 联合类型中的 `'par-over'`，消除映射不一致；现有代码 `constants.ts:138` 错误映射为 `'par'`） |
| `packages/serializer/src/parser/sequence/types.ts` | 修改 | Message 接口新增 `create?: boolean`/`destroy?: boolean`/`color?: string`；Note 接口 `participantIds: string[]`（P3-4 修复：必填字段，统一存储单/多参与者；废弃旧 `actor: { actor: string }` 单参与者字段，消除双数据表示） |
| `packages/serializer/src/parser/sequence/sequence-parser.ts` | 修改 | mapAstToCanvasState 同步新字段映射（participantIds/midBranches/color 等 B4.1 扩展字段）；**P3-5 修复：移除 mapAstToCanvasState 中 centralConnection 透传**（sequence-parser.ts:270 `...(msg.centralConnection ? { centralConnection: msg.centralConnection } : {})` 删除，对齐 P0-2/P0-3 决策——central-connection 通过 messageType 表达，不新增 CanvasState 层 edge.data.centralConnection 字段；AST 层 Message.centralConnection 保留，用于 jison 解析时存储 LINETYPE 值 59/60/61）。**注：create/destroy → edge.data.create/destroy 映射与移除 createdActors/destroyedActors 写入 GraphMetadata 由 B2 负责（P1-1 修复：MermaidEdgeData.create/destroy 字段扩展前置到 B2，B2 一次性完整实现 mapCanvasStateToAst 派生逻辑）** |
| `packages/serializer/src/parser/sequence/sequence-db.ts` | 修改 | apply() 同步 create/destroy 信号到 Message.create/destroy；**addNote() 统一存储到 Note.participantIds**（P3-4 修复：无论单参与者还是多参与者，统一存储到 Note.participantIds 数组，单参与者时长度为 1；不再使用 Note.actor 单参与者字段，消除双数据表示）；rectStart 存储 color 到 Message.color（独立字段，非 message 字段复用）；移除 participantType/sequenceBoxName 写入逻辑（对齐废弃字段决策） |
| `packages/serializer/src/serializer/sequence/sequence-serializer.ts` | 修改 | **移除 serializeBlockNode 中 createdActors/destroyedActors 的独立 `create participant X` / `destroy X` 输出**（由 message-serializer prefix 形式统一负责，避免双重输出）；note 序列化 `note.participantId` 改为 `note.participantIds.join(',')` |
| `packages/serializer/src/serializer/sequence/note-serializer.ts` | 修改 | 支持 participantIds 多参与者输出（`Note over A,B,C` 用逗号连接） |
| `packages/serializer/src/serializer/sequence/block-serializer.ts` | 修改 | 支持 midBranches + color 输出（rect 颜色使用独立 color 字段，非 label 复用） |
| `packages/serializer/src/serializer/sequence/participant-serializer.ts` | 修改 | 移除 sequenceBoxName 依赖，统一基于 boxes.actorKeys |
| `packages/serializer/src/serializer/sequence/message-serializer.ts` | 修改 | **B4.1 仅负责 create/destroy prefix 输出**（P2-3 任务归属明确）：支持 create/destroy 修饰符 prefix 输出（统一单一职责，sequence-serializer 不再独立输出）。**central-connection 三种类型 ARROW_SYNTAX 修复归 B2**（B4.1 不重复 B2 的 central-connection 修复任务） |

### 接口签名

#### SequenceNoteInfo 扩展

```typescript
export interface SequenceNoteInfo {
  /** 关联参与者 ID 列表（支持 Note over A,B 多参与者；单参与者时长度为 1） */
  participantIds: string[];
  /** 位置：left of / right of / over */
  position: 'left' | 'right' | 'over';
  /** 注释文本 */
  label: string;
  /** 关联消息索引（Note 在第几条消息后） */
  messageIndex: number;
}
```

**P2-2 修复**：移除 `participantId` 字段（原"向后兼容，等于 participantIds[0]"）。
- 开发阶段不需要向后兼容（用户规则：当前为开发阶段，不需要向后兼容）
- 统一使用 `participantIds[0]` 获取主参与者，消除冗余字段
- 所有引用 `participantId` 的代码改为 `participantIds[0]`

#### SequenceBlockInfo 扩展

```typescript
/** 块中间分支（else/and/option） */
export interface SequenceBlockMidBranch {
  /** 分支类型 */
  type: 'else' | 'and' | 'option';
  /** 分支标签 */
  label: string;
  /** 分支起始消息索引（含） */
  startMessage: number;
  /** 分支结束消息索引（不含，等于下一分支起始或主块 endMessage） */
  endMessage: number;
}

export interface SequenceBlockInfo {
  /** 块类型（移除 'autonumber'） */
  type: 'alt' | 'opt' | 'loop' | 'par' | 'par-over' | 'critical' | 'break' | 'rect';
  /** 块标签（rect 类型时为空，颜色用 color 字段） */
  label: string;
  /** rect 块专用颜色（如 'rgb(255,0,0)'） */
  color?: string;
  /** 主分支起始消息索引（含） */
  startMessage: number;
  /** 块结束消息索引（不含） */
  endMessage: number;
  /** 中间分支列表（alt→else, par/par-over→and, critical→option） */
  midBranches: SequenceBlockMidBranch[];
}
```

#### SequenceBoxInfo 扩展

```typescript
export interface SequenceBoxInfo {
  id: string;
  name: string;
  /** 颜色（统一 rgba 格式，如 'rgba(255,0,0,0.2)'） */
  color: string;
  /** 包含的参与者 ID 列表（单一数据源，ParticipantEditor 不再维护 sequenceBoxName） */
  actorKeys: string[];
  /** 是否自动换行 */
  wrap?: boolean;
}
```

#### MermaidEdgeData 扩展（sequence 部分）

> **P1-1 修复**：`MermaidEdgeData.create/destroy` 字段扩展已前置到 B2 阶段（保证 `mapCanvasStateToAst` 一次性完整实现 `createdActors/destroyedActors` 派生逻辑）。以下类型定义仅供 B4.1 参考契约，实际字段扩展由 B2 在 `types.ts` 中实现。B4.1 仍负责 create/destroy prefix 输出（message-serializer.ts）+ create/destroy checkbox UI（MessageEditor）。

**P2-5 修复**：MermaidEdgeData 必须使用 `type` 别名（非 `interface`），满足 React Flow Edge 约束（对齐现有代码 `packages/serializer/src/types.ts:716` `export type MermaidEdgeData = {...}`，注释明确"不可改回 interface"）。

```typescript
// 注：此字段扩展由 B2 实现（P1-1 修复：前置 B4.1）
export type MermaidEdgeData = {
  // ... 现有字段 ...

  /** sequence: 此消息触发创建参与者（message 的 create 修饰符） */
  create?: boolean;
  /** sequence: 此消息触发销毁参与者（message 的 destroy 修饰符） */
  destroy?: boolean;
};
```

**central-connection 类型说明**（不新增 centralConnection 字段）：
- `central-connection`/`central-connection-reverse`/`central-connection-dual` 保留为独立的 `SequenceArrowType`（与 jison 语法和官方 mermaid 实现一致）
- jison 解析时 signaltype 信息已丢失（规则匹配为 CENTRAL_CONNECTION 等），不支持"任意箭头 + ()"组合
- `ARROW_SYNTAX` 映射表修复这三个 key 的映射：
  - `central-connection` → `-->()`
  - `central-connection-reverse` → `()<--`
  - `central-connection-dual` → `()<-->()`
- MessageEditor 中 messageType 下拉已包含这三种类型，无需额外 centralConnection 子选项

#### 废弃字段

| 字段 | 废弃原因 | 废弃执行 |
|------|---------|---------|
| `MermaidNodeData.participantType` | 与 `sequenceActorType` 重复，统一到 `sequenceActorType`（8 种类型） | B4.1 |
| `MermaidNodeData.sequenceBoxName` | Box 归属单一数据源统一到 `SequenceBoxInfo.actorKeys` | B4.1 |
| `GraphMetadata.createdActors` | 数据源迁移到 `edge.data.create`（B4 决策2），mapAstToCanvasState 移除写入；单一数据源为每条消息的 create 修饰符 | **B2（P1-1 修复：字段扩展前置到 B2）** |
| `GraphMetadata.destroyedActors` | 数据源迁移到 `edge.data.destroy`（B4 决策2），mapAstToCanvasState 移除写入；单一数据源为每条消息的 destroy 修饰符 | **B2（P1-1 修复：字段扩展前置到 B2）** |
| `SequenceBlockType` 中的 `'autonumber'` | autonumber 是 metadata 级开关，不是块类型 | B4.1 |

#### 保留字段说明（P3-6 修复）

| 字段 | 保留原因 |
|------|---------|
| `MermaidNodeData.sequenceActorWrap: boolean` | participant 级别的自动换行属性（与 `SequenceBoxInfo.wrap` 不同，后者是 box 级别 wrap）。现有代码 `types.ts:694` 已定义，B4.1 保留并在 ParticipantEditor 中提供编辑入口（B4.2 ParticipantEditor 内部字段 `wrap: checkbox` 即编辑此字段）。mapAstToCanvasState 透传 `msg.wrap` 到 `node.data.sequenceActorWrap`（jison 解析 participant wrap 属性时存储） |

### mapAstToCanvasState 字段映射补全

```typescript
// 在 mapAstToCanvasState 中补充：

// 1. Note 多参与者映射
function mapNoteToMetadata(note: Note): SequenceNoteInfo {
  return {
    // P2-2 修复：移除 participantId 字段，统一使用 participantIds
    // P3-4 修复：移除 `??` fallback（违反禁止 fallback 原则）
    // sequence-db.ts addNote 方法统一存储到 Note.participantIds（无论单参与者还是多参与者）
    // 单参与者时 Note.participantIds 长度为 1，多参与者时长度为 N
    // 不再回退到 note.actor.actor（消除双数据表示）
    participantIds: note.participantIds,
    position: mapNotePosition(note.placement),
    label: note.text,
    messageIndex: note.messageIndex,
  };
}

// 2. Block midBranches 映射
function mapBlockToMetadata(
  blockStart: Message,
  blockEnd: Message,
  messages: Message[],
): SequenceBlockInfo {
  const midBranches: SequenceBlockMidBranch[] = [];
  // 扫描 messages 范围内的 else/and/option 信号
  for (const msg of messages) {
    if (msg.signalType === LINETYPE.ALT_ELSE) {
      midBranches.push({ type: 'else', label: msg.msg, startMessage: ..., endMessage: ... });
    }
    // ... and / option 同理
  }
  return {
    type: mapBlockType(blockStart.signalType),
    label: blockStart.msg,
    // color 来自 Message.color 字段（B4.1 sequence-db.ts apply() rectStart 分支写入）
    // 不再从 blockStart.message 字段复用，rect 块颜色独立为 Message.color 字段
    color: blockStart.signalType === LINETYPE.RECT_START ? blockStart.color : undefined,
    startMessage: ...,
    endMessage: ...,
    midBranches,
  };
}

// 3. create/destroy 映射到 edge
// P1-1 修复：MermaidEdgeData.create/destroy 字段扩展由 B2 负责（前置 B4.1）
// 此处 mapMessageToEdge 的 create/destroy 写入逻辑由 B2 实现完整派生闭环，
// B4.1 不再涉及 create/destroy 的 mapAstToCanvasState 映射（B2 已完整实现）
function mapMessageToEdge(msg: Message): MermaidEdge {
  return {
    // ... 现有字段 ...
    data: {
      // ... 现有字段 ...
      create: msg.create ?? false,    // 字段定义由 B2 扩展（P1-1 修复）
      destroy: msg.destroy ?? false,  // 字段定义由 B2 扩展（P1-1 修复）
      // central-connection 三种类型已通过 messageType 表达（LINETYPE_TO_ARROW_TYPE 映射）
      // 不新增 centralConnection 字段，避免跨模块类型断裂
    },
  };
}
```

### 序列化器输出补全

#### note-serializer.ts

```typescript
export function serializeNotes(notes: SequenceNoteInfo[], indent = ''): string[] {
  const lines: string[] = [];
  for (const note of notes) {
    const placement = PLACEMENT_KEYWORD[note.position];
    // 多参与者用逗号连接
    const participants = note.participantIds.join(',');
    lines.push(`${indent}Note ${placement} ${participants}: ${note.label}`);
  }
  return lines;
}
```

#### block-serializer.ts

```typescript
export function serializeBlockStart(block: SequenceBlockInfo, indent = ''): string {
  if (block.type === 'rect') {
    return `${indent}rect ${block.color ?? 'rgb(0,0,0)'}`;  // 不再用 label
  }
  return `${indent}${BLOCK_START_KEYWORD[block.type]} ${block.label}`;
}

export function serializeBlockMid(
  branch: SequenceBlockMidBranch,
  indent = '',
): string {
  return `${indent}${branch.type} ${branch.label}`;
}
```

#### message-serializer.ts（create/destroy + central-connection ARROW_SYNTAX 修复）

```typescript
/**
 * ARROW_SYNTAX 映射表（修复 central-connection 三种类型）
 * 修复前（BUG）: 三种类型全映射为 '--'
 * 修复后: 各自映射到带 () 标记的正确语法
 */
const ARROW_SYNTAX: Record<SequenceArrowType, string> = {
  // ... 其他 26 种箭头类型映射不变（非 central-connection）...
  'solid-arrow': '->>',
  'dotted-arrow': '-->>',
  // ...
  // central-connection 三种类型修复
  'central-connection': '-->()',
  'central-connection-reverse': '()<--',
  'central-connection-dual': '()<-->()',
};

export function serializeMessage(edge: MermaidEdge, indent = ''): string[] {
  const { source, target, data } = edge;
  // 箭头由 messageType 直接映射（含 central-connection 三种类型的 () 标记）
  // P2-4/P2-6 修复：移除 `?? '->>'` fallback（违反禁止 fallback 原则），
  // messageType 缺失或未在 ARROW_SYNTAX 中定义时抛错（程序错误不可包容，非 fallback）
  const arrow = ARROW_SYNTAX[data.messageType];
  if (!arrow) {
    throw new Error(`serializeMessage: unknown messageType "${data.messageType}"`);
  }

  // create/destroy 前缀
  const prefix = data.create ? 'create ' : data.destroy ? 'destroy ' : '';

  // activate/deactivate 后缀
  const suffix = data.activate ? ' +' : data.deactivate ? ' -' : '';

  const labelPart = data.label ? `: ${data.label}` : '';
  return [`${indent}${prefix}${source} ${arrow} ${target}${suffix}${labelPart}`];
}
```

**注意**：
- `ARROW_SYNTAX` 映射表必须覆盖全部 29 种 `SequenceArrowType`（26 种非 central + 3 种 central-connection），映射完备，无 fallback
- central-connection 三种类型的 () 标记直接编码在语法字符串中，与 jison 语法一致
- 不新增 `centralConnection` 字段，消除 B1/B2/B4 跨模块类型断裂风险

### 测试策略

**P2-1 修复**：B4.1 round-trip 测试显式覆盖全部 29 种 SequenceArrowType（26 种非 central + 3 种 central-connection），不依赖 B2 的 central-connection 测试隐式覆盖。

| 测试用例 | 输入 | 期望输出 |
|---------|------|---------|
| **全部 29 种箭头类型 round-trip（P2-1 修复）** | 遍历 29 种 SequenceArrowType，每种类型构造一个 edge | 每种类型序列化后解析回 edge.data.messageType 完整还原。29 种类型分 4 组验证：基本箭头（8 种 solid/dotted + arrow/open/cross/point）、双向箭头（2 种 bidirectional）、异步箭头（16 种 top/bottom + stick/reverse + solid/dotted）、中心连接（3 种 central-connection，与 B2 测试交叉验证） |
| Note 多参与者 round-trip | `Note over A,B: text` | CanvasState.participantIds=['A','B'] → 序列化回 `Note over A,B: text` |
| Block midBranches round-trip | `alt A\n  msg\nelse B\n  msg\nend` | CanvasState.midBranches=[{type:'else',label:'B',...}] → 序列化回原样 |
| rect color round-trip | `rect rgb(255,0,0)\n  msg\nend` | CanvasState.color='rgb(255,0,0)' → 序列化回 `rect rgb(255,0,0)` |
| create/destroy round-trip（语义等价规范化） | `create participant B\nA->>B: msg`（独立语句 + 消息） | 解析后 actor B 标记为 created（edge.data.create=true，对应 A→B 消息的 create 修饰符）；序列化为 `create A->>B: msg`（前缀形式规范化，与独立语句语义等价）。round-trip 验证基于语义等价而非字符串等价 |
| create 单条消息 round-trip | `create A->>B: msg` | edge.data.create=true → 序列化回 `create A->>B: msg` |
| destroy round-trip | `destroy A->>B: msg` | edge.data.destroy=true → 序列化回 `destroy A->>B: msg` |
| central-connection round-trip | `A -->() B: msg` | edge.data.messageType='central-connection' → 序列化回 `A -->() B: msg`（输出格式统一为 `${source} ${arrow} ${target}`，含空格分隔，对齐 jison 语法 `actor signaltype '()' actor` 的 token 切分；P2-NEW-4 修复：通过 messageType 直接映射，不使用废弃的 centralConnection 字段） |
| central-connection-reverse round-trip | `A ()<-- B: msg`（jison 语法 `actor '()' signaltype actor`，ARROW_SYNTAX='()<--'） | edge.data.messageType='central-connection-reverse' → 序列化回 `A ()<-- B: msg` |
| central-connection-dual round-trip | `A ()<-->() B: msg`（jison 语法 `actor '()' signaltype '()' actor`，ARROW_SYNTAX='()<-->()'） | edge.data.messageType='central-connection-dual' → 序列化回 `A ()<-->() B: msg` |

**create/destroy 语法规范化策略说明**：
- Mermaid sequence 语法支持两种 create/destroy 形式：
  1. 独立语句 `create participant B`（在消息前声明参与者创建）
  2. 消息修饰符 `create A->>B: msg`（消息触发参与者创建）
- 两者在 jison 解析后语义等价（actor B 标记为 created）
- 本项目采用消息修饰符形式作为单一规范化输出（B2 message-serializer prefix 形式），消除 sequence-serializer 的独立输出，避免双重输出
- round-trip 验证基于语义等价（解析后 CanvasState 结构等价），不要求字符串等价

---

## B4.2：5 件套编辑器补全

### 职责
补全 5 个编辑器的缺失字段，统一回调签名，删除冗余 prop。

### 文件清单

| 文件路径 | 操作 | 职责 |
|---------|------|------|
| `packages/editor/src/components/sequence/participant-editor.tsx` | 修改 | 8 种类型、alias、wrap、box 归属（单一数据源）、links/properties 结构化编辑（移除 create/destroy——P1-3 修复：create/destroy 是消息修饰符，仅属于 MessageEditor） |
| `packages/editor/src/components/sequence/message-editor.tsx` | 修改 | create/destroy（消息修饰符，单一数据源）、activate/deactivate 互斥、central-connection 三种类型通过 messageType 下拉直接区分（P0-2/P0-3：不新增 centralConnection 字段） |
| `packages/editor/src/components/sequence/note-editor.tsx` | 修改 | participantIds 多选、messageIndex 可调、删除冗余 prop |
| `packages/editor/src/components/sequence/block-editor.tsx` | 修改 | 移除 autonumber、rect color picker、midBranches 编辑、start/endMessage 可调、删除冗余 prop |
| `packages/editor/src/components/sequence/box-editor.tsx` | 修改 | color 统一 rgba、actorKeys 单一数据源、wrap、删除冗余 prop |

### 接口签名

#### ParticipantEditor（补全后）

```typescript
interface ParticipantEditorProps {
  participant: MermaidNode;
  boxes: SequenceBoxInfo[];
  onUpdate: (data: Partial<MermaidNode['data']>) => void;
  /** 切换 box 归属（单一数据源：更新对应 box.actorKeys） */
  onUpdateBoxAssignment: (boxId: string | null) => void;
}

// 内部字段：
// - sequenceActorType: 8 种类型下拉（actor/participant/boundary/collections/control/database/entity/queue）
// - label: 名称输入
// - alias: 别名输入（独立字段，与 label 解耦）
// - wrap: checkbox（自动换行）
// - box 归属: 下拉（基于 boxes 列表，选择后触发 onUpdateBoxAssignment）
// - links: 结构化键值对编辑器（非 JSON textarea）
// - properties: 结构化键值对编辑器
//
// P1-3 修复：移除 create/destroy checkbox 和 participants prop
// - create/destroy 是消息修饰符（message modifier），表示某条消息触发参与者的创建/销毁
// - 数据源是 edge.data.create/destroy（B4 决策2 已迁移），不是 participant 属性
// - 在 ParticipantEditor 编辑会造成与 MessageEditor 的数据源分裂
// - 仅在 MessageEditor 中编辑 create/destroy，保证单一数据源
```

#### MessageEditor（补全后）

```typescript
interface MessageEditorProps {
  message: MermaidEdge;
  participants: SequenceParticipantInfo[];
  onUpdate: (data: Partial<MermaidEdge['data']>) => void;
  onUpdateSource: (source: string) => void;
  onUpdateTarget: (target: string) => void;
}

// 内部字段：
// - source/target: 下拉
// - label: 消息文本
// - messageType: 29 种箭头下拉（26 种非 central + 3 种 central-connection，通过 messageType 直接区分，无需额外子选项）
// - activate / deactivate: checkbox（互斥约束：勾选 activate 自动取消 deactivate，反之亦然）
// - create / destroy: checkbox（互斥约束：create/destroy 不能同时为 true）
//   * P1-3 修复：create/destroy 仅在 MessageEditor 编辑（单一数据源 = edge.data.create/destroy）
//   * 语义：此消息触发 target 参与者的创建/销毁
//   * 序列化：create 前缀 `create `，destroy 前缀 `destroy `
// - sequence: 只读展示
```

#### NoteEditor（补全后）

```typescript
interface NoteEditorProps {
  note: SequenceNoteInfo;
  participants: SequenceParticipantInfo[];
  /** 全部消息列表（用于 messageIndex 下拉选择） */
  messages: MermaidEdge[];
  onUpdate: (data: Partial<SequenceNoteInfo>) => void;
}

// 内部字段：
// - participantIds: 多选下拉（支持 Note over A,B）
// - position: 下拉（left/right/over）
// - label: textarea
// - messageIndex: 下拉（选择附着到第几条消息后）
// 注意：删除冗余 noteIndex prop
```

#### BlockEditor（补全后）

```typescript
interface BlockEditorProps {
  block: SequenceBlockInfo;
  /** 全部消息列表（用于 start/endMessage 下拉选择） */
  messages: MermaidEdge[];
  onUpdate: (data: Partial<SequenceBlockInfo>) => void;
}

// 内部字段：
// - type: 下拉（8 种，移除 autonumber）
// - label: 文本输入（rect 类型时隐藏，改用 color）
// - color: color picker（仅 rect 类型显示）
// - startMessage: 下拉（选择起始消息索引）
// - endMessage: 下拉（选择结束消息索引，校验 > startMessage）
// - midBranches: 子分支列表编辑器（增删改）
//   - 每个分支：type（根据父块类型限定：alt→else, par/par-over→and, critical→option）、label、startMessage、endMessage
// 注意：删除冗余 blockIndex prop
```

#### BoxEditor（补全后）

```typescript
interface BoxEditorProps {
  box: SequenceBoxInfo;
  participants: MermaidNode[];
  onUpdate: (data: Partial<SequenceBoxInfo>) => void;
}

// 内部字段：
// - name: 文本输入
// - color: color picker（统一 rgba 格式输出）
// - actorKeys: 多选下拉（单一数据源：勾选后反向同步到 participant 节点，不再依赖 sequenceBoxName）
// - wrap: checkbox
// 注意：删除冗余 boxIndex prop
```

### 单一数据源同步逻辑

#### Box 归属同步

```typescript
// BoxEditor 修改 actorKeys 时：
function handleUpdateBoxActorKeys(boxId: string, newActorKeys: string[]) {
  // 1. 更新 box.actorKeys（单一数据源）
  onUpdate({ actorKeys: newActorKeys });
  // 2. 反向同步：新增的参与者标记归属，移除的参与者清除归属
  // 注意：participant.sequenceBoxName 已废弃，无需同步
}

// ParticipantEditor 切换 box 归属时：
function handleUpdateBoxAssignment(boxId: string | null) {
  // 1. 从所有 box.actorKeys 中移除该 participant.id
  // 2. 若 boxId 不为 null，加入 boxId 对应的 box.actorKeys
  // 3. 不再更新 participant.sequenceBoxName（已废弃）
}
```

### 测试策略

| 测试用例 | 操作 | 期望结果 |
|---------|------|---------|
| ParticipantEditor 8 种类型 | 切换 sequenceActorType 为 'boundary' | 序列化输出 `boundary A` |
| BoxEditor 单一数据源 | 在 BoxEditor 勾选参与者 C | box.actorKeys 含 C；ParticipantEditor 中 C 的 box 归属显示同步 |
| MessageEditor activate/deactivate 互斥 | 勾选 activate 后勾选 deactivate | activate 自动取消 |
| MessageEditor central-connection | 选择 messageType=central-connection | edge.data.messageType='central-connection'，序列化输出 `A -->() B: msg`（输出格式统一为 `${source} ${arrow} ${target}` 含空格分隔；P2-NEW-4 修复：通过 messageType 下拉直接区分，不使用废弃的 centralConnection 字段） |
| NoteEditor 多参与者 | 多选 A,B | note.participantIds=['A','B']，序列化输出 `Note over A,B: text` |
| BlockEditor midBranches | 为 alt 块添加 else 分支 | block.midBranches 含 else 分支，序列化输出含 `else label` |
| BlockEditor rect color | 选择红色 | block.color='rgb(255,0,0)'，序列化输出 `rect rgb(255,0,0)` |

### 落地验证记录（B4.2）

**验证时间**: 2026-07-26
**验证人**: 独立子 Agent（不依赖任务汇报，以代码与设计文档为准）

#### 实现效果落地情况

| 期望效果 | 落地状态 | 说明 |
|---------|---------|------|
| ParticipantEditor 8 种类型 + label + wrap + box 归属 + links/properties 结构化编辑 | 已落地 | ACTOR_TYPE_OPTIONS 8 种；KeyValueEditor 替代 JSON textarea |
| ParticipantEditor 移除 create/destroy（P1-3 修复） | 已落地 | 代码中无 create/destroy 相关内容 |
| MessageEditor 29 种箭头 + activate/deactivate 互斥 + create/destroy 互斥 | 已落地 | handleActivateChange/handleDeactivateChange/handleCreateChange/handleDestroyChange 互斥实现 |
| NoteEditor participantIds 多选 + messageIndex 下拉 + 删除 noteIndex | 已落地 | handleToggleParticipant + messages prop 下拉 |
| BlockEditor 8 种类型（无 autonumber）+ rect color + midBranches + start/endMessage 下拉 + 删除 blockIndex | 已落地 | getMidBranchType 限定 alt→else, par/par-over→and, critical→option；handleStartMessageChange/handleEndMessageChange 双向校验 |
| BoxEditor rgba color + wrap + actorKeys 单一数据源 + 删除 boxIndex | 已落地 | parseRgba/rgbToHex/handleColorPick/handleAlphaChange 输出 rgba(r,g,b,a) |
| handleUpdateBoxAssignment 函数 | 已落地 | sequence-canvas.tsx:585-601 |
| handleUpdateBox 跨 box 同步移除新增参与者 | 已落地 | sequence-canvas.tsx:554-575 |
| 单一数据源：box.actorKeys | 已落地 | ParticipantEditor 反查 + handleUpdateBoxAssignment 同步 + handleUpdateBox 跨 box 移除 |
| 单一数据源：SequenceMessage.create/destroy | 已落地 | 仅 MessageEditor 编辑 |
| 单一数据源：note.participantIds | 已落地 | NoteEditor 多选 |

#### 文件清单落地情况

| 文件路径 | 操作 | 落地状态 |
|---------|------|---------|
| `packages/editor/src/components/sequence/participant-editor.tsx` | 修改 | 已落地 |
| `packages/editor/src/components/sequence/message-editor.tsx` | 修改 | 已落地 |
| `packages/editor/src/components/sequence/note-editor.tsx` | 修改 | 已落地 |
| `packages/editor/src/components/sequence/block-editor.tsx` | 修改 | 已落地 |
| `packages/editor/src/components/sequence/box-editor.tsx` | 修改 | 已落地 |
| `packages/editor/src/sequence/sequence-canvas.tsx` | 修改 | 已落地（handleUpdateBoxAssignment + 编辑器调用适配） |

#### 接口签名落地情况

| 接口 | 落地状态 | 偏差说明 |
|------|---------|---------|
| `ParticipantEditorProps` | 已落地（B2 偏差） | participant 类型从 MermaidNode 改为 SequenceParticipant（B2 修订） |
| `MessageEditorProps` | 已落地（B2 偏差） | message 类型从 MermaidEdge 改为 SequenceMessage（B2 修订） |
| `NoteEditorProps` | 已落地 | 删除 noteIndex，新增 messages prop |
| `BlockEditorProps` | 已落地 | 删除 blockIndex，新增 messages prop |
| `BoxEditorProps` | 已落地 | 删除 boxIndex |

#### 调用路径落地情况

| 调用路径 | 落地状态 |
|---------|---------|
| ParticipantEditor.onUpdateBoxAssignment → handleUpdateBoxAssignment → 更新 box.actorKeys | 已落地 |
| BoxEditor.toggleActor → onUpdate({ actorKeys }) → handleUpdateBox → 跨 box 同步移除 | 已落地 |
| MessageEditor create/destroy 互斥 → onUpdate({ create, destroy }) → handleUpdateMessage | 已落地 |
| NoteEditor messageIndex 下拉 → onUpdate({ messageIndex }) → handleUpdateNote | 已落地 |
| BlockEditor start/endMessage 校验 → onUpdate({ startMessage, endMessage }) → handleUpdateBlock | 已落地 |

#### 测试验证

- **editor typecheck**: 通过
- **editor test**: 448 个测试通过
- **serializer test**: 1065 个测试通过（未破坏 B4.1）

#### 验证结论

B4.2 实现完整且符合设计文档（含 B2 设计偏差修订），所有期望效果、文件清单、接口签名、调用路径全部落地。可标记为 `[已执行]`。

---

## B4.3：右键上下文菜单系统

> **状态**: [已执行]（2026-07-26 通过图论分析独立审查 + 448 editor 测试 + 1065 serializer 测试 + 双端 typecheck）

### 职责
实现右键菜单组件 + 5 类元素的新增处理函数。

### 文件清单

| 文件路径 | 操作 | 职责 |
|---------|------|------|
| `packages/editor/src/components/sequence/context-menu.tsx` | 新增 | 通用右键菜单组件（支持子菜单、分隔线、禁用态、边界检测、点击外部关闭） |
| `packages/editor/src/components/sequence/index.ts` | 修改 | 导出 ContextMenu / ContextMenuProps / ContextMenuItem |
| `packages/editor/src/sequence/sequence-canvas.tsx` | 修改 | onContextMenu 处理、新增 5 个 handleAddXxx 函数、handleOpenChartSettings、handleChartSettingsChange/Confirm/Cancel、buildCanvasMenu、buildElementMenu、ContextMenu 渲染、ChartSettings 面板 inline 渲染、SVG onContextMenu 空白处分支 |
| `packages/editor/src/sequence/participant-row.tsx` | 修改 | 新增 onContextMenu prop + 顶部/底部 actor 绑定 |
| `packages/editor/src/sequence/message-row.tsx` | 修改 | 新增 onContextMenu prop + `<g>` 绑定（普通 + 自环两分支） |
| `packages/editor/src/sequence/note-row.tsx` | 修改 | 新增 onContextMenu prop + `<g>` 绑定 |
| `packages/editor/src/sequence/block-frame.tsx` | 修改 | 新增 onContextMenu prop + `<g>` 绑定 |
| `packages/editor/src/sequence/box-frame.tsx` | 修改 | 新增 onContextMenu prop + `<g>` 绑定 |
| `packages/editor/src/styles.css` | 修改 | 补充 .context-menu-item-icon / .context-menu-item-arrow / [aria-haspopup] 样式 |

### 接口签名

#### ContextMenu 组件

```typescript
interface ContextMenuItem {
  /** 菜单项 ID */
  id: string;
  /** 显示文本 */
  label: string;
  /** 图标（可选） */
  icon?: React.ReactNode;
  /** 子菜单（可选） */
  submenu?: ContextMenuItem[];
  /** 点击回调（与 submenu 互斥） */
  onClick?: () => void;
  /** 是否禁用 */
  disabled?: boolean;
  /** 是否分隔线（为 true 时其他字段忽略） */
  separator?: boolean;
}

interface ContextMenuProps {
  /** 菜单项列表 */
  items: ContextMenuItem[];
  /** 菜单显示位置（屏幕坐标） */
  position: { x: number; y: number };
  /** 关闭回调 */
  onClose: () => void;
}

export function ContextMenu({ items, position, onClose }: ContextMenuProps): JSX.Element;
```

#### SequenceCanvas 新增处理函数

```typescript
// 在 SequenceCanvas 组件内新增：

/** 新增参与者（指定类型） */
function handleAddParticipantWithType(
  actorType: SequenceParticipantType,
  boxId?: string,
): void;

/** 新增消息（在指定消息索引后插入） */
function handleAddMessage(afterIndex?: number): void;

/** 新增 Note（在指定消息索引后插入） */
function handleAddNote(afterIndex?: number): void;

/** 新增块（指定类型，在指定消息索引范围创建） */
function handleAddBlock(
  type: SequenceBlockType,
  startMessage: number,
  endMessage: number,
): void;

/** 新增 Box */
function handleAddBox(): void;

/** 打开图表设置（autonumber/accTitle/accDescr） */
function handleOpenChartSettings(): void;

/** 右键事件处理（区分空白处 vs 元素） */
function handleContextMenu(event: React.MouseEvent, target?: {
  type: 'participant' | 'message' | 'note' | 'block' | 'box';
  id: string | number;
}): void;
```

### 右键菜单结构

```typescript
// 空白处右键菜单
function buildCanvasMenu(position: { x: number; y: number }): ContextMenuItem[] {
  return [
    {
      id: 'add-participant',
      label: '新增参与者',
      submenu: PARTICIPANT_TYPES.map(t => ({
        id: `add-participant-${t}`,
        label: t,
        onClick: () => handleAddParticipantWithType(t),
      })),
    },
    { id: 'add-message', label: '新增消息', onClick: () => handleAddMessage() },
    { id: 'add-note', label: '新增注释', onClick: () => handleAddNote() },
    {
      id: 'add-block',
      label: '新增块',
      submenu: BLOCK_TYPES.map(t => ({
        id: `add-block-${t}`,
        label: t,
        onClick: () => handleAddBlock(t, currentMessageIndex, messages.length),
      })),
    },
    { id: 'add-box', label: '新增 Box', onClick: () => handleAddBox() },
    { id: 'separator-1', label: '', separator: true },
    {
      id: 'chart-settings',
      label: '图表设置',
      onClick: () => handleOpenChartSettings(),
    },
  ];
}

// 元素右键菜单
function buildElementMenu(target: { type: string; id: string | number }): ContextMenuItem[] {
  return [
    {
      id: 'insert-after',
      label: '在此之后插入',
      submenu: [
        { id: 'insert-message', label: '消息', onClick: () => handleAddMessage(afterIndex) },
        { id: 'insert-note', label: '注释', onClick: () => handleAddNote(afterIndex) },
        // ... 块子菜单
      ],
    },
    { id: 'separator-1', label: '', separator: true },
    { id: 'delete', label: '删除', onClick: () => handleDelete(target.id) },
  ];
}
```

### 测试策略

| 测试用例 | 操作 | 期望结果 |
|---------|------|---------|
| 空白处右键 | 右键画布空白 | 弹出 6 项主菜单（含子菜单） |
| 元素右键 | 右键消息行 | 弹出"在此之后插入"+ 删除菜单 |
| 新增参与者 | 右键空白 → 新增参与者 → actor | 末尾追加 actor 节点 |
| 新增消息 | 右键空白 → 新增消息 | 末尾追加消息（默认 from/to） |
| 新增块 | 右键空白 → 新增块 → alt | 创建 alt 块覆盖当前消息到末尾 |
| 图表设置 | 右键空白 → 图表设置 | 弹出 autonumber/accTitle/accDescr 编辑面板 |

### 落地验证记录

**验证时间**: 2026-07-26
**验证人**: 独立子 Agent 图论分析 + 复审 + 双端 typecheck + 全量测试

#### 实现效果落地情况

| 期望效果 | 落地状态 | 验证证据 |
|---------|---------|---------|
| 通用 ContextMenu 组件（items prop 描述菜单结构） | 已落地 | context-menu.tsx line 26-121，items 数组驱动渲染 |
| 支持子菜单递归渲染（hover 展开） | 已落地 | SubMenuTrigger 组件 line 195-280 |
| 支持分隔线（separator: true） | 已落地 | MenuItemView line 151-153 |
| 支持禁用态（disabled: true） | 已落地 | MenuItemView line 158/175 |
| 屏幕坐标定位 + 边界检测防止超出视口 | 已落地 | line 77-85 Math.min 收敛 |
| 点击外部 / Escape 关闭 | 已落地 | line 88-103 mousedown + keydown 监听 |
| 5 类 handleAddXxx 函数 | 已落地 | sequence-canvas.tsx line 700/729/761/781/801 |
| handleOpenChartSettings | 已落地 | line 816-823 |
| handleContextMenu(event, target?) | 已落地 | line 849-859 |
| buildCanvasMenu（6 项主菜单） | 已落地 | line 871-917 |
| buildElementMenu（在此之后插入 + 删除） | 已落地 | line 925-1011 |
| 图表设置面板（autonumber/accTitle/accDescription） | 已落地 | inline 渲染 line 1619-1679 |
| 5 类元素 onContextMenu prop 传递链 | 已落地 | BoxFrame/BlockFrame/MessageRow/NoteRow/ParticipantRow 全部绑定 |
| SVG 空白处右键触发画布菜单 | 已落地 | line 1341-1352 isEmptyArea 分支 |
| 非空白非元素区域 preventDefault | 已落地 | line 1349-1351 else 分支 |
| Delete 键关闭右键菜单 | 已落地 | line 1067 setContextMenu(null) |

#### 文件清单落地情况

| 文件路径 | 操作 | 落地状态 |
|---------|------|---------|
| `packages/editor/src/components/sequence/context-menu.tsx` | 新增 | 已落地（281 行，含 SubMenuTrigger 子组件） |
| `packages/editor/src/components/sequence/index.ts` | 修改 | 已落地（导出 ContextMenu + 类型） |
| `packages/editor/src/sequence/sequence-canvas.tsx` | 修改 | 已落地（含 handleAddXxx / buildCanvasMenu / buildElementMenu / ChartSettings 面板） |
| `packages/editor/src/sequence/participant-row.tsx` | 修改 | 已落地（renderActorBox 绑定） |
| `packages/editor/src/sequence/message-row.tsx` | 修改 | 已落地（普通 + 自环两分支绑定） |
| `packages/editor/src/sequence/note-row.tsx` | 修改 | 已落地 |
| `packages/editor/src/sequence/block-frame.tsx` | 修改 | 已落地 |
| `packages/editor/src/sequence/box-frame.tsx` | 修改 | 已落地 |
| `packages/editor/src/styles.css` | 修改 | 已落地（icon/arrow/aria-haspopup 样式） |

#### 接口签名落地情况

| 签名 | 落地状态 | 验证 |
|------|---------|------|
| `ContextMenuItem` 接口 | 已落地 | context-menu.tsx line 26-41 字段完全一致 |
| `ContextMenuProps` 接口 | 已落地 | context-menu.tsx line 44-51 字段完全一致 |
| `handleAddParticipantWithType(actorType, boxId?)` | 已落地 | sequence-canvas.tsx line 700 |
| `handleAddMessage(afterIndex?)` | 已落地 | sequence-canvas.tsx line 729 |
| `handleAddNote(afterIndex?)` | 已落地 | sequence-canvas.tsx line 761 |
| `handleAddBlock(type, startMessage, endMessage)` | 已落地 | sequence-canvas.tsx line 781 |
| `handleAddBox()` | 已落地 | sequence-canvas.tsx line 801 |
| `handleOpenChartSettings()` | 已落地 | sequence-canvas.tsx line 816 |
| `handleContextMenu(event, target?)` | 已落地 | sequence-canvas.tsx line 849 |

**类型名差异说明**：设计文档写 `SequenceParticipantType`，serializer 实际类型为 `SequenceActorType`（types.ts）。实现使用 `SequenceActorType` 是正确的，设计文档术语需后续修订。

#### 调用路径落地情况

| 路径 | 落地状态 |
|------|---------|
| handleAddXxx → applySequenceCanvasChange → canvasEmitter.emitCanvasChange → onCanvasChange | 已落地（单向无循环） |
| handleContextMenu → setContextMenu → contextMenuItems useMemo → ContextMenu 渲染 | 已落地 |
| handleOpenChartSettings → setChartSettings → 面板渲染 → handleChartSettingsConfirm → applySequenceCanvasChange | 已落地 |
| 元素 onContextMenu → handleContextMenu(event, target) → setContextMenu | 已落地（5 类元素全链路） |
| SVG 空白 onContextMenu → handleContextMenu(event, undefined) → 画布菜单 | 已落地 |

#### 单一数据源验证

| 数据源 | 验证 |
|-------|------|
| box 归属通过 `box.actorKeys` 维护 | ✅ handleAddParticipantWithType line 712-716 |
| message 顺序通过 `message.sequence` 重排 | ✅ handleAddMessage line 750 |
| note 使用 `note.participantIds[0]` | ✅ handleAddNote line 767 |
| block 使用 `block.midBranches: []` | ✅ handleAddBlock line 790 |
| box 初始化 `box.wrap: false` | ✅ handleAddBox line 807 |
| 删除 participant 级联清理 messages + notes | ✅ buildElementMenu line 950-956 |
| 删除 message 走 validateAndToast 校验 | ✅ buildElementMenu line 959-960 |
| chartSettings 编辑态 vs 提交态分离 | ✅ line 253-258 + line 834-841 |

#### 图论分析验证

| 维度 | 验证结果 |
|------|---------|
| 数据流连通性 | ✅ 所有 handleAddXxx → applySequenceCanvasChange → onCanvasChange 路径完整 |
| 循环依赖检测 | ✅ 无循环依赖，useCallback deps 正确 |
| 单一数据源 | ✅ 全部符合 B4.1 类型层扩展 |
| 接口契约一致性 | ✅ ContextMenuItem / ContextMenuProps / handleAddXxx 签名与设计一致 |
| 元素右键菜单功能完整性 | ✅ 5 类元素全部绑定 onContextMenu |
| 边界处理 | ✅ 空图 fallback / 菜单边界检测 / 子菜单右边界回缩 |
| 事件冒泡处理 | ✅ handleContextMenu preventDefault + stopPropagation |

#### 修复历史

首轮图论分析发现 1 个 P0 + 2 个 P2 + 2 个 P3 问题，全部已修复并通过复审：

| 问题 | 严重度 | 修复内容 |
|------|-------|---------|
| BlockFrame 未绑定 onContextMenu | P0 | block-frame.tsx line 98 添加 `onContextMenu={onContextMenu}` |
| SVG 非空白处未 preventDefault | P2 | sequence-canvas.tsx line 1349-1351 添加 else 分支 |
| Delete 键不关闭右键菜单 | P2 | sequence-canvas.tsx line 1067 添加 `setContextMenu(null)` |
| 冗余三元式 `msgCount > 0 ? 0 : 0` | P3 | sequence-canvas.tsx line 874 改为 `const startMsg = 0;` |
| `as Node` 类型断言（3 处） | P3 | context-menu.tsx 改用 `instanceof Node` 类型守卫 |

#### 测试通过情况

- editor typecheck: PASS
- editor 测试: 448/448 PASS
- serializer 测试: 1065/1065 PASS
- web-editor typecheck: PASS
- vscode-extension typecheck: PASS

#### 验证结论

B4.3 实现完整符合设计文档，所有期望效果、文件清单、接口签名、调用路径全部落地。可标记为 `[已执行]`。

---

## B4.4：拖拽排序系统

> **状态**: [已执行]（2026-07-26 通过图论分析独立审查 + 448 editor 测试 + 1065 serializer 测试 + 四端 typecheck）
>
> **设计偏差修订记录**（2026-07-26）：
> 1. **架构模式修订**：原设计使用 `DragManager` 面向对象接口（startDrag/updateDrag/endDrag/getDragState），与项目已有 hook 模式（B3.4 实现的 `useSequenceReorder` / `useSequenceConnect`）不一致。按 code-standards.md §四.2「项目内风格统一」修订为 hook 模式，新增 4 个独立 hook 文件。
> 2. **数据模型修订**：原设计 `handleReorderMessages` / `deleteParticipant` 引用 B3.1 之前的旧数据模型（`edges` / `setMetadata` / `edge.data.sequence` / `e.source` / `e.target`），B3.1 已解耦为 `messages` / `notes` / `blocks` / `boxes` 独立字段。修订为新数据模型，统一通过 `applySequenceCanvasChange` 写入。
> 3. **副作用扩展**：原设计 `handleReorderMessages` 未同步 `notes.messageIndex` / `blocks.startMessage/endMessage/midBranches`，会导致重排后 Note/Block 错位。修订为同步所有相关索引。
> 4. **文件清单修订**：删除 `drag-manager.ts`，新增 4 个 hook 文件 + 1 个落点计算工具文件。

### 职责
实现 SVG 元素拖拽排序 + 落点计算 + 批量重排 + 副作用处理。

### 文件清单

| 文件路径 | 操作 | 职责 |
|---------|------|------|
| `packages/editor/src/sequence/drag-drop-index.ts` | 新增 | 落点计算纯函数（5 类 DragType 共用，基于 B3 LayoutResult） |
| `packages/editor/src/sequence/use-sequence-participant-reorder.ts` | 新增 | 参与者横向排序 hook（mousedown/mousemove/mouseup + Escape 取消） |
| `packages/editor/src/sequence/use-sequence-note-reorder.ts` | 新增 | Note 纵向排序 hook（同步 messageIndex） |
| `packages/editor/src/sequence/use-sequence-block-resize.ts` | 新增 | Block 上下边缘 resize hook（top/bottom 两种 edge） |
| `packages/editor/src/sequence/use-sequence-box-assign.ts` | 新增 | 参与者拖入/拖出 Box hook（基于 box.bounds 命中检测） |
| `packages/editor/src/sequence/use-sequence-reorder.ts` | 现有 | 消息排序 hook（B3.4 已实现，B4.4 扩展副作用同步） |
| `packages/editor/src/sequence/sequence-canvas.tsx` | 修改 | 接入 4 个新 hook + 扩展 handleReorderMessage 副作用 + 实现 4 个新 handleReorderXxx + 渲染拖拽指示线 |
| `packages/editor/src/sequence/participant-row.tsx` | 修改 | 新增 onReorderStart prop（参与者 mousedown 触发横向排序） |
| `packages/editor/src/sequence/message-row.tsx` | 修改 | 现有 grip 手柄保留（B3.4 已实现），无改动 |
| `packages/editor/src/sequence/note-row.tsx` | 修改 | 新增 onReorderStart prop（Note mousedown 触发纵向排序） |
| `packages/editor/src/sequence/block-frame.tsx` | 修改 | 新增 onResizeStart prop（上下边缘 mousedown 触发 resize） |
| `packages/editor/src/sequence/box-frame.tsx` | 修改 | Box 自身不触发拖拽，但需在画布层命中检测中作为 drop 目标（无 prop 改动，由 layout.boxLayouts 提供 bounds） |

### 接口签名

#### 拖拽类型与状态（共享）

```typescript
/** 拖拽类型（5 类，落点计算分发依据） */
type SequenceDragType =
  | 'participant-reorder'    // 参与者横向排序
  | 'message-reorder'        // 消息纵向排序（B3.4 已实现，B4.4 扩展副作用）
  | 'note-reorder'           // Note 纵向排序
  | 'block-resize-top'       // Block 上边缘 resize
  | 'block-resize-bottom'    // Block 下边缘 resize
  | 'participant-to-box';    // 参与者拖入/拖出 Box
```

#### 落点计算纯函数（drag-drop-index.ts）

```typescript
import type { LayoutResult } from './sequence-layout.js';

/** 判断点是否在 bounds 矩形内 */
export function isPointInBounds(
  pos: { x: number; y: number },
  bounds: { x: number; y: number; width: number; height: number },
): boolean;

/** 基于 Y 坐标计算消息索引（用于 block resize） */
export function calculateMessageIndexFromY(
  y: number,
  layout: LayoutResult,
): number;

/** 落点计算主入口（5 类 DragType 分发） */
export function calculateDropIndex(
  type: SequenceDragType,
  pos: { x: number; y: number },
  layout: LayoutResult,
): number | null;
```

#### 4 个新 hook 接口（与现有 useSequenceReorder/useSequenceConnect 对称）

```typescript
// use-sequence-participant-reorder.ts
export interface UseSequenceParticipantReorderOptions {
  /** 重排参与者回调（拖拽完成时调用） */
  onReorderParticipant: (participantId: string, fromIndex: number, toIndex: number) => void;
  /** 命中检测：SVG X 坐标 → 参与者 dropIndex（0..N） */
  hitTestParticipantDropIndex: (svgX: number) => number;
  /** 屏幕坐标 → SVG 坐标 */
  toSvgCoords: (clientX: number, clientY: number) => { x: number; y: number };
}

export interface UseSequenceParticipantReorderResult {
  dragState: ParticipantReorderDragState;
  startParticipantReorder: (participantId: string, participantIndex: number, clientX: number, clientY: number) => void;
}

// use-sequence-note-reorder.ts
export interface UseSequenceNoteReorderOptions {
  onReorderNote: (noteIndex: number, fromMessageIndex: number, toMessageIndex: number) => void;
  hitTestNoteDropIndex: (svgY: number) => number;
  toSvgCoords: (clientX: number, clientY: number) => { x: number; y: number };
}

export interface UseSequenceNoteReorderResult {
  dragState: NoteReorderDragState;
  startNoteReorder: (noteIndex: number, currentMessageIndex: number, clientX: number, clientY: number) => void;
}

// use-sequence-block-resize.ts
export interface UseSequenceBlockResizeOptions {
  onResizeBlock: (blockIndex: number, edge: 'top' | 'bottom', originalStart: number, originalEnd: number, newIndex: number) => void;
  hitTestMessageIndex: (svgY: number) => number;
  toSvgCoords: (clientX: number, clientY: number) => { x: number; y: number };
}

export interface UseSequenceBlockResizeResult {
  dragState: BlockResizeDragState;
  startBlockResize: (blockIndex: number, edge: 'top' | 'bottom', originalStart: number, originalEnd: number, clientX: number, clientY: number) => void;
}

// use-sequence-box-assign.ts
export interface UseSequenceBoxAssignOptions {
  onAssignBox: (participantId: string, targetBoxId: string | null) => void;
  /** 命中检测：SVG 坐标 → box.id（不在任何 box 内返回 null） */
  hitTestBox: (svgX: number, svgY: number) => string | null;
  toSvgCoords: (clientX: number, clientY: number) => { x: number; y: number };
}

export interface UseSequenceBoxAssignResult {
  dragState: BoxAssignDragState;
  startBoxAssign: (participantId: string, clientX: number, clientY: number) => void;
}
```

#### SequenceCanvas 新增/扩展处理函数

```typescript
/** 重排参与者顺序（更新 participants 数组顺序，box.actorKeys 顺序同步） */
function handleReorderParticipant(participantId: string, fromIndex: number, toIndex: number): void;

/** 重排消息顺序（B3.4 已实现基础逻辑，B4.4 扩展：同步 notes.messageIndex + blocks.startMessage/endMessage/midBranches） */
function handleReorderMessage(messageId: string, fromIndex: number, toIndex: number): void;

/** 重排 Note 位置（更新 note.messageIndex） */
function handleReorderNote(noteIndex: number, fromMessageIndex: number, toMessageIndex: number): void;

/** 调整 Block 范围（startMessage 或 endMessage，含 midBranches 范围一致性夹紧） */
function handleResizeBlock(blockIndex: number, edge: 'top' | 'bottom', originalStart: number, originalEnd: number, newIndex: number): void;

/** 拖拽参与者进入/离开 Box（单一数据源：box.actorKeys） */
function handleAssignBox(participantId: string, targetBoxId: string | null): void;
```

### 落点计算逻辑（依赖 B3 LayoutResult）

```typescript
import type { LayoutResult } from './sequence-layout.js';

/** 判断点是否在 bounds 矩形内 */
function isPointInBounds(
  pos: { x: number; y: number },
  bounds: { x: number; y: number; width: number; height: number },
): boolean {
  return pos.x >= bounds.x
      && pos.x <= bounds.x + bounds.width
      && pos.y >= bounds.y
      && pos.y <= bounds.y + bounds.height;
}

/** 基于 Y 坐标计算消息索引（用于 block resize） */
function calculateMessageIndexFromY(
  y: number,
  layout: LayoutResult,
): number | null {
  for (let i = 0; i < layout.messageLayouts.length; i++) {
    const msg = layout.messageLayouts[i];
    if (y < msg.bounds.y + msg.bounds.height / 2) return i;
  }
  return layout.messageLayouts.length;
}

function calculateDropIndex(
  type: DragType,
  pos: { x: number; y: number },
  layout: LayoutResult,
): number | null {
  switch (type) {
    case 'participant-reorder': {
      // 横向：基于 layout.participantLayouts[i].bounds.x 范围判断
      for (let i = 0; i < layout.participantLayouts.length; i++) {
        const bounds = layout.participantLayouts[i].bounds;
        if (pos.x < bounds.x + bounds.width / 2) return i;
      }
      return layout.participantLayouts.length;
    }
    case 'message-reorder': {
      // 纵向：基于 layout.messageLayouts[i].bounds.y 范围判断
      for (let i = 0; i < layout.messageLayouts.length; i++) {
        const bounds = layout.messageLayouts[i].bounds;
        if (pos.y < bounds.y + bounds.height / 2) return i;
      }
      return layout.messageLayouts.length;
    }
    case 'note-reorder': {
      // 纵向：基于 layout.noteLayouts[i].bounds.y 范围判断
      for (let i = 0; i < layout.noteLayouts.length; i++) {
        const bounds = layout.noteLayouts[i].bounds;
        if (pos.y < bounds.y + bounds.height / 2) return i;
      }
      return layout.noteLayouts.length;
    }
    case 'block-resize-top':
    case 'block-resize-bottom': {
      // 基于消息索引计算
      return calculateMessageIndexFromY(pos.y, layout);
    }
    case 'participant-to-box': {
      // 判断 pos 是否在某个 box.bounds 内
      for (const box of layout.boxLayouts) {
        if (isPointInBounds(pos, box.bounds)) return box.boxIndex;
      }
      return null;  // 不在任何 box 内
    }
  }
}
```

### 重排副作用处理

```typescript
function handleReorderMessages(dragId: string, dropIndex: number): void {
  // 1. 找到拖拽消息的原始索引
  const dragIndex = edges.findIndex(e => e.id === dragId);
  if (dragIndex === -1 || dragIndex === dropIndex) return;
  
  // 2. 重排 edges 数组
  const newEdges = [...edges];
  const [moved] = newEdges.splice(dragIndex, 1);
  newEdges.splice(dropIndex, 0, moved);
  
  // 3. 重排 sequence 字段（连续编号）
  newEdges.forEach((edge, i) => {
    edge.data.sequence = i;
  });
  
  // 4. 同步 notes.messageIndex
  const newNotes = notes.map(note => ({
    ...note,
    messageIndex: remapIndex(note.messageIndex, dragIndex, dropIndex),
  }));
  
  // 5. 同步 blocks.startMessage / endMessage / midBranches
  const newBlocks = blocks.map(block => {
    const newBlock = {
      ...block,
      startMessage: remapIndex(block.startMessage, dragIndex, dropIndex),
      endMessage: remapIndex(block.endMessage, dragIndex, dropIndex),
      midBranches: block.midBranches.map(b => ({
        ...b,
        startMessage: remapIndex(b.startMessage, dragIndex, dropIndex),
        endMessage: remapIndex(b.endMessage, dragIndex, dropIndex),
      })),
    };
    // 6. midBranches 范围一致性校验：跨块拖拽后 midBranches 可能超出父块范围
    // 若超出，将 midBranches 起止位置夹紧到父块范围内（避免渲染异常）
    newBlock.midBranches = newBlock.midBranches.map(mb => ({
      ...mb,
      startMessage: Math.max(mb.startMessage, newBlock.startMessage),
      endMessage: Math.min(mb.endMessage, newBlock.endMessage),
    }));
    return newBlock;
  });
  
  // 7. 更新 CanvasState + 序列化
  setEdges(newEdges);
  setMetadata({ notes: newNotes, blocks: newBlocks });
}

/** 索引重映射：原索引根据拖拽方向调整 */
function remapIndex(
  original: number,
  dragIndex: number,
  dropIndex: number,
): number {
  if (original === dragIndex) return dropIndex;
  if (dragIndex < dropIndex) {
    if (original > dragIndex && original <= dropIndex) return original - 1;
  } else {
    if (original >= dropIndex && original < dragIndex) return original + 1;
  }
  return original;
}
```

### 测试策略

| 测试用例 | 操作 | 期望结果 |
|---------|------|---------|
| 拖拽消息 2→5 | 拖拽第 2 条消息到第 5 位置 | sequence 重排为 0,1,2,3,4,5；notes/blocks 索引同步 |
| 拖拽参与者 1→3 | 拖拽第 1 个参与者到第 3 位置 | nodes 顺序重排；box.actorKeys 顺序同步 |
| 拖拽 block 上边缘 | 拖拽 alt 块上边缘从 msg2 到 msg4 | block.startMessage=4；校验不超出父块范围 |
| 拖拽参与者进 box | 拖拽参与者 C 进入 Box A | Box A.actorKeys 含 C |
| 拖拽参与者出 box | 拖拽参与者 C 离开 Box A | Box A.actorKeys 不含 C |
| 取消拖拽 | ESC 键 | 拖拽取消，无副作用 |

### 落地验证记录

**验证时间**: 2026-07-26
**验证人**: 独立子 Agent 图论分析 + 复审 + 四端 typecheck + 全量测试

#### 实现效果落地情况

| 期望效果 | 落地状态 | 验证证据 |
|---------|---------|---------|
| 5 类 DragType 拖拽支持（participant/message/note/block-resize/box-assign） | 已落地 | sequence-canvas.tsx line 1481-1503 4 个新 hook 调用 + line 1475 现有 useSequenceReorder 扩展 |
| 落点计算纯函数（5 类 DragType 分发） | 已落地 | drag-drop-index.ts calculateDropIndex + isPointInBounds + calculateMessageIndexFromY |
| 参与者横向排序 hook | 已落地 | use-sequence-participant-reorder.ts startParticipantReorder + dragState |
| Note 纵向排序 hook（同步 messageIndex） | 已落地 | use-sequence-note-reorder.ts startNoteReorder + onReorderNote 回调 |
| Block 上下边缘 resize hook | 已落地 | use-sequence-block-resize.ts startBlockResize + edge: 'top'\|'bottom' |
| 参与者拖入/拖出 Box hook | 已落地 | use-sequence-box-assign.ts startBoxAssign + hitTestBox |
| 消息重排副作用同步 notes.messageIndex | 已落地 | sequence-canvas.tsx line 1301 handleReorderMessage 含 remapIndex 同步逻辑 |
| 消息重排副作用同步 blocks.startMessage/endMessage/midBranches | 已落地 | handleReorderMessage 内 midBranches 范围一致性夹紧 |
| Block resize 范围校验（不超出父块） | 已落地 | handleResizeBlock line 1403 含 originalStart/originalEnd 夹紧 |
| Box 分配单一数据源（box.actorKeys） | 已落地 | handleAssignBox line 1448 委托 reassignParticipantBox 纯函数 |
| Alt+拖拽触发 Box 分配模式 | 已落地 | participant-row.tsx line 125 e.altKey 判断 + onBoxAssignMousedown 调用 |
| UI 帮助说明（tooltip） | 已落地 | participant-row.tsx line 116-118 tooltipText "拖拽：横向排序参与者 \| Alt+拖拽：拖入/拖出 Box" |
| 5 类拖拽指示器渲染 | 已落地 | sequence-canvas.tsx line 1845-1910 messageReorderIndicatorY / participantReorderIndicatorX / noteReorderIndicatorY / blockResizeIndicatorY / boxAssignHighlightBounds |
| Escape 取消拖拽 | 已落地 | 4 个 hook 均实现 keydown Escape 监听 + setDragState({type:'idle'}) |
| toSvgCoords 坐标转换 | 已落地 | 4 个 hook 共用 toSvgCoords prop（屏幕坐标 → SVG 坐标） |

#### 文件清单落地情况

| 文件路径 | 操作 | 落地状态 |
|---------|------|---------|
| `packages/editor/src/sequence/drag-drop-index.ts` | 新增 | 已落地（含 calculateDropIndex/isPointInBounds/calculateMessageIndexFromY 3 个纯函数） |
| `packages/editor/src/sequence/use-sequence-participant-reorder.ts` | 新增 | 已落地（dragState 状态机 + startParticipantReorder + mousemove/mouseup/Escape 监听） |
| `packages/editor/src/sequence/use-sequence-note-reorder.ts` | 新增 | 已落地（同步 messageIndex 副作用） |
| `packages/editor/src/sequence/use-sequence-block-resize.ts` | 新增 | 已落地（top/bottom 两种 edge + 范围夹紧） |
| `packages/editor/src/sequence/use-sequence-box-assign.ts` | 新增 | 已落地（二维命中检测 box.bounds） |
| `packages/editor/src/sequence/use-sequence-reorder.ts` | 现有 | 已落地（B3.4 基础 + B4.4 扩展副作用同步） |
| `packages/editor/src/sequence/sequence-canvas.tsx` | 修改 | 已落地（6 个 hook 调用 + 4 个 hitTest 函数 + 5 个 handle 函数 + reassignParticipantBox + 5 个拖拽指示器） |
| `packages/editor/src/sequence/participant-row.tsx` | 修改 | 已落地（ReorderGrip 接口 + onBoxAssignStart prop + Alt+拖拽 + tooltip 帮助） |
| `packages/editor/src/sequence/message-row.tsx` | 修改 | 已落地（B3.4 grip 保留，无新增改动） |
| `packages/editor/src/sequence/note-row.tsx` | 修改 | 已落地（onReorderStart prop + grip 手柄） |
| `packages/editor/src/sequence/block-frame.tsx` | 修改 | 已落地（onResizeStart prop + 上下边缘 resize 手柄） |
| `packages/editor/src/sequence/box-frame.tsx` | 修改 | 已落地（Box 自身不触发拖拽，由 layout.boxLayouts 提供 bounds 作为 drop 目标） |
| `packages/serializer/src/types.ts` | 修改 | 已落地（**P1-1 修复**：删除 SequenceParticipant.boxId 死字段，强制单一数据源） |
| `packages/serializer/src/parser/sequence/sequence-parser.ts` | 修改 | 已落地（**P1-1 修复**：移除 actorKeyToBoxId map 和 boxId 赋值） |

#### 接口签名落地情况

| 签名 | 落地状态 | 验证 |
|------|---------|------|
| `SequenceDragType` 联合类型（6 种） | 已落地 | drag-drop-index.ts + 4 个 hook 文件 |
| `isPointInBounds(pos, bounds)` | 已落地 | drag-drop-index.ts |
| `calculateMessageIndexFromY(y, layout)` | 已落地 | drag-drop-index.ts |
| `calculateDropIndex(type, pos, layout)` | 已落地 | drag-drop-index.ts（5 类分发） |
| `UseSequenceParticipantReorderOptions/Result` | 已落地 | use-sequence-participant-reorder.ts |
| `UseSequenceNoteReorderOptions/Result` | 已落地 | use-sequence-note-reorder.ts |
| `UseSequenceBlockResizeOptions/Result` | 已落地 | use-sequence-block-resize.ts |
| `UseSequenceBoxAssignOptions/Result` | 已落地 | use-sequence-box-assign.ts |
| `handleReorderParticipant(id, from, to)` | 已落地 | sequence-canvas.tsx line 1366 |
| `handleReorderMessage(id, from, to)` | 已落地 | sequence-canvas.tsx line 1301（含副作用同步） |
| `handleReorderNote(idx, fromMsg, toMsg)` | 已落地 | sequence-canvas.tsx line 1389 |
| `handleResizeBlock(idx, edge, origStart, origEnd, newIdx)` | 已落地 | sequence-canvas.tsx line 1403 |
| `handleAssignBox(participantId, targetBoxId)` | 已落地 | sequence-canvas.tsx line 1448 |
| `reassignParticipantBox(boxes, id, targetBoxId)` 纯函数 | 已落地 | sequence-canvas.tsx line 199（**P2-3 修复**：消除 handleUpdateBoxAssignment 与 handleAssignBox 代码重复） |

#### 调用路径落地情况

| 路径 | 落地状态 |
|------|---------|
| ParticipantRow onMouseDown → startParticipantReorder/startBoxAssign → mousemove → hitTest → mouseup → handleReorderParticipant/handleAssignBox → applySequenceCanvasChange | 已落地 |
| NoteRow onMouseDown → startNoteReorder → mousemove → hitTestMessageIndex → mouseup → handleReorderNote → applySequenceCanvasChange | 已落地 |
| BlockFrame onMouseDown（resize handle） → startBlockResize → mousemove → hitTestMessageIndex → mouseup → handleResizeBlock → applySequenceCanvasChange | 已落地 |
| MessageRow onMouseDown（B3.4 grip） → useSequenceReorder → mouseup → handleReorderMessage（含 notes/blocks 副作用同步） → applySequenceCanvasChange | 已落地 |
| 拖拽指示器渲染：dragState → useMemo 派生 indicator 坐标 → SVG `<line>`/`<rect>` 渲染 | 已落地（5 个指示器独立派生） |
| Escape 取消：window keydown → setDragState({type:'idle'}) → 指示器消失 + 无副作用 | 已落地（4 个 hook 共用模式） |

#### 单一数据源验证

| 数据源 | 验证 |
|-------|------|
| Box 归属通过 `box.actorKeys` 维护（非 `participant.boxId`） | ✅ **P1-1 修复**：删除 SequenceParticipant.boxId 死字段 + 移除 sequence-parser.ts 中 actorKeyToBoxId map |
| 参与者顺序通过 `participants` 数组顺序（非独立 index 字段） | ✅ handleReorderParticipant splice + 重新分配 sequence |
| 消息顺序通过 `message.sequence` 重排 | ✅ handleReorderMessage 重排后 forEach 重新分配 sequence |
| Note 位置通过 `note.messageIndex` | ✅ handleReorderNote 更新 messageIndex |
| Block 范围通过 `block.startMessage/endMessage` + midBranches | ✅ handleResizeBlock 更新主范围 + midBranches 夹紧 |
| 坐标转换通过 `toSvgCoords` 单一入口 | ✅ 4 个 hook 共用 toSvgCoords prop |

#### 图论分析验证

| 维度 | 验证结果 |
|------|---------|
| 数据流连通性 | ✅ 5 类拖拽 → 5 类 handle → applySequenceCanvasChange → onCanvasChange 路径完整 |
| 循环依赖检测 | ✅ 无循环依赖，hook 之间通过 callback 解耦 |
| 单一数据源 | ✅ Box 归属仅通过 `box.actorKeys`，参与者顺序仅通过数组顺序 |
| 接口契约一致性 | ✅ 4 个 hook 接口与 useSequenceReorder/useSequenceConnect 对称 |
| 副作用同步完整性 | ✅ 消息重排同步 notes.messageIndex + blocks.startMessage/endMessage/midBranches |
| 坐标系统一致性 | ✅ 4 个 hook 共用 toSvgCoords，screen → SVG 转换无歧义 |
| 事件监听清理 | ✅ 4 个 hook 在 mouseup/Escape 后统一 removeEventListener |
| 拖拽指示器独立性 | ✅ 5 个指示器独立 useMemo 派生，互不干扰 |
| 死字段清理 | ✅ SequenceParticipant.boxId 已删除，无残留引用 |

#### 修复历史

首轮图论分析发现 1 个 P1 + 2 个 P2 + 1 个 P3 问题，全部已修复并通过复审：

| 问题 | 严重度 | 修复内容 |
|------|-------|---------|
| `SequenceParticipant.boxId` 死字段违反单一数据源（与 `box.actorKeys` 双重表示 Box 归属） | P1 | types.ts 删除 boxId 字段；sequence-parser.ts 移除 actorKeyToBoxId map 和 boxId 赋值（line 126 注释保留说明） |
| 拖拽指示器 `<line>` 缺少 `strokeDasharray` 属性（实线 vs 虚线语义不清） | P2 | sequence-canvas.tsx line 1854/1872/1892 添加 `strokeDasharray="4,4"` |
| `handleUpdateBoxAssignment` 与 `handleAssignBox` 代码重复（违反"一个概念只表达一次"） | P2 | sequence-canvas.tsx line 199 提取 `reassignParticipantBox` 纯函数共用 |
| `hitTestDropIndex` 和 indicator 计算中冗余 `[...layout.messageLayouts].sort(...)` | P3 | 移除冗余 sort（`layout.messageLayouts` 已按 sequence 排序，无需重复排序） |

#### 测试通过情况

- editor typecheck: PASS
- editor 测试: 448/448 PASS
- serializer 测试: 1065/1065 PASS
- web-editor typecheck: PASS
- vscode-extension typecheck: PASS

#### 验证结论

B4.4 实现完整符合设计文档（含 4 项设计偏差修订），所有期望效果、文件清单、接口签名、调用路径全部落地。已修复 1 个 P1 + 2 个 P2 + 1 个 P3 问题。可标记为 `[已执行]`。

---

## B4.5：删除副作用处理 + 通用面板清理

> **状态**: [已执行]（2026-07-26 通过图论分析独立审查 8 维度 + 448 editor 测试 + 1065 serializer 测试 + 四端 typecheck）
>
> **设计偏差修订记录**（2026-07-26）：
> 1. **数据模型修订**：原设计 `deleteParticipant` / `deleteMessage` 引用 B3.1 之前的旧数据模型（`nodes.filter` / `edges.filter` / `edge.data.sequence` / `e.source` / `e.target` / `setMetadata({ notes, blocks, sequenceBoxes })`），B3.1 已解耦为 `participants` / `messages` / `notes` / `blocks` / `boxes` 独立字段。修订为新数据模型，统一通过 `applySequenceCanvasChange(changes)` 写入。
> 2. **handleDelete 签名修订**：原设计 `handleDelete(targetId: string | number)` 仅接收 id，需配合 `selection.type` 分发。修订为 `handleDelete(target: Selection)` 接收完整 Selection 对象（含 type + id），消除对外部 selection state 的依赖，便于在 buildElementMenu 和 Delete useEffect 共用。
> 3. **property-panel.tsx 已清理**：B3.1 解耦时已彻底清理 sequenceDiagram 分支（line 17 注释明确"sequenceDiagram 不使用 PropertyPanel"），无 SEQUENCE_MESSAGE_TYPE_OPTIONS 死代码残留。本任务无需修改该文件。
> 4. **handleAddParticipant 已修复**：B4.3 实现时已基于 sequenceActorType（line 701 `_shape === 'seq-actor' ? 'actor' : 'participant'`），无 `shape === 'rounded'` bug。本任务无需修改该函数。

### 职责
删除副作用统一处理 + 从通用 PropertyPanel 移除 sequence 分支 + 集成测试。

### 文件清单

| 文件路径 | 操作 | 职责 |
|---------|------|------|
| `packages/editor/src/sequence/sequence-canvas.tsx` | 修改 | 重构 handleDelete 统一处理副作用、移除 handleAddParticipant shape 映射 bug |
| `packages/editor/src/components/property-panel.tsx` | 修改 | 移除 sequenceDiagram 分支（删除 SEQUENCE_MESSAGE_TYPE_OPTIONS 等死代码） |

### 接口签名

#### 统一删除处理函数

```typescript
/** 删除元素（统一处理副作用） */
function handleDelete(targetId: string | number): void;

// 内部根据 selection.type 分发：
function deleteParticipant(id: string): void;
function deleteMessage(id: string): void;
function deleteNote(idx: number): void;
function deleteBlock(idx: number): void;
function deleteBox(idx: number): void;
```

#### 删除副作用处理

```typescript
function deleteParticipant(id: string): void {
  // 1. 删除参与者节点
  const newNodes = nodes.filter(n => n.id !== id);
  
  // 2. 删除相关消息（source 或 target 等于 id）
  const removedMessageIndices = new Set<number>();
  const newEdges = edges.filter((e, i) => {
    if (e.source === id || e.target === id) {
      removedMessageIndices.add(i);
      return false;
    }
    return true;
  });
  
  // 3. 重排剩余 message.sequence
  newEdges.forEach((edge, i) => { edge.data.sequence = i; });
  
  // 4. 删除相关 Note（participantIds 含 id）
  const newNotes = notes.filter(n => !n.participantIds.includes(id));
  
  // 5. 清理 box.actorKeys
  const newBoxes = boxes.map(b => ({
    ...b,
    actorKeys: b.actorKeys.filter(k => k !== id),
  }));
  
  // 6. 同步 notes/blocks 的 messageIndex（指向被删消息的调整为指向下一消息）
  // P3-NEW-4 修复一致性：deleteParticipant 同样需要过滤孤儿 notes/blocks
  const adjustedNotes = newNotes.map(note => ({
    ...note,
    messageIndex: adjustIndexAfterDeletion(note.messageIndex, removedMessageIndices),
  })).filter(note => note.messageIndex >= 0);  // 删除 messageIndex 变为 -1 的 Note（附着消息被删）
  const adjustedBlocks = blocks.map(block => ({
    ...block,
    startMessage: adjustIndexAfterDeletion(block.startMessage, removedMessageIndices),
    endMessage: adjustIndexAfterDeletion(block.endMessage, removedMessageIndices, true),
    midBranches: block.midBranches.map(b => ({
      ...b,
      startMessage: adjustIndexAfterDeletion(b.startMessage, removedMessageIndices),
      endMessage: adjustIndexAfterDeletion(b.endMessage, removedMessageIndices, true),
    })),
  })).filter(block => block.startMessage >= 0 && block.endMessage >= block.startMessage);  // 删除 startMessage 被标记为 -1 的孤儿块，保留合法空块
  
  setNodes(newNodes);
  setEdges(newEdges);
  setMetadata({ notes: adjustedNotes, blocks: adjustedBlocks, sequenceBoxes: newBoxes });
}

function deleteMessage(id: string): void {
  const removedIndex = edges.findIndex(e => e.id === id);
  if (removedIndex === -1) return;
  
  // 1. 删除消息
  const newEdges = edges.filter(e => e.id !== id);
  
  // 2. 重排 sequence
  newEdges.forEach((edge, i) => { edge.data.sequence = i; });
  
  // 3. 同步 notes/blocks 索引
  const removedIndices = new Set([removedIndex]);
  const newNotes = notes.map(note => ({
    ...note,
    messageIndex: adjustIndexAfterDeletion(note.messageIndex, removedIndices),
  })).filter(note => note.messageIndex >= 0);  // 删除 messageIndex 变为 -1 的 Note
  const newBlocks = blocks.map(block => ({
    ...block,
    startMessage: adjustIndexAfterDeletion(block.startMessage, removedIndices),
    endMessage: adjustIndexAfterDeletion(block.endMessage, removedIndices, true),
    midBranches: block.midBranches.map(b => ({
      ...b,
      startMessage: adjustIndexAfterDeletion(b.startMessage, removedIndices),
      endMessage: adjustIndexAfterDeletion(b.endMessage, removedIndices, true),
    })),
  })).filter(block => block.startMessage >= 0 && block.endMessage >= block.startMessage);  // P3-NEW-4 修复：仅删除 startMessage 被标记为 -1 的孤儿块，保留合法空块（endMessage === startMessage 是有效 Mermaid 语法，如 `alt A\nend`）
  
  setEdges(newEdges);
  setMetadata({ notes: newNotes, blocks: newBlocks });
}

function deleteBlock(idx: number): void {
  const block = blocks[idx];
  if (!block) return;
  
  // 语义明确化（P3 修复）：仅删除块结构，保留块内消息（消息转为顶层消息）
  // 理由：Mermaid 语义中 alt/loop 等块是消息的逻辑分组，删除块等于解散分组，
  //       不应连带删除块内消息（否则用户需要重新创建消息）
  // 若用户期望删除块内消息，应先删除消息再删除块
  
  // 1. 校验嵌套：若含子块，连同子块一起删除（子块是块结构，非消息）
  const childIndices = blocks
    .map((b, i) => i)
    .filter(i => i !== idx && isNestedBlock(blocks[i], block));
  
  const indicesToDelete = new Set([idx, ...childIndices]);
  const newBlocks = blocks.filter((_, i) => !indicesToDelete.has(i));
  
  // 2. notes.messageIndex 与 blocks.startMessage/endMessage 不需调整
  //    （块删除不影响消息索引，notes 仍附着原消息，其他块的 start/endMessage 仍指向相同消息）
  //    若被删块含 midBranches，midBranches 随块一起删除，无需单独处理
  
  setMetadata({ blocks: newBlocks });
}

function deleteBox(idx: number): void {
  // 1. 删除 Box（actorKeys 中的参与者自动"解绑"，无需额外处理，因为单一数据源是 box.actorKeys）
  const newBoxes = boxes.filter((_, i) => i !== idx);
  setMetadata({ sequenceBoxes: newBoxes });
}

/** 索引调整：被删索引之前的不变，之后的减 1；被删的根据 isEnd 标志处理 */
function adjustIndexAfterDeletion(
  original: number,
  removedIndices: Set<number>,
  isEnd: boolean = false,
): number {
  let adjustment = 0;
  for (const removed of removedIndices) {
    if (removed < original) {
      adjustment++;
    } else if (removed === original && !isEnd) {
      // startMessage 等于被删索引：标记为 -1，外层 filter 清理孤儿块
      return -1;
    } else if (removed === original && isEnd) {
      // P3-NEW-3 修复：endMessage 等于被删索引时保持 adjustment 不变，
      // return original - adjustment 使 endMessage 指向被删索引（变为不含该消息的排他终点）
      // 显式空块表达"不做任何调整"，避免 no-op 表达式语句的可读性歧义
    }
  }
  return original - adjustment;
}

/** 判断 child 是否是 parent 的嵌套子块 */
function isNestedBlock(child: SequenceBlockInfo, parent: SequenceBlockInfo): boolean {
  return child.startMessage >= parent.startMessage 
      && child.endMessage <= parent.endMessage
      && child !== parent;
}
```

#### 通用 PropertyPanel 清理

```typescript
// property-panel.tsx 中：
// 1. 删除 SEQUENCE_MESSAGE_TYPE_OPTIONS 常量
// 2. 删除 NodePropertyEditor 中的 sequenceDiagram 分支
// 3. 删除 EdgePropertyEditor 中的 sequenceDiagram 分支
// 4. 删除相关 import（如有）

// 保留：sequenceDiagram 仍出现在 diagramType 联合类型中，
// 但 PropertyPanel 不再为 sequenceDiagram 渲染任何编辑器
// （sequence 的属性编辑完全由 SequenceCanvas 的 5 件套负责）
```

#### handleAddParticipant 修复

```typescript
// 修复前（有 bug）：
function handleAddParticipant(shape: string) {
  const isActor = shape === 'rounded';  // seq-actor 的 shape 不是 'rounded'，bug
  // ...
}

// 修复后（基于 sequenceActorType）：
function handleAddParticipant(actorType: SequenceParticipantType) {
  const newNode: MermaidNode = {
    id: generateId(),
    type: 'sequenceParticipant',
    position: { x: 0, y: 0 },
    data: {
      label: `${actorType}_${nodes.length + 1}`,
      sequenceActorType: actorType,  // 直接使用 8 种类型之一
      // 不再设置 participantType（已废弃）
      // 不再设置 sequenceBoxName（已废弃）
    },
  };
  // ...
}
```

### 测试策略

| 测试用例 | 操作 | 期望结果 |
|---------|------|---------|
| 删除参与者 | 删除参与者 C（含消息/Note/Box 关联） | nodes/edges/notes/boxes 同步清理，sequence 重排 |
| 删除消息 | 删除第 3 条消息 | edges 重排 sequence，notes/blocks 索引同步，空块自动删除 |
| 删除块（含子块） | 删除含子块的 alt | 父块+子块一起删除 |
| 删除 Box | 删除 Box A | Box 删除，参与者自动解绑（box.actorKeys 单一数据源） |
| 通用面板清理 | 检查 PropertyPanel | sequenceDiagram 分支已移除，无死代码 |
| handleAddParticipant 修复 | 通过 NodeLibrary 添加 actor | sequenceActorType='actor'，序列化输出 `actor X` |

### 落地验证记录

**验证时间**: 2026-07-26
**验证人**: 独立子 Agent 图论分析 8 维度 + 四端 typecheck + 全量测试

#### 实现效果落地情况

| 期望效果 | 落地状态 | 验证证据 |
|---------|---------|---------|
| 统一 `handleDelete(target: Selection)` 函数 | 已落地 | sequence-canvas.tsx line 1006-1127 useCallback |
| deleteParticipant 级联清理 messages + notes + boxes.actorKeys | 已落地 | line 1010-1062（5 重清理） |
| deleteParticipant 重排 message.sequence（0..N 连续） | 已落地 | line 1025-1028 `.sort(...).map((m,i) => ({...m, sequence: i}))` |
| deleteParticipant 同步 notes.messageIndex + 清理孤儿 | 已落地 | line 1032-1037 adjustIndexAfterDeletion + filter `>= 0` |
| deleteParticipant 同步 blocks.startMessage/endMessage/midBranches + 清理孤儿块 | 已落地 | line 1039-1050（保留合法空块 `endMessage >= startMessage`） |
| deleteMessage 重排 sequence + 同步 notes/blocks 索引 + 清理孤儿 | 已落地 | line 1063-1099 |
| deleteBlock 含嵌套子块连带删除 | 已落地 | line 1103-1115 isNestedBlock + indicesToDelete Set |
| deleteBox 参与者自动解绑（单一数据源 box.actorKeys） | 已落地 | line 1116-1119 简单 filter |
| adjustIndexAfterDeletion isEnd=false 返回 -1（清理孤儿） | 已落地 | line 235-237 |
| adjustIndexAfterDeletion isEnd=true 保持 adjustment（保留合法空块） | 已落地 | line 238-241 + line 243 |
| isNestedBlock 嵌套判定（含 `child !== parent` 自引用防护） | 已落地 | line 255-264 |
| buildElementMenu "删除"菜单项调用统一 handleDelete | 已落地 | line 1182-1186 `onClick: () => handleDelete(target)` |
| Delete 键 useEffect 调用统一 handleDelete | 已落地 | line 1214 `handleDelete(selection)` |
| 消除两处重复的删除逻辑（闭包 + useEffect） | 已落地 | 删除原 line 1015-1044 闭包 + 原 line 1215-1247 useEffect 重复代码 |
| 源头拦截：validateAndToast 失败时不写入 | 已落地 | line 1057, 1096 显式 `return` |

#### 文件清单落地情况

| 文件路径 | 操作 | 落地状态 |
|---------|------|---------|
| `packages/editor/src/sequence/sequence-canvas.tsx` | 修改 | 已落地（新增 2 个纯函数 line 226-264 + 新增 handleDelete useCallback line 1006-1127 + 重构 buildElementMenu line 1135-1190 + 重构 Delete useEffect line 1205-1218，共消除 ~60 行重复代码） |
| `packages/editor/src/components/property-panel.tsx` | 修改 | 已落地（**B3.1 已完成**：line 17 注释明确"sequenceDiagram 不使用 PropertyPanel"，无 SEQUENCE_MESSAGE_TYPE_OPTIONS 死代码） |

#### 接口签名落地情况

| 签名 | 落地状态 | 验证 |
|------|---------|------|
| `handleDelete(target: Selection): void` | 已落地 | sequence-canvas.tsx line 1006（**签名修订**：从 `targetId: string\|number` 改为 `target: Selection`，便于共用） |
| `adjustIndexAfterDeletion(original, removedIndices, isEnd): number` | 已落地 | line 226 纯函数（ReadonlySet<number> 参数类型） |
| `isNestedBlock(child, parent): boolean` | 已落地 | line 255 纯函数 |
| deleteParticipant 内部逻辑（5 重清理 + 重排 + 同步） | 已落地 | line 1010-1062 与设计文档 line 1303-1349 一致 |
| deleteMessage 内部逻辑（重排 + 同步 + 清理孤儿） | 已落地 | line 1063-1099 与设计文档 line 1351-1380 一致 |
| deleteBlock 内部逻辑（嵌套子块连带删除） | 已落地 | line 1103-1115 与设计文档 line 1382-1404 一致 |
| deleteBox 内部逻辑（简单 filter） | 已落地 | line 1116-1119 与设计文档 line 1406-1410 一致 |

#### 调用路径落地情况

| 路径 | 落地状态 |
|------|---------|
| 右键菜单"删除" → buildElementMenu `onClick: () => handleDelete(target)` → 5 分支 → applySequenceCanvasChange → onCanvasChange | 已落地 |
| Delete 键 → useEffect keydown → `handleDelete(selection)` → 5 分支 → applySequenceCanvasChange → onCanvasChange | 已落地 |
| deleteParticipant → adjustIndexAfterDeletion（5 次：notes.messageIndex + blocks.startMessage + blocks.endMessage + midBranches.startMessage + midBranches.endMessage） | 已落地 |
| deleteMessage → adjustIndexAfterDeletion（5 次同上） | 已落地 |
| deleteBlock → isNestedBlock（遍历 blocks 收集 indicesToDelete） | 已落地 |

#### 单一数据源验证

| 数据源 | 验证 |
|-------|------|
| Box 归属通过 `box.actorKeys`（非 participant.boxId） | ✅ deleteParticipant line 1052-1054 filter actorKeys；deleteBox line 1119 简单 filter |
| 消息顺序通过 `message.sequence` 重排 | ✅ deleteParticipant line 1025-1028 + deleteMessage line 1070-1074 sort + map 重新分配 |
| notes.messageIndex 指向 message sequence | ✅ adjustIndexAfterDeletion 输入输出均基于 sequence 语义 |
| blocks.startMessage/endMessage/midBranches 同理 | ✅ startMessage 用 isEnd=false、endMessage 用 isEnd=true |
| 统一通过 `applySequenceCanvasChange(changes)` 写入 | ✅ 5 分支汇入 line 1124 统一出口 |

#### 图论分析验证（8 维度）

| 维度 | 验证结果 |
|------|---------|
| 数据流连通性 | ✅ 5 类元素删除 → applySequenceCanvasChange → onCanvasChange 路径完整，无断裂 |
| 循环依赖检测 | ✅ handleDelete ← buildElementMenu ← contextMenuItems 单向依赖；handleDelete ← Delete useEffect 单向依赖 |
| 单一数据源 | ✅ Box 归属统一 box.actorKeys，消息顺序统一 message.sequence 重排 |
| 副作用完整性 | ✅ 5 个分支与设计文档 line 1303-1410 伪代码逐行一致 |
| 边界处理 | ✅ 空数组、嵌套块、唯一消息删除、undefined 检查均覆盖 |
| 代码重复检测 | ✅ buildElementMenu 内无闭包 handleDelete 死代码，Delete useEffect 无重复删除逻辑 |
| 类型安全 | ✅ Selection/ContextMenuTarget 结构兼容，类型断言有运行时不变式保证 |
| 与 B4.4 一致性 | ✅ 副作用同步模式、box.actorKeys 单一数据源、纯函数提取原则均与 handleReorderMessage/handleReorderParticipant/handleAssignBox 一致 |

#### 优化建议（不阻塞，可作为后续改进）

| 建议 | 严重度 | 说明 |
|------|-------|------|
| deleteParticipant/deleteNote/deleteBox 可加"删除不存在 id"的显式检查，与 deleteMessage/deleteBlock 风格对称 | P3 | 实际不会触发（id 来自 selection），符合「不防御不可能发生的事」原则，可保持现状 |
| deleteMessage 的 `.slice().sort(...)` 中 sort 是冗余的（filter 后已按 sequence 顺序） | P3 | 与 handleReorderMessage line 1433 同款模式，保持一致性，可作为防御性编程保留 |

#### 测试通过情况

- editor typecheck: PASS
- editor 测试: 448/448 PASS
- serializer 测试: 1065/1065 PASS
- web-editor typecheck: PASS
- vscode-extension typecheck: PASS

#### 验证结论

B4.5 实现完整符合设计文档（含 4 项设计偏差修订），所有期望效果、文件清单、接口签名、调用路径全部落地。图论分析 8 维度全部通过，仅 2 个 P3 级别优化建议（不影响正确性）。可标记为 `[已执行]`。

**B4 全部完成**：B4.1 + B4.2 + B4.3 + B4.4 + B4.5 五个子模块全部 `[已执行]`，B4 完整编辑功能闭环达成。

---

## B4 L2 评审检查点

- [ ] B4.1 类型层扩展完整（4 个接口字段补全 + 2 个废弃字段；**注：MermaidEdgeData.create/destroy 字段扩展已前置到 B2，P1-1 修复**）
- [ ] B4.2 5 件套编辑器回调签名统一，冗余 prop 删除
- [ ] B4.3 右键菜单组件接口完整，5 类新增函数签名明确
- [ ] B4.4 拖拽管理器接口完整，落点计算依赖 B3 bounds
- [ ] B4.5 删除副作用覆盖 5 类元素，通用面板清理
- [ ] 模块边界：B4.1 在 serializer 包，B4.2-B4.5 在 editor 包
- [ ] 依赖链：B4.1 → B4.2 → B4.3 → B4.4 → B4.5，无循环依赖（**注：B4.1 不再依赖 B2 的 MermaidEdgeData.create/destroy 字段扩展，B2 已前置完成**）
- [ ] 单一数据源：box.actorKeys、sequenceActorType、SequenceBlockInfo.color 等
- [ ] 无 fallback 掩盖缺陷
- [ ] 无过渡期代码

## B4 L2 评审记录

### v1 评审（2026-07-01 05:50）

**评审结论**：通过

**评审要点**：
1. 5 个 L2 子模块按依赖链顺序划分，无循环依赖
2. B4.1 类型层扩展完整，覆盖 note 多参与者、block 中间分支、rect color、create/destroy、box wrap 五类字段（**注：v5 修订后 create/destroy 字段扩展前置到 B2，B4.1 仅覆盖 4 类字段**）
3. B4.2 编辑器补全明确单一数据源同步逻辑（box 归属、activate/deactivate 互斥）
4. B4.3 右键菜单组件支持子菜单、分隔线、禁用态，覆盖 5 类新增入口
5. B4.4 拖拽管理器基于 B3 bounds 计算落点，重排副作用覆盖 notes/blocks 索引同步
6. B4.5 删除副作用统一处理 5 类元素，含嵌套子块校验
7. 通用 PropertyPanel sequence 分支清理彻底，无死代码残留
8. handleAddParticipant shape 映射 bug 修复，统一基于 sequenceActorType

**修订历史**：
- v1（05:50）：L2 细化完成，5 个子模块按依赖链顺序定义
- v2（P2-NEW-4/P3-NEW-3/P3-NEW-4 修复）：
  - P2-NEW-4：B4.1/B4.2 测试用例修复——central-connection 测试从废弃的 `edge.centralConnection='forward'` + 错误语法 `A ()-->> B` 改为 `edge.data.messageType='central-connection'` + 正确语法 `A -->() B: msg`；MessageEditor 文件描述对齐 P0-2/P0-3
  - P3-NEW-3：B4.5 adjustIndexAfterDeletion no-op 表达式 `adjustment;` 改为显式空块 + 注释，消除可读性歧义
  - P3-NEW-4：B4.5 deleteMessage 块过滤从 `endMessage > startMessage`（误删合法空块）改为 `startMessage >= 0 && endMessage >= startMessage`（仅删孤儿块，保留合法空块如 `alt A\nend`）；deleteParticipant 同步补充孤儿 notes/blocks 过滤
- v3（验证子 Agent P1+P2 修复，10:55）：
  - P1（B4.1 文件清单遗漏）：新增 `parser/sequence/types.ts` 修改项（Message 接口 create/destroy/color 字段、Note 接口 participantIds 字段）；新增 `sequence-serializer.ts` 修改项（移除 createdActors/destroyedActors 独立输出避免双重输出）；补全 `sequence-db.ts` 修改描述（addNote 多参与者存储、rectStart color 独立字段、移除 participantType/sequenceBoxName 写入）
  - P1（废弃字段遗漏）：废弃字段表新增 GraphMetadata.createdActors/destroyedActors（单一数据源迁移到 edge.data.create/destroy）
  - P2（字段引用修正）：mapNoteToMetadata `note.participant` 改为 `note.actor.actor`（修正字段名引用，对齐 parser Note 类型实际字段）；mapBlockToMetadata color 字段来源说明改为 Message.color 新字段
  - P2（central-connection 输出格式统一）：B4.1/B4.2 测试用例输出格式统一为 `${source} ${arrow} ${target}` 含空格分隔（对齐 jison 语法 token 切分）
  - P2（create/destroy round-trip 语义等价）：测试用例描述补全"语义等价规范化"说明（独立语句 `create participant B` + 消息规范化为消息修饰符 `create A->>B: msg`，round-trip 基于语义等价而非字符串等价）
  - P2（DragType 冗余类型删除）：删除 'box-actor-reorder'（与 'participant-to-box' 语义重复）
  - P2（handleReorderMessages midBranches 范围校验）：增加 midBranches 起止位置夹紧到父块范围内的校验
  - P3（deleteBlock 语义明确化）：显式声明"仅删除块结构保留块内消息"，notes.messageIndex 不需调整
  - P3（箭头类型计数）：27→26 非 central + 3 central = 29 种统一
- v4（第二轮 serializer 层验证修复，P1-NEW-1/P2-1/P2-2/P2-3/P2-5/P2-4/P2-6 + P3-4/P3-5/P3-6/P3-8）：
  - P1-NEW-1：serializeMessage 返回类型从 `string` 改为 `string[]`（对齐 B2 设计和现有代码 `message-serializer.ts:62`，消除 B2/B4.1 返回类型不一致）
  - P2-1：B4.1 测试策略补充"全部 29 种箭头类型 round-trip"用例（4 组验证：基本箭头 8 种、双向箭头 2 种、异步箭头 16 种、中心连接 3 种），不依赖 B2 隐式覆盖
  - P2-2：central-connection-reverse 测试期望从 `A ()-- B: msg` 修正为 `A ()<-- B: msg`（含 < 字符）；central-connection-dual 从 `A ()-->() B: msg` 修正为 `A ()<-->() B: msg`（含两个 < 字符）
  - P2-3：B4.1 message-serializer.ts 文件清单描述明确"仅负责 create/destroy prefix 输出"，central-connection ARROW_SYNTAX 修复归 B2（B4.1 不重复 B2 任务）
  - P2-5：MermaidEdgeData 从 `interface` 改为 `type` 别名（满足 React Flow Edge 约束，对齐现有代码 `types.ts:716`）
  - P2-4/P2-6：serializeMessage 接口签名补充"移除 `?? '->>'` fallback" + "messageType 缺失抛错"（与 B2 一致，B4.1 同步落实）
  - P3-4：mapNoteToMetadata 移除 `??` fallback（违反禁止 fallback 原则）；sequence-db.ts addNote 统一存储到 Note.participantIds（无论单/多参与者）；Note 接口 participantIds 改为必填字段，废弃旧 actor 单参与者字段（消除双数据表示）
  - P3-5：mapAstToCanvasState 移除 centralConnection 透传（sequence-parser.ts:270 删除，对齐 P0-2/P0-3 决策）；AST 层 Message.centralConnection 保留（jison 解析时存储 LINETYPE 值 59/60/61，用于 sequence-db 内部状态）
  - P3-6：明确 MermaidNodeData.sequenceActorWrap 保留（participant 级别 wrap，与 SequenceBoxInfo.wrap 不同），ParticipantEditor 提供编辑入口
  - P3-8：constants.ts LINETYPE_TO_BLOCK_TYPE 中 PAR_OVER_START 映射从 `'par'` 修正为 `'par-over'`（对齐 SequenceBlockType 联合类型）
- v5（P1-1 修复：B4.1 类型层扩展前置到 B2）：
  - 背景：图论分析发现 B2 的 mapCanvasStateToAst 需从 edge.data.create/destroy 派生 createdActors/destroyedActors Map，但 MermaidEdgeData.create/destroy 字段扩展原归 B4.1（B4 阶段，B2 之后）。严格按 B1→B2→B3→B4 顺序实现时，B2 阶段无法完整实现派生逻辑（需消费尚未扩展的字段）
  - 修复：将 B4.1 的类型层扩展（MermaidEdgeData.create/destroy 字段定义）前置到 B2 阶段。B2 一次性完整实现 mapCanvasStateToAst（含 createdActors/destroyedActors 派生），B4.1 仅保留其他类型扩展 + create/destroy prefix 输出 + create/destroy checkbox UI
  - B4.1 文件清单变更：types.ts 修改描述从"扩展 5 个类型接口字段"改为"扩展 4 个类型接口字段"（移除 MermaidEdgeData.create/destroy）；sequence-parser.ts 修改描述明确"create/destroy → edge.data.create/destroy 映射与移除 createdActors/destroyedActors 写入 GraphMetadata 由 B2 负责"
  - MermaidEdgeData 扩展小节：新增 P1-1 修复说明块，明确"字段扩展由 B2 实现，B4.1 仅供参考契约"
  - mapMessageToEdge 函数：补充注释"字段定义由 B2 扩展（P1-1 修复）"
  - 废弃字段表：新增"废弃执行"列，明确 GraphMetadata.createdActors/destroyedActors 废弃执行归 B2
  - 评审检查点：B4.1 类型层扩展从"5 个接口字段补全"改为"4 个接口字段补全"
  - 一致性：本修复同步更新 RTM、详细设计文档、架构设计文档、B2 设计文档、B4 设计文档、B4-L2 子功能细化文档（6 份文档同步）

**完成标志**：B4 L1 + L2 设计完成，可进入 B5（集成验证闭环）设计。
