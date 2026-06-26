# 模块1：可视化编辑器 - 详细设计

## 模块信息

| 项目 | 内容 |
|------|------|
| 模块名称 | 可视化编辑器 |
| 模块职责 | 画布UI、节点/边交互、状态管理 |
| 关键技术 | React Flow v12 (@xyflow/react)、Zustand |
| 设计开始时间 | 2026-06-19 02:50:00 |
| 当前层级 | L1 功能模块级 |

## L1 设计分析

### 核心设计问题

1. **节点形状映射**：Mermaid flowchart 有 14 种基础节点形状 + v11.3.0 扩展形状，如何映射到 React Flow 自定义节点？
2. **交互模式**：用户如何创建、编辑、连接、删除节点和边？
3. **布局策略**：用户手动布局 vs 自动布局 vs 混合布局？
4. **状态管理**：画布状态如何组织？如何与 MCP 服务同步？
5. **子图支持**：Mermaid subgraph 如何映射到 React Flow 的 Sub Flows？

### 技术调研结论（2026-06-19）

#### React Flow v12 关键特性

- **Sub Flows**：通过 `parentId` 实现节点嵌套，支持 group 节点类型
- **自定义节点**：React 组件，支持 Handle（连接点）
- **自定义边**：支持 Bezier、straight、step、smoothstep、simplebezier
- **交互**：缩放、平移、框选、多选、删除、连接
- **附加组件**：Background、Minimap、Controls、NodeToolbar、NodeResizer
- **状态管理**：原生支持 Zustand，提供 useReactFlow hook
- **v12.11.0**：新增 autoPanOnSelection

#### Mermaid Flowchart 节点形状（基础14种）

| 语法 | 形状 | 说明 |
|------|------|------|
| `A[文本]` | 矩形 | 默认节点 |
| `A(文本)` | 圆角矩形 | 圆角节点 |
| `A([文本])` | 胶囊 | 体育场形状 |
| `A[[文本]]` | 子程序 | 双竖线矩形 |
| `A[(文本)]` | 圆柱 | 数据库形状 |
| `A((文本))` | 圆形 | 圆形节点 |
| `A>文本]` | 不对称 | 旗帜形状 |
| `A{文本}` | 菱形 | 决策节点 |
| `A{{文本}}` | 六边形 | 六边形节点 |
| `A[/文本/]` | 平行四边形 | 输入/输出 |
| `A[\文本\]` | 平行四边形反向 | 反向平行四边形 |
| `A[/文本\]` | 梯形 | 梯形节点 |
| `A[\文本/]` | 梯形反向 | 反向梯形 |
| `A(((文本)))` | 双圆 | 双圆形节点 |

#### Mermaid 连线样式

| 语法 | 样式 | 说明 | 实现状态 |
|------|------|------|----------|
| `A --> B` | 实线箭头 | 标准连接 | ✅ arrow |
| `A --- B` | 实线 | 无箭头连接 | ✅ line |
| `A -.- B` | 虚线 | 虚线无箭头 | ✅ dotted |
| `A -.-> B` | 虚线箭头 | 虚线连接 | ✅ dotted-arrow |
| `A ==> B` | 粗线箭头 | 强调连接 | ✅ thick |
| `A -- 标签 --> B` | 带标签 | 文本标签 | ✅ 标签语法 |
| `A -->|标签| B` | 带标签 | 另一种语法 | ✅ 标签语法 |
| `A ---o B` | 圆形边 | 圆形端点 | ✅ circle |
| `A ---x B` | 交叉边 | 交叉端点 | ✅ cross |
| `A o--o B` | 双向圆形 | 双向圆形 | ❌ 未实现 |
| `A x--x B` | 双向交叉 | 双向交叉 | ❌ 未实现 |
| `A <---> B` | 双向箭头 | 双向连接 | ✅ bidirectional |

## L1 设计决策

| 序号 | 时间戳 | 决策点 | 方案A | 方案B | 方案C | 用户选择 | 选择理由 |
|------|--------|--------|-------|-------|-------|----------|----------|
| 1.1 | 02:55:00 | 节点形状支持范围 | 基础14种形状 | 基础+扩展形状 | 精选子集(8-10种) | 基础14种形状 | 实际实现采用14种（10精选+4扩展：asymmetric/parallelogram-reverse/trapezoid/trapezoid-reverse），因 SKILL.md 已对外声明14种，回退风险高 `[决策变更 2026-06-19]` |
| 1.2 | 02:55:00 | 用户交互模式 | 拖拽优先+工具栏 | 工具栏优先 | 混合模式(专业级) | 拖拽优先+工具栏 | 符合React Flow原生交互习惯，学习成本低 |
| 1.3 | 02:55:00 | 布局策略 | 纯手动布局 | 手动+自动布局辅助 | 纯自动布局 | 手动+自动布局辅助 | 平衡可控性和便利性，AI生成时自动布局 |
| 1.4 | 02:55:00 | 状态管理架构 | Zustand集中式 | Zustand+事件总线 | React Context | Zustand集中式 | 简单高效，React Flow原生支持 |

