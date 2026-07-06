# classDiagram 重构 — 模块4：渲染器（节点/边组件）

## 状态

[已执行] — 模块4 L2-1~L2-8 全部完成（2026-07-04）。验证：模块4 文件 typecheck 无错误；editor 包 build 因模块5 文件旧字段引用失败（已记录 todo.md，模块5 处理）。

### 执行记录

- L2-1（styles.css 新增 class 专属 CSS 变量）：✅ 已完成（前序会话）
- L2-2（ClassBoxComponent 重构）：✅ 已完成（前序会话）
- L2-3（NoteNodeComponent 重构）：✅ 已完成（前序会话 + 本轮 P0 bug 修复 nodes/class/index.ts 注册 'class-note'）
- L2-4（NamespaceNodeComponent 重构）：✅ 已完成（保持独立组件 + CSS 变量 + 类型对齐 'class-namespace'）
- L2-5（ClassEdgeComponent 重构）：✅ 已完成（双端 relationType1/relationType2 + 10 marker 映射 + cardinality1/cardinality2 + lineType + CSS 变量）
- L2-6（graph-canvas.tsx marker 扩展为 10 个）：✅ 已完成（5 种 × Start/End，Start 用 orient='auto-start-reverse'，颜色用 CSS 变量）
- L2-7（graph-canvas.tsx onConnect classDiagram 分支）：✅ 已完成（note-edge 子分支规范化方向 + class-relation 子分支默认 relationType1/relationType2='none'）
- L2-8（node-templates.ts 新增模板）：✅ 已完成（class-note/class-namespace，diagramTypes=['classDiagram']）

### 设计偏差（执行中发现）

1. **NoteNodeComponent 接入 ShapeRenderer 方式**：扩展 'class-note' 形状（折角矩形，makeClassNote），不修改现有 'note' 形状（flowchart 标准）。用户决策："扩展 class-note 形状" + "实现效果不同不能强求复用"。
2. **NamespaceNodeComponent 不接入 ShapeRenderer**：namespace 是标题栏 + 子节点容器复合结构，不适合 ShapeRenderer。用户决策："保持独立组件"。
3. **onConnect edgeStyle 字段值**：设计文档写 `edgeStyle: 'class-relation'`/`'note-edge'`（不合法的 MermaidEdgeStyle），实际对齐 Converter 创建的边字段：class-relation 边 edgeStyle='line'（对齐 RelationConverter），note-edge 边 edgeStyle='dotted'（对齐 NoteConverter）。
4. **ShapeRenderer selected 控制**：NoteNodeComponent 传 `selected={false}` 给 ShapeRenderer，自己控制 selected 的 stroke/strokeWidth，避免 ShapeRenderer 内部用全局 `--node-selected-stroke` 覆盖 class-note 专属色。
5. **marker fill 用 CSS 变量**：hollow-triangle/hollow-diamond 的 fill 用 `var(--class-box-bg)`（对齐官方空心形状用背景色填充），stroke 用 `var(--class-edge-stroke)`。

### 验证结果

- ✅ 模块4 文件 typecheck 无错误（node-templates.ts / class-edge.tsx / note-node.tsx / namespace-node.tsx / shape-geometry.ts / graph-canvas.tsx / styles.css）
- ⚠️ editor 包 build 失败：因模块5 文件（namespace-editor.tsx / note-editor.tsx / relation-editor.tsx / property-panel.tsx）使用已删除旧字段（ClassNamespaceInfo.name/classIds、ClassNoteInfo.position/label、ClassCardinality、classCardinality、relationType）。已记录 todo.md 模块5 待修复项，模块5 处理。

## 模块信息

- **模块名称**: 渲染器（Renderer）
- **所属层级**: L1 模块4（范式A三层架构之外的渲染层）
- **开始时间**: 2026-07-03 08:20 (Asia/Shanghai)
- **职责**: 重构 ClassBox/NoteNode/NamespaceNode/ClassEdge 对齐官方 classBox 渲染，支持双端关系类型，CSS 变量适配暗色模式，复用 ShapeGeometry（note/namespace）
- **依赖**: 模块2（MermaidEdgeData 字段重构：relationType1/relationType2/cardinality1/cardinality2）
- **下游消费者**: 模块5（编辑器，property-panel 接入 + 节点库 + onConnect）

## L1 设计分析

### 设计目标

重构 class 节点/边组件对齐官方 mermaid classBox 渲染标准，修复当前 7 个缺陷：
1. ClassBox 泛型符号错误（`~T~` → `<T>`）
2. ClassBox classifier 实现错误（文本后缀 → CSS 样式 italic/underline）
3. ClassBox stereotype 符号错误（`<<>>` → `«»`）
4. ClassBox 不消费 node.data.style（用户样式被忽略）
5. 全组件无暗色模式（颜色全硬编码）
6. ClassEdge 不支持双端关系类型（mermaid 支持同时 type1+type2）
7. 节点库缺 note/namespace 模板，onConnect 不区分 classDiagram

### 输入输出契约

```
输入: MermaidNode（type='class-box'/'class-note'/'class-namespace'）+ MermaidEdge（type='class-relation'/'note-edge'）
输出: React 组件树（对齐官方 classBox 渲染标准）
```

### 参考样板

- 官方 classBox：`mermaid-develop/packages/mermaid/src/rendering-util/rendering-elements/shapes/classBox.ts`
- 官方 classDb：`mermaid-develop/packages/mermaid/src/diagrams/class/classDb.ts`
- 项目 ShapeGeometry：`packages/editor/src/nodes/flowchart/shapes/shape-geometry.ts`
- 项目 SequenceCanvas CSS 变量模式：`docs/design/sequence-canvas-unification.md`

### 关键设计点

#### 设计点1：ClassBox 是否接入 ShapeGeometry？

