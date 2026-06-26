# M2 sequence 模块 设计文档

> **类型引用说明**: 本模块所有核心类型（SequenceArrowType / SequenceBlockType / SequenceParticipantInfo / SequenceBlockInfo / SequenceNoteInfo / MermaidNodeData / MermaidEdgeData / GraphMetadata 等）统一从 `packages/serializer/src/types.ts`（M0 定义）引用，**不重新定义**。本模块仅保留 sequence 专用的 AST 层类型（SequenceAST / Actor / Message / Note / Box / AddMessageParams）和编辑器组件 Props。

## 状态
[未执行]

## 背景

M2 是全量重构的第二个图表类型模块。sequenceDiagram 是时序图，与 flowchart 的图结构不同：
- 参与者（actor/participant/boundary/collections/control/database/entity/queue）按水平方向排列
- 消息按时间顺序从上到下排列
- 支持 autonumber 自动编号
- 支持 activate/deactivate 激活状态
- 支持 Note 注释（left of/right of/over）
- 支持 6 种块结构：alt/else、opt、loop、par/and、critical/option、break
- 支持 rect 背景色块
- 支持 box 参与者分组
- 支持 create/destroy 参与者生命周期
- 支持 links/properties 参与者属性
- 支持 14+ 种箭头类型（solid/dotted × filled/open/cross/point + bidirectional）

当前项目问题（P0 架构缺陷）：
1. **blocks/notes round-trip 丢失** — 解析器提取 `metadata.blocks`/`metadata.notes`，序列化器完全忽略
2. 箭头类型仅 4 种（solid/dashed × filled/open），官方 14+ 种
3. 缺 activate/deactivate 激活状态序列化
4. 缺 autonumber 自动编号
5. 缺 create/destroy 参与者生命周期
6. 缺 box 参与者分组
7. 缺 links/properties 参与者属性
8. 缺 rect 背景色块
9. 缺 6 种块结构（alt/opt/loop/par/critical/break）的完整支持
10. 缺 Note 注释的完整支持

## L1 设计分析

### 核心设计目标

1. **标准形式识别** — 使用官方 sequenceDiagram.jison 解析，覆盖全部语法
2. **标准形式渲染** — 时序图专用渲染（参与者生命线 + 消息箭头 + 块结构 + Note）
3. **完整编辑功能** — autonumber/activate/deactivate/Note/blocks/box/create/destroy/links/properties 全部可编辑
4. **Round-trip 等价** — 代码→画布→代码 语义等价（含 blocks/notes/activate）

### 设计决策

#### 决策1：jison 解析器集成方式 = 方案B 移植官方 SequenceDB

- **决策**：复制官方 `sequenceDb.ts` 到本项目，适配为 TypeScript 严格模式
- **依据**：与 M1 决策1 一致（L0 决策1 + institution.md 第1章第4条）
- **实现要点**：
  - 移除 getConfig 依赖（使用默认配置或注入配置）
  - 移除 document/Option 依赖（parseBoxData 颜色校验改为纯函数）
  - 保留 LINETYPE/ARROWTYPE/PLACEMENT 常量
  - 保留 addActor/addMessage/addSignal/addNote/addLinks/addALink/addProperties/addBox/apply 逻辑
  - 保留 ImperativeState 状态管理
  - 适配为 TypeScript 严格模式

#### 决策2：时序图渲染方式 = 方案B 专用 SequenceCanvas（非 React Flow）

- **决策**：时序图使用专用渲染组件（不使用 React Flow）
- **依据**：
  - 时序图是时间轴布局（参与者水平 + 消息垂直），与 React Flow 的自由布局不匹配
  - 官方 mermaid 也是专用渲染器（sequenceRenderer.ts）
  - institution.md 第1章第4条：做最对的，不做最简单的
- **实现要点**：
  - 参与者按水平方向自动布局（dagre 或自研等距布局）
  - 消息按时间顺序垂直排列
  - 生命线用虚线绘制
  - 块结构用背景色矩形包裹
  - Note 用独立矩形渲染
  - 仍保留 CanvasState 作为数据模型（nodes=参与者, edges=消息, metadata=blocks/notes/boxes）