### 用户补充功能预想（重要）

1. **create_view 弹出机制**：AI 调用 create_view 后，自动弹出网页让用户查看（或集成 VScode 插件，在 VScode 内弹出）
2. **get_input 消费标记机制**：AI 调用 get_input 消费画布内容后，画布标记"已消费"状态；用户点击"重新启用"前，画布内容不再输入给 AI

### 节点形状清单（14种）

| 序号 | 语法 | 形状 | 说明 | 优先级 |
|------|------|------|------|--------|
| 1 | `A[文本]` | 矩形 | 默认节点 | P0 |
| 2 | `A(文本)` | 圆角矩形 | 圆角节点 | P0 |
| 3 | `A([文本])` | 胶囊 | 体育场形状 | P0 |
| 4 | `A{文本}` | 菱形 | 决策节点 | P0 |
| 5 | `A((文本))` | 圆形 | 圆形节点 | P0 |
| 6 | `A[(文本)]` | 圆柱 | 数据库形状 | P1 |
| 7 | `A{{文本}}` | 六边形 | 六边形节点 | P1 |
| 8 | `A[/文本/]` | 平行四边形 | 输入/输出 | P1 |
| 9 | `A[[文本]]` | 子程序 | 子程序 | P2 |
| 10 | `A(((文本)))` | 双圆 | 双圆形节点 | P2 |
| 11 | `A>文本]` | 不对称 | 旗帜形状 | P2 |
| 12 | `A[\文本\]` | 平行四边形反向 | 反向平行四边形 | P2 |
| 13 | `A[/文本\]` | 梯形 | 梯形节点 | P2 |
| 14 | `A[\文本/]` | 梯形反向 | 反向梯形 | P2 |

### 未添加节点形状清单（预留扩展）

| 语法 | 形状 | 说明 |
|------|------|------|
| `A@{ shape: xxx }` | v11.3.0扩展形状 | 30+种扩展形状（v11.3.0+） |

## 用户交互设计

### 场景清单

| 场景 | 触发方式 | 操作流程 | 预期结果 |
|------|----------|----------|----------|
| 创建节点 | 双击画布 / 工具栏按钮 / 快捷键N | 1.触发创建 2.选择形状 3.输入文本 | 画布新增节点，自动选中 |
| 连接节点 | 从Handle拖拽到目标节点 | 1.鼠标悬停节点显示Handle 2.从Handle拖拽 3.释放到目标节点 | 创建边，自动选择连线样式 |
| 编辑节点文本 | 双击节点 | 1.双击节点 2.内联编辑文本 3.Enter确认 | 节点文本更新 |
| 编辑边标签 | 双击边 | 1.双击边 2.内联编辑标签 3.Enter确认 | 边标签更新 |
| 切换节点形状 | 选中节点→工具栏形状选择 | 1.选中节点 2.点击工具栏形状图标 | 节点形状切换 |
| 切换连线样式 | 选中边→工具栏样式选择 | 1.选中边 2.点击工具栏样式图标 | 边样式切换 |
| 删除元素 | 选中+Delete键 / 工具栏删除 | 1.选中节点/边 2.按Delete | 删除元素 |
| 创建子图 | 工具栏子图按钮 / 框选+右键 | 1.选中多个节点 2.创建子图 | 节点归入子图 |
| 自动布局 | 工具栏自动布局按钮 | 1.点击自动布局 2.选择布局算法 | 节点重新排列 |
| 标记重新启用 | 点击"已消费"标记 | 1.画布显示"已消费"状态 2.用户点击"重新启用" | 画布恢复可输入状态 |

### 界面布局

```
┌─────────────────────────────────────────────────────────────┐
│ 顶部工具栏: [添加节点▼] [形状▼] [连线▼] [自动布局] [已消费标记] │
├──────────┬──────────────────────────────────┬───────────────┤
│ 左侧面板  │                                  │ 右侧面板       │
│ 节点库    │         画布区域                  │ 属性编辑器     │
│ - 矩形    │      (React Flow Canvas)         │ - 节点属性     │
│ - 圆角    │                                  │ - 样式设置     │
│ - 菱形    │                                  │ - 连线设置     │
│ - ...     │                                  │               │
│           │                                  │               │
├──────────┴──────────────────────────────────┴───────────────┤
│ 底部状态栏: 节点数:5 边数:4 | 状态:待消费/已消费 | Mermaid预览  │
└─────────────────────────────────────────────────────────────┘
```

### 交互细节

1. **节点创建**：双击画布在该位置创建默认矩形节点，自动进入文本编辑模式
2. **Handle 显示**：鼠标悬停节点时显示 4 个 Handle（上下左右），支持双向连接
3. **内联编辑**：双击节点/边进入编辑模式，Enter 确认，Esc 取消
4. **多选**：Shift+拖拽框选，Ctrl/Cmd+点击追加选择
5. **已消费标记**：画布右上角显示状态徽章，点击"重新启用"按钮恢复

## 数据流转设计

### 画布状态数据结构