**官方 classBox 渲染结构**：4 分区（annotation-group/label-group/members-group/methods-group）+ 2 条 divider 线，是复合分区结构，不是单一形状。

**ShapeGeometry 设计**：单一形状（rect/circle/diamond 等），含 computeSize/generatePath/generateDecorations/getHandleOffsets，适合单一形状渲染。

**结论**：class-box 是复合分区结构，强行接入 ShapeGeometry 需扩展接口支持分区装饰，抽象成本高无收益。note/namespace 是单一形状（rect/note），可接入 ShapeGeometry。

三种策略：
- **策略A**：全部接入 ShapeGeometry（class-box 需扩展接口支持分区装饰）
- **策略B**：class-box 独立组件 + note/namespace 接入 ShapeGeometry（平衡）
- **策略C**：全部独立组件，不接入 ShapeGeometry

#### 设计点2：ClassBox 4 分区结构对齐官方

官方 classBox 4 分区：
1. **annotation-group**：渲染 `«annotation»`（stereotype 用单书名号，非 `<<>>`）
2. **label-group**：类名，`font-weight: bolder`
3. **members-group**：属性列表，每个 member 应用 `parseClassifier()` 作为 cssStyle
4. **methods-group**：方法列表，同 members

**divider 线**：2 条横线，第一条在 label 下，第二条在 members 下，class `divider`

**classifier 作为 CSS 样式**（非文本后缀）：
- `*` → `font-style: italic`（abstract）
- `$` → `text-decoration: underline`（static）

**泛型显示**：id 用 `~T~`，显示用 `<T>`（HTML 转义 `&lt;T&gt;`）

#### 设计点3：ClassEdge 双端关系类型支持

官方 mermaid 支持双端关系（classDb.ts:855-856 同时设 `arrowTypeStart` + `arrowTypeEnd`）。

当前 ClassEdgeComponent 仅读单一 `edgeData.relationType`，markerStart 或 markerEnd 二选一，不支持双端。

**修复方案**：ClassEdgeComponent 读取 `edgeData.relationType1`（起点）+ `edgeData.relationType2`（终点），分别映射到 markerStart/markerEnd。5 种 marker × Start/End 版本 = 10 个 marker 定义。

#### 设计点4：暗色模式适配

当前全组件颜色硬编码（#fff/#f0f0f0/#333/#1890ff 等），无 CSS 变量。

**修复方案**：对齐 SequenceCanvas CSS 变量模式，在 `packages/editor/src/styles.css` 新增 class 专属 CSS 变量（:root + .dark），组件用 `style={{ fill: 'var(--class-xxx)' }}` 引用。

#### 设计点5：节点库补全

当前 classDiagram 节点库仅 class-box 模板，缺 note/namespace。

**修复方案**：node-templates.ts 新增 note/namespace 模板，diagramTypes=['classDiagram']。

#### 设计点6：onConnect 修复

当前 onConnect 不区分 classDiagram，创建 generic 边（floating/smoothstep + edgeStyle:'arrow'）。

**修复方案**：onConnect 新增 classDiagram 分支，构造 class-relation 类型边，默认 relationType1/relationType2 = 'none'，lineType = 'line'。

#### 设计点7：marker 定义复用

当前 5 个 marker（mermaid-arrow/mermaid-circle/mermaid-hollow-triangle/mermaid-filled-diamond/mermaid-hollow-diamond）定义在 graph-canvas.tsx:1561-1630，仅 markerEnd 版本。

**修复方案**：扩展为 10 个 marker（5 种 × Start/End），或用 React Flow 的 EdgeMarker 类型（markerStart/markerEnd 自动处理方向）。

## 技术调研结论

### 官方 classBox 渲染关键细节

1. **4 分区**：annotation-group / label-group / members-group / methods-group
2. **divider 线**：2 条横线（label 下 + members 下），class `divider`
3. **classifier CSS 样式**：`*` → italic（abstract），`$` → underline（static），非文本后缀
4. **泛型显示**：id 用 `~T~`，显示用 `<T>`
5. **stereotype**：`«interface»` 单书名号
6. **可见性**：`#`/`+`/`~`/`-`/``（空）
7. **尺寸计算**：PADDING=12，GAP=PADDING，宽高根据 bbox + members 计数
8. **CSS 类名**：`g.classGroup text` / `.title`（bold）/ `.divider` / `g.classGroup rect`（fill mainBkg, stroke nodeBorder）

### 官方 marker（5 种 × Start/End）

| 类型 | Start marker | End marker | 路径 |
|------|-------------|-----------|------|
| extension | hollow-triangle | hollow-triangle | `M 1,1 V 13 L18,7 Z`（fill transparent 空心三角） |
| composition | filled-diamond | filled-diamond | `M 18,7 L9,13 L1,7 L9,1 Z`（fill lineColor 实心菱形） |
| aggregation | hollow-diamond | hollow-diamond | 同 composition（fill transparent 空心菱形） |
| dependency | arrow | arrow | `M 18,7 L9,13 L14,7 L9,1 Z` |
| lollipop | circle | circle | 圆圈（fill mainBkg） |

注：mermaid 没有独立 realization/association marker —— realization = extension + 虚线；association = dependency + 实线。

### 当前 class 节点/边组件缺陷

1. **ClassBoxComponent**：泛型 `~T~` 错误、classifier 文本后缀错误、stereotype `<<>>` 错误、不消费 node.data.style、无暗色模式
2. **ClassEdgeComponent**：不支持双端关系类型，仅读单一 relationType
3. **NoteNodeComponent**：颜色硬编码，无暗色模式
4. **NamespaceNodeComponent**：颜色硬编码，无暗色模式
5. **节点库**：缺 note/namespace 模板
6. **onConnect**：不区分 classDiagram，创建 generic 边

### ShapeGeometry 现状

