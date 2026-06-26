# 模块 M6 — Mindmap 全量重构设计文档

## 状态
[未执行]

## 类型引用说明
本模块类型引用 M0 `packages/serializer/src/types.ts`，不重新定义。MindmapAST 层类型（MindmapDBNode/MindmapLayoutNode）为本模块特有，用于 DB 内部数据结构。edges 不再作为独立类型存储，而是从 nodes 的 parentId 关系派生。

## 背景
当前 mindmap 实现存在严重缺陷：
1. **节点形状简化** — 仅支持 rounded/circle/hexagon/rect，缺失 cloud/bang/default(no-border)
2. **形状语法错误** — `root((mindmap))` 序列化为 `root((mindmap))`，但 cloud 形状 `)text)` 和 bang 形状 `))text)` 语法映射错误
3. **icon 完全不支持** — `::icon(fa fa-book)` 语法被丢弃
4. **class 装饰不支持** — `::class()` 语法被丢弃
5. **节点 ID 用 label** — 当 label 含空格/特殊字符时 ID 不合法，且 round-trip 不幂等
6. **布局简化** — 使用固定坐标 `level * 200, index * 80`，未使用官方 cose-bilkent 布局
7. **section 着色不支持** — 官方按 root 子节点索引分配 section 颜色
8. **root 节点形状强制 circle** — 实际官方 root 用 `((...))` circle，但其他节点也可用 circle
9. **多 root 不报错** — 官方规定只能有一个 root，当前实现静默接受
10. **label 转义不完整** — `<br/>` 等 HTML 标签未正确处理

参考官方实现：
- `mermaid-develop/packages/mermaid/src/diagrams/mindmap/mindmapDb.ts` — MindmapDB 类
- `mermaid-develop/packages/mermaid/src/diagrams/mindmap/mindmapTypes.ts` — MindmapNode 类型
- `mermaid-develop/packages/mermaid/src/diagrams/mindmap/parser/mindmap.jison` — jison 文法
- `mermaid-develop/packages/mermaid/src/diagrams/mindmap/svgDraw.ts` — 形状绘制（MAX_SECTIONS=8）
- `mermaid-develop/packages/examples/src/examples/mindmap.ts` — 2 个官方示例