```typescript
// 画布状态（P2-19 对齐代码实现：分离为 CanvasState + ConsumedState + 独立字段）
// 实际代码见 packages/serializer/src/types.ts 和 packages/server/src/store.ts

// 画布内容状态（仅画布数据，不含消费/视口/标题）
interface CanvasState {
  nodes: MermaidNode[];
  edges: MermaidEdge[];
  direction: 'TB' | 'TD' | 'BT' | 'RL' | 'LR';  // 流程图方向
}

// 消费状态（独立分离，配合消费状态机管理）
interface ConsumedState {
  consumed: boolean;  // 是否已被AI消费
  lastConsumedAt: number | null;  // 上次消费时间戳
  canvasSource: 'user' | 'ai' | null;  // 画布内容来源（用户绘制/AI生成/空）
}

// 视口状态（独立分离，viewport 变化不重置 consumed）
interface Viewport {
  x: number;
  y: number;
  zoom: number;
}

// 服务端 EditorStore 聚合所有状态（packages/server/src/store.ts）
interface EditorStore extends CanvasState, ConsumedState {
  title: string | null;  // 图表标题（独立字段）
  viewport: Viewport;     // 视口（独立字段）

  // 画布操作方法
  setCanvas: (state: Partial<CanvasState>) => void;
  addNode: (node: MermaidNode) => void;
  updateNode: (id: string, data: Partial<MermaidNode>) => void;
  removeNode: (id: string) => void;
  addEdge: (edge: MermaidEdge) => void;
  updateEdge: (id: string, data: Partial<MermaidEdge>) => void;
  removeEdge: (id: string) => void;
  setDirection: (dir: CanvasState['direction']) => void;

  // 视口操作
  setViewport: (viewport: Viewport) => void;

  // 消费状态操作
  setConsumed: (consumed: boolean) => void;
  setCanvasSource: (source: 'user' | 'ai' | null) => void;
  setLastConsumedAt: (timestamp: number | null) => void;
  resetConsumed: () => void;

  // 标题操作
  setTitle: (title: string | null) => void;

  // 读取方法
  getCanvas: () => CanvasState;
  getConsumedState: () => ConsumedState;
  getTitle: () => string | null;
  getViewport: () => Viewport;
}
```

**设计理由**（P2-19 对齐代码实现）：
- **CanvasState 与 ConsumedState 分离**：画布内容与消费状态是不同维度的关注点，分离后便于序列化器只关注画布数据（serializeMermaid 只需 CanvasState），消费状态由状态机独立管理
- **viewport 独立**：viewport 变化不重置 consumed（不是内容编辑），与画布内容编辑独立同步
- **title 独立**：title 是元数据，不属于画布内容也不属于消费状态

```typescript
// Mermaid 节点（扩展 React Flow Node）
interface MermaidNode {
  id: string;
  type: MermaidShapeType;  // 'rect' | 'rounded' | 'stadium' | ...
  position: { x: number; y: number };
  data: {
    label: string;  // 节点显示文本
    shape: MermaidShapeType;  // 形状类型
    style?: NodeStyle;  // 自定义样式
  };
  parentId?: string;  // 子图父节点ID
  extent?: 'parent' | { x: [number, number]; y: [number, number] };
}

// Mermaid 边（扩展 React Flow Edge）
interface MermaidEdge {
  id: string;
  source: string;
  target: string;
  type: 'default' | 'straight' | 'step' | 'smoothstep';
  data: {
    edgeStyle: MermaidEdgeStyle;  // 'arrow' | 'dotted' | 'thick' | ...
    label?: string;  // 边标签
  };
  markerStart?: EdgeMarker;
  markerEnd?: EdgeMarker;
}

// Mermaid 形状类型
type MermaidShapeType =
  | 'rect'           // A[文本] 矩形
  | 'rounded'        // A(文本) 圆角
  | 'stadium'        // A([文本]) 胶囊
  | 'diamond'        // A{文本} 菱形
  | 'circle'         // A((文本)) 圆形
  | 'cylinder'       // A[(文本)] 圆柱
  | 'hexagon'        // A{{文本}} 六边形
  | 'parallelogram'  // A[/文本/] 平行四边形
  | 'subroutine'     // A[[文本]] 子程序
  | 'doublecircle';  // A(((文本))) 双圆

// Mermaid 边样式
type MermaidEdgeStyle =
  | 'arrow'        // --> 实线箭头
  | 'line'         // --- 实线
  | 'dotted'       // -.- 虚线
  | 'dotted-arrow' // -.-> 虚线箭头
  | 'thick'        // ==> 粗线箭头
  | 'circle'       // ---o 圆形边
  | 'cross'        // ---x 交叉边
  | 'bidirectional'; // <---> 双向箭头
```

### 数据流转图