1. **51 形状注册**，但 class 节点未接入（class-box/note/namespace 都直接写 HTML/CSS）
2. **ShapeRenderer** 仅 FlowchartNodeComponent 接入
3. class-box 是复合分区结构，不适合单一 ShapeGeometry
4. note/namespace 是单一形状（rect/note），可接入 ShapeGeometry

## 三套设计方案

### 方案A：全部接入 ShapeGeometry（保守稳健型）

**设计理念**：class-box/note/namespace 全部接入 ShapeGeometry，扩展 ShapeGeometry 接口支持分区装饰，统一形状模型。

**class-box 接入**：
- 新增 `class-box` shapeType 注册到 shapeGeometryRegistry
- 扩展 ShapeGeometry 接口增加 `generateCompartments?(width, height, members)` 方法
- ShapeRenderer 扩展支持分区渲染（annotation/label/members/methods + divider）
- Handle 偏移复用 rect 的 getHandleOffsets

**note/namespace 接入**：
- note 注册为 `note` shapeType（已存在，makeRectLike(8,8,rectPath)）
- namespace 注册为 `rect` shapeType（已存在）
- NoteNodeComponent/NamespaceNodeComponent 重构为调用 ShapeRenderer

**ClassEdge 双端关系**：扩展 marker 为 10 个（5 种 × Start/End），ClassEdgeComponent 读取 relationType1/relationType2 分别映射

**暗色模式**：CSS 变量（:root + .dark），组件用 `style={{ fill: 'var(--class-xxx)' }}`

**优势**：
- 统一形状模型，全部复用 ShapeGeometry 的 Handle/射线求交
- 符合 shape-geometry-unification 设计目标
- note/namespace 复用现有 rect/note 形状

**劣势**：
- **需扩展 ShapeGeometry 接口**（增加 generateCompartments），影响 flowchart 已有形状
- class-box 分区装饰与 ShapeRenderer 单一形状渲染模式冲突，抽象成本高
- ShapeRenderer 需重构支持分区渲染，影响 flowchart 节点
- 违反"单一职责"——ShapeGeometry 应只管几何，不应管分区装饰

**适用场景**：优先追求形状模型统一，不介意扩展接口和重构 ShapeRenderer

### 方案B：class-box 独立 + note/namespace 接入 ShapeGeometry + CSS 变量（平衡优化型，推荐）

**设计理念**：class-box 保持独立组件（复合分区结构，不适合单一 ShapeGeometry），note/namespace 接入 ShapeGeometry（单一形状），全部用 CSS 变量适配暗色模式。

**class-box 重构**（保持独立组件）：
- 4 分区结构对齐官方（annotation-group/label-group/members-group/methods-group）
- 2 条 divider 线（label 下 + members 下）
- classifier 作为 CSS 样式（italic/underline），非文本后缀
- 泛型显示 `<T>`（id 用 `~T~`）
- stereotype 用 `«interface»` 单书名号
- 消费 node.data.style（用户样式透传）
- CSS 变量适配暗色模式
- Handle 偏移用 rect 的 getHandleOffsets（class-box 外框是 rect）

**note/namespace 接入 ShapeGeometry**：
- NoteNodeComponent 重构为调用 ShapeRenderer（shape='note'，已注册）
- NamespaceNodeComponent 重构为调用 ShapeRenderer（shape='rect'，isGroup=true）
- 复用 ShapeGeometry 的 Handle/射线求交

**ClassEdge 双端关系**：
- ClassEdgeComponent 读取 `edgeData.relationType1`（起点）+ `edgeData.relationType2`（终点）
- 5 种 marker × Start/End = 10 个 marker 定义（扩展 graph-canvas.tsx marker 定义）
- markerStart 由 relationType1 映射，markerEnd 由 relationType2 映射
- 双端关系类型完整支持（如 `A *--o B` 起点实心菱形 + 终点圆圈）

**暗色模式 CSS 变量**（styles.css 新增）：
- `--class-box-bg/stroke/text`（class-box 背景/边框/文字）
- `--class-box-header-bg/text`（标题栏）
- `--class-box-divider-stroke`（divider 线）
- `--class-box-annotation-text`（注解文字）
- `--class-box-member-text/method-text`（属性/方法文字）
- `--class-note-bg/stroke/text/fold-fill`（note 节点）
- `--class-namespace-bg/stroke/text/header-bg`（namespace 节点）
- `--class-edge-stroke/selected-stroke`（关系边）
- `--class-edge-label-bg/text`（关系标签）

**节点库补全**：
- node-templates.ts 新增 note/namespace 模板，diagramTypes=['classDiagram']

**onConnect 修复**：
- onConnect 新增 classDiagram 分支
- 构造 class-relation 类型边：`{ type: 'class-relation', data: { edgeStyle: 'class-relation', relationType1: 'none', relationType2: 'none', lineType: 'line' } }`

**优势**：
- class-box 保留复合分区结构，对齐官方 classBox 渲染标准
- note/namespace 接入 ShapeGeometry，复用 Handle/射线求交
- CSS 变量统一暗色模式，对齐 SequenceCanvas 模式
- ClassEdge 支持双端关系类型，对齐官方 mermaid
- 不扩展 ShapeGeometry 接口，不影响 flowchart 已有形状
- 符合"单一职责"——ShapeGeometry 只管几何，class-box 自管分区

**劣势**：
- class-box 不接入 ShapeGeometry，与 shape-geometry-unification 设计目标部分不一致
- class-box Handle 偏移需手动调用 rect 的 getHandleOffsets（或硬编码）
- note/namespace 接入 ShapeGeometry 需重构组件

**适用场景**：追求对齐官方渲染标准 + 平衡形状模型统一 + 不影响 flowchart 已有形状

### 方案C：全部独立组件 + CSS 变量（前沿创新型）

**设计理念**：class-box/note/namespace 全部保持独立组件，不接入 ShapeGeometry，全部用 CSS 变量适配暗色模式。

