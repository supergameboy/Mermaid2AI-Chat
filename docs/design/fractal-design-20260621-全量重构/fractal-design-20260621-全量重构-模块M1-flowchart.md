# M1 flowchart 模块 设计文档

> **类型引用说明**: 本模块所有核心类型（MermaidShapeType / MermaidEdgeStyle / MermaidNodeData / MermaidEdgeData / GraphMetadata / NodeStyle / NodeMember 等）统一从 `packages/serializer/src/types.ts`（M0 定义）引用，**不重新定义**。本模块仅保留 flowchart 专用的 AST 层类型（FlowchartAST / FlowVertex / FlowEdge / FlowClass / FlowSubGraph / FlowLink / ClickEvent）和编辑器组件 Props。

## 状态
[未执行]

## 背景

M1 是全量重构的第一个图表类型模块，是后续 M2-M12 的基础。flowchart 是 Mermaid 中最复杂的图表类型，包含：
- 18 种标准顶点形状（jison 语法层）+ 70+ 种扩展形状（shapeData `@{ shape: xxx }` 语法）
- 4 种线型 × 7 种箭头组合 = 28 种边类型
- subgraph 嵌套分组（支持 direction 继承）
- classDef/class 样式系统
- style/linkStyle 单节点/单边样式
- click 交互（href 链接、callback 调用、tooltip）
- accTitle/accDescr 无障碍描述
- markdown 字符串标签（`` `"..."` ``）
- shapeData 元数据（icon/form/pos/img/w/h/constraint/shape/label/labelType）

当前项目问题：
1. 依赖 @crafter/mermaid-parser，需 fixUnsupportedNodeShapes/fixUnsupportedEdgeStyles 修补
2. 仅 14 种形状，官方 70+
3. 仅 8 种边样式，官方 12+（缺 thick-line/o--o/x--x/~~~）
4. subgraph 仅作为 parentId 嵌套，丢失 direction 继承、classes、labelType
5. classDef/class/style/linkStyle 完全未实现
6. click/href/tooltip 完全未实现
7. accTitle/accDescr 未实现
8. shapeData `@{ shape: xxx }` 语法未实现
9. markdown 字符串标签未实现

## L1 设计分析

### 核心设计目标

1. **标准形式识别** — 使用官方 flow.jison 解析，覆盖全部语法
2. **标准形式渲染** — 70+ 形状按官方 shapes.ts 渲染，12+ 边样式按官方 destructLink 渲染
3. **完整编辑功能** — subgraph/classDef/class/style/linkStyle/click/href/tooltip/accTitle/accDescr 全部可编辑
4. **Round-trip 等价** — 代码→画布→代码 语义等价

### 设计决策点

#### 决策点1：jison 解析器集成方式

**方案A：直接使用 jison 生成的 Parser 对象**
- 在 compile-jison.mts 中生成 `flow-parser.js`，运行时 `import flowParser from './jison/flow-parser.js'`
- 调用 `flowParser.parse(source)` 返回原始 AST
- 自行实现 FlowDB 等价逻辑（addVertex/addLink/destructLink/addSubGraph/addClass/setClass/setLink/updateLink/setClickEvent/setTooltip/setDirection）
- 优势：与官方架构一致，控制力强
- 劣势：需自行实现 FlowDB 等价逻辑（约 1000 行）

**方案B：移植官方 FlowDB 类**
- 复制官方 `flowDb.ts` 到本项目，适配为 TypeScript 严格模式
- 移除 D3/select/DOMPurify/js-yaml 等浏览器依赖（getData 返回纯数据，不操作 DOM）
- 保留 addVertex/addLink/destructLink/addSubGraph/addClass/setClass/setLink/updateLink/setClickEvent/setTooltip/setDirection 逻辑
- 优势：直接复用官方逻辑，减少 bug
- 劣势：需大量适配（移除 DOM 依赖、getConfig 依赖、look 依赖等）

**方案C：自研轻量解析器（基于 jison AST）**
- jison 仅做词法/语法分析，返回 token 流
- 自行实现 AST 构建逻辑（不依赖 FlowDB）
- 优势：最轻量
- 劣势：重复造轮子，与官方逻辑偏离

#### 决策点2：形状渲染实现方式

**方案A：移植官方 shapes.ts 全部 70+ 形状**
- 复制官方 `shapes/` 目录下所有形状组件（squareRect/roundedRect/stadium/...）
- 适配为 React 组件（官方是 D3 selection 操作 SVG）
- 优势：与官方完全一致
- 劣势：工作量大（70+ 形状），D3→React 适配复杂

**方案B：按需实现形状，使用 SVG path 生成器**
- 参考官方 shapes.ts 的 SVG path 生成逻辑
- 用 React SVG 组件实现，每个形状一个组件
- 形状组件接收 `{ width, height, label, style, selected }` props
- 优势：纯 React，无 D3 依赖
- 劣势：需自行实现 70+ 形状的 SVG path

**方案C：分层实现（核心 18 形状完整 + 扩展 50+ 形状简化）**
- jison 语法层 18 形状（rect/round/ellipse/stadium/subroutine/cylinder/diamond/hexagon/odd/trapezoid/inv_trapezoid/lean_right/lean_left/circle/doublecircle/square/text）完整实现
- shapeData `@{ shape: xxx }` 扩展形状按需实现，初期覆盖官方示例用到的形状
- 优势：渐进式，可控
- 劣势：扩展形状初期不全

#### 决策点3：subgraph 编辑 UI

**方案A：React Flow Parent Node 模式**
- subgraph 作为 React Flow 的 parent node（extent: 'parent'）
- 子节点拖拽限制在 parent 范围内
- 优势：React Flow 原生支持
- 劣势：嵌套层级管理复杂