## L0 决策依据
- **L0 决策 1**: 方案A 自研 jison 移植 → M6 决策 1: 方案B 移植官方 MindmapDB
- **L0 决策 2**: 方案B 保留 React Flow + 扩展 → M6 决策 2: 方案A React Flow + 自定义 mindmap 节点（Parent Node 表达树结构）
- **L0 决策 3**: 方案C 按图表类型选择最佳布局 → M6 决策 3: cose-bilkent 布局（mindmap 是树结构，官方使用 cose-bilkent）
- **L0 决策 4**: 方案B 分模块重构 → M6 独立模块
- **L0 决策 5**: 方案A 保留 CanvasState 联合类型 → M6 决策 5: GraphCanvasState 扩展 mindmap 专用字段
- **L0 决策 6**: 方案D 行为验证测试 → M6 决策 6: 行为验证测试
- **用户要求**: "必须保证编辑功能完整完善" → M6 决策 4: 方案B 完整编辑面板
- **project_memory**: "mindmap new nodes have no parentId" P0 缺陷 → M6 决策 7: 新增节点强制 parentId

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/src/parser/mindmap-parser.ts` | 重写 | 移植官方 MindmapDB，解析 mindmap 完整语法 | packages/serializer |
| `packages/serializer/src/parser/mindmap-db.ts` | 新增 | 官方 MindmapDB 移植（去除 DOM/D3/getConfig 依赖） | packages/serializer |
| `packages/serializer/src/parser/mindmap-types.ts` | 新增 | MindmapDBNode / MindmapNodeTypeConst / MindmapLayoutNode 类型（AST 层，引用 M0 types.ts 的 MindmapNodeType） | packages/serializer |
| `packages/serializer/src/parser/mindmap.jison` | 新增 | 移植官方 mindmap.jison 文法 | packages/serializer |
| `packages/serializer/src/parser/mindmap-jison-builder.ts` | 新增 | jison 编译产物（构建时生成） | packages/serializer |
| `packages/serializer/src/serializer/mindmap-serializer.ts` | 重写 | 完整序列化：树形结构/形状语法/icon/class/缩进层级 | packages/serializer |
| `packages/serializer/src/types.ts` | 修改 | 引用 M0 已定义的 MermaidNodeData.mindmapType/mindmapIcon/mindmapClass 和 GraphMetadata.mindmapDecorations（M6 不新增类型） | packages/serializer |
| `packages/serializer/src/serializer/shared/mindmap-helpers.ts` | 新增 | 树形结构构建/层级计算/section 分配/形状语法映射 | packages/serializer |
| `packages/serializer/src/parser/mindmap-parser.test.ts` | 删除旧测试 | — | packages/serializer |
| `packages/serializer/src/serializer/mindmap-serializer.test.ts` | 删除旧测试 | — | packages/serializer |
| `packages/serializer/src/serializer/mindmap-serializer.behavior.test.ts` | 新增 | 行为验证测试（round-trip/官方示例/边界/编辑操作） | packages/serializer |
| `packages/editor/src/nodes/mindmap-nodes.tsx` | 新增 | MindmapDefault/MindmapRect/MindmapRounded/MindmapCircle/MindmapCloud/MindmapBang/MindmapHexagon React Flow 节点组件 | packages/editor |
| `packages/editor/src/nodes/mindmap-shapes.tsx` | 新增 | SVG 形状生成器（7 种形状 + icon 渲染 + section 着色） | packages/editor |
| `packages/editor/src/mindmap-canvas.tsx` | 新增 | Mindmap 专用画布（基于 React Flow，注册 mindmap 节点类型，Parent Node 表达树结构） | packages/editor |
| `packages/editor/src/panels/mindmap-property-panel.tsx` | 新增 | 节点属性编辑面板（label/shape/icon/class） | packages/editor |
| `packages/editor/src/panels/mindmap-tree-panel.tsx` | 新增 | 树形结构编辑面板（添加子节点/删除节点/切换形状） | packages/editor |
| `packages/editor/src/index.ts` | 修改 | 导出 MindmapCanvas / mindmap 节点类型 | packages/editor |

## 调用路径

### 解析路径
```
用户输入 mindmap 代码
  ↓
MindmapParser.parse(source)
  ↓
mindmap-jison-builder.parse(source)  // 调用 jison 编译产物
  ↓
MindmapDB.addNode(level, id, descr, type)  // jison 按缩进层级调用
  ├─ 首个节点 → baseLevel = level, level = 0, isRoot = true
  ├─ 后续节点 → level = level - baseLevel
  ├─ getParent(level) → 找到 level < 当前 level 的最近节点作为父节点
  └─ parent.children.push(node)
  ↓
MindmapDB.decorateNode({ class, icon })  // 装饰上一个添加的节点
  ↓
MindmapDB.getData()
  ├─ assignSections(root) → 递归分配 section（root 子节点按索引 % (MAX_SECTIONS-1)）
  └─ flattenNodes(root, []) → 树形 → 扁平节点数组（含 level/section/type/icon/class/parentId）
  ↓
mapToGraphCanvasState(data)  // LayoutNode[] → MermaidNode[]（不生成 edges）
  ├─ LayoutNode.type=CIRCLE → MermaidNode.data.mindmapType='circle', shape='mindmap-circle'
  ├─ LayoutNode.type=RECT → MermaidNode.data.mindmapType='rect', shape='mindmap-rect'
  ├─ LayoutNode.type=ROUNDED_RECT → MermaidNode.data.mindmapType='rounded', shape='mindmap-rounded'
  ├─ LayoutNode.type=CLOUD → MermaidNode.data.mindmapType='cloud', shape='mindmap-cloud'
  ├─ LayoutNode.type=BANG → MermaidNode.data.mindmapType='bang', shape='mindmap-bang'
  ├─ LayoutNode.type=HEXAGON → MermaidNode.data.mindmapType='hexagon', shape='mindmap-hexagon'
  ├─ LayoutNode.type=DEFAULT → MermaidNode.data.mindmapType='default', shape='mindmap-default'
  ├─ LayoutNode.isRoot=true → MermaidNode.data.isRoot=true
  └─ parentId 通过 getParent(level) 关系重建（存入 MermaidNode.parentId）
  ↓
