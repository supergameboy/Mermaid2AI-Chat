# erDiagram 重构 — 模块4 渲染器 设计文档

## 状态
[已执行] — L2-1 至 L2-9 全部完成（ErBoxComponent/ErSubgraphComponent/ErEdgeComponent/ErEdgeMarkers/er-curve-path/er-box-constants/er-subgraph-constants/er-box-size/apply-node-style 共享提取/graph-canvas 接入/dagre-layout 接入/styles.css CSS 变量）。editor 包测试 443/443 通过。typecheck 仅剩模块5 relationship-editor.tsx 旧字段错误（Task #23 修复）。

---

## 背景

### 模块定位
模块4（渲染器）是 erDiagram 重构的视觉层，承接模块1（识别器）→ 模块2（转换器）→ 模块3（装配器）产出的 `GraphCanvasState`，将其渲染为可交互的画布视觉。

### 设计目标（来自 L0 总规划决策3）
- **画布渲染参考官方 erRenderer 实现**——但对齐项目已验证的 React Flow + div 组件模式（class 重构成果），不照搬 D3 SVG 直绘
- **兼顾画布编辑功能**——节点支持 Handle 连接、selected 状态、CSS 变量暗色模式、dagre 布局估算
- **复用项目已有设施**——boundary-connection、applyNodeStyle、CONSTANTS 共享常量、CSS 变量体系

### 当前 ER 渲染组件缺陷（调研结论）

| 组件 | 当前实现 | 缺陷（与官方 erRenderer 对比） |
|------|---------|------------------------------|
| `ErBoxComponent` | div + flex 单行属性（`type name [keys] "comment"`） | ❌ 未对齐官方 `drawAttributes` 的 **4 列分栏矩形**（type/name/keys/comment 独立列 + 行交替 attributeBoxOdd/attributeBoxEven）<br>❌ 无 CSS 变量暗色模式<br>❌ 无用户样式透传（classDef/style 指令失效）<br>❌ 无共享常量供 dagre 估算（布局重叠风险） |
| `ErEdgeComponent` | `getSmoothStepPath` + 文字基数标签（`\|o`/`o{`/`\|{`/`\|\|`/`u`） | ❌ 未对齐官方 `line().curve(curveBasis)` **曲线路径**<br>❌ 未使用 **SVG marker**（10 个 = 5 种基数 × Start/End），用文字标签替代<br>❌ 用旧字段 `cardinality.from/to` + `erRole`（模块2 重构为 `erCardA/erCardB/erRoleA`）<br>❌ 无 `relationshipLabelBox` 矩形背景<br>❌ 无 CSS 变量暗色模式 |
| `ErSubgraphComponent` | div + 硬编码颜色 | ⚠️ 结构基本正确（标题栏 + 边框 + Parent Node 机制）<br>❌ 无 CSS 变量暗色模式<br>❌ 无共享常量 |
| ER marker 注册 | 无 | ❌ `graph-canvas.tsx` 的 `<defs>` 未注册 ER 专属 10 个 marker |

### 官方 erRenderer 关键实现（已调研）

**`drawAttributes(groupNode, entityTextNode, attributes)`**（erRenderer.js L45-L293）：
- 4 列分栏：type / name / keys / comment
- 行交替样式：`attributeBoxOdd` / `attributeBoxEven`
- 每个属性创建 typeNode/nameNode/keyTypeNode/commentNode（text 元素）
- 插入 rect 元素作为属性分栏背景
- 计算 `maxWidth = maxTypeWidth + maxNameWidth + maxKeyWidth + maxCommentWidth`
- `spareColumnWidth` 分配多余宽度

**`drawEntities(svgNode, entities, graph)`**（L303-L357）：
- 创建 groupNode（g 元素）
- 添加 textNode（entityLabel 类）
- 调用 drawAttributes 获取 width/height
- 插入 rectNode（entityBox 类）

**`drawRelationshipFromLayout(svg, rel, g, insert, diagObj)`**（L418-L552）：
- 使用 `line().curve(curveBasis)` 生成路径
- `svgPath.classed('er relationshipLine', true)`
- NON_IDENTIFYING 关系用 `stroke-dasharray: '8,8'`
- **marker 选择**：`switch(rel.relSpec.cardA)` → marker-end / `switch(rel.relSpec.cardB)` → marker-start
- 关系标签：在路径中点创建 text（relationshipLabel 类）+ rect（relationshipLabelBox 类）