#### 决策3：编辑 UI = 方案B 完整编辑面板

- **决策**：PropertyPanel 提供完整编辑 UI
- **依据**：与 M1 决策4 一致（用户要求"必须保证编辑功能完整完善"）
- **实现要点**：
  - 参与者编辑：name/description/type/box/links/properties
  - 消息编辑：from/to/message/arrowType/activate/autonumber
  - Note 编辑：actor/placement/message
  - 块结构编辑：type/label/nested
  - box 编辑：name/color/actorKeys
  - autonumber 开关
  - create/destroy 标记

## 文件清单

### 新增文件

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/src/parser/sequence/sequence-db.ts` | 新增 | SequenceDB 等价实现（addActor/addMessage/addSignal/addNote/addLinks/addProperties/addBox/apply），移除 DOM 依赖 | serializer |
| `packages/serializer/src/parser/sequence/sequence-parser.ts` | 新增 | sequence 解析器入口，调用 jison parser + SequenceDB，输出 SequenceAST | serializer |
| `packages/serializer/src/parser/sequence/types.ts` | 新增 | Actor/Message/Note/Box/AddMessageParams 类型定义（从官方 types.ts 移植） | serializer |
| `packages/serializer/src/parser/sequence/constants.ts` | 新增 | LINETYPE/ARROWTYPE/PLACEMENT/PARTICIPANT_TYPE 常量 | serializer |
| `packages/serializer/src/ast/sequence-ast.ts` | 新增 | SequenceAST 类型定义 | serializer |
| `packages/serializer/src/serializer/sequence/sequence-serializer.ts` | 新增 | sequence 序列化器，CanvasState → Mermaid 代码 | serializer |
| `packages/serializer/src/serializer/sequence/participant-serializer.ts` | 新增 | 参与者序列化（participant/actor + as 别名 + box 分组） | serializer |
| `packages/serializer/src/serializer/sequence/message-serializer.ts` | 新增 | 消息序列化（from + arrow + to + message + activate） | serializer |
| `packages/serializer/src/serializer/sequence/note-serializer.ts` | 新增 | Note 序列化（Note left of/right of/over） | serializer |
| `packages/serializer/src/serializer/sequence/block-serializer.ts` | 新增 | 块结构序列化（alt/opt/loop/par/critical/break + rect） | serializer |
| `packages/serializer/src/serializer/sequence/index.ts` | 新增 | sequence 序列化器入口 | serializer |
| `packages/serializer/test/fixtures/sequence/` | 新增目录 | 官方 sequence 示例测试数据 | serializer |
| `packages/serializer/test/sequence-parser.test.ts` | 新增 | sequence 解析器行为验证测试 | serializer |
| `packages/serializer/test/sequence-serializer.test.ts` | 新增 | sequence 序列化器行为验证测试 | serializer |
| `packages/serializer/test/sequence-round-trip.test.ts` | 新增 | sequence round-trip 等价测试 | serializer |
| `packages/editor/src/sequence/` | 新增目录 | sequence 专用渲染目录 | editor |
| `packages/editor/src/sequence/sequence-canvas.tsx` | 新增 | sequence 专用画布（替代 React Flow） | editor |
| `packages/editor/src/sequence/participant-row.tsx` | 新增 | 参与者行组件（水平排列 + 生命线） | editor |
| `packages/editor/src/sequence/message-row.tsx` | 新增 | 消息行组件（箭头 + 标签 + 激活条） | editor |
| `packages/editor/src/sequence/note-row.tsx` | 新增 | Note 行组件 | editor |
| `packages/editor/src/sequence/block-frame.tsx` | 新增 | 块结构框架组件（alt/loop/par 等） | editor |
| `packages/editor/src/sequence/box-frame.tsx` | 新增 | box 分组框架组件 | editor |
| `packages/editor/src/sequence/lifeline.tsx` | 新增 | 生命线组件（虚线） | editor |
| `packages/editor/src/sequence/activation-bar.tsx` | 新增 | 激活条组件 | editor |
| `packages/editor/src/sequence/index.ts` | 新增 | sequence 渲染组件注册表 | editor |
| `packages/editor/src/components/sequence/` | 新增目录 | sequence 专用 UI 组件目录 | editor |
| `packages/editor/src/components/sequence/participant-editor.tsx` | 新增 | 参与者编辑面板 | editor |
| `packages/editor/src/components/sequence/message-editor.tsx` | 新增 | 消息编辑面板 | editor |
| `packages/editor/src/components/sequence/note-editor.tsx` | 新增 | Note 编辑面板 | editor |
| `packages/editor/src/components/sequence/block-editor.tsx` | 新增 | 块结构编辑面板 | editor |
| `packages/editor/src/components/sequence/box-editor.tsx` | 新增 | box 编辑面板 | editor |
| `packages/editor/src/components/sequence/index.ts` | 新增 | sequence UI 组件注册表 | editor |

### 修改文件

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/src/types.ts` | 修改 | M0 已统一定义 SequenceArrowType（26+ 种）/ SequenceBlockType / SequenceParticipantInfo / SequenceBlockInfo / SequenceNoteInfo / MermaidNodeData / MermaidEdgeData / GraphMetadata。sequence 模块不修改此文件，仅 import 引用 | serializer |
| `packages/serializer/src/index.ts` | 修改 | 导出 sequence 解析器/序列化器入口 | serializer |
| `packages/editor/src/canvas.tsx` | 修改 | sequenceDiagram 路由到 SequenceCanvas（非 GraphCanvas） | editor |
| `packages/editor/src/components/property-panel.tsx` | 修改 | 集成 sequence 专用编辑面板 | editor |

