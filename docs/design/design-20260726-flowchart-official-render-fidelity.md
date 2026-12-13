# Flowchart 官方渲染保真修正 设计文档

## 状态
[未执行]

## 背景

按 `https://mermaid.js.org/syntax/flowchart.html` 官方文档审计渲染层，节点/边/子图渲染与官方 v11 存在系统性差距。用户确认本轮修复范围（多选）：

1. **核心可用性**（P0/P1）：梯形方向、markdown 标签、icon/image 渲染、CJK 测宽
2. **边保真**：13 种曲线、marker 颜色继承、动画速度
3. **零散修补**：节点 stroke-dasharray、实体码解码
4. **官方新特性**：可折叠子图 `@{ view: collapsed }`、handDrawn look

**明确保留**（用户已确认）：
- 子图标题栏形态（不改为官方纯边框形态）
- 交互 Handle 元素（连接点手柄）

姊妹篇：语法保真修正见 [design-20260726-flowchart-official-syntax-fidelity.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/design-20260726-flowchart-official-syntax-fidelity.md)（serializer 解析/序列化层）。本文档覆盖渲染层 + 两项新特性的全链路（新特性需 serializer 配合）。

---

## 修复项与实现效果

### R1 梯形/倒梯形方向反转（P0）

**现象**：`shape-geometry.ts` 的 `makeTrapezoid` 生成上宽下窄 path，`makeTrapezoidReverse` 生成上窄下宽 path，与官方相反。语法提示：`A[/x\]` 两侧斜线外扩 → 下宽；`A[\x/]` → 上宽。

| 输入 | 修复前渲染 | 修复后期望渲染 |
|------|-----------|---------------|
| `A[/Trapezoid\]` | 上宽下窄 | 上窄下宽 |
| `A[\Trapezoid reverse/]` | 上窄下宽 | 上宽下窄 |

**修复**：互换两工厂函数的 `generatePath` 与 `getPolygonPoints` 实现（`computeSize`/`getHandleOffsets` 两者本就一致，不动）。

### R2 标签：markdown 行内格式 + 实体码 + 自动换行（P1）

**现象**：`labelType: 'markdown'` 的标签按纯文本渲染（`**bold**` 原样显示）；实体码 `#9829;` 不解码；markdown 标签无自动换行。

| 输入 | 修复前 | 修复后 |
|------|--------|--------|
| `` A["`**bold** and _italic_`"] `` | 原样文本含 `**` | **bold** 加粗、_italic_ 斜体 |
| `A["I #9829; Mermaid"]` | 原样 `#9829;` | I ♥ Mermaid |
| 长 markdown 标签 | 单行溢出 | 按节点宽度自动换行（CSS 正常换行） |

**修复**：
- 新增 `entity-decode.ts`（纯 ts，无 React 依赖）：`decodeEntityCodes`（十进制 `#\d+;` + 命名实体 `#quot;`/`#amp;`/`#lt;`/`#gt;`/`#nbsp;`，对齐官方 common 支持集）+ `stripMarkdownMarkers`（剥离 `**`/`__`/`*`/`_` 标记）
- 新增 `markdown-label.tsx`（React 组件）：`parseInlineMarkdown`（`**`/`__` → `<strong>`，`*`/`_` → `<em>`）→ React 节点，内部复用 entity-decode.ts
- `shape-component.tsx` 与 `flowchart-edge.tsx` 边标签共用该组件；markdown 标签容器 `whiteSpace: 'normal'` 启用换行
- `estimateTextBBox`（shape-geometry.ts，纯 ts）import entity-decode.ts 先解码实体码、剥离 markdown 标记再测宽（♥ 按 1 字符计）——纯逻辑模块不依赖 React 组件模块，依赖方向：markdown-label.tsx ⇢ entity-decode.ts ⇠ shape-geometry.ts

### R3 icon/image 节点渲染（P1）

**现象**：`MermaidNodeData` 已有 `icon/form/pos/img/assetWidth/assetHeight/constraint` 字段，但渲染层仅简单内联 `<i>`/`<img>`，form/pos/w/h/constraint 全部无效；且 `<i className="fas fa-user">` 依赖消费方加载 FontAwesome CSS，web 环境大概率不渲染。

| 输入（shapeData） | 期望渲染 |
|------------------|---------|
| `@{ icon: "fa:user" }` | 图标内联 SVG（不依赖外部 CSS），无边框，无标签 |
| `@{ icon: "fa:user", form: "square", label: "User", pos: "t" }` | 方形边框图标，标签在图标**上方** |
| `@{ img: "https://...", h: 60, constraint: "on" }` | 60px 高图片，标签宽度约束为图宽（换行） |

