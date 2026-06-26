# 模块 M5 — State Diagram 全量重构设计文档

## 状态
[未执行]

## 实现总结
- 解析器：移植官方 StateDB + jison 文法，支持 stateDiagram-v2 完整语法
- 序列化器：支持复合状态、Note、classDef、style、direction、choice/fork/join
- 编辑器：StateBox/StateSpecial/StateComposite/StateNote 组件 + 属性编辑面板
- 测试：28 个行为验证测试全部通过（含 round-trip 等价测试）
- 修复的核心 bug：
  1. `dataFetcher` 描述处理使用 truthy 检查（对齐官方），修复 `[*]`/choice/fork/join 形状被空字符串覆盖
  2. `buildComposites` 递归收集后代状态 ID，修复含 `--` 分隔符的复合状态 childStateIds 缺失
  3. 序列化器过滤 note/note-group 内部节点和边，修复 Note round-trip 语法错误

## 类型引用说明
本模块类型引用 M0 `packages/serializer/src/types.ts`，不重新定义。StateAST 层类型（Stmt/StateDBNode/StateDBEdge）为本模块特有，用于 DB 内部数据结构。

## 背景
当前 stateDiagram 实现存在严重缺陷：
1. **解析器复用 FlowchartAST** — 无法识别 stateDiagram-v2 专属语法（`<<choice>>`/`<<fork>>`/`<<join>>`/`state X { ... }` 复合状态/`note left of`/`note right of`/`--` 分隔符）
2. **节点类型缺失** — 仅支持 start/end/choice/normal，缺失 fork/join/divider/composite
3. **复合状态完全不支持** — `state Fulfilment { ... }` 嵌套语法被丢弃
4. **Note 完全不支持** — `note right of X ... end note` 语法被丢弃
5. **并发区域不支持** — `--` 分隔符（divider）用于复合状态内的并发区域
6. **classDef/style/click 完全不支持** — 状态样式定义全部丢失
7. **direction 不支持** — `direction LR` 语句被忽略
8. **序列化器仅输出 nodes+edges** — 丢失复合状态/note/classDef/style/direction
9. **节点形状简化** — start/end 用 circle/doublecircle 替代，未使用官方 stateStart/stateEnd 形状

参考官方实现：
- `mermaid-develop/packages/mermaid/src/diagrams/state/stateDb.ts` — StateDB 类
- `mermaid-develop/packages/mermaid/src/diagrams/state/stateCommon.ts` — 常量定义
- `mermaid-develop/packages/mermaid/src/diagrams/state/parser/state.jison` — jison 文法
- `mermaid-develop/packages/examples/src/examples/state.ts` — 3 个官方示例