### 删除文件

| 文件路径 | 操作 | 原因 |
|---------|------|------|
| `packages/editor/src/nodes/sequence-nodes.tsx` | 删除 | 旧 React Flow 节点，被 sequence/ 专用渲染替换 |
| `packages/editor/src/edges/sequence-edge.tsx` | 删除 | 旧 React Flow 边，被 sequence/ 专用渲染替换 |
| `packages/editor/src/layouts/sequence-layout.ts` | 删除 | 旧 React Flow 布局，被 sequence/ 专用布局替换 |

## 调用路径

### 解析流程（代码 → 画布）

```
用户输入 Mermaid 代码
    ↓ parseMermaid(code) 入口
sequence-parser.ts parseSequence(source)
    ↓ 调用
jison 生成的 sequence-parser.js parser.parse(source)
    ↓ jison 调用 yy.apply(AddMessageParams[]) 批量处理
SequenceDB.apply(param)
    ↓ 分发到 addActor/addMessage/addSignal/addNote/addLinks/addProperties/addBox
SequenceDB 状态收集
    - actors: Map<string, Actor>
    - messages: Message[]
    - notes: Note[]
    - boxes: Box[]
    - createdActors/destroyedActors: Map<string, number>
    ↓ getActors()/getMessages()/getNotes()/getBoxes()
SequenceAST { actors, messages, notes, boxes, createdActors, destroyedActors, sequenceNumbersEnabled, accTitle, accDescr }
    ↓ sequence-parser.ts 映射逻辑
CanvasState (GraphCanvasState with diagramType='sequenceDiagram')
    - nodes: MermaidNode[]（参与者，含 type/box/links/properties）
    - edges: MermaidEdge[]（消息，含 messageType/sequence/activate）
    - metadata.participants: SequenceParticipantInfo[]
    - metadata.blocks: SequenceBlockInfo[]（alt/opt/loop/par/critical/break/rect）
    - metadata.notes: SequenceNoteInfo[]
    - metadata.boxes: SequenceBoxInfo[]
    - metadata.autonumber: boolean
    - metadata.createdActors/destroyedActors
```

### 序列化流程（画布 → 代码）