**修复**：
- 新增 `fa-icon.tsx`：经 `@fortawesome/fontawesome-svg-core` 的 `icon()` 解析为内联 SVG（`fa:user` → solid 包查表，支持 `fas`/`far`/`fab` 前缀与 `fa:xxx`/`fa xxx` 两种写法）
- `shape-component.tsx` 新增资源布局分支（icon/img 存在时）：资源框 + 标签纵向排布
  - `pos: 't'` → 标签在上；省略/`'b'` → 标签在下
  - `form: 'circle'/'square'/'rounded'` → 资源框圆形/方形/圆角边框；省略 → 无边框
  - `assetWidth/assetHeight` → 资源框尺寸 px；默认 48px
  - `constraint: 'on'` → 标签 max-width = 资源宽（换行）；省略 → 节点宽 = max(标签宽, 资源宽)
- `flowchart-node.tsx` 透传 `form/pos/assetWidth/assetHeight/constraint` 到 ShapeRenderer
- `estimateTextBBox` 对 icon/img 节点按资源尺寸与标签取较大者

### R4 CJK 文本测量（P1）

**现象**：`estimateTextBBox` 固定 `CHAR_WIDTH = 8`px/字符，中文标签（14px 全宽）宽度低估约 43%，文本溢出节点边框。

**修复**：字符分类测宽——CJK 区间（`\u4e00-\u9fff`、`\u3400-\u4dbf`、全角标点 `\u3000-\u303f`、`\uff00-\uffef`）按 14px，其余按 8px；多行取最大行宽。纯函数、确定性（不用 canvas measureText，保证 happy-dom 测试环境可测）。

| 输入 | 修复前估算宽 | 修复后估算宽 |
|------|-------------|-------------|
| `开始节点`（4 字） | 60（MIN 兜底） | 56→60（4×14=56，MIN 60） |
| `处理订单流程数据`（7 字） | 60 | 98 |

### R5 边曲线 13 种（边保真）

**现象**：`getCurvePath` 把 13 种曲线塌缩为 3 种（smoothstep/straight/bezier）。

**修复**：
- 新增 `edge-curve.ts`：`curveType → d3-shape curve 工厂`映射（basis/cardinal/catmullRom/linear/monotoneX/monotoneY/natural/step/stepAfter/stepBefore/bumpX/bumpY），`d3-shape` 的 `line().curve(factory)` 由点集生成 SVG path
- `flowchart-edge.tsx` 改走 `curvePath(points, curveType)`；`'rounded'` 保留项目特有 `getSmoothStepPath`（文档化偏离：官方无 rounded 曲线）
- **如实效果声明**：当前布局不产出边中间点，曲线输入为源/目标两个边界连接点。两点输入下 step 系/linear/rounded 视觉有区分，basis/cardinal/monotone 系退化为直线（与官方同点数行为一致）。`curvePath` 签名接受 `Point[]`，布局未来接入中间点后各曲线差异自然显现（预留扩展点，不扩张本轮范围）
- 依赖：editor 新增 `d3-shape` + `@types/d3-shape`

### R6 marker 颜色继承边色（边保真）

**现象**：`FlowchartEdgeMarkers` 用固定色 `#333` 定义共享 marker；`linkStyle 0 stroke:red` 的边线条变红但箭头仍灰。

**修复**：边色 ≠ 默认色时，`FlowchartEdgeComponent` 内联渲染 per-edge `<defs>` marker（id 拼接 edge id 保证唯一），fill/stroke 取边色（选中色同理）；默认色继续走共享 defs（零成本路径不变）。

| 输入 | 修复前 | 修复后 |
|------|--------|--------|
| `A --> B` + `linkStyle 0 stroke:#f00` | 红线灰箭头 | 红线红箭头 |

### R7 边动画速度（边保真）

**现象**：`animate` 只判断真值，固定 0.5s 周期；`animate: 'fast'/'slow'`（AST 已支持 `MermaidEdgeData.animate: boolean | 'fast' | 'slow'`）未生效。

**修复**：CSS animation 周期按值映射——`'fast'` → 0.3s；`true` → 0.5s（现状）；`'slow'` → 2s。映射关系锁定 `fast < 默认 < slow`（实现时核对官方 css 常量微调具体值）。

### R8 节点 stroke-dasharray（零散修补）