**class-box/note/namespace 重构**：
- 全部保持独立组件，重构对齐官方渲染标准
- CSS 变量适配暗色模式
- Handle 偏移全部硬编码或手动计算

**ClassEdge 双端关系**：同方案B

**优势**：
- 实现最简单，不重构 note/namespace 接入 ShapeGeometry
- 不影响 flowchart 已有形状

**劣势**：
- 与 shape-geometry-unification 设计目标完全不一致
- note/namespace 无法复用 ShapeGeometry 的 Handle/射线求交
- 违反"做最对的，不做最简单的"——note/namespace 是单一形状，接入 ShapeGeometry 是正解
- 维护成本高（Handle 偏移硬编码）

**适用场景**：不推荐（note/namespace 接入 ShapeGeometry 是正解，全部独立是偷懒）

## L1 决策记录

| 时间戳 | 决策点 | 方案A | 方案B | 方案C | 用户选择 | 选择理由 |
|--------|--------|-------|-------|-------|----------|----------|
| 08:25 | 渲染器整体方案 | 全部接入ShapeGeometry（扩展接口支持分区装饰） | class-box独立+note/namespace接入ShapeGeometry+CSS变量 | 全部独立组件+CSS变量 | 方案B（推荐） | class-box 是复合分区结构不适合单一 ShapeGeometry，note/namespace 是单一形状接入 ShapeGeometry 是正解，CSS 变量对齐 SequenceCanvas 模式，不扩展接口不影响 flowchart 已有形状，符合单一职责原则 |
| 08:25 | ClassEdge marker 策略 | 扩展为10个marker（5种×Start/End） | 用React Flow EdgeMarker类型 | 复用现有5个marker+旋转 | 扩展为10个marker（推荐） | 对齐官方 classDb 双端 marker，markerStart 由 relationType1 映射、markerEnd 由 relationType2 映射，与现有 mermaid-x-marker 命名一致，无旋转计算复杂度 |

## 文件清单（基于方案B + 10 marker）

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/editor/src/styles.css` | 修改 | 新增 class 专属 CSS 变量（:root + .dark）：class-box/note/namespace/edge 4 组语义变量，对齐 SequenceCanvas CSS 变量模式 | packages/editor/src |
| `packages/editor/src/nodes/class/class-box.tsx` | 修改 | 重构 ClassBoxComponent：4 分区（annotation-group/label-group/members-group/methods-group）+ 2 条 divider 线 + classifier 作为 CSS 样式（italic/underline）+ 泛型显示 `<T>` + stereotype 用 `«interface»` + 消费 node.data.style + CSS 变量适配暗色模式 | packages/editor/src/nodes/class |
| `packages/editor/src/nodes/class/note-node.tsx` | 修改 | 重构 NoteNodeComponent：调用 ShapeRenderer（shape='note'）+ CSS 变量适配暗色模式；移除内联 SVG 折角实现 | packages/editor/src/nodes/class |
| `packages/editor/src/nodes/class/namespace-node.tsx` | 修改 | 重构 NamespaceNodeComponent：调用 ShapeRenderer（shape='rect', isGroup=true）+ CSS 变量适配暗色模式；保留 parentId 父子嵌套机制 | packages/editor/src/nodes/class |
| `packages/editor/src/edges/class/class-edge.tsx` | 修改 | 重构 ClassEdgeComponent：双端关系类型支持（读取 relationType1/relationType2 分别映射 markerStart/markerEnd）+ CSS 变量适配暗色模式 + 基数标签 cardinality1/cardinality2 | packages/editor/src/edges/class |
| `packages/editor/src/graph-canvas.tsx` | 修改 | 扩展 marker 为 10 个（5 种 × Start/End）：mermaid-arrow/circle/hollow-triangle/filled-diamond/hollow-diamond 各 Start/End 版本；onConnect 新增 classDiagram 分支（验证后修订 [需-2]：含 note-edge 子分支 + class-relation 子分支）：note-edge 子分支处理 note 节点连线（规范化方向 class=source/note=target），class-relation 子分支构造 class-relation 类型边（默认 relationType1/relationType2='none', lineType='line'） | packages/editor/src |
| `packages/editor/src/components/node-templates.ts` | 修改 | 新增 note/namespace 模板：`{ type: 'class-note', label: '注释', order: 11, diagramTypes: ['classDiagram'] }` + `{ type: 'class-namespace', label: '命名空间', order: 12, diagramTypes: ['classDiagram'] }` | packages/editor/src/components |

**模块边界**：所有改动在 `packages/editor/src` 内，不跨包。class-box/note-node/namespace-node/class-edge 为纯 React 组件，不引用 server/MCP/WebSocket 服务端。MermaidEdgeData 字段重构（模块2）影响 ClassEdgeComponent，需同步更新。

## 调用路径

### 渲染路径（GraphCanvasState → React 组件树）

```
GraphCanvasState（nodes/edges）
  ↓ GraphCanvas 接收 nodes/edges
  ↓ ReactFlow nodeTypes={getNodeTypes('classDiagram')} 渲染节点
    ├─ node.type === 'class-box': ClassBoxComponent 渲染
    │   ├─ 4 分区：annotation-group / label-group / members-group / methods-group
    │   ├─ 2 条 divider 线
    │   ├─ classifier CSS 样式（italic/underline）
    │   ├─ 泛型 <T>（从 node.data.generics 读取，id 用 ~T~）
    │   ├─ stereotype «interface»（从 node.data.stereotype 读取）
    │   ├─ 消费 node.data.style（用户样式透传）
    │   └─ CSS 变量适配暗色模式
    ├─ node.type === 'class-note': NoteNodeComponent 渲染
    │   └─ 调用 ShapeRenderer(shape='note', label=node.data.label)
    └─ node.type === 'class-namespace': NamespaceNodeComponent 渲染
        └─ 调用 ShapeRenderer(shape='rect', isGroup=true, label=node.data.label)
  ↓ ReactFlow edgeTypes={getClassEdgeTypes('classDiagram')} 渲染边
    ├─ edge.type === 'class-relation': ClassEdgeComponent 渲染
    │   ├─ 读取 edge.data.relationType1（起点）+ relationType2（终点）
    │   ├─ markerStart 由 relationType1 映射（5 种 Start marker）
    │   ├─ markerEnd 由 relationType2 映射（5 种 End marker）
    │   ├─ 基数标签 cardinality1（source 端）+ cardinality2（target 端）
    │   ├─ 关系标签 relationLabel（居中）
    │   └─ CSS 变量适配暗色模式
    └─ edge.type === 'note-edge': NoteEdgeComponent 渲染
        └─ 虚线连接 note 节点与 class 节点