deriveEdgesFromParentId(nodes)  // 渲染时派生 edges（不持久化到 CanvasState.edges）
  ↓
layoutCanvas(nodes, derivedEdges, 'LR')  // cose-bilkent 布局（树形从左到右）
  ↓
返回 GraphCanvasState（仅含 nodes，edges 在渲染层动态派生）
```

### 序列化路径
```
GraphCanvasState (mindmap)
  ↓
MindmapSerializer.serialize(canvas)
  ↓
1. 输出 'mindmap'
2. 构建 childrenMap（parentId → children[]）
3. 找到 root（parentId 为 null/undefined 且 isRoot=true 的节点）
4. 递归序列化（DFS）：
   - 缩进 = '  '.repeat(level)
   - 形状语法映射：
     default  → id（无包裹）
     rect     → id[label]
     rounded  → id(label)
     circle   → id((label))
     cloud    → id)label)
     bang     → id))label)
     hexagon  → id{{label}}
   - icon 装饰：下一行 '::icon(iconName)'
   - class 装饰：下一行 '::class(className)'
5. 递归处理 children（level + 1）
  ↓
返回 { mermaid, errors }
```

### 编辑路径
```
用户在 MindmapCanvas 上操作
  ├─ 拖拽节点 → onNodesChange → setNodes → handleCodeChange → MindmapSerializer → WebSocket canvas_edit
  ├─ 双击节点 → 打开 MindmapPropertyPanel → 编辑 label/shape/icon/class → handleCodeChange
  ├─ 右键节点 → "添加子节点" → MindmapTreePanel → 创建新节点 parentId=当前节点 → handleCodeChange
  ├─ 右键节点 → "切换形状" → 弹出形状选择菜单 → 更新 mindmapType → handleCodeChange
  ├─ 右键节点 → "删除" → 递归删除子树 → handleCodeChange
  └─ Tab 键 → 添加子节点；Enter 键 → 添加兄弟节点（同级）
```

### 跨模块调用点
- `packages/serializer` → `packages/editor`：通过 CanvasState 类型传递
- `packages/editor` → `packages/serializer`：通过 onCodeChange 回调间接调用
- `packages/vscode-extension` / `packages/web-editor`：通过 WebSocket 接收 CanvasState，渲染 MindmapCanvas

### 跨进程边界
- WebSocket `canvas_update` / `canvas_edit` 消息：CanvasState 联合类型
- webview ↔ extension：postMessage 传递 CanvasState

## 接口签名

### MindmapDB（移植官方）

```typescript
// 类型引用自 M0 types.ts
import type {
  MermaidNode,
  MermaidEdge,
  MermaidNodeData,
  MermaidEdgeData,
  GraphMetadata,
  MindmapNodeType,
  MindmapDecorationInfo,
} from 'packages/serializer/src/types';

/** 节点类型常量（AST 层，与 MindmapNodeType 字符串映射） */
const MindmapNodeTypeConst = {
  DEFAULT: 0,    // no-border → 'default'
  NO_BORDER: 0,
  ROUNDED_RECT: 1,  // → 'rounded'
  RECT: 2,           // → 'rect'
  CIRCLE: 3,         // → 'circle'
  CLOUD: 4,          // → 'cloud'
  BANG: 5,           // → 'bang'
  HEXAGON: 6,        // → 'hexagon'
} as const;