**现象**：`NodeStyle` 索引签名已透传 `stroke-dasharray` 到 data，但 `ShapeRenderer` 未应用到 SVG path。

**修复**：`style['stroke-dasharray']`（字符串，如 `"5 5"`/`"5,5"`）→ 形状 path 与装饰元素的 `strokeDasharray` 属性。

| 输入 | 修复后 |
|------|--------|
| `style A stroke:#333,stroke-dasharray:5 5` | 节点虚线边框 |

### R9 可折叠子图（官方新特性，serializer + editor 全链路）

**语法**（官方 develop 新特性，PR #7785，2026-07 合并；官方实现同为 addVertex 检测已声明子图并路由 metadata，无语法变更）：

```mermaid
flowchart TB
  subgraph one
    a1 --> a2
  end
  one@{ view: collapsed }
```

**parse**：jison 把 `one@{ view: collapsed }` 归约为 addVertex(id, metadata)（既有 shapeData 通道）。flowchart parse 主路径为 `parse-dispatcher.ts → recognize()`（flowchart-recognizer.ts）：
- `flowchart-recognizer.ts`：内部 `NodeMetaData` 新增 `view` 字段；addVertex 新增路由——metadata 解析出 `view` 键 **且 id 命中当前 scope 已闭合的子图** → 在当前 scope 顶层产出 `SubgraphViewBlock`（新 block 类型，rawText `one@{ view: collapsed }`，位于 `subgraph-close` 之后的兄弟位置，自然保持行序），**不建顶点、不回溯改写已打包 block**（RecognizedBlock 全 readonly，独立 block 规避重建问题）
- `flow-db.ts`（公共导出 API，非主路径必需）：`NodeMetaData` 新增 `view`；addVertex 同规则路由写入 `FlowSubGraph.view`（对齐官方 FlowDB 行为，保持 API 兼容路径一致）
- id 非子图 → 按普通顶点处理并忽略 view 键（容错，对齐官方）。时序约束：view 行须在子图定义之后；顺序颠倒的垃圾输入退化为普通顶点（容错路径，不做额外防御）

**模型**：`FlowSubGraph.view?: 'collapsed'`（flowchart-ast.ts，随 flow-db 兼容路径）；recognizer/types.ts 新增 `SubgraphViewBlock { type: 'subgraph-view'; subgraphId: string; view: 'collapsed' }`；`MermaidNodeData.collapsed?: boolean`；`subgraph-converter.ts`：SubgraphViewBlock → 按 subgraphId 找节点置 `collapsed: true`；反向 `collapsed → SubgraphViewBlock`。

**serialize**：主路径为 `serialize-dispatcher.ts → assemble()`（老 `serializeFlowchart` 已移除，`subgraph-serializer.ts` 仅存于导出层、无 src 内调用方，**不在本设计文件清单**）。`converter/registry.ts`：serialize 扫描产出 `subgraph-close` block 时检查该子图节点 `data.collapsed === true` → 紧随其后追加 `SubgraphViewBlock`（rawText `{id}@\{ view: collapsed \}`），Assembler 按普通 block 输出、不参与子图 LIFO 配对。

**editor**：
- `SubgraphNodeComponent` 消费 `data.collapsed`：折叠形态 = 标题栏 + 折叠指示符（▸ + 子节点数），固定紧凑高度 48px，内容区不渲染。**偏离声明**：官方 collapsedGroup 形态为 "title + 虚线分隔 + 省略号指示"，本设计保留项目标题栏形态（用户已确认），不按官方形态验收
- `graph-canvas.tsx` 节点映射：折叠子图的后代节点带 `hidden: true`（React Flow 自动隐藏其关联边；**序列化数据源不受影响**——hidden 仅渲染层标记）
- 点击折叠指示符 toggle `data.collapsed`（走既有节点数据更新通道，序列化自动回写/移除 view 行）

**已知限制 v1**（声明，不扩张范围）：折叠时跨边界边随子节点隐藏；官方将跨界边重连到子图边界，列为后续扩展点。

### R10 handDrawn look（官方新特性，serializer + editor 全链路）

**语法**（官方 frontmatter config）：

```mermaid
---
config:
  look: handDrawn
---
flowchart TB
  A --> B
```

**parse**：`preprocessor.ts` 新增 `extractFrontmatterLook`（与既有 `extractFrontmatterTitle` 同构，YAML 解析取 `config.look`）；`parse-dispatcher.ts` 附到 `GraphMetadata.look`。`GraphMetadata.look?: 'classic' | 'handDrawn' | 'neo'`。