```

### onConnect 路径（用户连线 → 创建 class-relation / note-edge 边）

```
用户拖拽连线（source 节点 → target 节点）
  ↓ GraphCanvas onConnect(connection)
  ↓ diagramType === 'classDiagram' 分支：
    ├─ 查询 source/target 节点类型（nodes.find by id）
    ├─ 若 source 或 target 是 note 节点（type='class-note'）→ note-edge 子分支：
    │   ├─ 规范化方向：class 总是 source，note 总是 target（对齐 NoteConverter 设计：note-edge.source=classId, note-edge.target=noteId）
    │   ├─ 若 source 是 note（用户从 note 拖向 class）→ 交换 source/target
    │   ├─ 构造 newEdge: MermaidEdge = {
    │   │   id: `note-edge-${Date.now()}`,
    │   │   source: classId,         ← 规范化后的 class 节点 id
    │   │   target: noteId,          ← 规范化后的 note 节点 id
    │   │   type: 'note-edge',
    │   │   data: { edgeStyle: 'note-edge' }
    │   │ }
    │   └─ applyCanvasChange({ edges: [...edges, newEdge] })
    └─ 否则（source/target 都是 class 节点）→ class-relation 子分支：
        ├─ 构造 newEdge: MermaidEdge = {
        │   id: `class-relation-${Date.now()}`,
        │   source: connection.source,
        │   target: connection.target,
        │   sourceHandle: connection.sourceHandle ?? null,
        │   targetHandle: connection.targetHandle ?? null,
        │   type: 'class-relation',
        │   data: {
        │     edgeStyle: 'class-relation',
        │     relationType1: 'none',     ← 默认无起点 marker
        │     relationType2: 'none',     ← 默认无终点 marker（用户可在 property-panel 编辑）
        │     lineType: 'line',          ← 默认实线
        │   }
        │ }
        └─ applyCanvasChange({ edges: [...edges, newEdge] })
  ↓ 触发 serialize → assemble → 更新代码编辑器
```

## 接口签名

### ClassBoxComponent（class-box.tsx 重构）

```typescript
export interface ClassBoxFlowNode extends MermaidNode {
  readonly type: 'class-box';
  readonly data: MermaidNodeData & {
    label?: string;              // 类名（不含泛型）
    generics?: string;           // 泛型参数（如 'T'），显示为 <T>
    stereotype?: ClassStereotype; // 构造型（interface/abstract/...），显示为 «interface»
    annotations?: string[];      // 额外注解（非 stereotype）
    members?: NodeMember[];      // 类成员（属性 + 方法）
    classNames?: string[];       // CSS 类名（classDef 应用）
    style?: Record<string, string>;  // 用户自定义样式（class style 语句）
  };
}

export function ClassBoxComponent(props: NodeProps<ClassBoxFlowNode>): JSX.Element;
// 渲染结构：
// <div className="class-box" style={mergeStyles(userStyle, cssVarStyle)}>
//   {annotations.length > 0 && <div className="class-box-annotation-group">«annotation»</div>}
//   <div className="class-box-label-group">{label}{generics && `<${generics}>`}</div>
//   <div className="class-box-divider" />
//   {members.filter(!isMethod).length > 0 && <div className="class-box-members-group">...</div>}
//   <div className="class-box-divider" />
//   {members.filter(isMethod).length > 0 && <div className="class-box-methods-group">...</div>}
// </div>
//
// classifier CSS 样式：
// - isAbstract → className += ' class-member-abstract'（font-style: italic）
// - isStatic → className += ' class-member-static'（text-decoration: underline）
//
// 消费 node.data.style：mergeStyles(userStyle, cssVarStyle) 合并用户样式与 CSS 变量
```

### NoteNodeComponent（note-node.tsx 重构为调用 ShapeRenderer）

```typescript
export interface NoteFlowNode extends MermaidNode {
  readonly type: 'class-note';
  readonly data: MermaidNodeData & {
    label?: string;              // note 文本
  };
}

export function NoteNodeComponent(props: NodeProps<NoteFlowNode>): JSX.Element;
// 调用 ShapeRenderer(shape='note', label=data.label)
// CSS 变量适配暗色模式（通过 styles.css 的 .class-note 类）
```

### NamespaceNodeComponent（namespace-node.tsx 重构为调用 ShapeRenderer）

```typescript
export interface NamespaceFlowNode extends MermaidNode {
  readonly type: 'class-namespace';
  readonly data: MermaidNodeData & {
    label?: string;              // namespace 名称
    isSubgraph?: true;           // 标记为 namespace（用于 React Flow parentId 嵌套）
  };
  readonly parentId?: string;    // 父 namespace（嵌套关系）
  readonly extent?: 'parent';
}