/** MindmapDB 内部节点（AST 层，树形结构） */
interface MindmapDBNode {
  id: number;
  nodeId: string;
  level: number;
  descr: string;
  type: number;  // MindmapNodeTypeConst
  children: MindmapDBNode[];
  width: number;
  padding: number;
  section?: number;
  height?: number;
  class?: string;
  icon?: string;
  x?: number;
  y?: number;
  isRoot?: boolean;
  labelType?: string;
}

/** MindmapDB 移植版（去除 DOM/D3/getConfig 依赖） */
class MindmapDB {
  constructor();
  clear(): void;
  getParent(level: number): MindmapDBNode | null;
  getMindmap(): MindmapDBNode | null;
  addNode(level: number, id: string, descr: string, type: number): void;
  getType(startStr: string, endStr: string): number;
  decorateNode(decoration?: { class?: string; icon?: string }): void;
  type2Str(type: number): string;
  assignSections(node: MindmapDBNode, sectionNumber?: number): void;
  flattenNodes(node: MindmapDBNode, processedNodes: MindmapLayoutNode[]): void;
  // edges 不再由 DB 生成存储，改为渲染时从 parentId 派生（单一数据源）
  getData(): { nodes: MindmapLayoutNode[]; config: unknown };
}

/** 布局节点（flattenNodes 输出，AST 层） */
interface MindmapLayoutNode {
  id: string;
  domId: string;
  label: string;
  labelType: string;
  isGroup: boolean;
  shape: string;
  width: number;
  height: number;
  padding: number;
  cssClasses: string;
  cssStyles: string[];
  icon?: string;
  x?: number;
  y?: number;
  level: number;
  nodeId: string;
  type: number;
  section?: number;
  parentId?: string;  // 父节点 id（用于派生 edges）
}
```

> **设计说明**：MindmapDB 不再生成 `MindmapLayoutEdge`。edges 是派生数据，在渲染时从 `MindmapLayoutNode.parentId` 动态计算。这保证 nodes 是唯一数据源，避免 edges 与 parentId 冗余导致不一致。

### MindmapParser

```typescript
class MindmapParser implements DiagramParser<GraphCanvasState> {
  readonly diagramType = 'mindmap' as const;
  parse(source: string, errorCollector?: ErrorCollector): TypedParseResult<GraphCanvasState>;
}
```

### MindmapSerializer

```typescript
class MindmapSerializer implements DiagramSerializer<GraphCanvasState> {
  readonly diagramType = 'mindmap' as const;
  serialize(canvas: GraphCanvasState): SerializeResult;
}
```

### 类型扩展（types.ts）

> M0 已统一定义 `MermaidNodeData` / `MermaidEdgeData` / `GraphMetadata` 及 Mindmap 专用子类型（`MindmapNodeType` / `MindmapDecorationInfo`），M6 直接引用，不重新定义。

```typescript
// M6 不新增 types.ts 类型，全部引用 M0 已定义类型：
import type {
  MermaidNode,
  MermaidEdge,
  MermaidNodeData,
  MermaidEdgeData,
  GraphMetadata,
  MindmapNodeType,
  MindmapDecorationInfo,
} from 'packages/serializer/src/types';

// M0 已定义的 Mindmap 相关字段（供 M6 使用，无需重新声明）：
// - MermaidNodeData.mindmapType: MindmapNodeType
// - MermaidNodeData.mindmapIcon: string
// - MermaidNodeData.mindmapClass: string
// - GraphMetadata.mindmapDecorations: MindmapDecorationInfo[]
//
// 注意：mindmap 的 edges 不存储在 CanvasState.edges 中，而是从 nodes 的 parentId 关系派生
// （在渲染时动态计算）。nodes 是唯一数据源，edges 是派生数据。
```

### 编辑器组件

```typescript
/** Mindmap 专用画布 */
function MindmapCanvas(props: {
  canvas: GraphCanvasState;
  onCanvasChange: (canvas: GraphCanvasState) => void;
}): JSX.Element;