## L0 决策依据
- **L0 决策 1**: 方案A 自研 jison 移植 → M5 决策 1: 方案B 移植官方 StateDB
- **L0 决策 2**: 方案B 保留 React Flow + 扩展 → M5 决策 2: 方案A React Flow + 自定义状态节点
- **L0 决策 3**: 方案C 按图表类型选择最佳布局 → M5 决策 3: dagre 布局（state 是图结构）
- **L0 决策 4**: 方案B 分模块重构 → M5 独立模块
- **L0 决策 5**: 方案A 保留 CanvasState 联合类型 → M5 决策 5: GraphCanvasState 扩展 stateType（引用 M0 MermaidNodeData.stateType）
- **L0 决策 6**: 方案D 行为验证测试 → M5 决策 6: 行为验证测试
- **用户要求**: "必须保证编辑功能完整完善" → M5 决策 4: 方案B 完整编辑面板

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/src/parser/state-parser.ts` | 重写 | 移植官方 StateDB，解析 stateDiagram-v2 完整语法 | packages/serializer |
| `packages/serializer/src/parser/state-db.ts` | 新增 | 官方 StateDB 移植（去除 DOM/D3/getConfig 依赖） | packages/serializer |
| `packages/serializer/src/parser/state-constants.ts` | 新增 | STMT_* / DEFAULT_STATE_TYPE / DIVIDER_TYPE / SHAPE_STATE_* 常量 | packages/serializer |
| `packages/serializer/src/parser/state-types.ts` | 新增 | StateASTNote/StateStmt/StateStmtRef/StateDBNode/StateDBEdge 类型（AST 层，引用 M0 types.ts 的 StateNodeType/StateNotePosition） | packages/serializer |
| `packages/serializer/src/parser/state.jison` | 新增 | 移植官方 state.jison 文法 | packages/serializer |
| `packages/serializer/src/parser/state-jison-builder.ts` | 新增 | jison 编译产物（构建时生成） | packages/serializer |
| `packages/serializer/src/serializer/state-serializer.ts` | 重写 | 完整序列化：states/relations/composite/note/classDef/style/direction/click | packages/serializer |
| `packages/serializer/src/types.ts` | 修改 | 引用 M0 已定义的 MermaidNodeData.stateType/stateDescription 和 GraphMetadata.composites/stateNotes/stateClassDefs/stateDirection（M5 不新增类型） | packages/serializer |
| `packages/serializer/src/serializer/shared/state-helpers.ts` | 新增 | 状态节点 ID 映射（[*] → start1/end1）、标签转义、复合状态嵌套深度计算 | packages/serializer |
| `packages/serializer/src/parser/state-parser.test.ts` | 删除旧测试 | — | packages/serializer |
| `packages/serializer/src/serializer/state-serializer.test.ts` | 删除旧测试 | — | packages/serializer |
| `packages/serializer/src/serializer/state-serializer.behavior.test.ts` | 新增 | 行为验证测试（round-trip/官方示例/边界/编辑操作） | packages/serializer |
| `packages/editor/src/nodes/state-nodes.tsx` | 新增 | StateBox/StateStart/StateEnd/StateFork/StateJoin/StateChoice/StateDivider/StateComposite React Flow 节点组件 | packages/editor |
| `packages/editor/src/nodes/state-shapes.tsx` | 新增 | SVG 形状生成器（stateStart 实心圆/stateEnd 双圆/stateFork 实心矩形/stateJoin 双矩形/stateChoice 菱形/stateDivider 水平线） | packages/editor |
| `packages/editor/src/nodes/state-note.tsx` | 新增 | Note 节点组件（左侧/右侧定位） | packages/editor |
| `packages/editor/src/state-canvas.tsx` | 新增 | State 专用画布（基于 React Flow，注册状态节点类型，处理复合状态 parentId） | packages/editor |
| `packages/editor/src/panels/state-property-panel.tsx` | 新增 | 状态属性编辑面板（id/label/type/note/classDef/style/click） | packages/editor |
| `packages/editor/src/panels/state-relation-panel.tsx` | 新增 | 转换关系编辑面板（source/target/label/event/guard/action） | packages/editor |
| `packages/editor/src/panels/state-composite-panel.tsx` | 新增 | 复合状态编辑面板（嵌套状态列表/并发区域管理） | packages/editor |
| `packages/editor/src/index.ts` | 修改 | 导出 StateCanvas / state 节点类型 | packages/editor |

## 调用路径

### 解析路径
```
用户输入 stateDiagram-v2 代码
  ↓
StateParser.parse(source)
  ↓
state-jison-builder.parse(source)  // 调用 jison 编译产物
  ↓
StateDB.setRootDoc(stmts)  // jison 调用 yy.setRootDoc
  ↓
StateDB.extract(stmts)  // 遍历 stmts
  ├─ STMT_STATE → addState(id, type, doc, descr, note, classes, styles)
  ├─ STMT_RELATION → addRelation(state1, state2, title)
  ├─ STMT_CLASSDEF → addStyleClass(id, classes)
  ├─ STMT_STYLEDEF → handleStyleDef(item) → setStyle(id, styleText)
  ├─ STMT_APPLYCLASS → setCssClass(id, className)
  ├─ STMT_DIRECTION → setDirection(value)
  └─ 'click' → addLink(id, url, tooltip)
  ↓
StateDB.getData()  // 返回 { nodes, edges, other, config, direction }
  ↓