**方案B：独立 SubgraphNode 组件**
- 自定义 SubgraphNode 组件，内部管理子节点列表
- 优势：自定义能力强
- 劣势：与 React Flow 节点系统偏离

**方案C：混合模式（React Flow Parent + 自定义渲染）**
- 使用 React Flow Parent Node 机制（parentId）
- 自定义 SubgraphNode 渲染组件（标题栏 + 边框 + 子节点容器）
- 支持嵌套（subgraph 内 subgraph）
- 支持方向继承（inheritDir 配置）
- 优势：兼顾原生能力和自定义渲染
- 劣势：需处理 React Flow Parent Node 的限制

#### 决策点4：样式系统（classDef/class/style/linkStyle）编辑 UI

**方案A：纯代码编辑（PropertyPanel 显示，不可编辑）**
- PropertyPanel 显示节点的 classes 和 styles
- 用户通过代码编辑器修改 classDef/class/style
- 优势：实现简单
- 劣势：编辑功能不完整

**方案B：PropertyPanel 完整编辑**
- PropertyPanel 提供样式编辑 UI（颜色选择器、下拉选择 class）
- classDef 管理面板（创建/编辑/删除 classDef）
- 优势：编辑功能完整
- 劣势：UI 工作量大

**方案C：代码编辑 + PropertyPanel 辅助**
- 代码编辑器是主要编辑入口
- PropertyPanel 提供 class 选择下拉（从已定义的 classDef 中选择）
- style 提供颜色选择器（修改 fill/stroke/color）
- 优势：平衡
- 劣势：linkStyle 仍需代码编辑

## 文件清单