```
┌─────────────────────────────────────────────────────────────┐
│                    可视化编辑器数据流转                        │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  [用户操作]                                                  │
│      │                                                      │
│      ▼                                                      │
│  [React Flow 交互层]                                        │
│      │                                                      │
│      ▼                                                      │
│  [Zustand Store] ◄──── [MCP服务状态同步]                    │
│      │                      ▲                               │
│      ├── nodes/edges ───────┼── 画布状态变化通知            │
│      ├── viewport           │                               │
│      ├── direction          │                               │
│      └── consumed ──────────┼── 消费状态变化通知            │
│                             │                               │
│      ▼                      │                               │
│  [序列化器调用]              │                               │
│      │                      │                               │
│      ▼                      │                               │
│  [Mermaid代码] ─────────────┘── 提供给MCP服务               │
│                                                             │
│  [AI注入画布]                                                │
│      │                                                      │
│      ▼                                                      │
│  [MCP服务] → [序列化器解析] → [Zustand Store更新] → [渲染]  │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

### 消费状态流转（修复后）

```
[初始状态: 待消费, canvasSource: null]
      │
      │ 用户编辑画布 (CANVAS_EDIT事件)
      ▼
[待消费, canvasSource: 'user'] ──── AI调用get_input ────► [已消费, canvasSource: 'user']
      ▲                              (CONSUME事件)              │
      │                                                        │ 用户点击"重新启用" (RESET事件)
      │                                                        ▼
      │                                              [待消费, canvasSource: 'user']
      │                                                        │
      │                                                        │ AI再次调用get_input
      │                                                        ▼
      │                                              [已消费] (返回已消费提示，不返回数据)
      │                                                        │
      │                                                        │ 用户编辑画布 (CANVAS_EDIT)
      │                                                        ▼
      └──────────────────────────────────────────── [待消费, canvasSource: 'user']
      (用户编辑后自动重置为待消费，AI可再次读取)

[AI调用create_view (CREATE_VIEW事件)]
      → [已消费, canvasSource: 'ai']
      (AI生成内容标记已消费，不会被get_input误读为用户绘制)
      → 用户编辑 → CANVAS_EDIT → [待消费, canvasSource: 'user']
```

**修复说明**：
- CANVAS_EDIT 事件重置 consumed=false（原设计不重置，导致数据流转断裂）
- CREATE_VIEW 事件设置 consumed=true + canvasSource='ai'（原设计 consumed=false，导致AI图被误读）
- canvasSource 字段区分内容来源，确保 get_input 只读取用户绘制的内容

## L2 子功能划分

### 推荐 L2 子功能划分方案

| 子功能 | 职责 | 优先级 |
|--------|------|--------|
| L2-1.1 画布渲染 | React Flow 画布、背景、Minimap、Controls | P0 |
| L2-1.2 节点系统 | 14种自定义节点组件、Handle管理 | P0 |
| L2-1.3 边系统 | 自定义边组件、连线样式、标签 | P0 |
| L2-1.4 子图系统 | subgraph 支持、嵌套布局 | P1 `[未执行]` |
| L2-1.5 交互系统 | 拖拽、连接、编辑、删除、选择 | P0 |
| L2-1.6 工具栏系统 | 顶部工具栏、左侧节点库、右侧属性面板 | P0 `[部分执行]`（导入/导出未实现） |
| L2-1.7 状态管理 | Zustand Store、消费状态、历史记录 | P0 `[有冲突]`（架构演进，见L2-1.7说明） |
| L2-1.8 自动布局 | ELK 集成、一键布局 | P1 `[未执行]` |
| L2-1.9 消费状态UI | 已消费徽章、重新启用按钮 | P0 |

## L2 详细设计

### L2-1.1 画布渲染

**职责**：React Flow 画布容器、背景、Minimap、Controls 渲染

**接口定义**：
```typescript
// 画布组件 Props（实现于 packages/editor/src/types.ts）
// 数据流设计（单向，无循环）：
// - 服务端同步：syncNodes/syncEdges/syncDirection/syncViewport → Canvas 内部 useEffect → React Flow state
// - 本地操作：React Flow state → ref → onCanvasEdit/onViewportChange 回调 → 外部发送到服务端
interface CanvasProps {
  // 服务端同步状态（变化时覆盖 Canvas 内部 state）
  syncNodes: MermaidNode[];
  syncEdges: MermaidEdge[];
  syncDirection: FlowchartDirection;
  syncViewport: Viewport | null;  // 服务端同步的视口（平移/缩放）

  // 消费状态
  consumed: boolean;
  canvasSource: 'user' | 'ai' | null;
  lastConsumedAt: number | null;

  // WebSocket 连接状态
  connectionStatus: 'connected' | 'reconnecting' | 'disconnected';

  // 编辑回调（用户操作触发，外部负责发送到服务端）
  onCanvasEdit: (canvas: CanvasSnapshot) => void;
  onDirectionChange: (dir: FlowchartDirection) => void;
  onResetConsumed: () => void;
  onViewportChange: (viewport: Viewport) => void;  // 视口变化回调（用户平移/缩放触发）
}

// 画布快照（用于发送到服务端）
interface CanvasSnapshot {
  nodes: MermaidNode[];
  edges: MermaidEdge[];
  direction: FlowchartDirection;
}