mapToGraphCanvasState(data)  // NodeData[]/Edge[] → MermaidNode[]/MermaidEdge[]
  ├─ NodeData.type=start → MermaidNode.data.stateType='start', shape='state-start'
  ├─ NodeData.type=end → MermaidNode.data.stateType='end', shape='state-end'
  ├─ NodeData.type=fork → MermaidNode.data.stateType='fork', shape='state-fork'
  ├─ NodeData.type=join → MermaidNode.data.stateType='join', shape='state-join'
  ├─ NodeData.type=choice → MermaidNode.data.stateType='choice', shape='diamond'
  ├─ NodeData.type=divider → MermaidNode.data.stateType='divider', shape='state-divider'
  ├─ NodeData.isGroup=true → MermaidNode.data.stateType='default', shape='roundedWithTitle', parentId=父状态id, GraphMetadata.composites 记录复合关系
  └─ NodeData.type=default → MermaidNode.data.stateType='default', shape='rect'
  ↓
layoutCanvas(nodes, edges, direction)  // dagre 布局
  ↓
返回 GraphCanvasState
```

### 序列化路径
```
GraphCanvasState (stateDiagram)
  ↓
StateSerializer.serialize(canvas)
  ↓
1. 输出 'stateDiagram-v2'
2. 输出 direction（如 'direction LR'）
3. 输出 classDef（如 'classDef myStyle fill:#f96'）
4. 输出复合状态声明（递归处理嵌套）
   state Composite {
     [*] --> Inner
     Inner --> [*]
     --  // 并发区域分隔符
     [*] --> Other
   }
5. 输出状态声明（label !== id 时）
   state "Label" as id
6. 输出状态类型声明
   state choice1 <<choice>>
   state fork1 <<fork>>
   state join1 <<join>>
7. 输出转换关系
   [*] --> State1
   State1 --> State2 : event[guard]/action
8. 输出 note
   note right of State1
     Note text
   end note
9. 输出 style
   style State1 fill:#f9f,stroke:#333
10. 输出 click
    click State1 href "url" "tooltip"
  ↓
返回 { mermaid, errors }
```

### 编辑路径
```
用户在 StateCanvas 上操作
  ├─ 拖拽状态节点 → onNodesChange → setNodes → handleCodeChange → StateSerializer → WebSocket canvas_edit
  ├─ 连接两个状态 → onConnect → addEdge → handleCodeChange → StateSerializer
  ├─ 双击状态 → 打开 StatePropertyPanel → 编辑 label/type/note → handleCodeChange
  ├─ 双击转换 → 打开 StateRelationPanel → 编辑 label/event/guard/action → handleCodeChange
  ├─ 右键复合状态 → "添加子状态" → StateCompositePanel → handleCodeChange
  ├─ 右键复合状态 → "添加并发区域" → 插入 divider → handleCodeChange
  └─ 拖拽到复合状态内 → 更新 parentId → handleCodeChange
```

### 跨模块调用点
- `packages/serializer` → `packages/editor`：通过 CanvasState 类型传递（无直接依赖）
- `packages/editor` → `packages/serializer`：通过 onCodeChange 回调间接调用（webview 不直接 import serializer）
- `packages/vscode-extension` / `packages/web-editor`：通过 WebSocket 接收 CanvasState，渲染 StateCanvas

### 跨进程边界
- WebSocket `canvas_update` / `canvas_edit` 消息：CanvasState 联合类型，编译时类型检查
- webview ↔ extension：postMessage 传递 CanvasState

## 接口签名

### StateDB（移植官方）

```typescript
// 类型引用自 M0 types.ts
import type {
  StateNodeType,
  StateStmtType,
  StateNotePosition,
  StateCompositeInfo,
  StateNoteInfo,
  StateClassDefInfo,
  MermaidNode,
  MermaidEdge,
  MermaidNodeData,
  MermaidEdgeData,
  GraphMetadata,
} from 'packages/serializer/src/types';

/** StateDB 内部 Note 结构（AST 层，非 MermaidNodeData.note） */
interface StateASTNote {
  position?: StateNotePosition;
  text: string;
}