### 新增文件

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/src/parser/flowchart/flow-db.ts` | 新增 | FlowDB 等价实现（addVertex/addLink/destructLink/addSubGraph/addClass/setClass/setLink/updateLink/setClickEvent/setTooltip/setDirection），移除 DOM 依赖 | serializer |
| `packages/serializer/src/parser/flowchart/flowchart-parser.ts` | 新增 | flowchart 解析器入口，调用 jison parser + FlowDB，输出 FlowchartAST | serializer |
| `packages/serializer/src/parser/flowchart/types.ts` | 新增 | FlowVertex/FlowEdge/FlowClass/FlowSubGraph/FlowLink 类型定义（从官方 types.ts 移植） | serializer |
| `packages/serializer/src/ast/flowchart-ast.ts` | 新增 | FlowchartAST 类型定义（getData 返回结构） | serializer |
| `packages/serializer/src/serializer/flowchart/flowchart-serializer.ts` | 新增 | flowchart 序列化器，CanvasState → Mermaid 代码 | serializer |
| `packages/serializer/src/serializer/flowchart/vertex-serializer.ts` | 新增 | 顶点序列化（id + 形状语法 + 标签 + shapeData） | serializer |
| `packages/serializer/src/serializer/flowchart/edge-serializer.ts` | 新增 | 边序列化（start + link + end + 标签 + id） | serializer |
| `packages/serializer/src/serializer/flowchart/subgraph-serializer.ts` | 新增 | subgraph 序列化（嵌套结构 + direction + 节点列表） | serializer |
| `packages/serializer/src/serializer/flowchart/style-serializer.ts` | 新增 | classDef/class/style/linkStyle 序列化 | serializer |
| `packages/serializer/src/serializer/flowchart/click-serializer.ts` | 新增 | click/href/tooltip 序列化 | serializer |
| `packages/serializer/src/serializer/flowchart/index.ts` | 新增 | flowchart 序列化器入口 | serializer |
| `packages/serializer/test/fixtures/flowchart/` | 新增目录 | 官方 flowchart 示例测试数据 | serializer |
| `packages/serializer/test/flowchart-parser.test.ts` | 新增 | flowchart 解析器行为验证测试 | serializer |
| `packages/serializer/test/flowchart-serializer.test.ts` | 新增 | flowchart 序列化器行为验证测试 | serializer |
| `packages/serializer/test/flowchart-round-trip.test.ts` | 新增 | flowchart round-trip 等价测试 | serializer |
| `packages/editor/src/nodes/flowchart/` | 新增目录 | flowchart 节点组件目录 | editor |
| `packages/editor/src/nodes/flowchart/shapes/` | 新增目录 | 70+ 形状组件目录 | editor |
| `packages/editor/src/nodes/flowchart/shapes/index.ts` | 新增 | 形状注册表（shortName → 组件） | editor |
| `packages/editor/src/nodes/flowchart/shapes/rect.tsx` | 新增 | rect 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/rounded.tsx` | 新增 | rounded 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/stadium.tsx` | 新增 | stadium 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/diamond.tsx` | 新增 | diamond 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/circle.tsx` | 新增 | circle 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/doublecircle.tsx` | 新增 | doublecircle 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/cylinder.tsx` | 新增 | cylinder 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/hexagon.tsx` | 新增 | hexagon 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/subroutine.tsx` | 新增 | subroutine 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/parallelogram.tsx` | 新增 | parallelogram (odd) 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/trapezoid.tsx` | 新增 | trapezoid 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/trapezoid-reverse.tsx` | 新增 | inv_trapezoid 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/lean-right.tsx` | 新增 | lean_right 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/lean-left.tsx` | 新增 | lean_left 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/ellipse.tsx` | 新增 | ellipse 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/text.tsx` | 新增 | text 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/card.tsx` | 新增 | card (notch-rect) 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/datastore.tsx` | 新增 | datastore 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/document.tsx` | 新增 | document (wave-edged-rect) 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/note.tsx` | 新增 | note 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/triangle.tsx` | 新增 | triangle 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/fork-join.tsx` | 新增 | fork/join 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/hourglass.tsx` | 新增 | hourglass 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/lightning-bolt.tsx` | 新增 | lightning-bolt 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/tagged-rect.tsx` | 新增 | tagged-rect 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/divided-rectangle.tsx` | 新增 | divided-rectangle 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/curly-brace-left.tsx` | 新增 | brace-l 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/curly-brace-right.tsx` | 新增 | brace-r 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/curly-braces.tsx` | 新增 | braces 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/half-rounded-rectangle.tsx` | 新增 | delay 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/horizontal-cylinder.tsx` | 新增 | h-cyl (tiltedCylinder) 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/lined-cylinder.tsx` | 新增 | lin-cyl 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/curved-trapezoid.tsx` | 新增 | curv-trap 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/flipped-triangle.tsx` | 新增 | flip-tri 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/sloped-rectangle.tsx` | 新增 | sl-rect 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/stacked-document.tsx` | 新增 | docs 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/stacked-rectangle.tsx` | 新增 | st-rect 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/bow-tie-rectangle.tsx` | 新增 | bow-rect 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/crossed-circle.tsx` | 新增 | cross-circ 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/tagged-document.tsx` | 新增 | tag-doc 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/flag.tsx` | 新增 | flag (waveRectangle) 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/lined-document.tsx` | 新增 | lin-doc 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/shaded-process.tsx` | 新增 | lin-rect (shadedProcess) 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/small-circle.tsx` | 新增 | sm-circ (stateStart) 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/framed-circle.tsx` | 新增 | fr-circ (stateEnd) 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/filled-circle.tsx` | 新增 | f-circ (filledCircle) 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/trapezoidal-pentagon.tsx` | 新增 | notch-pent 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/window-pane.tsx` | 新增 | win-pane 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/shapes/icon-shapes.tsx` | 新增 | icon/iconCircle/iconSquare/iconRounded/imageSquare 形状组件 | editor |
| `packages/editor/src/nodes/flowchart/flowchart-node.tsx` | 新增 | flowchart 节点统一组件（根据 shape 分发到具体形状组件） | editor |
| `packages/editor/src/nodes/flowchart/subgraph-node.tsx` | 新增 | subgraph 节点组件（标题栏 + 边框 + 子节点容器） | editor |
| `packages/editor/src/nodes/flowchart/index.ts` | 新增 | flowchart 节点注册表 | editor |
| `packages/editor/src/edges/flowchart/` | 新增目录 | flowchart 边组件目录 | editor |
| `packages/editor/src/edges/flowchart/flowchart-edge.tsx` | 新增 | flowchart 边组件（根据 stroke + type 渲染） | editor |
| `packages/editor/src/edges/flowchart/edge-markers.tsx` | 新增 | 边箭头标记（arrow_point/arrow_circle/arrow_cross/double_*） | editor |
| `packages/editor/src/edges/flowchart/index.ts` | 新增 | flowchart 边注册表 | editor |
| `packages/editor/src/components/flowchart/` | 新增目录 | flowchart 专用 UI 组件目录 | editor |
| `packages/editor/src/components/flowchart/subgraph-editor.tsx` | 新增 | subgraph 编辑面板（标题/方向/节点列表） | editor |
| `packages/editor/src/components/flowchart/classdef-manager.tsx` | 新增 | classDef 管理面板（创建/编辑/删除） | editor |
| `packages/editor/src/components/flowchart/style-editor.tsx` | 新增 | style/linkStyle 编辑面板 | editor |
| `packages/editor/src/components/flowchart/click-editor.tsx` | 新增 | click/href/tooltip 编辑面板 | editor |
| `packages/editor/src/components/flowchart/acc-editor.tsx` | 新增 | accTitle/accDescr 编辑面板 | editor |
| `packages/editor/src/components/flowchart/index.ts` | 新增 | flowchart UI 组件注册表 | editor |

### 修改文件

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/src/types.ts` | 修改 | M0 已统一定义 MermaidShapeType（70+）/ MermaidEdgeStyle（12+）/ MermaidNodeData / MermaidEdgeData / GraphMetadata / NodeStyle / NodeMember。flowchart 模块不修改此文件，仅 import 引用 | serializer |
| `packages/serializer/src/index.ts` | 修改 | 导出 flowchart 解析器/序列化器入口 | serializer |
| `packages/editor/src/nodes/index.ts` | 修改 | 注册 flowchart 节点组件（替换旧 mermaid-nodes.tsx） | editor |
| `packages/editor/src/edges/index.ts` | 修改 | 注册 flowchart 边组件（替换旧 mermaid-edge.tsx） | editor |
| `packages/editor/src/graph-canvas.tsx` | 修改 | 集成 subgraph/classDef/style/click 编辑功能 | editor |
| `packages/editor/src/components/property-panel.tsx` | 修改 | 集成 flowchart 专用编辑面板 | editor |

### 删除文件

| 文件路径 | 操作 | 原因 |
|---------|------|------|
| `packages/editor/src/nodes/mermaid-nodes.tsx` | 删除 | 旧 14 形状，被 flowchart/shapes/ 70+ 形状替换 |
| `packages/editor/src/edges/mermaid-edge.tsx` | 删除 | 旧 8 边样式，被 flowchart/edge 替换 |
| `packages/editor/src/edges/edge-markers.ts` | 删除 | 旧 marker 实现，被 flowchart/edge-markers.tsx 替换 |
| `packages/editor/src/edges/edge-markers.test.ts` | 删除 | 旧测试 |

## 调用路径

### 解析流程（代码 → 画布）