**10 个 SVG marker**（erMarkers.js）：
- ONLY_ONE_START/END：两条竖线 `M9,0 L9,18 M15,0 L15,18`
- ZERO_OR_ONE_START/END：circle + 竖线
- ONE_OR_MORE_START/END：曲线 `M0,18 Q 18,0 36,18 Q 18,36 0,18` + 竖线
- ZERO_OR_MORE_START/END：circle + 曲线
- MD_PARENT_START/END：菱形 `M 18,7 L9,13 L1,7 L9,1 Z`

### class 渲染组件参考样板（已调研）

**ClassBoxComponent 模式**（class-box.tsx）：
- CSS 变量适配暗色模式（`var(--class-box-stroke)` 等）
- `applyNodeStyle(userStyle)` 透传 NodeStyle（fill/stroke/strokeWidth/color）
- 4 分区结构 + 2 divider
- 复用 `CLASS_BOX_CONSTANTS`（class-box-constants.ts）供 dagre 布局估算

**ClassEdgeComponent 模式**（class-edge.tsx）：
- CSS 变量适配暗色模式（`var(--class-edge-stroke)` 等）
- `useBoundaryConnection(source, target)` 计算边界连接点
- `RELATION_TYPE_TO_MARKER_START/END` 映射表（5 种关系类型 × Start/End = 10 个 marker）
- 双端 cardinality 标签（cardinality1 / cardinality2）
- 用 `getBezierPath`（比 smoothStep 更接近 curveBasis 的曲线效果）

---

## L1 设计分析

### 核心设计问题

1. **ErBoxComponent 视觉对齐策略**：如何在 div + React Flow 模式下复现官方 drawAttributes 的 4 列分栏矩形？
2. **ErEdgeComponent 路径与 marker 策略**：curveBasis 如何在 React Flow 中实现？10 个 ER marker 如何注册和映射？
3. **ErSubgraphComponent 样式标准化**：如何套用 CSS 变量体系？
4. **dagre 布局估算**：如何避免 ErBox 高度估算不准导致布局重叠（class 重构曾遇到同类 bug）？
5. **字段消费**：模块2 重构后的新字段（erCardA/erCardB/erRoleA/cssCompiledStyles）如何在渲染层消费？

### 设计约束

- **模块边界**（code-standards.md §7）：`packages/editor` 禁止引用 MCP/WebSocket 服务端
- **单一职责**：每个组件只做一件事（ErBox 渲染实体、ErEdge 渲染关系、ErSubgraph 渲染容器）
- **严格 TypeScript**：禁止 `any`，禁止 `!` 非空断言
- **禁止 fallback 掩盖缺陷**：marker 映射必须 exhaustive，未知基数 throw 而非回退
- **复用优先**：boundary-connection、applyNodeStyle、CONSTANTS 模式必须复用，禁止重复造轮子

---

## 三套设计方案

### 方案A：保守稳健型 — 最小改动对齐官方视觉

- **设计理念**：在当前 ER 组件基础上做最小改动，仅修补视觉对齐缺陷，保留现有组件结构和路径算法
- **用户体验**：视觉接近官方，但路径和交互保持现状
- **优势**：
  - 改动量最小，风险最低
  - 保留现有 smoothStep 路径，React Flow 集成稳定
  - 文字基数标签保留，无需 marker 注册
- **劣势**：
  - 路径未对齐官方 curveBasis（视觉差异明显）
  - 基数用文字标签而非 SVG marker（与官方差距大）
  - 无 CSS 变量暗色模式（与其他节点不一致）
  - 无 dagre 布局估算常量（布局重叠风险未解决）
  - 无用户样式透传（classDef/style 指令失效未解决）
- **适用场景**：快速修补，接受视觉不完全对齐
- **技术建议**：
  - ErBoxComponent：调整属性区为 4 列 div 布局 + 行交替背景色
  - ErEdgeComponent：保留 smoothStep，仅替换字段消费（erCardA/erCardB/erRoleA）
  - ErSubgraphComponent：替换硬编码颜色为 CSS 变量
  - 不新增 marker 注册，不新增共享常量

### 方案B：平衡优化型 — 套用 class 模式 + ER 特化（推荐）