```
CanvasState (GraphCanvasState with diagramType='sequenceDiagram')
    ↓ serializeMermaid(canvas) 入口
sequence-serializer.ts serializeSequence(canvas)
    ↓ 分发到
1. header-serializer: "sequenceDiagram\n"
2. autonumber-serializer: "autonumber\n" (若启用)
3. box-serializer: "box rgb(255,0,0) Box1\n  participant...\nend\n"
4. participant-serializer: "participant A as Alice\n" / "actor B\n"
5. message-serializer: 按时间顺序遍历 messages
   - 普通消息: "A->>B: message\n"
   - activate: "activate A\n" / "deactivate A\n"
   - create: "create participant C\n"
   - destroy: "destroy C\n"
   - Note: "Note left of A: note text\n"
   - 块结构: "alt desc\n  ...\nelse desc\n  ...\nend\n"
    ↓ 合并
Mermaid 代码字符串
```

### 编辑流程（UI 操作 → 画布 → 代码）

```
用户在 SequenceCanvas 编辑
    ↓ onAddParticipant/onUpdateMessage/onAddNote/onAddBlock/onToggleAutonumber
sequence-canvas.tsx 回调
    ↓ 更新 CanvasState
onCanvasEdit(snapshot)
    ↓ 同时触发 mermaidCode 重算
serializeMermaid(canvas)
    ↓ CodeEditor 显示新代码
```

## 接口签名

### sequence-parser.ts

```typescript
/**
 * sequence 解析器
 * 单一职责：将 Mermaid sequenceDiagram 代码解析为 CanvasState
 */
import type { CanvasState, ParseError } from '../../types.js';

export interface SequenceParseResult {
  success: boolean;
  canvas: CanvasState;
  errors: ParseError[];
}

/** 解析 sequenceDiagram 代码为 CanvasState */
export function parseSequence(source: string): SequenceParseResult;
```

### sequence-db.ts

```typescript
/**
 * SequenceDB — 官方 sequenceDb.ts 的纯 TypeScript 移植
 * 单一职责：jison parser 调用此类的实例方法收集 AST 数据
 */
import type { Actor, AddMessageParams, Box, Message, Note } from './types.js';

export class SequenceDB {
  /** 添加参与者（jison 调用） */
  addActor(
    id: string,
    name: string,
    description: { text: string; wrap?: boolean | null; type: string },
    type: string,
    metadata?: unknown
  ): void;

  /** 添加消息（jison 调用） */
  addMessage(
    idFrom: Message['from'],
    idTo: Message['to'],
    message: { text: string; wrap?: boolean },
    answer: Message['answer']
  ): void;

  /** 添加信号（jison 调用） */
  addSignal(
    idFrom?: Message['from'],
    idTo?: Message['to'],
    message?: { text: string; wrap: boolean },
    messageType?: number,
    activate?: boolean,
    centralConnection?: number
  ): boolean;

  /** 添加 Note（jison 调用） */
  addNote(
    actor: { actor: string },
    placement: Message['placement'],
    message: { text: string; wrap?: boolean }
  ): void;

  /** 添加参与者链接（jison 调用） */
  addLinks(actorId: string, text: { text: string }): void;

  /** 添加单个链接（jison 调用） */
  addALink(actorId: string, text: { text: string }): void;

  /** 添加参与者属性（jison 调用） */
  addProperties(actorId: string, text: { text: string }): void;

  /** 添加 box（jison 调用） */
  addBox(data: { text: string; color: string; wrap: boolean }): void;

  /** 批量应用操作（jison 调用） */
  apply(param: AddMessageParams | AddMessageParams[]): void;

  /** 启用自动编号 */
  enableSequenceNumbers(): void;

  /** 禁用自动编号 */
  disableSequenceNumbers(): void;

  /** 获取解析后的完整数据 */
  getData(): SequenceAST;
}

/** sequence 解析后的 AST */
export interface SequenceAST {
  actors: Map<string, Actor>;
  messages: Message[];
  notes: Note[];
  boxes: Box[];
  createdActors: Map<string, number>;
  destroyedActors: Map<string, number>;
  sequenceNumbersEnabled: boolean;
  accTitle: string | undefined;
  accDescr: string | undefined;
}
```

### sequence-serializer.ts

```typescript
/**
 * sequence 序列化器
 * 单一职责：将 CanvasState 序列化为 Mermaid sequenceDiagram 代码
 */
import type { CanvasState, SerializeResult } from '../../types.js';

/** 序列化 CanvasState 为 Mermaid sequenceDiagram 代码 */
export function serializeSequence(canvas: CanvasState): SerializeResult;
```