export function NamespaceNodeComponent(props: NodeProps<NamespaceFlowNode>): JSX.Element;
// 调用 ShapeRenderer(shape='rect', isGroup=true, label=`namespace ${data.label}`)
// CSS 变量适配暗色模式（通过 styles.css 的 .class-namespace 类）
// 保留 parentId 父子嵌套机制（React Flow Parent Node）
```

### ClassEdgeComponent（class-edge.tsx 重构）

```typescript
export interface ClassRelationEdge extends MermaidEdge {
  readonly type: 'class-relation';
  readonly data: MermaidEdgeData & {
    relationType1?: number | 'none';   // 起点关系类型（0-4 或 'none'）
    relationType2?: number | 'none';   // 终点关系类型
    cardinality1?: string;             // 左基数
    cardinality2?: string;             // 右基数
    lineType?: ClassLineType;          // 'line' | 'dotted'
    relationLabel?: string;            // 关系标签
  };
}

export function ClassEdgeComponent(props: EdgeProps<ClassRelationEdge>): JSX.Element;
// 双端关系类型支持：
// - markerStart: RELATION_TYPE_TO_MARKER_START[data.relationType1]（5 种 Start marker）
// - markerEnd: RELATION_TYPE_TO_MARKER_END[data.relationType2]（5 种 End marker）
// - 基数标签：source 端 data.cardinality1，target 端 data.cardinality2
// - 关系标签：data.relationLabel（居中）
// - 线型：data.lineType === 'dotted' ? strokeDasharray='5,5' : ''
// - CSS 变量适配暗色模式

/** relationType 数值 → markerStart id 映射 */
export const RELATION_TYPE_TO_MARKER_START: Record<number | 'none', string | undefined> = {
  0: 'mermaid-hollow-diamond-start',  // AGGREGATION → 空心菱形
  1: 'mermaid-hollow-triangle-start', // EXTENSION → 空心三角
  2: 'mermaid-filled-diamond-start',  // COMPOSITION → 实心菱形
  3: 'mermaid-arrow-start',           // DEPENDENCY → 箭头
  4: 'mermaid-circle-start',          // LOLLIPOP → 圆圈
  'none': undefined,                  // 无 marker
};

/** relationType 数值 → markerEnd id 映射 */
export const RELATION_TYPE_TO_MARKER_END: Record<number | 'none', string | undefined> = {
  0: 'mermaid-hollow-diamond-end',
  1: 'mermaid-hollow-triangle-end',
  2: 'mermaid-filled-diamond-end',
  3: 'mermaid-arrow-end',
  4: 'mermaid-circle-end',
  'none': undefined,
};
```

### graph-canvas.tsx marker 定义（扩展为 10 个）

```typescript
// 现有 5 个 End marker 保留，新增 5 个 Start marker
// markerStart 的 orient 自动反向（React Flow 处理）

const markerDefinitions = [
  // End markers（现有，保留）
  { id: 'mermaid-arrow-end', path: ARROW_PATH, orient: 'auto' },
  { id: 'mermaid-circle-end', path: CIRCLE_PATH, orient: 'auto' },
  { id: 'mermaid-hollow-triangle-end', path: HOLLOW_TRIANGLE_PATH, orient: 'auto', fill: 'transparent' },
  { id: 'mermaid-filled-diamond-end', path: DIAMOND_PATH, orient: 'auto' },
  { id: 'mermaid-hollow-diamond-end', path: DIAMOND_PATH, orient: 'auto', fill: 'transparent' },
  // Start markers（新增，orient: 'auto-start-reverse' 自动反向）
  { id: 'mermaid-arrow-start', path: ARROW_PATH, orient: 'auto-start-reverse' },
  { id: 'mermaid-circle-start', path: CIRCLE_PATH, orient: 'auto-start-reverse' },
  { id: 'mermaid-hollow-triangle-start', path: HOLLOW_TRIANGLE_PATH, orient: 'auto-start-reverse', fill: 'transparent' },
  { id: 'mermaid-filled-diamond-start', path: DIAMOND_PATH, orient: 'auto-start-reverse' },
  { id: 'mermaid-hollow-diamond-start', path: DIAMOND_PATH, orient: 'auto-start-reverse', fill: 'transparent' },
];
```

### onConnect classDiagram 分支（graph-canvas.tsx 修改，验证后修订 [需-2] 新增 note-edge 子分支）

```typescript
// graph-canvas.tsx onConnect 函数新增 classDiagram 分支
// 验证后修订 [需-2]：增加 note-edge 子分支处理 note 节点连线
if (diagramType === 'classDiagram') {
  const sourceNode = nodes.find((n) => n.id === connection.source);
  const targetNode = nodes.find((n) => n.id === connection.target);

  // note-edge 子分支：source 或 target 是 note 节点
  if (sourceNode?.type === 'class-note' || targetNode?.type === 'class-note') {
    // 规范化方向：class 总是 source，note 总是 target（对齐 NoteConverter 设计）
    const isNoteSource = sourceNode?.type === 'class-note';
    const classId = isNoteSource ? connection.target : connection.source;
    const noteId = isNoteSource ? connection.source : connection.target;

    const noteEdge: MermaidEdge = {
      id: `note-edge-${Date.now()}`,
      source: classId,
      target: noteId,
      type: 'note-edge',
      data: { edgeStyle: 'note-edge' },
    };
    applyCanvasChange({ edges: [...edges, noteEdge] });
    return;
  }

  // class-relation 子分支：source/target 都是 class 节点（默认）
  const newEdge: MermaidEdge = {
    id: `class-relation-${Date.now()}`,
    source: connection.source,
    target: connection.target,
    sourceHandle: connection.sourceHandle ?? null,
    targetHandle: connection.targetHandle ?? null,
    type: 'class-relation',
    data: {
      edgeStyle: 'class-relation',
      relationType1: 'none',     // 默认无起点 marker
      relationType2: 'none',     // 默认无终点 marker（用户可在 property-panel 编辑）
      lineType: 'line',          // 默认实线
    },
  };
  applyCanvasChange({ edges: [...edges, newEdge] });
  return;
}
```

### CSS 变量（styles.css 新增）

```css
:root {
  /* class-box */
  --class-box-bg: #ffffff;
  --class-box-stroke: #333333;
  --class-box-text: #333333;
  --class-box-header-bg: #f5f5f5;
  --class-box-header-text: #1890ff;
  --class-box-divider-stroke: #e0e0e0;
  --class-box-annotation-text: #666666;
  --class-box-member-text: #333333;
  --class-box-method-text: #333333;

  /* class-note */
  --class-note-bg: #fffce8;
  --class-note-stroke: #999999;
  --class-note-text: #333333;
  --class-note-fold-fill: #f0f0f0;

  /* class-namespace */
  --class-namespace-bg: rgba(135, 131, 120, 0.05);
  --class-namespace-stroke: #676767;
  --class-namespace-text: #333333;
  --class-namespace-header-bg: rgba(135, 131, 120, 0.15);

  /* class-edge */
  --class-edge-stroke: #333333;
  --class-edge-selected-stroke: #1890ff;
  --class-edge-label-bg: #ffffff;
  --class-edge-label-text: #333333;
}

