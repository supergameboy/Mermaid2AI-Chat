# B4 L2 子功能细化 设计文档

## 状态
[未执行]

## 背景

B4 L1 已通过评审（2026-07-01 05:47），确认 4 个决策：
- 决策1 方案B：右键菜单+工具栏（新增入口）
- 决策2 方案B：一次性全补全（数据模型+单一数据源）
- 决策3 方案C：完整拖拽排序（顺序调整+副作用）
- 决策4 方案B：移除通用面板 sequence 分支（架构清理）

L2 按依赖链顺序划分为 B4.1-B4.5 五个子模块。本文档细化每个子模块的接口签名、实现细节、文件清单、测试策略。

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

---

## B4.3：右键上下文菜单系统

### 职责
实现右键菜单组件 + 5 类元素的新增处理函数。

### 文件清单

| 文件路径 | 操作 | 职责 |
|---------|------|------|
| `packages/editor/src/components/sequence/context-menu.tsx` | 新增 | 通用右键菜单组件 |
| `packages/editor/src/sequence/sequence-canvas.tsx` | 修改 | onContextMenu 处理、新增 5 个 handleAddXxx 函数、handleOpenChartSettings |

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

---

## B4.4：拖拽排序系统

### 职责
实现 SVG 元素拖拽排序 + 落点计算 + 批量重排 + 副作用处理。

### 文件清单

| 文件路径 | 操作 | 职责 |
|---------|------|------|
| `packages/editor/src/sequence/drag-manager.ts` | 新增 | 拖拽管理器（落点计算、指示线、状态管理） |
| `packages/editor/src/sequence/sequence-canvas.tsx` | 修改 | 接入拖拽、实现 5 个 handleReorderXxx |
| `packages/editor/src/sequence/participant-row.tsx` | 修改 | draggable（横向） |
| `packages/editor/src/sequence/message-row.tsx` | 修改 | draggable（纵向） |
| `packages/editor/src/sequence/note-row.tsx` | 修改 | draggable（纵向） |
| `packages/editor/src/sequence/block-frame.tsx` | 修改 | 上下边缘拖拽（resize） |
| `packages/editor/src/sequence/box-frame.tsx` | 修改 | 接收 participant 拖入/拖出 |

### 接口签名

#### DragManager

```typescript
/** 拖拽类型 */
type DragType = 'participant-reorder' | 'message-reorder' | 'note-reorder'
              | 'block-resize-top' | 'block-resize-bottom'
              | 'participant-to-box';  // 拖拽参与者进/出 box（统一类型，不冗余区分 box-actor-reorder）

/** 拖拽状态 */
interface DragState {
  type: DragType;
  /** 拖拽元素 ID */
  dragId: string | number;
  /** 起始位置（画布坐标） */
  startPos: { x: number; y: number };
  /** 当前位置（画布坐标） */
  currentPos: { x: number; y: number };
  /** 落点索引（实时计算） */
  dropIndex: number | null;
}

/** 拖拽管理器接口 */
interface DragManager {
  /** 开始拖拽 */
  startDrag(type: DragType, id: string | number, pos: { x: number; y: number }): void;
  /** 更新拖拽位置（实时计算落点，requestAnimationFrame 节流） */
  updateDrag(pos: { x: number; y: number }): void;
  /** 结束拖拽（执行重排） */
  endDrag(): void;
  /** 取消拖拽 */
  cancelDrag(): void;
  /** 当前拖拽状态（用于渲染指示线） */
  getDragState(): DragState | null;
}

/** 落点计算函数（基于 B3 LayoutResult 的有序数组） */
function calculateDropIndex(
  type: DragType,
  pos: { x: number; y: number },
  layout: LayoutResult,
): number | null;
```

#### SequenceCanvas 新增处理函数

```typescript
/** 重排参与者顺序 */
function handleReorderParticipants(
  dragId: string,
  dropIndex: number,
): void;

/** 重排消息顺序（同步 notes/blocks 的 messageIndex/startMessage/endMessage） */
function handleReorderMessages(
  dragId: string,
  dropIndex: number,
): void;

/** 重排 Note 位置（更新 messageIndex） */
function handleReorderNotes(
  dragIndex: number,
  dropIndex: number,
): void;

/** 调整 Block 范围（startMessage 或 endMessage） */
function handleResizeBlock(
  blockIndex: number,
  edge: 'top' | 'bottom',
  newIndex: number,
): void;

/** 拖拽参与者进入/离开 Box */
function handleReorderBoxActors(
  participantId: string,
  targetBoxId: string | null,
): void;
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

---

## B4.5：删除副作用处理 + 通用面板清理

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