### types-v2.ts 扩展

> **注意**: SequenceArrowType / SequenceBlockType / SequenceParticipantInfo / SequenceBlockInfo / SequenceNoteInfo / MermaidNodeData / MermaidEdgeData / GraphMetadata 已在 M0 `packages/serializer/src/types.ts` 中统一定义，本模块**不重新定义**，仅通过 import 引用。sequence 专用字段（如 messageType / sequence / activate / autonumber / participantType / boxId / links / properties / createdAt / destroyedAt 等）通过 MermaidNodeData / MermaidEdgeData / GraphMetadata 的 `[key: string]: unknown` 索引签名承载，运行时由 sequence 解析器/序列化器按约定读写。

```typescript
/**
 * sequence 专用类型 — 仅定义 AST 层和 sequence 专用结构
 * 核心类型（SequenceArrowType / SequenceBlockType / SequenceParticipantInfo / SequenceBlockInfo / SequenceNoteInfo / MermaidNodeData / MermaidEdgeData / GraphMetadata）从 M0 types.ts 引用
 */
import type {
  SequenceArrowType,
  SequenceBlockType,
  SequenceParticipantInfo,
  SequenceBlockInfo,
  SequenceNoteInfo,
  MermaidNodeData,
  MermaidEdgeData,
  GraphMetadata,
} from './types.js';

// === sequence 专用 AST 层类型（解析器内部使用，不污染 CanvasState 层）===

/** sequence 解析后的 AST（SequenceDB.getData() 返回结构）*/
export interface SequenceAST {
  actors: Map<string, Actor>;
  messages: Message[];
  notes: Note[];
  boxes: Box[];
  createdActors: Map<string, number>;
  destroyedActors: Map<string, number>;
  sequenceNumbersEnabled: boolean;
  accTitle: string | undefined;
  accDescr: string | undefined;
}

// === sequence 专用元数据扩展（写入 GraphMetadata 的扩展字段）===
// 注意：以下字段不重新定义 GraphMetadata，而是通过 GraphMetadata 的 [key: string]: unknown 索引签名承载
// sequence 解析器/序列化器按以下约定读写 GraphMetadata 的扩展字段：
//   - participants?: SequenceParticipantInfo[]   // M0 已定义
//   - blocks?: SequenceBlockInfo[]               // M0 已定义
//   - notes?: SequenceNoteInfo[]                 // M0 已定义
//   - autonumber?: boolean                       // M0 已定义
//   - sequenceBoxes?: SequenceBoxInfo[]          // sequence 专用（box 分组）
//   - createdActors?: Record<string, number>     // sequence 专用
//   - destroyedActors?: Record<string, number>   // sequence 专用

/** Sequence Box 信息 — sequence 专用（box 分组，区别于 SequenceBlockInfo 的块结构）*/
export interface SequenceBoxInfo {
  id: string;
  name: string;
  color: string;
  actorKeys: string[];
}

// === MermaidNodeData / MermaidEdgeData 扩展字段约定 ===
// sequence 在 MermaidNodeData 上使用的扩展字段（通过 [key: string]: unknown 承载）：
//   - participantType?: 'participant' | 'actor'   // M0 已定义
//   - boxId?: string                              // sequence: 所属 box
//   - links?: Record<string, string>              // sequence: 参与者链接
//   - properties?: Record<string, unknown>        // sequence: 参与者属性
//   - createdAt?: number                          // sequence: 创建时间（消息索引）
//   - destroyedAt?: number                        // sequence: 销毁时间（消息索引）
//
// sequence 在 MermaidEdgeData 上使用的扩展字段（通过 [key: string]: unknown 承载）：
//   - messageType?: SequenceArrowType             // M0 已定义
//   - sequence?: number                           // M0 已定义
//   - activate?: boolean                          // M0 已定义
//   - autonumber?: boolean                        // sequence: 是否自动编号
```

### sequence-canvas.tsx