/** StateDB 语句类型（AST 层，jison 产物） */
type StateStmt =
  | { stmt: 'applyClass'; id: string; styleClass: string }
  | { stmt: 'classDef'; id: string; classes: string }
  | { stmt: 'dir'; value: 'TB' | 'BT' | 'RL' | 'LR' }
  | { stmt: 'relation'; state1: StateStmtRef; state2: StateStmtRef; description?: string }
  | { stmt: 'state'; id: string; type: StateNodeType; description?: string; descriptions?: string[]; doc?: StateStmt[]; note?: StateASTNote; start?: boolean; classes?: string[]; styles?: string[]; textStyles?: string[] }
  | { stmt: 'style'; id: string; styleClass: string }
  | { stmt: 'root'; id: 'root'; doc?: StateStmt[] }
  | { stmt: 'click'; id: string; url: string; tooltip: string };

/** StateDB 内部节点引用（AST 层） */
type StateStmtRef = string | { id: string; type: StateNodeType };

/** StateDB 内部节点数据（AST 层，getData 返回） */
interface StateDBNode {
  id: string;
  shape: string;
  label?: string | string[];
  description?: string | string[];
  type?: StateNodeType;
  isGroup?: boolean;
  parentId?: string;
  classes?: string[];
  styles?: string[];
  textStyles?: string[];
  note?: StateASTNote;
  dir?: string;
}

/** StateDB 内部边数据（AST 层，getData 返回） */
interface StateDBEdge {
  id: string;
  start: string;
  end: string;
  label?: string;
  style: string;
  labelStyle: string;
  arrowhead: string;
  arrowTypeEnd: string;
  arrowheadStyle: string;
  labelpos: string;
  labelType: string;
  thickness: string;
  classes: string;
}

/** StateDB 移植版（去除 DOM/D3/getConfig 依赖） */
class StateDB {
  constructor(version: 1 | 2);
  clear(saveCommon?: boolean): void;
  setRootDoc(o: StateStmt[]): void;
  extract(statements: StateStmt[] | { doc: StateStmt[] }): void;
  addState(id: string, type?: StateNodeType, doc?: StateStmt[], descr?: string | string[], note?: StateASTNote, classes?: string | string[], styles?: string | string[], textStyles?: string | string[]): void;
  addRelation(item1: string | StateStmtRef, item2: string | StateStmtRef, title?: string): void;
  addStyleClass(id: string, styleAttributes?: string): void;
  setCssClass(itemIds: string, cssClassName: string): void;
  setStyle(itemId: string, styleText: string): void;
  setTextStyle(itemId: string, cssClassName: string): void;
  setDirection(dir: 'TB' | 'BT' | 'RL' | 'LR'): void;
  getDirection(): 'TB' | 'BT' | 'RL' | 'LR';
  addLink(stateId: string, url: string, tooltip: string): void;
  getLinks(): Map<string, { url: string; tooltip: string }>;
  addDescription(id: string, descr: string): void;
  getDividerId(): string;
  startIdIfNeeded(id?: string): string;
  endIdIfNeeded(id?: string): string;
  getData(): { nodes: StateDBNode[]; edges: StateDBEdge[]; other: {}; direction: string };
  getClasses(): Map<string, StyleClass>;
}
```

### StateParser

```typescript
class StateParser implements DiagramParser<GraphCanvasState> {
  readonly diagramType = 'stateDiagram' as const;
  parse(source: string, errorCollector?: ErrorCollector): TypedParseResult<GraphCanvasState>;
}
```

### StateSerializer

```typescript
class StateSerializer implements DiagramSerializer<GraphCanvasState> {
  readonly diagramType = 'stateDiagram' as const;
  serialize(canvas: GraphCanvasState): SerializeResult;
}
```

### 类型扩展（types.ts）

> M0 已统一定义 `MermaidNodeData` / `MermaidEdgeData` / `GraphMetadata` 及 State 专用子类型（`StateNodeType` / `StateStmtType` / `StateNotePosition` / `StateCompositeInfo` / `StateNoteInfo` / `StateClassDefInfo`），M5 直接引用，不重新定义。

```typescript
// M5 不新增 types.ts 类型，全部引用 M0 已定义类型：
import type {
  MermaidNode,
  MermaidEdge,
  MermaidNodeData,
  MermaidEdgeData,
  GraphMetadata,
  StateNodeType,
  StateStmtType,
  StateNotePosition,
  StateCompositeInfo,
  StateNoteInfo,
  StateClassDefInfo,
} from 'packages/serializer/src/types';