.dark {
  /* class-box */
  --class-box-bg: #1f1f1f;
  --class-box-stroke: #cccccc;
  --class-box-text: #e0e0e0;
  --class-box-header-bg: #2a2a2a;
  --class-box-header-text: #69c0ff;
  --class-box-divider-stroke: #444444;
  --class-box-annotation-text: #999999;
  --class-box-member-text: #e0e0e0;
  --class-box-method-text: #e0e0e0;

  /* class-note */
  --class-note-bg: #3d3a2a;
  --class-note-stroke: #888888;
  --class-note-text: #e0e0e0;
  --class-note-fold-fill: #2a2820;

  /* class-namespace */
  --class-namespace-bg: rgba(135, 131, 120, 0.1);
  --class-namespace-stroke: #aaaaaa;
  --class-namespace-text: #e0e0e0;
  --class-namespace-header-bg: rgba(135, 131, 120, 0.2);

  /* class-edge */
  --class-edge-stroke: #cccccc;
  --class-edge-selected-stroke: #69c0ff;
  --class-edge-label-bg: #1f1f1f;
  --class-edge-label-text: #e0e0e0;
}

/* classifier CSS 样式（对齐官方 classBox） */
.class-member-abstract {
  font-style: italic;
}
.class-member-static {
  text-decoration: underline;
}
```

### node-templates.ts 新增模板

```typescript
// node-templates.ts NODE_TEMPLATES 数组新增
{ type: 'class-note', label: '注释', order: 11, diagramTypes: ['classDiagram'], iconMode: 'shape-preview' },
{ type: 'class-namespace', label: '命名空间', order: 12, diagramTypes: ['classDiagram'], iconMode: 'shape-preview' },
```

## 用户交互设计

本模块为渲染层，直接面向用户交互：

### 节点交互
- **class-box 节点**：用户双击节点 → 触发 property-panel 编辑（模块5）；拖拽节点 → 更新位置；选中节点 → 高亮边框（CSS 变量 selected-stroke）
- **note 节点**：用户拖拽节点 → 更新位置；双击 → 编辑文本
- **namespace 节点**：用户拖拽 → 整体移动（含子节点）；双击 → 编辑 namespace 名称

### 边交互
- **class-relation 边**：用户点击边 → 选中 → property-panel 编辑关系类型/基数/标签；双击 → 编辑关系标签（内联编辑）
- **note-edge 边**：不可编辑（虚线连接，由 note 节点的 classId 自动生成）

### 节点库交互
- **拖拽创建**：用户从节点库拖拽 class-box/note/namespace 模板到画布 → 创建对应类型节点
- **diagramType 过滤**：classDiagram 模式下仅显示 class-box/note/namespace 模板

### 连线交互
- **拖拽连线（class→class）**：用户从 class 节点 Handle 拖拽到另一 class 节点 → onConnect 创建 class-relation 边（默认 relationType1/relationType2='none'，用户可在 property-panel 编辑）
- **拖拽连线（class↔note）**：用户从 class 节点拖拽到 note 节点（或反向）→ onConnect 创建 note-edge 边（规范化方向：class=source, note=target，对齐 NoteConverter 设计，验证后修订 [需-2]）

## 数据流转设计

### 渲染数据流（GraphCanvasState → 组件）

```
1. GraphCanvasState（nodes/edges）
   ↓ ReactFlow 接收
2. nodeTypes={getNodeTypes('classDiagram')} 渲染节点：
   ├─ class-box: ClassBoxComponent 读取 node.data（label/generics/stereotype/annotations/members/style）
   │   ↓ 渲染 4 分区 + 2 divider 线 + classifier CSS 样式
   │   ↓ 消费 node.data.style 合并用户样式
   │   ↓ CSS 变量适配暗色模式（:root ↔ .dark）
   ├─ class-note: NoteNodeComponent 调用 ShapeRenderer(shape='note')
   └─ class-namespace: NamespaceNodeComponent 调用 ShapeRenderer(shape='rect', isGroup=true)
3. edgeTypes={getClassEdgeTypes('classDiagram')} 渲染边：
   ├─ class-relation: ClassEdgeComponent 读取 edge.data（relationType1/relationType2/cardinality1/cardinality2/lineType/relationLabel）
   │   ↓ markerStart = RELATION_TYPE_TO_MARKER_START[relationType1]
   │   ↓ markerEnd = RELATION_TYPE_TO_MARKER_END[relationType2]
   │   ↓ 基数标签 cardinality1（source 端）+ cardinality2（target 端）
   │   ↓ 关系标签 relationLabel（居中）
   │   ↓ CSS 变量适配暗色模式
   └─ note-edge: NoteEdgeComponent 虚线渲染
4. 用户视觉感知
   ↓ 用户交互（拖拽/选中/双击）