```typescript
/**
 * sequence 专用画布
 * 单一职责：渲染时序图（参与者水平 + 消息垂直 + 块结构 + Note）
 */
import type { CanvasProps } from '../types.js';
import type { GraphCanvasState } from '@mermaid2aichat/serializer';

export interface SequenceCanvasProps extends CanvasProps {
  canvas: GraphCanvasState;
}

export const SequenceCanvas: React.FC<SequenceCanvasProps>;
```

### 编辑器组件接口

```typescript
/** 参与者编辑面板 */
export interface ParticipantEditorProps {
  participant: SequenceParticipantInfo;
  boxes: SequenceBoxInfo[];
  onUpdate: (id: string, data: Partial<SequenceParticipantInfo>) => void;
  onDelete: (id: string) => void;
}

/** 消息编辑面板 */
export interface MessageEditorProps {
  message: MermaidEdge;
  participants: SequenceParticipantInfo[];
  onUpdate: (id: string, data: Partial<MermaidEdge['data']>) => void;
  onDelete: (id: string) => void;
}

/** Note 编辑面板 */
export interface NoteEditorProps {
  note: SequenceNoteInfo;
  participants: SequenceParticipantInfo[];
  onUpdate: (index: number, data: Partial<SequenceNoteInfo>) => void;
  onDelete: (index: number) => void;
}

/** 块结构编辑面板 */
export interface BlockEditorProps {
  block: SequenceBlockInfo;
  onUpdate: (index: number, data: Partial<SequenceBlockInfo>) => void;
  onDelete: (index: number) => void;
}

/** box 编辑面板 */
export interface BoxEditorProps {
  box: SequenceBoxInfo;
  participants: SequenceParticipantInfo[];
  onUpdate: (id: string, data: Partial<SequenceBoxInfo>) => void;
  onDelete: (id: string) => void;
}
```

## 测试策略

### 测试数据来源
- 官方示例：`mermaid-develop/packages/examples/src/examples/sequence.ts`（3 个示例）
  1. Basic Sequence（4 消息，含 activate/deactivate）
  2. Online Payment Flow（含 autonumber/actor/alt/else/activate/deactivate）
  3. Food Delivery with Parallel Actions（含 par/and/loop/Note）

### 测试用例

#### sequence-parser.test.ts（行为验证）

```typescript
describe('SequenceParser 行为验证', () => {
  describe('官方示例对照', () => {
    it('应正确解析 Basic Sequence 示例', () => {
      // 4 消息：Alice->>+John, Alice->>+John, John-->>-Alice, John-->>-Alice
      // 验证：activate/deactivate 标记正确
    });

    it('应正确解析 Online Payment Flow 示例', () => {
      // 含 autonumber/actor/alt/else/activate/deactivate
      // 验证：autonumber 启用、actor 类型、alt/else 块结构
    });

    it('应正确解析 Food Delivery 示例', () => {
      // 含 par/and/loop/Note
      // 验证：par/and 块、loop 块、Note 注释
    });
  });

  describe('箭头类型覆盖', () => {
    it.each([
      ['solid-arrow', 'A->>B: msg'],
      ['solid-open', 'A->)B: msg'],
      ['solid-cross', 'A-xB: msg'],
      ['solid-point', 'A-)B: msg'],
      ['dotted-arrow', 'A-->>B: msg'],
      ['dotted-open', 'A--)B: msg'],
      ['dotted-cross', 'A--xB: msg'],
      ['dotted-point', 'A--)B: msg'],
      ['bidirectional-solid', 'A<<->>B: msg'],
      ['bidirectional-dotted', 'A<<-->>B: msg'],
    ])('应正确解析 %s 箭头', (type, syntax) => {});
  });

  describe('参与者类型', () => {
    it.each([
      ['actor', 'actor A'],
      ['participant', 'participant A'],
      ['boundary', 'boundary A'],
      ['collections', 'collections A'],
      ['control', 'control A'],
      ['database', 'database A'],
      ['entity', 'entity A'],
      ['queue', 'queue A'],
    ])('应正确解析 %s 参与者类型', (type, syntax) => {});
  });

  describe('Note 注释', () => {
    it('应解析 Note left of', () => {});
    it('应解析 Note right of', () => {});
    it('应解析 Note over', () => {});
    it('应解析 Note over 多个参与者', () => {});
  });

  describe('块结构', () => {
    it('应解析 alt/else/end', () => {});
    it('应解析 opt/end', () => {});
    it('应解析 loop/end', () => {});
    it('应解析 par/and/end', () => {});
    it('应解析 critical/option/end', () => {});
    it('应解析 break/end', () => {});
    it('应解析 rect/end（背景色）', () => {});
    it('应解析嵌套块', () => {});
  });

  describe('activate/deactivate', () => {
    it('应解析 activate', () => {});
    it('应解析 deactivate', () => {});
    it('应解析 +/- 简写（->>+/-）', () => {});
  });

  describe('create/destroy', () => {
    it('应解析 create participant', () => {});
    it('应解析 destroy participant', () => {});
  });

  describe('box 分组', () => {
    it('应解析 box rgb 颜色', () => {});
    it('应解析 box 内参与者', () => {});
  });

  describe('autonumber', () => {
    it('应解析 autonumber', () => {});
    it('应解析 autonumber start', () => {});
    it('应解析 autonumber start step', () => {});
  });

  describe('links/properties', () => {
    it('应解析 links JSON', () => {});
    it('应解析 aLink 单个链接', () => {});
    it('应解析 properties JSON', () => {});
  });

  describe('边界场景', () => {
    it('应处理空代码', () => {});
    it('应处理非法语法', () => {});
    it('应处理 wrap/nowrap 标记', () => {});
  });
});
```