// 画布配置
const defaultEdgeOptions = {
  type: 'smoothstep',
  markerEnd: { type: MarkerType.ArrowClosed },
};
```

**处理流程**：
```
1. ReactFlow 组件接收 nodes/edges/onNodesChange/onEdgesChange
2. 渲染 Background（点阵背景）
3. 渲染 MiniMap（右下角缩略图）
4. 渲染 Controls（缩放/居中/锁定按钮）
5. 节点类型映射：nodeTypes = { rect: RectNode, rounded: RoundedNode, ... }
6. 边类型映射：edgeTypes = { default: MermaidEdge, smoothstep: MermaidEdge }
```

**依赖关系**：
- 依赖 @xyflow/react（React Flow v12）
- 被 L2-1.5（交互系统）调用
- 被 L2-3.6/L2-3.7（VScode插件/Web编辑器）共享使用

---

### L2-1.2 节点系统

**职责**：14种自定义节点组件、Handle管理

**接口定义**：
```typescript
// 基础节点组件 Props
interface MermaidNodeProps {
  data: {
    label: string;
    shape: MermaidShapeType;
    style?: NodeStyle;
  };
  selected: boolean;
  id: string;
}

// 节点类型注册
const nodeTypes: NodeTypes = {
  rect: RectNode,
  rounded: RoundedNode,
  stadium: StadiumNode,
  diamond: DiamondNode,
  circle: CircleNode,
  cylinder: CylinderNode,
  hexagon: HexagonNode,
  parallelogram: ParallelogramNode,
  subroutine: SubroutineNode,
  doublecircle: DoubleCircleNode,
};

// Handle 配置（4个连接点：上下左右）
const handleConfig = {
  top: { type: 'source', position: Position.Top, id: 'top' },
  bottom: { type: 'source', position: Position.Bottom, id: 'bottom' },
  left: { type: 'source', position: Position.Left, id: 'left' },
  right: { type: 'source', position: Position.Right, id: 'right' },
};
```

**处理流程**：
```
1. 根据节点 data.shape 选择对应组件
2. 渲染节点形状（SVG/CSS）
3. 渲染节点文本（data.label）
4. 渲染4个 Handle（鼠标悬停时显示）
5. 选中状态高亮（selected边框）
6. 双击进入编辑模式（触发 onNodeDoubleClick）
```

**依赖关系**：
- 依赖 @xyflow/react（Handle组件）
- 被 L2-1.1（画布渲染）注册使用

---

### L2-1.3 边系统

**职责**：自定义边组件、连线样式、标签

**接口定义**：
```typescript
// 自定义边组件 Props
interface MermaidEdgeProps extends EdgeProps {
  data: {
    edgeStyle: MermaidEdgeStyle;
    label?: string;
  };
}

// 边样式→视觉映射
const edgeStyleMap: Record<MermaidEdgeStyle, { stroke: string; strokeWidth: number; strokeDasharray?: string; markerEnd?: string; markerStart?: string }> = {
  arrow:         { stroke: '#333', strokeWidth: 2, markerEnd: 'arrowclosed' },
  line:          { stroke: '#333', strokeWidth: 2 },
  dotted:        { stroke: '#333', strokeWidth: 2, strokeDasharray: '5,5' },
  'dotted-arrow':{ stroke: '#333', strokeWidth: 2, strokeDasharray: '5,5', markerEnd: 'arrowclosed' },
  thick:         { stroke: '#333', strokeWidth: 4, markerEnd: 'arrowclosed' },
  circle:        { stroke: '#333', strokeWidth: 2, markerEnd: 'circle' },
  cross:         { stroke: '#333', strokeWidth: 2, markerEnd: 'cross' },
  bidirectional: { stroke: '#333', strokeWidth: 2, markerStart: 'arrowclosed', markerEnd: 'arrowclosed' },
};
```

**处理流程**：
```
1. 根据边 data.edgeStyle 获取视觉样式
2. 渲染 Bezier/SmoothStep 路径
3. 渲染标签（EdgeLabelRenderer，data.label）
4. 双击边进入标签编辑模式
5. 选中边高亮
```

**依赖关系**：
- 依赖 @xyflow/react（BaseEdge、EdgeLabelRenderer）
- 被 L2-1.1（画布渲染）注册使用

---

### L2-1.5 交互系统

**职责**：拖拽、连接、编辑、删除、选择

**接口定义**：
```typescript
// 交互回调
interface InteractionHandlers {
  onNodeDragStart: (event: React.MouseEvent, node: MermaidNode) => void;
  onNodeDragStop: (event: React.MouseEvent, node: MermaidNode) => void;
  onConnect: (connection: Connection) => void;
  onNodeDoubleClick: (event: React.MouseEvent, node: MermaidNode) => void;
  onEdgeDoubleClick: (event: React.MouseEvent, edge: MermaidEdge) => void;
  onNodesDelete: (nodes: MermaidNode[]) => void;
  onEdgesDelete: (edges: MermaidEdge[]) => void;
  onSelectionChange: (selection: { nodes: MermaidNode[]; edges: MermaidEdge[] }) => void;
}