**serialize**：主路径为 `serialize-dispatcher.ts → assemble()`（`preprocessor.serializeFrontmatterTitle` 无 src 内调用方，**不在本设计文件清单**）。`assembler/index.ts` 既有 frontmatter title 生成点（:151-154）扩展——`title` 与 `config.look` 共存输出；无 look 时维持现状（仅 title 或无 frontmatter）。`look: 'classic'` 序列化时省略（默认 look 不写，保持代码干净）。

**editor**：
- 新增 `look-context.ts`（叶子模块，与 `DirectionContext` 定义在 `flowchart-node.tsx` 同模式；避免 graph-canvas ↔ 节点/边组件循环依赖）；`graph-canvas.tsx` 接入 `LookContext.Provider`（与 `DirectionContext.Provider` 同层），值来自 canvas metadata
- 新增 `hand-drawn.ts`：`rough.generator()`（无 DOM、纯计算、可测）把 path d 字符串转为 rough 路径组；seed 取 path d 的确定性 hash（同一形状反复渲染抖动一致，避免闪烁）
- `ShapeRenderer`：`look === 'handDrawn'` 时形状 path + 装饰元素走 rough 渲染；节点有 fill → rough hachure 填充，无 fill → 仅描边
- `FlowchartEdgeComponent`：边 path 同样走 rough（复用同一函数）
- **如实效果声明**：`look: 'neo'` 可解析、可保真往返，渲染按 classic 处理（neo 渲染不在本轮范围）；子图标题栏边框（HTML div）保持 classic 形态；标签文字不手写化（官方亦然）
- 依赖：editor 新增 `roughjs`

---

## 实现效果总表

| # | 输入 | 期望效果 | 验证方式 |
|---|------|---------|---------|
| R1 | `A[/x\]` / `A[\x/]` | 上窄下宽 / 上宽下窄 | 单测 path d + 人工走查 |
| R2 | `` A["`**b** _i_`"] `` / `A["#9829;"]` | 粗体/斜体/♥ | 单测 React 树 + 文本解码 |
| R3 | `@{ icon:"fa:user", form:"circle", pos:"t" }` | 圆形框图标、标签在上、内联 SVG | 单测渲染树 |
| R4 | `处理订单流程数据` | 节点宽 ≥ 文本宽，不溢出 | 单测 estimateTextBBox |
| R5 | `e1@{ curve: "stepBefore" }` | 边 path 为阶梯形 | 单测 path d 前缀特征 |
| R6 | `linkStyle 0 stroke:#f00` | 箭头红色 | 单测 defs marker fill |
| R7 | `e1@{ animate: "slow" }` | animation 周期 2s | 单测 style.animation |
| R8 | `style A stroke-dasharray:5 5` | 虚线边框 | 单测 path strokeDasharray |
| R9 | `one@{ view: collapsed }` | round-trip 保真；折叠渲染 + toggle 回写 | serializer 单测 + editor 单测 |
| R10 | frontmatter `look: handDrawn` | round-trip 保真；节点/边手绘渲染 | serializer 单测 + rough 生成确定性单测 |

**验收标准**：
1. editor/serializer 既有测试全绿，新增单测覆盖上表全部行
2. R9/R10 round-trip：`parse → serialize → re-parse` 语义一致（view/look 不丢）
3. 双端 typecheck 通过（editor + web-editor + vscode-extension）
4. 人工视觉走查：R1 梯形方向、R3 图标形态、R10 手绘效果

## 文件清单