- **设计理念**：全面套用 class 重构已验证的成熟模式（CSS 变量 + CONSTANTS 共享 + applyNodeStyle + useBoundaryConnection + marker 映射表），内部结构按 ER 特化对齐官方 erRenderer 视觉关键点
- **用户体验**：视觉对齐官方（4 列分栏 + SVG marker + 曲线路径 + relationshipLabelBox），暗色模式一致，布局无重叠
- **优势**：
  - 套用已验证模式，架构成熟稳定（class 重构已通过验证）
  - 视觉关键点全部对齐官方（4 列分栏矩形 / 10 SVG marker / curveBasis 曲线 / relationshipLabelBox）
  - CSS 变量暗色模式与其他节点一致
  - 共享常量解决 dagre 布局估算问题
  - 用户样式透传（classDef/style 指令生效）
  - 复用 boundary-connection / applyNodeStyle，无重复造轮子
- **劣势**：
  - 改动量较大（3 个组件全部重写 + 新增 2 个文件）
  - curveBasis 需自定义 path 生成函数（React Flow 无内置）
  - 10 个 marker 需新增注册
- **适用场景**：追求视觉对齐官方 + 架构一致性
- **技术建议**：
  - **ErBoxComponent 重写**：套用 ClassBoxComponent 模式
    - CSS 变量（`var(--er-box-stroke)` 等）+ applyNodeStyle 透传
    - 内部结构：header（label + alias）+ 4 列分栏属性区（type/name/keys/comment）+ 行交替背景
    - 新增 `er-box-constants.ts`（LABEL_HEIGHT / ATTRIBUTE_LINE_HEIGHT / ATTRIBUTE_PADDING_Y / COLUMN_WIDTHS 等）供渲染和 dagre 估算共用
  - **ErEdgeComponent 重写**：套用 ClassEdgeComponent 模式
    - CSS 变量 + useBoundaryConnection
    - `ER_CARDINALITY_TO_MARKER_START/END` 映射表（5 种基数 × Start/End = 10 个 marker）
    - 自定义 `getErCurvePath` 函数（基于 curveBasis 算法的 Bezier 近似，或直接用 D3 line().curve(curveBasis) 生成 path）
    - relationshipLabelBox（rect 背景 + text 标签）
    - 消费新字段：erCardA → markerStart / erCardB → markerEnd / erRoleA → 中点标签 / erIdentification → strokeDasharray
  - **ErSubgraphComponent 优化**：套用 NamespaceNodeComponent 模式
    - CSS 变量替换硬编码颜色
    - 新增 `er-subgraph-constants.ts`（TITLE_HEIGHT / MIN_WIDTH / MIN_HEIGHT 等）
  - **ER marker 注册**：新增 `er-edge-markers.tsx`（类似 FlowchartEdgeMarkers），导出 `ErEdgeMarkers` 组件，在 graph-canvas.tsx 的 `<defs>` 中注册 10 个 marker
    - 直接复用官方 erMarkers.js 的 SVG path 定义（ONLY_ONE/ZERO_OR_ONE/ONE_OR_MORE/ZERO_OR_MORE/MD_PARENT × Start/End）
    - 颜色用 CSS 变量 `var(--er-edge-stroke)`
  - **dagre 布局估算**：新增 `er-box-size.ts`（类似 class-box-size.ts），基于 ER_BOX_CONSTANTS 计算 ErBox 节点 width/height，供 dagre 布局消费

### 方案C：前沿创新型 — 完全 SVG 化对齐官方

- **设计理念**：完全照搬官方 erRenderer 的 D3 + SVG 实现，节点和边都用 SVG 元素（g/rect/text/path/marker）
- **用户体验**：视觉与官方完全一致，但 React Flow 集成复杂度极高
- **优势**：
  - 视觉与官方 100% 一致
  - 直接复用官方 erRenderer.js / erMarkers.js 代码
- **劣势**：
  - 与项目其他节点（class-box/flowchart-rect 都是 div-based）不一致，架构割裂
  - React Flow 节点用 SVG 会失去 HTML 灵活性（Handle 定位、selected 状态、CSS 变量都需重新设计）
  - dagre 布局需自行集成（官方 erRenderer 内嵌 dagre，与项目 dagre 布局层重复）
  - 编辑功能（拖拽、选择、连接）需重新适配 SVG 节点
  - 维护成本高（D3 + SVG 与 React 范式冲突）