```
用户输入 Mermaid 代码
    ↓ parseMermaid(code) 入口
flowchart-parser.ts parseFlowchart(source)
    ↓ 调用
jison 生成的 flow-parser.js parser.parse(source)
    ↓ jison 调用 yy.addVertex/yy.addLink/yy.addSubGraph/yy.addClass/yy.setClass/yy.setLink/yy.updateLink/yy.setClickEvent/yy.setTooltip/yy.setDirection
FlowDB（flow-db.ts）
    ↓ 收集 vertices/edges/classes/subGraphs/tooltips/clickEvents/direction/accTitle/accDescr
FlowDB.getData()
    ↓ 转换为
FlowchartAST { nodes, edges, classes, subGraphs, direction, accTitle, accDescr, tooltips, clickEvents }
    ↓ flowchart-parser.ts 映射逻辑
CanvasState (GraphCanvasState)
    - nodes: MermaidNode[]（含 parentId 指向 subgraph）
    - edges: MermaidEdge[]（含 edgeStyle/markerStart/markerEnd）
    - direction: FlowchartDirection
    - metadata.classes: FlowClass[]
    - metadata.subgraphs: FlowSubGraph[]
    - metadata.clickEvents: ClickEvent[]
    - metadata.accTitle/accDescr
```

### 序列化流程（画布 → 代码）

```
CanvasState (GraphCanvasState)
    ↓ serializeMermaid(canvas) 入口
flowchart-serializer.ts serializeFlowchart(canvas)
    ↓ 分发到
1. direction-serializer: direction → "flowchart TD\n"
2. vertex-serializer: nodes → "A[Label]\n" / "A@{ shape: rect, label: \"...\" }\n"
3. edge-serializer: edges --> "A -->|label| B\n" / "A o--o B\n" / "A --- B\n"
4. subgraph-serializer: subgraphs --> "subgraph dev[Development]\n  ...\nend\n"
5. style-serializer: classes/styles --> "classDef red fill:#f00\n" / "class A red\n" / "style A fill:#f00\n" / "linkStyle 0 stroke:#f00\n"
6. click-serializer: clickEvents --> "click A callback()\n" / "click A "https://..." "_blank"\n"
7. acc-serializer: accTitle/accDescr --> "accTitle: ...\n" / "accDescr: ...\n"
    ↓ 合并
Mermaid 代码字符串
```

### 编辑流程（UI 操作 → 画布 → 代码）

```
用户在 PropertyPanel 编辑
    ↓ onUpdateNode / onUpdateEdge / onUpdateSubgraph / onAddClassDef / onApplyStyle / onSetClick / onSetAcc
graph-canvas.tsx 回调
    ↓ setNodes / setEdges / setMetadata
React Flow state 更新
    ↓ getCanvasSnapshot()
CanvasState 快照
    ↓ onCanvasEdit(snapshot)
外部发送 canvas_edit WebSocket 消息
    ↓ 同时触发 mermaidCode 重算
serializeMermaid(canvas)
    ↓ CodeEditor 显示新代码
```

## 接口签名

### flowchart-parser.ts

```typescript
/**
 * flowchart 解析器
 * 单一职责：将 Mermaid flowchart 代码解析为 CanvasState
 */
import type { CanvasState, ParseError } from '../../types.js';

export interface FlowchartParseResult {
  success: boolean;
  canvas: CanvasState;
  errors: ParseError[];
}

/** 解析 flowchart 代码为 CanvasState */
export function parseFlowchart(source: string): FlowchartParseResult;
```

### flow-db.ts

```typescript
/**
 * FlowDB — 官方 flowDb.ts 的纯 TypeScript 移植
 * 单一职责：jison parser 调用此类的实例方法收集 AST 数据
 */
import type {
  FlowVertex,
  FlowEdge,
  FlowClass,
  FlowSubGraph,
  FlowLink,
  FlowText,
  FlowVertexTypeParam,
} from './types.js';

export class FlowDB {
  /** 添加顶点（jison 调用） */
  addVertex(
    id: string,
    textObj: FlowText | undefined,
    type: FlowVertexTypeParam,
    style: string[] | undefined,
    classes: string[] | undefined,
    dir: string | undefined,
    props: Record<string, unknown>,
    metadata: unknown
  ): void;

  /** 添加边（jison 调用） */
  addLink(start: string[], end: string[], linkData: unknown): void;

  /** 解析边语法（jison 调用） */
  destructLink(str: string, startStr?: string): FlowLink;

  /** 添加 subgraph（jison 调用） */
  addSubGraph(
    id: { text: string } | undefined,
    list: string[],
    title: { text: string; type: string } | undefined
  ): string;

  /** 添加 classDef（jison 调用） */
  addClass(ids: string, style: string[]): void;

  /** 应用 class 到节点/边/subgraph（jison 调用） */
  setClass(ids: string, className: string): void;

  /** 设置链接（jison 调用） */
  setLink(ids: string, linkStr: string, target: string): void;

  /** 更新边样式（jison 调用） */
  updateLink(positions: ('default' | number)[], style: string[]): void;

  /** 更新边插值（jison 调用） */
  updateLinkInterpolate(positions: ('default' | number)[], interpolate: string): void;

  /** 设置 click 事件（jison 调用） */
  setClickEvent(ids: string, functionName: string, functionArgs: string): void;

  /** 设置 tooltip（jison 调用） */
  setTooltip(ids: string, tooltip: string): void;

  /** 设置方向（jison 调用） */
  setDirection(dir: string): void;

  /** 设置无障碍标题 */
  setAccTitle(title: string): void;

  /** 设置无障碍描述 */
  setAccDescription(desc: string): void;

  /** 获取解析后的完整数据 */
  getData(): FlowchartAST;
}

/** flowchart 解析后的 AST */
export interface FlowchartAST {
  nodes: FlowVertex[];
  edges: FlowEdge[];
  classes: FlowClass[];
  subGraphs: FlowSubGraph[];
  direction: string | undefined;
  accTitle: string | undefined;
  accDescr: string | undefined;
  tooltips: Map<string, string>;
  clickEvents: Map<string, ClickEvent>;
}

/** click 事件信息 */
export interface ClickEvent {
  nodeId: string;
  functionName?: string;
  functionArgs?: string;
  link?: string;
  linkTarget?: string;
  tooltip?: string;
}
```