/** Mindmap 节点类型注册 */
const mindmapNodeTypes: NodeTypes = {
  'mindmap-default': MindmapDefaultNode,
  'mindmap-rect': MindmapRectNode,
  'mindmap-rounded': MindmapRoundedNode,
  'mindmap-circle': MindmapCircleNode,
  'mindmap-cloud': MindmapCloudNode,
  'mindmap-bang': MindmapBangNode,
  'mindmap-hexagon': MindmapHexagonNode,
};

/** 节点属性面板 */
function MindmapPropertyPanel(props: {
  node: MermaidNode;
  onChange: (updates: Partial<MermaidNode>) => void;
  onDelete: () => void;
}): JSX.Element;

/** 树形结构面板 */
function MindmapTreePanel(props: {
  rootNodes: MermaidNode[];
  onAddChild: (parentId: string) => void;
  onAddSibling: (parentId: string | null) => void;
  onDelete: (nodeId: string) => void;
  onShapeChange: (nodeId: string, shape: MindmapNodeType) => void;
}): JSX.Element;
```

## 关键决策

### 决策 1：方案B 移植官方 MindmapDB
**选择**: 移植官方 `mindmapDb.ts`，去除 DOM/D3/getConfig 依赖
**理由**: 
- L0 决策 1 已定"自研 jison 移植"
- 官方 MindmapDB 完整支持 7 种形状/icon/class/section 着色/树形结构
- 自研简化版必然丢失语义（当前实现就是反例，丢失 icon/class/cloud/bang）
- institution.md "做最对的，不做最简单的"
**实现要点**:
- 复制 `mindmapDb.ts`，删除 `D3Element`/`getConfig`/`getUserDefinedConfig`/`v4` 依赖
- `getConfig()` 替换为默认配置常量
- `sanitizeText` 保留（纯字符串处理）
- `MAX_SECTIONS` 从 `svgDraw.ts` 移植为常量

### 决策 2：方案A React Flow + 自定义 mindmap 节点
**选择**: 使用 React Flow，注册 7 种 mindmap 节点类型，用 Parent Node 表达树结构
**理由**:
- L0 决策 2 已定"保留 React Flow + 扩展"
- mindmap 是树结构，React Flow Parent Node 机制天然适合
- **edges 为派生数据** — 父子关系通过 parentId 表达，edges 在渲染时从 parentId 派生（单一数据源原则）
**节点类型映射**:
| MindmapNodeType | React Flow NodeType | 形状 |
|-----------------|---------------------|------|
| default | mindmap-default | 无边框文本 |
| rect | mindmap-rect | 矩形 |
| rounded | mindmap-rounded | 圆角矩形 |
| circle | mindmap-circle | 圆形 |
| cloud | mindmap-cloud | 云形 |
| bang | mindmap-bang | 爆炸形 |
| hexagon | mindmap-hexagon | 六边形 |

### 决策 3：cose-bilkent 布局（唯一布局算法，无 fallback）
**选择**: 使用 cose-bilkent 布局算法作为 mindmap 的唯一布局算法
**理由**:
- L0 决策 3 "按图表类型选择最佳布局"
- 官方 mindmap 默认使用 cose-bilkent（除非用户自定义 layout）
- cose-bilkent 适合树形/网络结构，自动处理层级和间距
- **禁止 fallback** — 若 cose-bilkent 不可用，直接报错而非 fallback 到 dagre（fallback 会掩盖主逻辑缺陷，违反 institution.md 核心原则 2）
**实现要点**:
- cose-bilkent 作为 mindmap 唯一布局算法，不提供 dagre fallback
- 若 cose-bilkent 加载失败或不可用，抛出明确错误（`MindmapLayoutError: cose-bilkent layout engine unavailable`）
- 布局后根据 section 字段着色节点
- edges 从 parentId 派生后传入布局算法（布局需要边信息，但 edges 不持久化在 CanvasState）

### 决策 4：方案B 完整编辑面板
**选择**: 实现 MindmapPropertyPanel / MindmapTreePanel
**理由**:
- 用户要求"必须保证编辑功能完整完善"
- 当前实现"编辑功能也是残次品"
**面板功能**:
- MindmapPropertyPanel: 编辑 label/shape/icon/class
- MindmapTreePanel: 添加子节点/添加兄弟节点/删除节点/切换形状/拖拽排序

### 决策 5：保留 CanvasState 作为数据模型
**选择**: GraphCanvasState 扩展 mindmap 专用字段（mindmapType/mindmapIcon/mindmapClass）
**理由**:
- L0 决策 5 "保留 CanvasState 联合类型"
- 单一数据源原则 — nodes 是唯一数据源，edges 从 parentId 派生
- WebSocket 消息统一使用 CanvasState 联合类型

### 决策 6：节点 ID 使用 nodeId 字段，canvas id 使用数字
**选择**: MermaidNode.id = LayoutNode.id（数字字符串），MermaidNode.data.nodeId 保存用户定义的 ID
**理由**:
- 官方 MindmapNode.id 是数字（自增），nodeId 是用户定义的字符串
- 用户定义的 nodeId 可能重复或含特殊字符，不适合作为 React Flow key
- 数字 ID 保证唯一性，nodeId 用于序列化时还原
**实现要点**:
- 解析时：MermaidNode.id = LayoutNode.id（如 "0", "1", "2"）
- 序列化时：使用 MermaidNode.data.nodeId 还原用户定义的 ID

### 决策 7：新增节点强制 parentId（修复 P0 缺陷）
**选择**: 在 MindmapCanvas 的 addNodeFromLibrary 中，新增节点必须设置 parentId
**理由**:
- project_memory 记录的 P0 缺陷："mindmap new nodes have no parentId"
- mindmap 是树结构，每个节点（除 root）必须有父节点
- 无 parentId 的节点会被序列化器误认为新 root，导致多个 root 错误
**实现要点**:
- addNodeFromLibrary(parentId) 强制传入 parentId
- 若画布为空，第一个节点自动设为 root（parentId=undefined, isRoot=true）
- 若画布非空且未指定 parentId，拒绝添加（抛异常或提示用户选择父节点）

### 决策 8：icon 和 class 作为节点装饰行
**选择**: icon/class 在序列化时作为独立行输出，缩进比节点多一级
**理由**:
- 官方语法：`::icon(name)` 和 `::class(name)` 必须紧跟在节点定义后，缩进相同
- 解析时 decorateNode 装饰最后一个添加的节点
**序列化格式**:
```
mindmap
  root((mindmap))
    Origins
      ::icon(fa fa-book)
      Long history