- **适用场景**：追求与官方像素级一致，接受架构割裂
- **技术建议**：
  - ErBoxComponent：用 `<svg>` + `<g>` + `<rect>` + `<text>` 完全复刻 drawEntities
  - ErEdgeComponent：用 D3 `line().curve(curveBasis)` 生成 path，直接复用 erMarkers.js
  - ErSubgraphComponent：SVG group + rect 容器
  - 需重写 Handle 机制（SVG 节点不支持 React Flow 标准 Handle）
  - 需重写 selected 状态（CSS 类切换）
  - 需重写 CSS 变量体系（SVG 用 stroke/fill 而非 CSS 变量）

---

## 用户交互设计

### 节点交互（ErBoxComponent）
- **选中态**：border 变蓝（`var(--er-box-selected-stroke)`）+ borderWidth 2px
- **Handle 连接**：四方向 Handle（Top/Bottom/Left/Right），支持任意方向连接
- **拖拽**：React Flow 内置节点拖拽
- **样式透传**：classDef/style 指令通过 applyNodeStyle 应用到节点

### 边交互（ErEdgeComponent）
- **选中态**：stroke 变蓝 + strokeWidth 3px
- **路径**：curveBasis 曲线（通过自定义 path 生成函数）
- **marker**：双端 SVG marker（erCardA → markerStart / erCardB → markerEnd）
- **角色标签**：中点 relationshipLabelBox（rect + text）
- **线型**：IDENTIFYING 实线 / NON_IDENTIFYING 虚线（strokeDasharray '8,8'，对齐官方）

### 容器交互（ErSubgraphComponent）
- **选中态**：border 变蓝
- **Parent Node 机制**：子实体通过 parentId 指向 subgraph，extent: 'parent' 限制范围
- **不渲染 Handle**：subgraph 本身不可连接

---

## 数据流转设计

### 渲染数据流
```
GraphCanvasState (from 模块2 Converter)
  ↓
graph-canvas.tsx
  ↓ nodes/edges 传入 ReactFlow
  ↓
ErBoxComponent (node.type='er-box')
  ← data.label / data.alias / data.attributes / data.cssCompiledStyles / data.style
  → applyNodeStyle(data.style) → CSSProperties
  → 4 列分栏属性区渲染

ErEdgeComponent (edge.type='er-relation')
  ← data.erCardA / data.erCardB / data.erRoleA / data.erIdentification
  → useBoundaryConnection(source, target) → 边界连接点
  → ER_CARDINALITY_TO_MARKER_START[erCardA] → markerStart
  → ER_CARDINALITY_TO_MARKER_END[erCardB] → markerEnd
  → getErCurvePath(...) → curveBasis path
  → relationshipLabelBox 渲染 erRoleA

ErSubgraphComponent (node.type='er-subgraph')
  ← data.label / data.dir
  → CSS 变量渲染标题栏 + 边框
```

### marker 注册数据流
```
graph-canvas.tsx <defs>
  ↓
<ErEdgeMarkers color="var(--er-edge-stroke)" />
  ↓ 注册 10 个 marker
ONLY_ONE_START/END
ZERO_OR_ONE_START/END
ONE_OR_MORE_START/END
ZERO_OR_MORE_START/END
MD_PARENT_START/END
  ↓
ErEdgeComponent 通过 ER_CARDINALITY_TO_MARKER_START/END 映射表引用
```

### dagre 布局数据流
```
er-box-constants.ts (ER_BOX_CONSTANTS)
  ↓ 共享常量
er-box-size.ts (computeErBoxSize)
  ↓ 基于 attributes 数量 + 常量估算 width/height
graph-canvas.tsx dagre layout
  ↓ 消费估算尺寸，避免布局重叠
ErBoxComponent 渲染
  ↓ 实际尺寸与估算一致
```

---

## L2 子功能划分（基于方案B，已确认）

基于方案B（已确认），模块4 可划分为以下 L2 子功能：