### flowchart-serializer.ts

```typescript
/**
 * flowchart 序列化器
 * 单一职责：将 CanvasState 序列化为 Mermaid flowchart 代码
 */
import type { CanvasState, SerializeResult } from '../../types.js';

/** 序列化 CanvasState 为 Mermaid flowchart 代码 */
export function serializeFlowchart(canvas: CanvasState): SerializeResult;
```

### types-v2.ts 扩展

> **注意**: MermaidShapeType / MermaidEdgeStyle / MermaidNodeData / MermaidEdgeData / GraphMetadata / NodeStyle 已在 M0 `packages/serializer/src/types.ts` 中统一定义，本模块**不重新定义**，仅通过 import 引用。flowchart 专用字段（如 classes / subgraphs / clickEvents / accTitle / accDescr / tooltips / labelType / link / icon / form / img 等）通过 MermaidNodeData / MermaidEdgeData / GraphMetadata 的 `[key: string]: unknown` 索引签名承载，运行时由 flowchart 解析器/序列化器按约定读写。

```typescript
/**
 * flowchart 专用类型 — 仅定义 AST 层和 flowchart 专用结构
 * 核心类型（MermaidShapeType / MermaidEdgeStyle / MermaidNodeData / MermaidEdgeData / GraphMetadata）从 M0 types.ts 引用
 */
import type {
  MermaidShapeType,
  MermaidEdgeStyle,
  MermaidNodeData,
  MermaidEdgeData,
  GraphMetadata,
  NodeStyle,
} from './types.js';

// === flowchart 专用 AST 层类型（解析器内部使用，不污染 CanvasState 层）===

/** flowchart 解析后的 AST（FlowDB.getData() 返回结构）*/
export interface FlowchartAST {
  nodes: FlowVertex[];
  edges: FlowEdge[];
  classes: FlowClass[];
  subGraphs: FlowSubGraph[];
  direction: string | undefined;
  accTitle: string | undefined;
  accDescr: string | undefined;
  tooltips: Map<string, string>;
  clickEvents: Map<string, ClickEvent>;
}

/** click 事件信息 */
export interface ClickEvent {
  nodeId: string;
  functionName?: string;
  functionArgs?: string;
  link?: string;
  linkTarget?: string;
  tooltip?: string;
}

// === flowchart 专用元数据扩展（写入 GraphMetadata 的扩展字段）===
// 注意：以下字段不重新定义 GraphMetadata，而是通过 GraphMetadata 的 [key: string]: unknown 索引签名承载
// flowchart 解析器/序列化器按以下约定读写 GraphMetadata 的扩展字段：
//   - flowClasses?: FlowClass[]          // classDef 定义的类
//   - flowSubgraphs?: FlowSubGraph[]     // subgraph 列表
//   - flowClickEvents?: ClickEvent[]     // click 事件
//   - accTitle?: string                  // 通用字段（M0 已定义）
//   - accDescr?: string                  // 通用字段（M0 已定义）
//   - flowTooltips?: Record<string, string>  // 节点 tooltip 映射

/** FlowClass（classDef）— flowchart 专用 */
export interface FlowClass {
  id: string;
  styles: string[];
  textStyles: string[];
}

/** FlowSubGraph — flowchart 专用 */
export interface FlowSubGraph {
  id: string;
  title: string;
  labelType: 'markdown' | 'string' | 'text';
  nodes: string[];
  classes: string[];
  dir?: string;
  hasExplicitDir: boolean;
}

// === MermaidNodeData / MermaidEdgeData 扩展字段约定 ===
// flowchart 在 MermaidNodeData 上使用的扩展字段（通过 [key: string]: unknown 承载）：
//   - labelType?: 'markdown' | 'string' | 'text'
//   - classes?: string[]                  // 应用的 classDef id 列表
//   - inlineStyles?: string[]             // style 语句定义的样式
//   - link?: string                       // href 链接
//   - linkTarget?: string                 // 链接 target
//   - icon?: string                       // icon 名称
//   - form?: 'circle' | 'square' | 'rounded'  // icon 形式
//   - img?: string                        // 图片 URL
//   - assetWidth?: number                 // 图片宽度
//   - assetHeight?: number                // 图片高度
//   - constraint?: 'on' | 'off'           // 布局约束
//   - pos?: 't' | 'b'                     // 标签位置
//
// flowchart 在 MermaidEdgeData 上使用的扩展字段（通过 [key: string]: unknown 承载）：
//   - labelType?: 'markdown' | 'string' | 'text'
//   - length?: number                     // 边长度（minlen）
//   - interpolate?: string                // 曲线类型
//   - classes?: string[]                  // 应用的 classDef
//   - inlineStyles?: string[]             // linkStyle 定义的样式
//   - animate?: boolean
//   - animation?: 'fast' | 'slow'
//   - isUserDefinedId?: boolean
```

### flowchart-node.tsx