#### sequence-serializer.test.ts（行为验证）

```typescript
describe('SequenceSerializer 行为验证', () => {
  describe('Round-trip 等价', () => {
    it.each(officialExamples)('应 round-trip 等价：$title', ({ code }) => {
      // 验证：两次解析的 actors/messages/notes/boxes/blocks 语义等价
    });
  });

  describe('P0 缺陷修复验证', () => {
    it('blocks 应正确序列化（alt/opt/loop/par/critical/break）', () => {
      // P0 缺陷：旧版完全忽略 blocks
    });

    it('notes 应正确序列化（left of/right of/over）', () => {
      // P0 缺陷：旧版完全忽略 notes
    });

    it('activate/deactivate 应正确序列化', () => {});

    it('autonumber 应正确序列化', () => {});

    it('create/destroy 应正确序列化', () => {});

    it('box 应正确序列化', () => {});

    it('14+ 箭头类型应正确序列化', () => {});
  });
});
```

## 评审记录

### v1 评审
待用户评审后填充

### v2 修订（类型系统统一）

- **修订时间**: 2026-06-21
- **修订原因**: M0 已在 `packages/serializer/src/types.ts` 统一定义所有核心类型，M2 需移除类型重定义，改为 import 引用，避免破坏单一数据源原则
- **修订内容**:
  1. 移除 `SequenceArrowType`（26+ 种字符串字面量联合类型）的重定义 — 改为从 `types.ts` import
  2. 移除 `SequenceParticipantType` 的重定义 — M0 已在 `MermaidNodeData.participantType` 中定义为 `'participant' | 'actor'`
  3. 移除 `SequenceNotePlacement` 的重定义 — M0 已在 `SequenceNoteInfo.position` 中定义
  4. 移除 `SequenceBlockType` 的重定义 — 改为从 `types.ts` import
  5. 移除 `SequenceMetadata` 的重定义 — sequence 专用元数据通过 `GraphMetadata` 的 `[key: string]: unknown` 索引签名承载（约定字段名：sequenceBoxes/createdActors/destroyedActors）
  6. 移除 `SequenceParticipantInfo` / `SequenceBlockInfo` / `SequenceNoteInfo` 的重定义 — 改为从 `types.ts` import
  7. 移除 `MermaidNodeData` 的重定义 — 改为从 `types.ts` import，sequence 专用扩展字段（boxId/links/properties/createdAt/destroyedAt）通过 `[key: string]: unknown` 索引签名承载
  8. 移除 `MermaidEdgeData` 的重定义 — 改为从 `types.ts` import，sequence 专用扩展字段（autonumber）通过 `[key: string]: unknown` 索引签名承载
  9. 保留 sequence 专用 AST 层类型：`SequenceAST` / `Actor` / `Message` / `Note` / `Box` / `AddMessageParams`（这些是解析器内部数据结构，不属于 CanvasState 层）
  10. 保留 sequence 专用 `SequenceBoxInfo`（box 分组，区别于 SequenceBlockInfo 的块结构，M0 未定义）
  11. 修改文件清单：`types-v2.ts` 改为 `types.ts`（M0 已统一）
  12. 修改 import 路径：`../../types-v2.js` → `../../types.js`