| L2 子功能 | 职责 | 文件 |
|----------|------|------|
| L2-1 ErBoxComponent 重写 | 4 列分栏 + CSS 变量 + applyNodeStyle + 共享常量 | er-box.tsx |
| L2-2 er-box-constants.ts 新增 | 渲染参数常量（供渲染和 dagre 估算共用） | er-box-constants.ts |
| L2-3 er-box-size.ts 新增 | dagre 布局估算函数 | er-box-size.ts |
| L2-4 ErEdgeComponent 重写 | curveBasis + 10 marker + relationshipLabelBox + 新字段消费 | er-edge.tsx |
| L2-5 er-edge-markers.tsx 新增 | 10 个 ER marker 定义组件 | er-edge-markers.tsx |
| L2-6 ErSubgraphComponent 优化 | CSS 变量 + 共享常量 | er-subgraph.tsx |
| L2-7 er-subgraph-constants.ts 新增 | subgraph 渲染参数常量 | er-subgraph-constants.ts |
| L2-8 graph-canvas.tsx 接入 | marker defs 注册 + dagre 布局接入 er-box-size | graph-canvas.tsx |
| L2-9 CSS 变量定义 | er-box/er-edge/er-subgraph CSS 变量 + 暗色模式 | styles.css |

---

## 文件清单（基于方案B，已确认）

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/editor/src/nodes/er/er-box.tsx` | 修改 | ErBoxComponent 重写：4 列分栏 + CSS 变量 + applyNodeStyle | packages/editor |
| `packages/editor/src/nodes/er/er-box-constants.ts` | 新增 | ErBox 渲染参数常量（供渲染和 dagre 估算共用） | packages/editor |
| `packages/editor/src/nodes/er/er-box-size.ts` | 新增 | ErBox dagre 布局估算函数 | packages/editor |
| `packages/editor/src/nodes/er/er-subgraph.tsx` | 修改 | ErSubgraphComponent 优化：CSS 变量 + 共享常量 | packages/editor |
| `packages/editor/src/nodes/er/er-subgraph-constants.ts` | 新增 | ErSubgraph 渲染参数常量 | packages/editor |
| `packages/editor/src/edges/er/er-edge.tsx` | 修改 | ErEdgeComponent 重写：curveBasis + 10 marker + relationshipLabelBox + 新字段 | packages/editor |
| `packages/editor/src/edges/er/er-edge-markers.tsx` | 新增 | 10 个 ER marker 定义组件（对齐官方 erMarkers.js） | packages/editor |
| `packages/editor/src/edges/er/er-curve-path.ts` | 新增 | curveBasis path 生成函数（React Flow 无内置） | packages/editor |
| `packages/editor/src/edges/er/index.ts` | 修改 | 导出 ErEdgeMarkers + ER_CARDINALITY_TO_MARKER_START/END | packages/editor |
| `packages/editor/src/nodes/er/index.ts` | 修改 | 导出 ER_BOX_CONSTANTS（如需） | packages/editor |
| `packages/editor/src/graph-canvas.tsx` | 修改 | `<defs>` 注册 ErEdgeMarkers + dagre 布局接入 er-box-size | packages/editor |
| `packages/editor/src/styles.css` | 修改 | 新增 er-box/er-edge/er-subgraph CSS 变量 + 暗色模式 | packages/editor |

---

## 调用路径

### 渲染调用路径
```
GraphCanvasState
  → graph-canvas.tsx syncNodes()
  → ReactFlow nodes/edges
  → nodeTypes['er-box'] = ErBoxComponent
  → nodeTypes['er-subgraph'] = ErSubgraphComponent
  → edgeTypes['er-relation'] = ErEdgeComponent
  → ErBoxComponent 渲染（消费 data.label/alias/attributes/style/cssCompiledStyles）
  → ErEdgeComponent 渲染（消费 data.erCardA/erCardB/erRoleA/erIdentification）
  → ErSubgraphComponent 渲染（消费 data.label/dir）