// 内联编辑器
interface InlineEditorProps {
  value: string;
  onConfirm: (value: string) => void;
  onCancel: () => void;
}
```

**处理流程**：
```
1. 节点拖拽：onNodeDrag → 更新 position → onNodeDragStop → 触发 CANVAS_EDIT 事件
2. 节点连接：onConnect → 创建新边（默认 arrow 样式）→ 触发 CANVAS_EDIT 事件
3. 节点编辑：onNodeDoubleClick → 显示 InlineEditor → onConfirm → 更新 label → CANVAS_EDIT
4. 边编辑：onEdgeDoubleClick → 显示 InlineEditor → onConfirm → 更新 label → CANVAS_EDIT
5. 删除：选中 + Delete → onNodesDelete/onEdgesDelete → CANVAS_EDIT
6. 多选：Shift+拖拽框选 / Ctrl+点击追加
```

**依赖关系**：
- 依赖 L2-1.7（状态管理，触发 CANVAS_EDIT）
- 被 L2-1.1（画布渲染）调用

---

### L2-1.6 工具栏系统

**职责**：顶部工具栏、左侧节点库、右侧属性面板

> **实现状态** `[部分执行]`：onExport/onImport 未实现（code-editor 仅只读显示），onAutoLayout 未实现（见 L2-1.8）。onAddNode 已由节点库点击添加替代。

**接口定义**：
```typescript
// 工具栏组件
interface ToolbarProps {
  onAddNode: (shape: MermaidShapeType) => void;
  onAutoLayout: () => void;
  onExport: () => void;
  onImport: (mermaid: string) => void;
}

// 节点库组件
interface NodeLibraryProps {
  shapes: MermaidShapeType[];
  onDragStart: (shape: MermaidShapeType) => void;
}

// 属性面板组件
interface PropertyPanelProps {
  selectedNode: MermaidNode | null;
  selectedEdge: MermaidEdge | null;
  onUpdateNode: (id: string, data: Partial<MermaidNode>) => void;
  onUpdateEdge: (id: string, data: Partial<MermaidEdge>) => void;
}
```

**处理流程**：
```
1. 工具栏：添加节点（下拉选择形状）、自动布局、导出mermaid、导入mermaid
2. 节点库：展示14种形状，支持拖拽到画布
3. 属性面板：选中节点时显示（文本、形状切换、样式），选中边时显示（样式、标签）
4. 属性变更 → 触发 CANVAS_EDIT 事件
```

**依赖关系**：
- 依赖 L2-1.7（状态管理）
- 依赖模块2（导入/导出 mermaid 代码）

---

### L2-1.7 状态管理

**职责**：Zustand Store、消费状态、与模块3共享Store实例

> **架构演进说明** `[有冲突]`：原设计规定"模块1和模块3同进程共享Store，客户端Store重置 consumed"。实际架构演进为：
> - **editor 包**通过 `CanvasProps` 注入状态，不绑定特定 Store 实现（因需同时支持 web-editor 和 vscode-extension）
> - **consumed 状态由服务端统一管理**：客户端编辑画布时发送 `canvas_edit` WebSocket 消息，服务端在 [ws-server.ts](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/server/src/ws-server.ts) 中触发 CANVAS_EDIT 事件重置 consumed，并广播 `consumed_update` 通知所有客户端
> - **客户端不自行重置 consumed**：客户端 Store（L2-1.8）仅作为服务端状态的镜像，通过 WebSocket 同步
> - 此演进使 editor 包解耦更清晰，且 consumed 状态由服务端单一管理避免多客户端不一致

**接口定义**：
```typescript
// Zustand Store（P2-19 对齐代码实现：EditorStore 聚合 CanvasState + ConsumedState + 独立字段）
// 实际代码见 packages/server/src/store.ts
interface EditorStore extends CanvasState, ConsumedState {
  // 画布状态（见 CanvasState 定义：nodes/edges/direction）
  // 消费状态（见 ConsumedState 定义：consumed/lastConsumedAt/canvasSource）

  // 独立字段（不属于 CanvasState 也不属于 ConsumedState）
  title: string | null;
  viewport: Viewport;

  // 画布操作方法
  setCanvas: (state: Partial<CanvasState>) => void;
  addNode: (node: MermaidNode) => void;
  updateNode: (id: string, data: Partial<MermaidNode>) => void;
  removeNode: (id: string) => void;
  addEdge: (edge: MermaidEdge) => void;
  updateEdge: (id: string, data: Partial<MermaidEdge>) => void;
  removeEdge: (id: string) => void;
  setDirection: (dir: CanvasState['direction']) => void;

  // 视口操作
  setViewport: (viewport: Viewport) => void;

  // 消费状态操作
  setConsumed: (consumed: boolean) => void;
  setCanvasSource: (source: 'user' | 'ai' | null) => void;
  setLastConsumedAt: (timestamp: number | null) => void;
  resetConsumed: () => void;

  // 标题操作
  setTitle: (title: string | null) => void;

  // 读取方法（供 WebSocket 重连同步使用）
  getCanvas: () => CanvasState;
  getConsumedState: () => ConsumedState;
  getTitle: () => string | null;
  getViewport: () => Viewport;