- **修订依据**:
  - institution.md 第1章第5条：单一数据源
  - code-standards.md 第4章：数据模型一致性
  - institution.md 第1章第6条：无过渡期（重构直接到位）

## 关键设计决策

### 决策1：jison 解析器集成方式 = 方案B 移植官方 SequenceDB

- **决策**：复制官方 `sequenceDb.ts` 到本项目，适配为 TypeScript 严格模式
- **依据**：与 M1 决策1 一致（L0 决策1 + institution.md 第1章第4条）
- **实现要点**：
  - 移除 getConfig 依赖（使用默认配置或注入配置）
  - 移除 document/Option 依赖（parseBoxData 颜色校验改为纯函数）
  - 保留 LINETYPE/ARROWTYPE/PLACEMENT/PARTICIPANT_TYPE 常量
  - 保留 ImperativeState 状态管理
  - 适配为 TypeScript 严格模式

### 决策2：时序图渲染方式 = 方案B 专用 SequenceCanvas（非 React Flow）

- **决策**：时序图使用专用渲染组件（不使用 React Flow）
- **依据**：
  - 时序图是时间轴布局（参与者水平 + 消息垂直），与 React Flow 的自由布局不匹配
  - 官方 mermaid 也是专用渲染器（sequenceRenderer.ts）
  - institution.md 第1章第4条：做最对的，不做最简单的
- **实现要点**：
  - 参与者按水平方向自动布局
  - 消息按时间顺序垂直排列
  - 生命线用虚线绘制
  - 块结构用背景色矩形包裹
  - Note 用独立矩形渲染
  - 仍保留 CanvasState 作为数据模型

### 决策3：编辑 UI = 方案B 完整编辑面板

- **决策**：PropertyPanel 提供完整编辑 UI
- **依据**：与 M1 决策4 一致（用户要求"必须保证编辑功能完整完善"）
- **实现要点**：
  - 参与者编辑：name/description/type/box/links/properties
  - 消息编辑：from/to/message/arrowType/activate/autonumber
  - Note 编辑：actor/placement/message
  - 块结构编辑：type/label/nested
  - box 编辑：name/color/actorKeys
  - autonumber 开关
  - create/destroy 标记

### 决策4：P0 缺陷修复 — blocks/notes round-trip

- **决策**：完整实现 blocks/notes 的解析和序列化
- **依据**：institution.md 第1章第1条"架构缺陷必须解决"
- **实现要点**：
  - 解析器：jison 解析 alt/opt/loop/par/critical/break/rect 块，记录到 metadata.blocks
  - 解析器：jison 解析 Note，记录到 metadata.notes
  - 序列化器：根据 metadata.blocks 生成 alt/opt/loop/par/critical/break/rect 代码
  - 序列化器：根据 metadata.notes 生成 Note 代码
  - Round-trip 测试验证 blocks/notes 不丢失

### 决策5：保留 CanvasState 作为数据模型

- **决策**：时序图仍使用 GraphCanvasState（diagramType='sequenceDiagram'）
- **依据**：L0 决策5（保留 CanvasState 联合类型）
- **实现要点**：
  - nodes = 参与者（MermaidNode[]）
  - edges = 消息（MermaidEdge[]，含 messageType/sequence/activate）
  - metadata = blocks/notes/boxes/autonumber/createdActors/destroyedActors
  - 渲染层（SequenceCanvas）从 CanvasState 读取数据，但使用专用布局