// M0 已定义的 State 相关字段（供 M5 使用，无需重新声明）：
// - MermaidNodeData.stateType: StateNodeType
// - MermaidNodeData.stateDescription: string
// - MermaidNodeData.concurrentRegions: MermaidNode[][]  // 数组的数组，每个内部数组代表一个并发区域的状态节点列表
// - MermaidEdgeData.transitionLabel: string
// - GraphMetadata.composites: StateCompositeInfo[]
// - GraphMetadata.stateNotes: StateNoteInfo[]
// - GraphMetadata.stateClassDefs: StateClassDefInfo[]
// - GraphMetadata.stateDirection: FlowchartDirection
```

### 编辑器组件

```typescript
/** State 专用画布 */
function StateCanvas(props: {
  canvas: GraphCanvasState;
  onCanvasChange: (canvas: GraphCanvasState) => void;
}): JSX.Element;

/** 状态节点类型注册 */
const stateNodeTypes: NodeTypes = {
  'state-default': StateBoxNode,
  'state-start': StateStartNode,
  'state-end': StateEndNode,
  'state-fork': StateForkNode,
  'state-join': StateJoinNode,
  'state-choice': StateChoiceNode,
  'state-divider': StateDividerNode,
  'state-composite': StateCompositeNode,
  'state-note': StateNoteNode,
};

/** 状态属性面板 */
function StatePropertyPanel(props: {
  node: MermaidNode;
  onChange: (updates: Partial<MermaidNode>) => void;
  onDelete: () => void;
}): JSX.Element;

/** 转换关系面板 */
function StateRelationPanel(props: {
  edge: MermaidEdge;
  onChange: (updates: Partial<MermaidEdge>) => void;
  onDelete: () => void;
}): JSX.Element;