```typescript
/**
 * flowchart 节点统一组件
 * 单一职责：根据 data.shape 分发到具体形状组件
 */
import type { NodeProps, Node } from '@xyflow/react';
import type { MermaidNodeData, MermaidShapeType } from '@mermaid2aichat/serializer';

type FlowchartFlowNode = Node<MermaidNodeData, MermaidShapeType>;

export const FlowchartNodeComponent = memo(
  (props: NodeProps<FlowchartFlowNode>) => JSX.Element
);

/** 形状组件 Props */
export interface ShapeComponentProps {
  width: number;
  height: number;
  label: string;
  labelType: 'markdown' | 'string' | 'text';
  style?: NodeStyle;
  selected: boolean;
  icon?: string;
  img?: string;
}

/** 形状组件类型 */
export type ShapeComponent = React.FC<ShapeComponentProps>;
```

### subgraph-node.tsx

```typescript
/**
 * subgraph 节点组件
 * 单一职责：渲染 subgraph 边框 + 标题栏，子节点由 React Flow Parent Node 机制管理
 */
import type { NodeProps, Node } from '@xyflow/react';
import type { FlowSubGraph } from '@mermaid2aichat/serializer';

type SubgraphFlowNode = Node<SubgraphNodeData, 'subgraph'>;

export interface SubgraphNodeData {
  title: string;
  labelType: 'markdown' | 'string' | 'text';
  direction?: string;
  classes: string[];
}

export const SubgraphNodeComponent = memo(
  (props: NodeProps<SubgraphFlowNode>) => JSX.Element
);
```

### flowchart-edge.tsx

```typescript
/**
 * flowchart 边组件
 * 单一职责：根据 edgeStyle 渲染对应线型和箭头
 */
import type { EdgeProps, Edge } from '@xyflow/react';
import type { MermaidEdgeData, MermaidEdgeStyle } from '@mermaid2aichat/serializer';

type FlowchartFlowEdge = Edge<MermaidEdgeData>;

export const FlowchartEdgeComponent = memo(
  (props: EdgeProps<FlowchartFlowEdge>) => JSX.Element
);

/** 根据 edgeStyle 获取 React Flow markerStart/markerEnd */
export function getEdgeMarkers(
  edgeStyle: MermaidEdgeStyle
): { markerStart?: EdgeMarker; markerEnd?: EdgeMarker };
```

### 编辑器组件接口

```typescript
/** subgraph 编辑面板 */
export interface SubgraphEditorProps {
  subgraph: FlowSubGraph;
  onUpdate: (id: string, data: Partial<FlowSubGraph>) => void;
  onDelete: (id: string) => void;
}

/** classDef 管理面板 */
export interface ClassDefManagerProps {
  classes: FlowClass[];
  onCreate: (id: string, styles: string[]) => void;
  onUpdate: (id: string, styles: string[]) => void;
  onDelete: (id: string) => void;
}

/** style 编辑面板 */
export interface StyleEditorProps {
  nodeId: string;
  inlineStyles: string[];
  classes: string[];
  availableClasses: FlowClass[];
  onUpdateStyle: (nodeId: string, styles: string[]) => void;
  onApplyClass: (nodeId: string, className: string) => void;
}

/** click 编辑面板 */
export interface ClickEditorProps {
  nodeId: string;
  clickEvent?: ClickEvent;
  onUpdate: (nodeId: string, event: Partial<ClickEvent>) => void;
  onClear: (nodeId: string) => void;
}

/** accTitle/accDescr 编辑面板 */
export interface AccEditorProps {
  accTitle?: string;
  accDescr?: string;
  onUpdate: (data: { accTitle?: string; accDescr?: string }) => void;
}
```

## 测试策略

### 测试数据来源
- 官方示例：`mermaid-develop/packages/examples/src/examples/flowchart.ts`（4 个示例）
  1. Basic Flowchart（6 节点，5 边，含 rect/stadium/diamond 形状）
  2. Online Checkout Flow（含 style 语句）
  3. CI/CD Pipeline with Subgraphs（含 3 个 subgraph）
  4. Expanded Node Shapes（含 shapeData `@{ shape: xxx }` 语法）

### 测试用例

#### flowchart-parser.test.ts（行为验证）