### serializer 包（R9/R10 新特性链路）

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/src/ast/flowchart-ast.ts` | 修改 | `FlowSubGraph.view?: 'collapsed'`（flow-db 兼容路径） | serializer |
| `packages/serializer/src/types.ts` | 修改 | `MermaidNodeData.collapsed?: boolean`；`GraphMetadata.look?: 'classic'\|'handDrawn'\|'neo'` | serializer |
| `packages/serializer/src/detector/preprocessor.ts` | 修改 | 新增 `extractFrontmatterLook`（仅 parse 侧；serialize 在 assembler） | serializer |
| `packages/serializer/src/parse-dispatcher.ts` | 修改 | metadata.look 挂载 | serializer |
| `packages/serializer/src/assembler/index.ts` | 修改 | frontmatter 生成扩展：title 与 config.look 共存；`look: 'classic'` 省略 | serializer |
| `packages/serializer/src/parser/flowchart/flow-db.ts` | 修改 | `NodeMetaData.view`；addVertex view→子图路由（公共导出 API 兼容路径，非主路径必需） | serializer |
| `packages/serializer/src/recognizer/types.ts` | 修改 | 新增 `SubgraphViewBlock` 类型（`type: 'subgraph-view'`、`subgraphId`、`view`） | serializer |
| `packages/serializer/src/recognizer/flowchart-recognizer.ts` | 修改 | addVertex view 路由：命中当前 scope 已闭合子图 → 产出 SubgraphViewBlock（parse 主路径） | serializer |
| `packages/serializer/src/converter/flowchart/subgraph-converter.ts` | 修改 | SubgraphViewBlock ↔ collapsed 双向映射 | serializer |
| `packages/serializer/src/converter/registry.ts` | 修改 | serialize 产出 subgraph-close block 时按 `data.collapsed` 紧随其后追加 SubgraphViewBlock | serializer |

### editor 包（渲染层）

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/editor/package.json` | 修改 | 新增 d3-shape、@types/d3-shape、roughjs | editor |
| `packages/editor/src/nodes/flowchart/shapes/shape-geometry.ts` | 修改 | R1 梯形互换；R4 CJK 测宽；R3 资源节点 bbox；R2 estimateTextBBox 复用 entity-decode | editor |
| `packages/editor/src/nodes/flowchart/shapes/entity-decode.ts` | 新增 | R2 实体码解码 + markdown 标记剥离（纯 ts 叶子模块，React 组件与纯逻辑共用） | editor |
| `packages/editor/src/nodes/flowchart/shapes/markdown-label.tsx` | 新增 | R2 行内 markdown 渲染（节点/边标签共用，复用 entity-decode） | editor |
| `packages/editor/src/nodes/flowchart/shapes/fa-icon.tsx` | 新增 | R3 FontAwesome 内联 SVG 渲染 | editor |
| `packages/editor/src/nodes/flowchart/shapes/hand-drawn.ts` | 新增 | R10 roughjs path 生成（seeded，无 DOM） | editor |
| `packages/editor/src/nodes/flowchart/look-context.ts` | 新增 | R10 LookContext 定义（叶子模块，避免 graph-canvas ↔ 节点/边组件循环依赖） | editor |
| `packages/editor/src/nodes/flowchart/shapes/shape-component.tsx` | 修改 | R2/R3/R8/R10 渲染分支 | editor |
| `packages/editor/src/nodes/flowchart/flowchart-node.tsx` | 修改 | R3 透传 form/pos/assetWidth/assetHeight/constraint | editor |
| `packages/editor/src/edges/flowchart/edge-curve.ts` | 新增 | R5 curveType → d3-shape 工厂映射 + curvePath(points) | editor |
| `packages/editor/src/edges/flowchart/flowchart-edge.tsx` | 修改 | R5 曲线路径；R6 per-edge 着色 marker；R7 动画速度；R2 边标签 markdown | editor |
| `packages/editor/src/nodes/flowchart/subgraph-node.tsx` | 修改 | R9 折叠形态渲染 + toggle | editor |
| `packages/editor/src/graph-canvas.tsx` | 修改 | R9 折叠后代 hidden 映射；R10 接入 LookContext.Provider | editor |

无模块边界违反（serializer 不引 React/DOM；editor 不引 MCP/服务端；roughjs/d3-shape 为纯计算库，hand-drawn.ts/edge-curve.ts 与 React 解耦可单测）。

## 调用路径

```
parse（R9/R10）:
  frontmatter → preprocessor.extractFrontmatterLook → parse-dispatcher → GraphMetadata.look
  one@{ view: collapsed } → jison addVertex → recognizer view 路由（主路径）/ flow-db view 路由（兼容路径）
    → SubgraphViewBlock / FlowSubGraph.view → subgraph-converter → MermaidNodeData.collapsed

serialize（R9/R10）:
  MermaidNodeData.collapsed → registry.serialize 产出 subgraph-close block 时检查
    → 紧随其后追加 SubgraphViewBlock（rawText `one@{ view: collapsed }`）→ Assembler 按普通 block 输出
  GraphMetadata.look → assembler/index.ts frontmatter 生成扩展（title 与 config.look 共存；classic 省略）

render:
  GraphMetadata.look → look-context.ts → graph-canvas LookContext.Provider
    → ShapeRenderer/FlowchartEdgeComponent 消费 → hand-drawn.ts rough 路径
  data.collapsed → SubgraphNodeComponent 折叠形态；graph-canvas 后代节点 hidden
  data.icon/img/form/pos/... → flowchart-node 透传 → ShapeRenderer 资源布局分支
  edgeData.interpolate → edge-curve.ts d3 工厂 → SVG path
  edge 边色 ≠ 默认 → per-edge defs marker（边色填充）
```