```

## 评审检查点

- [x] 文件清单已明确，模块边界无违反（serializer 不引用 React/DOM，editor 不引用 MCP/WebSocket）
- [x] 调用路径已画出，数据流转无断裂（解析→DB→getData→mapToCanvasState→布局→渲染；编辑→序列化→WebSocket）
- [x] 接口签名已定义，类型严格无 `any`（MindmapDB/MindmapParser/MindmapSerializer/编辑器组件全部 typed）
- [x] 无架构缺陷（7 种形状/icon/class/section 着色/树形结构/P0 缺陷修复 全部支持）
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
    - 移除 MindmapShape/MermaidNodeData/MermaidEdgeData 重定义，改为从 M0 types.ts import
    - 移除 MindmapNode/MindmapLayoutEdge 重定义，AST 层类型重命名为 MindmapDBNode/MindmapLayoutNode
    - NodeType 常量重命名为 MindmapNodeTypeConst（避免与 M0 MindmapNodeType 类型重名）
    - **移除 cose-bilkent fallback** — cose-bilkent 作为唯一布局算法，不可用时直接报错（不 fallback 到 dagre）
    - **mindmap edges 改为派生字段** — edges 不存储在 CanvasState.edges 中，从 nodes 的 parentId 派生（单一数据源）
    - MindmapDB.getData 不再返回 edges，移除 generateEdges 方法
    - MindmapLayoutNode 新增 parentId 字段用于派生 edges
    - 所有 Mindmap 专用子类型（MindmapDecorationInfo）引用 M0 定义