```typescript
describe('FlowchartParser 行为验证', () => {
  describe('官方示例对照', () => {
    it('应正确解析 Basic Flowchart 示例', () => {
      // 6 节点：A[Christmas]/B(Go shopping)/C{Let me think}/D[Laptop]/E[iPhone]/F[fa:fa-car Car]
      // 5 边：A-->B, B-->C, C-->|One|D, C-->|Two|E, C-->|Three|F
      // 验证：节点数、边数、节点形状、边标签
    });

    it('应正确解析 Online Checkout Flow 示例', () => {
      // 含 3 个 style 语句
      // 验证：style 语句被正确收集到 vertices.styles
    });

    it('应正确解析 CI/CD Pipeline with Subgraphs 示例', () => {
      // 含 3 个 subgraph：dev/ci/cd
      // 验证：subgraph 数量、subgraph.nodes、subgraph.title
    });

    it('应正确解析 Expanded Node Shapes 示例', () => {
      // 含 6 个 shapeData 节点：manual-input/docs/procs/diam/cyl/stadium
      // 验证：shapeData 被正确解析，vertex.type 正确
    });
  });

  describe('形状覆盖', () => {
    it.each([
      ['rect', 'A[Label]'],
      ['round', 'A(Label)'],
      ['stadium', 'A([Label])'],
      ['subroutine', 'A[[Label]]'],
      ['cylinder', 'A[(Label)]'],
      ['circle', 'A((Label))'],
      ['doublecircle', 'A(((Label)))'],
      ['diamond', 'A{Label}'],
      ['hexagon', 'A{{Label}}'],
      ['odd', 'A>Label]'],
      ['trapezoid', 'A[/Label\\]'],
      ['inv_trapezoid', 'A[\\Label/]'],
      ['lean_right', 'A[/Label/]'],
      ['lean_left', 'A[\\Label\\]'],
      ['ellipse', 'A(-Label-)'],
    ])('应正确解析 %s 形状', (shape, syntax) => {
      // 验证 vertex.type === shape
    });

    it.each([
      ['manual-input', '@{ shape: manual-input }'],
      ['docs', '@{ shape: docs }'],
      ['procs', '@{ shape: procs }'],
      ['diam', '@{ shape: diam }'],
      ['cyl', '@{ shape: cyl }'],
      ['stadium', '@{ shape: stadium }'],
    ])('应正确解析 shapeData %s', (shape, shapeData) => {
      // 验证 vertex.type === shape
    });
  });

  describe('边类型覆盖', () => {
    it.each([
      ['arrow_point', 'A --> B'],
      ['arrow_circle', 'A --o B'],
      ['arrow_cross', 'A --x B'],
      ['arrow_open', 'A --- B'],
      ['double_arrow_point', 'A <--> B'],
      ['double_arrow_circle', 'A o--o B'],
      ['double_arrow_cross', 'A x--x B'],
      ['thick + arrow_point', 'A ==> B'],
      ['thick + arrow_open', 'A === B'],
      ['dotted + arrow_point', 'A -.-> B'],
      ['dotted + arrow_open', 'A -.- B'],
      ['invisible', 'A ~~~ B'],
    ])('应正确解析 %s 边类型', (type, syntax) => {
      // 验证 edge.type 和 edge.stroke
    });
  });

  describe('subgraph', () => {
    it('应解析嵌套 subgraph', () => {
      // subgraph A 内含 subgraph B
    });

    it('应解析 subgraph direction', () => {
      // subgraph 内 direction LR
    });

    it('应解析 subgraph 节点列表', () => {
      // subgraph 含多个节点
    });
  });

  describe('样式系统', () => {
    it('应解析 classDef', () => {
      // classDef red fill:#f00
    });

    it('应解析 class 应用', () => {
      // class A red
    });

    it('应解析 style 语句', () => {
      // style A fill:#f00
    });

    it('应解析 linkStyle 语句', () => {
      // linkStyle 0 stroke:#f00
    });
  });

  describe('click 交互', () => {
    it('应解析 click callback', () => {
      // click A callback()
    });

    it('应解析 click href', () => {
      // click A "https://..." _blank
    });

    it('应解析 click tooltip', () => {
      // click A callback() "tooltip"
    });
  });

  describe('边界场景', () => {
    it('应处理空代码', () => {
      // 仅 "flowchart TD"
    });

    it('应处理非法语法', () => {
      // 验证 errors 收集
    });

    it('应处理 markdown 字符串标签', () => {
      // A [`"markdown"`]
    });
  });
});
```

#### flowchart-serializer.test.ts（行为验证）

```typescript
describe('FlowchartSerializer 行为验证', () => {
  describe('Round-trip 等价', () => {
    it.each(officialExamples)('应 round-trip 等价：$title', ({ code }) => {
      const parsed = parseFlowchart(code);
      const serialized = serializeFlowchart(parsed.canvas);
      const reparsed = parseFlowchart(serialized.mermaid);
      // 验证：两次解析的 nodes/edges/classes/subgraphs 语义等价
    });
  });

  describe('形状序列化', () => {
    it.each(shapeCases)('应正确序列化 %s 形状', (shape, expectedSyntax) => {
      // 构造 CanvasState，序列化，验证输出包含 expectedSyntax
    });
  });

  describe('边序列化', () => {
    it.each(edgeCases)('应正确序列化 %s 边', (edgeStyle, expectedSyntax) => {
      // 构造 CanvasState，序列化，验证输出包含 expectedSyntax
    });
  });

  describe('subgraph 序列化', () => {
    it('应正确序列化嵌套 subgraph', () => {
      // 验证缩进和 end 配对
    });
  });

  describe('样式序列化', () => {
    it('应正确序列化 classDef', () => {});
    it('应正确序列化 class 应用', () => {});
    it('应正确序列化 style', () => {});
    it('应正确序列化 linkStyle', () => {});
  });
});
```

## 评审记录

### v1 评审
待用户评审后填充

### v2 修订（类型系统统一）

- **修订时间**: 2026-06-21
- **修订原因**: M0 已在 `packages/serializer/src/types.ts` 统一定义所有核心类型，M1 需移除类型重定义，改为 import 引用，避免破坏单一数据源原则
- **修订内容**:
  1. 移除 `MermaidShapeType`（70+ 种）的重定义 — 改为从 `types.ts` import
  2. 移除 `MermaidEdgeStyle`（12+ 种）的重定义 — 改为从 `types.ts` import
  3. 移除 `MermaidNodeData` 的重定义 — 改为从 `types.ts` import，flowchart 专用扩展字段（labelType/classes/inlineStyles/link/icon/form/img/assetWidth/assetHeight/constraint/pos 等）通过 `[key: string]: unknown` 索引签名承载
  4. 移除 `MermaidEdgeData` 的重定义 — 改为从 `types.ts` import，flowchart 专用扩展字段（labelType/length/interpolate/classes/inlineStyles/animate/animation/isUserDefinedId）通过 `[key: string]: unknown` 索引签名承载
  5. 移除 `FlowchartMetadata` 的重定义 — flowchart 专用元数据通过 `GraphMetadata` 的 `[key: string]: unknown` 索引签名承载（约定字段名：flowClasses/flowSubgraphs/flowClickEvents/flowTooltips）
  6. 保留 flowchart 专用 AST 层类型：`FlowchartAST` / `FlowVertex` / `FlowEdge` / `FlowClass` / `FlowSubGraph` / `FlowLink` / `ClickEvent`（这些是解析器内部数据结构，不属于 CanvasState 层）
  7. 修改文件清单：`types-v2.ts` 改为 `types.ts`（M0 已统一）
  8. 修改 import 路径：`../../types-v2.js` → `../../types.js`