## 接口签名（效果契约）

```typescript
// markdown-label.tsx
function decodeEntityCodes(text: string): string;
// 效果：#\d+; 十进制与 #quot;/#amp;/#lt;/#gt;/#nbsp; 命名实体解码为字符，非法序列原样保留

function parseInlineMarkdown(text: string): ReactNode[];
// 效果：**/__ → strong，*/_ → em；其余原样；输入已解码实体码

// fa-icon.tsx
function FontAwesomeIcon({ icon }: { icon: string; size?: number }): JSX.Element | null;
// 效果："fa:user"/"fas fa-user"/"fab:fa-github" → 内联 SVG；未知名称返回 null（容错，不抛错）

// hand-drawn.ts
interface RoughPathSpec { d: string; stroke: string; strokeWidth: number; fill?: string }
function generateHandDrawnPaths(
  pathD: string,
  opts: { stroke: string; strokeWidth: number; fill?: string },
): RoughPathSpec[];
// 效果：path d → roughjs 抖动路径组；同输入同输出（seed 确定性）；无 DOM 依赖

// edge-curve.ts
function getCurveFactory(curveType: string | undefined): CurveFactory;
// 效果：13 种官方曲线 → d3-shape 工厂；'rounded'/undefined → 调用方走既有 smoothstep/bezier 分支

function curvePath(points: readonly Point[], curveType: string | undefined): string;
// 效果：点集 → SVG path d（预留多点扩展，当前两点）

// preprocessor.ts
function extractFrontmatterLook(code: string): 'classic' | 'handDrawn' | 'neo' | undefined;
// 效果：frontmatter YAML config.look 提取；无 frontmatter/无 look 键/非法值 → undefined

// shape-geometry.ts（签名不变，行为变化）
function estimateTextBBox(label: string): TextBBox;
// 效果：实体码解码 + markdown 标记剥离后，CJK 14px/字、半角 8px/字测宽

// look-context.ts（叶子模块，无项目内依赖）
const LookContext: React.Context<'classic' | 'handDrawn' | 'neo'>;
// 效果：定义于叶子模块避免循环依赖；graph-canvas 提供 Provider（值来自 canvas metadata.look），
//       ShapeRenderer/FlowchartEdgeComponent 消费
```

## 评审记录

- 2026-07-26 设计创建（基于渲染审计差距清单 + 用户范围确认：P0/P1 + 边保真 + 零散修补 + 官方新特性；保留标题栏子图与交互 Handle）
- 2026-07-26 独立子 Agent 审查：2 P0 + 3 P1 + 2 P2。修订回设计：
  - P0-1 R9 serialize 落点错误（`subgraph-serializer.ts` 仅存于导出层、无 src 内调用方）→ 改由 `converter/registry.ts` 产出 subgraph-close block 时追加 `SubgraphViewBlock`，Assembler 按普通 block 输出；文件清单同步替换
  - P0-2 R10 serialize 落点错误（`preprocessor.serializeFrontmatterTitle` 无调用方）→ 改由 `assembler/index.ts` 既有 frontmatter title 生成点扩展 config.look
  - P1-1 `LookContext` 定义于 graph-canvas.tsx 存在循环依赖风险 → 移至叶子模块 `look-context.ts`（与 DirectionContext 定义在 flowchart-node.tsx 同模式）
  - P1-2 R9 文件清单含非活跃路径文件、主路径文件缺失 → 清单纠正（移除 subgraph-serializer.ts，新增 registry.ts / flowchart-recognizer.ts 主路径标注；flow-db.ts 标注为公共 API 兼容路径）
  - P1-3 `SubgraphBlock` 类型名不存在 → 修正为新增 `SubgraphViewBlock` 类型（recognizer/types.ts）
  - P2 采纳：R9 版本表述修正为"官方 develop 新特性（PR #7785，2026-07 合并）"；estimateTextBBox 依赖方向修正（新增纯 ts 叶子模块 entity-decode.ts，markdown-label.tsx 与 shape-geometry.ts 共同依赖，禁止纯逻辑模块依赖 React 组件模块）
- 2026-07-26 修订完成（正文 R2/R9/R10 + 文件清单 + 调用路径 + 接口签名一致性同步），待用户确认

## 落地验证记录

（实现完成后填写）