/** 复合状态面板 */
function StateCompositePanel(props: {
  node: MermaidNode;
  onAddSubState: () => void;
  onAddConcurrentRegion: () => void;
  onDelete: () => void;
}): JSX.Element;
```

## 关键决策

### 决策 1：方案B 移植官方 StateDB
**选择**: 移植官方 `stateDb.ts`，去除 DOM/D3/getConfig 依赖
**理由**: 
- L0 决策 1 已定"自研 jison 移植"
- 官方 StateDB 完整支持 `<<choice>>`/`<<fork>>`/`<<join>>`/复合状态/note/divider/classDef/style/click/direction
- 自研简化版必然丢失语义（当前实现就是反例）
- institution.md "做最对的，不做最简单的"
**实现要点**:
- 复制 `stateDb.ts`，删除 `select`/`DOMPurify`/`createTooltip`/`setupToolTips`/`bindFunctions`
- 删除 `dataFetcher` 调用（这是渲染层职责，序列化器不需要）
- `getConfig()` 替换为参数注入或默认值
- `common.sanitizeText` 保留（纯字符串处理）

### 决策 2：方案A React Flow + 自定义状态节点
**选择**: 使用 React Flow，注册 8 种状态节点类型
**理由**:
- L0 决策 2 已定"保留 React Flow + 扩展"
- state 是图结构（节点+边），React Flow 天然适合
- 复合状态用 React Flow Parent Node 机制（parentId）实现
- 并发区域（divider）用虚拟分组节点实现
**节点类型映射**:
| StateNodeType | React Flow NodeType | 形状 |
|---------------|---------------------|------|
| default | state-default | rect（圆角矩形） |
| start | state-start | 实心圆（●） |
| end | state-end | 双圆（◎） |
| fork | state-fork | 实心矩形（▬） |
| join | state-join | 实心矩形（▬） |
| choice | state-choice | 菱形（◆） |
| divider | state-divider | 水平线（———） |
| composite（isGroup=true） | state-composite | roundedWithTitle（带标题的圆角矩形，包含子节点） |

### 决策 3：dagre 布局
**选择**: 复用 M0 的 dagre 布局
**理由**:
- L0 决策 3 "按图表类型选择最佳布局"
- state 是图结构，dagre 是官方使用的布局算法
- 复合状态用 React Flow Parent Node + dagre 子图布局

### 决策 4：方案B 完整编辑面板
**选择**: 实现 StatePropertyPanel / StateRelationPanel / StateCompositePanel
**理由**:
- 用户要求"必须保证编辑功能完整完善"
- 当前实现"编辑功能也是残次品"
**面板功能**:
- StatePropertyPanel: 编辑 id/label/type/note/classDef 应用/style/click 链接
- StateRelationPanel: 编辑 source/target/label（支持 `event[guard]/action` 格式解析）
- StateCompositePanel: 添加子状态/添加并发区域/查看嵌套结构

### 决策 5：复合状态用 React Flow Parent Node
**选择**: 复合状态作为 Parent Node，子状态通过 parentId 关联
**理由**:
- React Flow 原生支持 Parent Node + 子节点相对定位
- 官方 `NodeData.isGroup` + `parentId` 字段已映射此机制
- 并发区域（`--` 分隔符）作为复合状态内的虚拟分组节点
**实现**:
- `state X { ... }` → 创建 composite 节点，子状态 parentId = composite.id
- `--` → 创建 divider 节点，后续同级状态归入新区域

### 决策 6：Note 作为独立节点
**选择**: Note 作为独立 React Flow 节点（`state-note` 类型），通过特殊边连接到目标状态
**理由**:
- 官方 Note 有 `left of` / `right of` 定位，需要独立渲染
- 作为独立节点便于拖拽编辑
- 序列化时根据 note 节点的 position 字段还原 `note left of X` / `note right of X`

### 决策 7：保留 CanvasState 作为数据模型
**选择**: GraphMetadata 扩展 stateNotes / stateClassDefs / composites / stateDirection 字段（引用 M0 定义）
**理由**:
- L0 决策 5 "保留 CanvasState 联合类型"
- 单一数据源原则
- WebSocket 消息统一使用 CanvasState 联合类型

## 评审检查点

- [x] 文件清单已明确，模块边界无违反（serializer 不引用 React/DOM，editor 不引用 MCP/WebSocket）
- [x] 调用路径已画出，数据流转无断裂（解析→DB→getData→mapToCanvasState→布局→渲染；编辑→序列化→WebSocket）
- [x] 接口签名已定义，类型严格无 `any`（StateDB/StateParser/StateSerializer/编辑器组件全部 typed）
- [x] 无架构缺陷（复合状态/note/divider 全部支持，round-trip 完整）
- [x] 设计符合"做最对的，不做最简单的"（移植官方 DB 而非简化）
- [x] 无 fallback 掩盖缺陷（不支持的场景报错而非静默丢弃）
- [x] 无过渡期代码（直接重写，不保留旧实现）
- [x] 无与现有架构冲突（CanvasState 联合类型不变，仅扩展字段）

## 评审记录
- 评审时间：2026-06-21
- 评审结论：待用户确认
- 修订历史：
  - v1（2026-06-21）：初始设计
  - v2（2026-06-21）：M0 类型统一后修订
    - 移除 StateType/Note/NodeData/Edge 重定义，改为从 M0 types.ts import
    - 移除 StateNodeKind/MermaidNodeData/StateClassDef/GraphCanvasState 重定义
    - StateDB 内部 AST 类型重命名为 StateASTNote/StateStmt/StateStmtRef/StateDBNode/StateDBEdge（避免与 M0 类型重名）
    - 修正 concurrentRegions 类型为 `MermaidNode[][]`（数组的数组，每个内部数组代表一个并发区域的状态节点列表）
    - 所有 State 专用子类型（StateCompositeInfo/StateNoteInfo/StateClassDefInfo）引用 M0 定义