5. 触发 applyCanvasChange → serialize → assemble → 更新代码编辑器
```

### 关键不变量

1. **4 分区结构对齐官方**：annotation-group / label-group / members-group / methods-group + 2 条 divider 线
2. **classifier CSS 样式**：italic（abstract）/ underline（static），非文本后缀
3. **泛型显示 `<T>`**：id 用 `~T~`，渲染时转为 `<T>`（HTML 转义 `&lt;T&gt;`）
4. **stereotype `«interface»`**：单书名号，非 `<<>>`
5. **消费 node.data.style**：用户样式透传（mergeStyles 合并用户样式与 CSS 变量）
6. **CSS 变量适配暗色模式**：:root + .dark 对应覆盖，对齐 SequenceCanvas 模式
7. **双端关系类型完整支持**：markerStart（relationType1）+ markerEnd（relationType2）独立映射，支持 `A *--o B` 双端组合
8. **10 个 marker 定义**：5 种 × Start/End，Start 版本用 orient: 'auto-start-reverse' 自动反向
9. **onConnect 双分支创建边**（验证后修订 [需-2]）：
   - **class-relation 分支**：source/target 都是 class 节点 → 创建 class-relation 边（默认 relationType1/relationType2='none'，用户可在 property-panel 编辑）
   - **note-edge 分支**：source 或 target 是 note 节点 → 创建 note-edge 边（规范化方向：class=source, note=target，对齐 NoteConverter 设计）
10. **节点库补全**：note/namespace 模板，diagramType 过滤

## L2 子功能划分

| L2 子功能 | 职责 | 文件 | 优先级 |
|----------|------|------|--------|
| L2-1 | styles.css 新增 class 专属 CSS 变量（:root + .dark） | styles.css（修改） | P0 |
| L2-2 | ClassBoxComponent 重构（4 分区 + divider + classifier CSS + 泛型<T> + stereotype«» + 消费 node.data.style） | nodes/class/class-box.tsx（修改） | P0 |
| L2-3 | NoteNodeComponent 重构为调用 ShapeRenderer（shape='note'） | nodes/class/note-node.tsx（修改） | P0 |
| L2-4 | NamespaceNodeComponent 重构为调用 ShapeRenderer（shape='rect', isGroup=true） | nodes/class/namespace-node.tsx（修改） | P0 |
| L2-5 | ClassEdgeComponent 重构（双端关系类型 + 10 marker 映射 + 基数标签 + CSS 变量） | edges/class/class-edge.tsx（修改） | P0 |
| L2-6 | graph-canvas.tsx 扩展 marker 为 10 个（5 种 × Start/End） | graph-canvas.tsx（修改） | P0 |
| L2-7 | graph-canvas.tsx onConnect 新增 classDiagram 分支（含 note-edge 子分支 + class-relation 子分支，验证后修订 [需-2]） | graph-canvas.tsx（修改） | P0 |
| L2-8 | node-templates.ts 新增 note/namespace 模板 | components/node-templates.ts（修改） | P0 |
| L2-9 | 双端代码同步（MermaidEdgeData 字段变更同步到 web-editor/vscode-extension） | web-editor/src/ + vscode-extension/webview/src/（修改） | P1（与模块2 L2-11 协同） |

## 验证清单

实现完成后需验证：
- [ ] `pnpm --filter @mermaid2aichat/editor typecheck` 通过
- [ ] `pnpm --filter @mermaid2aichat/editor build` 通过
- [ ] ClassBoxComponent 4 分区结构对齐官方（annotation/label/members/methods + 2 divider）
- [ ] ClassBoxComponent classifier 作为 CSS 样式（italic/underline），非文本后缀
- [ ] ClassBoxComponent 泛型显示 `<T>`（id 用 `~T~`）
- [ ] ClassBoxComponent stereotype 用 `«interface»` 单书名号
- [ ] ClassBoxComponent 消费 node.data.style（用户样式透传）
- [ ] NoteNodeComponent 调用 ShapeRenderer（shape='note'）
- [ ] NamespaceNodeComponent 调用 ShapeRenderer（shape='rect', isGroup=true）
- [ ] ClassEdgeComponent 支持双端关系类型（markerStart + markerEnd 同时存在）
- [ ] ClassEdgeComponent 读取 relationType1/relationType2（非旧字段 relationType/startRelationType/endRelationType）
- [ ] graph-canvas.tsx 含 10 个 marker 定义（5 种 × Start/End）
- [ ] onConnect classDiagram 分支创建 class-relation 类型边（默认 relationType1/relationType2='none'）
- [ ] onConnect classDiagram 分支处理 note-edge 子分支（source 或 target 是 class-note 节点时创建 note-edge 边，规范化方向 class=source/note=target，验证后修订 [需-2]）
- [ ] node-templates.ts 含 class-note/class-namespace 模板
- [ ] CSS 变量在 :root 和 .dark 段成对存在
- [ ] 暗色模式切换正确（CSS 变量自动跟随）
- [ ] 双端代码同步（按 client-sync-standards.md 强制同步检查清单执行）

## 评审记录

- **评审时间**: 2026-07-03 08:25
- **评审结论**: 用户已通过 AskUserQuestion 确认方案B（class-box 独立 + note/namespace 接入 ShapeGeometry + CSS 变量）+ ClassEdge marker 策略"扩展为 10 个 marker"（5 种 × Start/End）
- **推荐方案**: 方案B（class-box 独立 + note/namespace 接入 ShapeGeometry + CSS 变量 + 10 marker）
- **修订历史**:
  - 2026-07-03 09:55 验证后修订（2 项）：
    - [需-2] onConnect 新增 note-edge 子分支：source 或 target 是 note 节点时创建 note-edge 边（规范化方向 class=source/note=target，对齐 NoteConverter 设计），与 class-relation 子分支共存
    - 决策记录更新：marker 策略由"用户跳过 AskUserQuestion"修订为"用户通过 AskUserQuestion 确认方案B + 扩展为 10 个 marker"（[需-1][完-1] 流程违规修复）