  // 订阅方法
  subscribe: (listener: (state: EditorStore) => void) => () => void;
}
```

> **注意**：客户端（web-editor/vscode-extension）的 Store 是服务端状态的镜像，通过 WebSocket 同步，不直接调用消费状态机。服务端 Store 是单一真相源。

> **Store 实现位置**：服务端 Store 创建于 `packages/server/src/store.ts`，使用 Zustand `create` 创建全局单例。客户端编辑画布时不会直接修改 consumed，而是通过 WebSocket 发送 `canvas_edit` 消息，由服务端触发 CANVAS_EDIT 事件重置 consumed（见下方处理流程）。

**处理流程**：
```
1. 创建全局 Zustand Store 单例（服务端 packages/server/src/store.ts）
2. 模块3（后端MCP服务）直接使用 Store 实例（同进程）
3. 模块1（前端）通过 WebSocket 与服务端同步，不直接访问 Store
4. 画布编辑流程（实际架构）：
   a. 客户端编辑画布 → 发送 canvas_edit WebSocket 消息
   b. 服务端收到 canvas_edit → 更新 Store nodes/edges
   c. 服务端触发 CANVAS_EDIT 事件 → 重置 consumed=false，设置 canvasSource='user'
   d. 服务端广播 canvas_update（broadcastExcept，不回传发送方）
   e. 服务端广播 consumed_update（broadcast，回传发送方以通知状态重置）
5. 模块3 通过 Store API 写入（create_view）：
   a. 更新 nodes/edges
   b. 设置 consumed = true（CREATE_VIEW 事件语义）
   c. 设置 canvasSource = 'ai'
```

**依赖关系**：
- 依赖 zustand
- 被模块3 L2-3.5（状态同步层）共享使用
- 被 L2-1.1~L2-1.9 所有子功能调用

**关键设计**：Store 是整个系统的数据真相源（服务端）。模块3同进程直接访问，模块1通过WebSocket同步。
- **画布编辑重置 consumed（服务端处理）**：客户端编辑画布发送 canvas_edit，服务端触发 CANVAS_EDIT 事件重置 consumed=false（非客户端Store直接重置）
- **canvasSource 区分来源**：用户编辑设为 'user'，AI 写入设为 'ai'

---

### L2-1.8 客户端 Store（web-editor）

**职责**：Web 编辑器客户端状态管理，通过 WebSocket 与服务端同步（本地状态为镜像，服务端 Store 为真相源）

**接口定义**（实现于 `packages/web-editor/src/store.ts`）：
```typescript
interface ClientEditorStore {
  // 画布状态
  nodes: MermaidNode[];
  edges: MermaidEdge[];
  direction: FlowchartDirection;

  // 视口（平移/缩放）— 新增，与服务端 viewport 同步
  viewport: Viewport | null;

  // 消费状态
  consumed: boolean;
  lastConsumedAt: number | null;
  canvasSource: 'user' | 'ai' | null;

  // 标题
  title: string | null;

  // 本地操作（触发 WebSocket 同步）
  setNodes: (nodes: MermaidNode[]) => void;
  setEdges: (edges: MermaidEdge[]) => void;
  addNode: (node: MermaidNode) => void;
  updateNode: (id: string, data: Partial<MermaidNode>) => void;
  removeNode: (id: string) => void;
  addEdge: (edge: MermaidEdge) => void;
  updateEdge: (id: string, data: Partial<MermaidEdge>) => void;
  removeEdge: (id: string) => void;
  setDirection: (dir: FlowchartDirection) => void;

  // 服务端同步操作（不触发 WebSocket 回传）
  setCanvasSync: (nodes: MermaidNode[], edges: MermaidEdge[], direction: FlowchartDirection) => void;
  setConsumedSync: (consumed: boolean, lastConsumedAt: number | null, canvasSource: 'user' | 'ai' | null) => void;
  setTitleSync: (title: string | null) => void;
  setViewportSync: (viewport: Viewport) => void;  // 新增：服务端视口同步

  // 读取
  getCanvas: () => { nodes: MermaidNode[]; edges: MermaidEdge[]; direction: FlowchartDirection };

  // 重置消费状态（触发 WebSocket）
  resetConsumed: () => void;
}
```

**处理流程**：
```
1. 客户端 Store 作为服务端 Store 的镜像，所有状态通过 WebSocket 同步
2. 本地操作（addNode/updateNode 等）更新本地状态 + 触发 canvas_edit 消息发送到服务端
3. 服务端同步操作（setCanvasSync/setViewportSync 等）仅更新本地状态，不回传服务端
   （避免循环：服务端 → 客户端 → 服务端）
4. viewport 字段：
   - 初始值 null（表示未同步）
   - 服务端 reconnect_sync 或 viewport_update 消息到达时，调用 setViewportSync 更新
   - 用户平移/缩放画布时，通过 CanvasProps.onViewportChange 回调发送 viewport_edit 到服务端