- **修订依据**:
  - institution.md 第1章第5条：单一数据源
  - code-standards.md 第4章：数据模型一致性（MermaidNode/MermaidEdge 定义在 `packages/serializer/src/types.ts`，其他包通过 import 引用，禁止重新定义）
  - institution.md 第1章第6条：无过渡期（重构直接到位）

## 关键设计决策

### 决策1：jison 解析器集成方式 = 方案B 移植官方 FlowDB

- **决策**：复制官方 `flowDb.ts` 到本项目，适配为 TypeScript 严格模式
- **依据**：
  - L0 决策1：自研 jison 移植（jison 文件从官方复制，自行编译）
  - institution.md 第1章第4条：做最对的，不做最简单的
  - 方案A（自研 FlowDB）是重复造轮子，方案C（自研轻量）是简化实现
- **实现要点**：
  - 移除 D3/select/DOMPurify/js-yaml 等浏览器依赖（getData 返回纯数据，不操作 DOM）
  - 移除 getConfig 依赖（使用默认配置或注入配置）
  - 移除 look 依赖（渲染由 editor 层负责）
  - 保留 addVertex/addLink/destructLink/addSubGraph/addClass/setClass/setLink/updateLink/updateLinkInterpolate/setClickEvent/setTooltip/setDirection 逻辑
  - 保留 setAccTitle/setAccDescription/setDiagramTitle 逻辑
  - 适配为 TypeScript 严格模式（禁止 any，禁止 ! 非空断言）

### 决策2：形状渲染实现方式 = 方案B SVG path 生成器 + React 组件

- **决策**：参考官方 shapes.ts 的 SVG path 生成逻辑，用 React SVG 组件实现 70+ 形状
- **依据**：
  - L0 决策2：保留 React Flow + 扩展（形状用 React SVG 组件）
  - institution.md 第1章第4条：做最对的，不做最简单的
  - 方案A（直接复制 D3 代码适配）D3 链式调用与 React 声明式不兼容，适配复杂
  - 方案C（分层实现）违反"禁止过渡期代码"
- **实现要点**：
  - 每个形状一个 React 组件，接收 `{ width, height, label, labelType, style, selected, icon, img }` props
  - 参考 official shapes/ 目录下各形状的 SVG path 生成逻辑
  - 形状组件注册表：`shortName → ShapeComponent`（对齐官方 shapes.ts）
  - 完整实现 70+ 形状（不分层，不简化）

### 决策3：subgraph 编辑 UI = 方案C 混合模式

- **决策**：使用 React Flow parentId + extent:'parent' 机制，自定义 SubgraphNode 渲染组件
- **依据**：
  - institution.md 第1章第4条：做最对的，不做最简单的
  - 方案A（纯 React Flow Parent）嵌套层级管理复杂，无法自定义渲染
  - 方案B（独立 SubgraphNode）偏离 React Flow 节点系统
- **实现要点**：
  - subgraph 作为 MermaidNode（type: 'subgraph'），子节点 parentId 指向 subgraph id
  - 自定义 SubgraphNodeComponent：标题栏 + 边框 + 子节点容器
  - 支持嵌套（subgraph 内 subgraph）
  - 支持方向继承（inheritDir 配置）
  - 支持子节点拖拽限制在 parent 范围内（extent: 'parent'）

### 决策4：样式系统编辑 UI = 方案B PropertyPanel 完整编辑

- **决策**：PropertyPanel 提供完整样式编辑 UI，classDef 管理面板
- **依据**：
  - 用户要求：必须保证编辑功能完整完善
  - institution.md 第1章第4条：做最对的，不做最简单的
  - 方案A（纯代码编辑）编辑功能不完整
  - 方案C（代码+辅助）是折中方案，linkStyle 仍需代码编辑，不完整
- **实现要点**：
  - PropertyPanel 提供：
    - class 选择下拉（从已定义的 classDef 中选择，多选）
    - style 颜色选择器（fill/stroke/color/strokeWidth）
    - linkStyle 编辑（选择边 + 颜色选择器）
  - classDef 管理面板：
    - 创建 classDef（id + 样式列表）
    - 编辑 classDef（修改样式）
    - 删除 classDef
  - 代码编辑器仍是主要编辑入口，PropertyPanel 提供可视化辅助

### 决策5：保留 React Flow Parent Node 机制
- **决策**：subgraph 使用 React Flow 的 parentId + extent: 'parent' 机制
- **理由**：React Flow 原生支持嵌套节点，避免自定义嵌套逻辑
- **实现**：subgraph 作为 MermaidNode（type: 'subgraph'），子节点 parentId 指向 subgraph id

### 决策6：shapeData 语法支持
- **决策**：完整支持 `@{ shape: xxx, label: "...", icon: "...", ... }` 语法
- **理由**：官方标准形式，Expanded Node Shapes 示例使用此语法
- **实现**：jison 已内置 SHAPE_DATA 词法状态，FlowDB.addVertex 解析 metadata YAML

### 决策7：边 ID 用户自定义
- **决策**：支持 `e1@--> B` 语法（用户自定义边 ID）
- **理由**：官方标准形式，用于 linkStyle 精确引用
- **实现**：jison 已内置 LINK_ID 词法，FlowDB.addSingleLink 处理 id 参数