```

### marker 注册调用路径
```
graph-canvas.tsx <defs>
  → <ErEdgeMarkers color="var(--er-edge-stroke)" />
  → 注册 10 个 marker（ONLY_ONE_START/END, ZERO_OR_ONE_START/END, ...）
  → ErEdgeComponent 引用 marker via url(#er-marker-only-one-start) 等
```

### dagre 布局调用路径
```
graph-canvas.tsx dagreLayout()
  → computeErBoxSize(node) (from er-box-size.ts)
  → 基于 ER_BOX_CONSTANTS 估算 width/height
  → dagre.setNode(id, { width, height })
  → dagre.layout()
  → 节点定位无重叠
```

---

## 接口签名（基于方案B，已确认）

### ErBoxComponent（重写）

```typescript
/** ErBox 节点组件 — 渲染 ER 实体盒（标题栏 + 4 列分栏属性区，对齐官方 drawAttributes） */
export const ErBoxComponent: React.NamedExoticComponent<NodeProps<ErFlowNode>>;

// 消费字段（通过 ReactFlowNodeData 索引签名承载）:
//   data.label: string                    — 实体名
//   data.alias?: string                   — 实体别名
//   data.attributes?: NodeAttribute[]     — 属性列表（type/name/keys/comment）
//   data.cssCompiledStyles?: string[]     — 编译样式（来自模块1 前置计算）
//   data.style?: NodeStyle                — 用户样式（classDef/style 指令）
```

### parseStylesToNodeStyle（样式解析工具函数，复用现有）

```typescript
/**
 * 将 CSS 样式声明字符串数组解析为 NodeStyle 对象。
 *
 * 消费方：
 *   - ErBoxComponent：将 data.cssCompiledStyles（string[]）转换为 NodeStyle，再通过 applyNodeStyle 应用
 *   - ClassDefPreview（模块5）：将 classDef.styles（string[]）转换为 NodeStyle，传入 ErBoxComponent.data.style
 *   - mergeErNodeStyles（模块2）：buildCanvas 阶段将 data.styles[] 转换为 NodeStyle，合并到 data.style
 *
 * 复用现有函数：packages/serializer/src/converter/flowchart/style-converter.ts 已定义
 * parseStylesToNodeStyle（flowchart mergeNodeStyles 已复用），ER 直接 import 复用。
 * editor 包通过 serializer 包公共入口导入（若未导出则补充导出）。
 *
 * @param styles - CSS 样式声明数组（如 ['fill: #f9f', 'stroke: #333', 'stroke-width: 2px']）
 * @returns NodeStyle 对象（fill/stroke/strokeWidth/color 等字段）
 */
export function parseStylesToNodeStyle(styles: readonly string[]): NodeStyle;
```

### er-box-constants.ts（新增）

```typescript
/** ErBox 渲染参数常量（供渲染和 dagre 估算共用，单一数据源） */
export const ER_BOX_CONSTANTS: {
  readonly LABEL_HEIGHT: number;           // 标题区高度
  readonly LABEL_PADDING_Y: number;        // 标题区垂直 padding
  readonly ATTRIBUTE_LINE_HEIGHT: number;  // 单个属性行高
  readonly ATTRIBUTE_PADDING_Y: number;    // 属性区垂直 padding
  readonly COLUMN_TYPE_WIDTH: number;      // type 列宽度
  readonly COLUMN_NAME_WIDTH: number;      // name 列宽度
  readonly COLUMN_KEYS_WIDTH: number;      // keys 列宽度
  readonly COLUMN_COMMENT_WIDTH: number;   // comment 列宽度
  readonly MIN_WIDTH: number;              // 最小宽度
  readonly EMPTY_HINT_HEIGHT: number;      // 空属性提示高度
} as const;
```

### er-box-size.ts（新增）

```typescript
/** 基于 ER_BOX_CONSTANTS 估算 ErBox 节点尺寸（供 dagre 布局消费） */
export function computeErBoxSize(
  label: string,
  attributes: readonly NodeAttribute[],
): { width: number; height: number };
```

### ErEdgeComponent（重写）

```typescript
/** ErEdge 节点组件 — 渲染 ER 关系边（curveBasis + 10 marker + relationshipLabelBox） */
export const ErEdgeComponent: React.NamedExoticComponent<EdgeProps>;

// 消费字段（MermaidEdgeData，模块2 重构后）:
//   data.erCardA?: ERCardinality          — A 端基数 → markerStart
//   data.erCardB?: ERCardinality          — B 端基数 → markerEnd
//   data.erRoleA?: string                 — A 端角色标签 → 中点 relationshipLabelBox
//   data.erIdentification?: ERIdentification — 关系类型 → strokeDasharray
```

### er-edge-markers.tsx（新增）

```typescript
/** ER 基数 → markerStart id 映射表（5 种 × Start，exhaustive 无 fallback） */
export const ER_CARDINALITY_TO_MARKER_START: Record<ERCardinality, string>;

/** ER 基数 → markerEnd id 映射表（5 种 × End，exhaustive 无 fallback） */
export const ER_CARDINALITY_TO_MARKER_END: Record<ERCardinality, string>;

/** SVG Marker 定义组件 — 在画布 <defs> 中渲染 10 个 ER marker */
export function ErEdgeMarkers({ color }: { color: string }): React.ReactElement;
```

### er-curve-path.ts（新增）

```typescript
/**
 * 生成 ER 关系边的 curveBasis 路径（对齐官方 line().curve(curveBasis)）
 *
 * 基于 D3 curveBasis 算法的 Bezier 近似，或直接调用 D3 line().curve(curveBasis)
 *
 * @returns [path, labelX, labelY] — SVG path d 属性 + 中点坐标
 */
export function getErCurvePath(params: {
  sourceX: number;
  sourceY: number;
  sourcePosition: Position;
  targetX: number;
  targetY: number;
  targetPosition: Position;
}): [string, number, number];
```

### ErSubgraphComponent（优化）

```typescript
/** ErSubgraph 节点组件 — 渲染 ER 子图边框 + 标题栏（CSS 变量 + 共享常量） */
export const ErSubgraphComponent: React.NamedExoticComponent<NodeProps<ErSubgraphFlowNode>>;
```

### er-subgraph-constants.ts（新增）

```typescript
/** ErSubgraph 渲染参数常量 */
export const ER_SUBGRAPH_CONSTANTS: {
  readonly TITLE_HEIGHT: number;
  readonly MIN_WIDTH: number;
  readonly MIN_HEIGHT: number;
} as const;
```

### 复用现有类型说明

本模块接口签名引用以下项目已有类型（非本次新增，从对应模块导入）：

| 类型名 | 来源 | 用途 |
|--------|------|------|
| `NodeProps` | @xyflow/react | React Flow 节点组件 props |
| `EdgeProps` | @xyflow/react | React Flow 边组件 props |
| `Position` | @xyflow/react | Handle 方向（Top/Bottom/Left/Right） |
| `NodeStyle` | packages/editor/src/types.ts | 节点样式对象（fill/stroke/strokeWidth/color） |
| `NodeAttribute` | packages/editor/src/types.ts | ER 属性结构（type/name/keys/comment） |
| `ErFlowNode` | packages/editor/src/types.ts | ER 节点类型（含 er-box/er-subgraph） |
| `ErSubgraphFlowNode` | packages/editor/src/types.ts | ER subgraph 节点类型 |
| `ERCardinality` | packages/serializer/src/types.ts | ER 基数字面量联合类型 |
| `ERIdentification` | packages/serializer/src/types.ts | ER 关系类型字面量联合类型 |
| `MermaidEdge` | packages/serializer/src/types.ts | 边数据结构 |
| `MermaidNode` | packages/serializer/src/types.ts | 节点数据结构 |

---

## L1 决策记录

| 序号 | 时间戳 | 决策点 | 方案A | 方案B | 方案C | 用户选择 | 选择理由 |
|------|--------|--------|-------|-------|-------|----------|----------|
| 1 | 01:36 | 模块4 整体渲染方案 | 保守稳健型最小改动 | 套用 class 模式+ER 特化 | 完全 SVG 化对齐官方 | 方案B | 套用 class 重构已验证模式，架构一致性强；视觉关键点全部对齐官方（4列分栏/10 SVG marker/curveBasis/relationshipLabelBox）；复用项目已有设施（boundary-connection/applyNodeStyle/CONSTANTS 模式）；CSS 变量暗色模式与其他节点一致；共享常量解决 dagre 布局估算问题 |

---

## 评审记录

- **评审时间**：2026-07-07 01:36
- **评审结论**：用户确认方案B（套用 class 模式 + ER 特化）
- **修订历史**：
  - 2026-07-07 01:36 — 创建文档，提供三套方案供用户选择
  - 2026-07-07 01:40 — 用户确认方案B，L1 决策已记录

---

## 备注

- L1 决策已确认：方案B（套用 class 模式 + ER 特化）
- L2 关键决策已确认：决策1方案C（flex+固定宽度）+ 决策2方案A（D3 line().curve(curveBasis)），详见 [模块4 L2 细化文档](./fractal-design-20260707-erDiagram重构-模块4-L2细化.md)
- 下一步：进入实现阶段（按 L2 子功能划分表逐个实现），或进入 L3 组件级细化（接口签名 + 实现细节）