```

**依赖关系**：
- 依赖 zustand
- 依赖模块3 L2-3.4（WebSocket 服务器，通过 WebSocket 同步）
- 被 L2-1.1（画布渲染）调用，提供 CanvasProps 所需的状态和回调

**关键设计**：
- **本地状态为镜像**：客户端 Store 不是真相源，服务端 Store 才是。客户端 Store 仅作为渲染优化的本地缓存
- **服务端同步操作不回传**：setCanvasSync/setViewportSync 等方法仅更新本地状态，避免 WebSocket 消息循环
- **viewport 与画布内容分离**：viewport 变化不重置 consumed（不是内容编辑），与画布内容编辑（nodes/edges）独立同步

---

### L2-1.9 消费状态UI

**职责**：已消费徽章、重新启用按钮、连接状态显示

**接口定义**：
```typescript
// 消费状态徽章组件
interface ConsumedBadgeProps {
  consumed: boolean;
  canvasSource: 'user' | 'ai' | null;
  lastConsumedAt: number | null;
  onReset: () => void;
}

// 连接状态组件（新增，配合断线重连）
interface ConnectionStatusProps {
  status: 'connected' | 'reconnecting' | 'disconnected';
  reconnectAttempts: number;
}
```

**处理流程**：
```
1. 根据 consumed + canvasSource 显示状态：
   - consumed=false, canvasSource=null → "空画布"（灰色）
   - consumed=false, canvasSource='user' → "待消费（用户绘制）"（绿色）
   - consumed=true, canvasSource='user' → "已消费" + 高亮"重新启用"按钮（黄色）
   - consumed=true, canvasSource='ai' → "AI生成内容（已消费）"（蓝色）
2. 用户点击"重新启用" → 调用 onReset → 触发 RESET 事件
3. 连接状态显示（右下角）：已连接/重连中/已断开
```

**依赖关系**：
- 依赖 L2-1.7（状态管理，读取 consumed/canvasSource）
- 依赖 L2-3.4（WebSocket，连接状态）

## Mermaid 语法示例图

### 节点形状示例（14种全实现）

#### 基础14种形状

```mermaid
flowchart TD
  rect[矩形]
  rounded(圆角)
  stadium([体育场])
  diamond{菱形}
  circle((圆形))
  cylinder[(圆柱)]
  hexagon{{六边形}}
  parallelogram[/平行四边形/]
  subroutine[[子程序]]
  doublecircle(((双圆)))
```

#### 扩展4种形状

```mermaid
flowchart TD
  asymmetric>不对称]
  parallelogram-reverse[\反向平行四边形\]
  trapezoid[/梯形\]
  trapezoid-reverse[\反向梯形/]
```

### 边样式示例（8种已实现）

```mermaid
flowchart LR
  A --> B
  C --- D
  E -.- F
  G -.-> H
  I ==> J
  K ---o L
  M ---x N
  O <---> P
```

### 边样式与标签组合示例

```mermaid
flowchart TD
  A -->|是| B[处理]
  B -.->|可选| C{判断}
  C ==>|成功| D[(保存)]
  C ---x|失败| E[记录错误]
  D <---> F[结束]
```

### 完整示例流程图

```mermaid
flowchart TD
  A([开始]) --> B[处理数据]
  B --> C{是否成功?}
  C -->|是| D[(保存结果)]
  C -->|否| E[记录错误]
  D --> F([结束])
  E --> F
```

### 遗漏的边样式清单（Mermaid v10+ 新增，未实现）

以下边样式是 Mermaid v10+ 新增的，当前设计未实现。按线型+端点组合分类：

#### 双向圆形/交叉端点（文档第54-69行列出但未实现）

| 语法 | 说明 | 实现状态 |
|------|------|----------|
| `A o--o B` | 双向圆形端点 | ❌ 未实现 |
| `A x--x B` | 双向交叉端点 | ❌ 未实现 |

#### 虚线变体（v10+ 新增）

| 语法 | 说明 | 实现状态 |
|------|------|----------|
| `A -.-x B` | 虚线交叉端点 | ❌ 未实现 |
| `A -.-o B` | 虚线圆形端点 | ❌ 未实现 |
| `A <-.-> B` | 双向虚线箭头 | ❌ 未实现 |
| `A x-.-x B` | 双向虚线交叉 | ❌ 未实现 |
| `A o-.-o B` | 双向虚线圆形 | ❌ 未实现 |

#### 粗线变体（v10+ 新增）

| 语法 | 说明 | 实现状态 |
|------|------|----------|
| `A === B` | 粗线无箭头 | ❌ 未实现 |
| `A ==x B` | 粗线交叉端点 | ❌ 未实现 |
| `A ==o B` | 粗线圆形端点 | ❌ 未实现 |
| `A <==> B` | 双向粗线箭头 | ❌ 未实现 |
| `A x==x B` | 双向粗线交叉 | ❌ 未实现 |
| `A o==o B` | 双向粗线圆形 | ❌ 未实现 |

#### 不可见边（v10.0.0 新增）

| 语法 | 说明 | 实现状态 |
|------|------|----------|
| `A ~~~ B` | 不可见边（仅布局） | ❌ 未实现 |

**说明**：当前实现覆盖了8种核心边样式，满足主要场景。遗漏的边样式可在后续迭代中按需添加，每种新增只需在 `EDGE_SYNTAX_MAP` 中添加一行映射即可。
