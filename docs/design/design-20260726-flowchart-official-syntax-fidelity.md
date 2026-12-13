# Flowchart 官方文档语法保真修正 设计文档

## 状态
[未执行]

## 背景

按 `https://mermaid.js.org/syntax/flowchart.html` 官方文档对 flowchart 解析/序列化做全量实证审计（152 用例，parse → serialize → re-parse 语义对比），当前 **87/152 通过，65 失败**。失败归为 6 个根因，本设计逐一修复，目标是审计用例语义全保真。

审计脚本：`debug-temp/flowchart-doc-audit.ts`（已存在，覆盖文档全部语法点）。

## 根因分析与修复方案

### 根因 A：隐式节点被显式定义（~55 用例）

**现象**：`A --> B` 序列化为 `A[A]\nB[B]\nA --> B`。首次 parse 时边端点节点 label/shape 为 `undefined`（jison 边规则不解析标签形状），re-parse 后变为显式 `A`/`rect`，语义漂移。

**修复**（序列化层 `registry.ts`）：`dfsSerialize` 顶点分支改为三分类：

| 分类 | 条件 | 产出 |
|------|------|------|
| `full` | 有显式视觉内容（label/shape/labelType/props/icon/form/pos/img/assetWidth/assetHeight/constraint 任一非 undefined） | 完整顶点定义行（现有 serializeVertex） |
| `bare` | 无显式视觉内容，但（styles 非空 或 classNames 非空 或未被任何边引用） | 裸 `id` 行 |
| `skip` | 其余（无显式内容、无样式类、被 ≥1 条边引用） | 不产出独立行（边行重建节点） |

- `edgeReferencedIds` 在 `serialize()` 入口从 `canvas.edges` 的 source/target 计算一次，传入 dfs。
- `bare` 行的 VertexBlock：`rawText = node.id`，label/shape 等全 undefined。
- 效果：`A --> B` ↔ `A --> B`；`flowchart LR\n  id` ↔ 裸 `id`；子图内隐式节点不再物化。
- **`classifyVertexNode` 直接读 `model.data` 原值判断**，禁止做 `label === id` 归一（显式 `A[A]` 必须判为 full，否则不保真）。
- 子图节点（isSubgraph: true）走既有 subgraph-open/close 分支，不进入三分类。
- **已知限制**：full 分类下"shape 显式 + label undefined"的标准形状节点经 `label ?? id` 回退产出 `A[A]`（审计无用例覆盖，声明为已知限制，不扩张修复范围）。

### 根因 B：markdown 标签序列化格式错误（2 用例）

**现象**：`markdown["`This **is** _Markdown_`"]` 序列化为 `markdown[~This **is** _Markdown_~]`，`~` 非官方语法，re-parse 退化为普通文本。

**修复**（`vertex-serializer.ts` `formatLabel`）：`case 'markdown'` 输出 `` "`${label}`" ``（双引号+反引号包裹，官方 markdown string 语法，与 flow.jison md_string 词法匹配）。label 内含 `"` 时转义为 `#quot;`（与现有字符串转义策略一致），防止产出非法 `"`...`"`。

### 根因 C：节点 shapeData 元数据丢失（2 用例）

**现象**：`A@{ icon: "fa:user", form: "square", label: "User Icon", pos: "t", h: 60 }` 首次 parse 后 icon/form/pos/h 全部丢失，序列化退化为 `A[User Icon]`。recognizer 注释中标记为"已知限制"。

**修复**（贯通 recognizer → VertexBlock → converter → serializer）：

1. `recognizer/types.ts` VertexBlock 新增可选字段：`icon?/form?/pos?/img?/assetWidth?/assetHeight?/constraint?`（类型对齐 MermaidNodeData 同名字段）
2. `flowchart-recognizer.ts` `addVertex`：从 `parseShapeData` 的 doc 提取上述字段（`w→assetWidth`、`h→assetHeight`，数字字符串转 number）
3. `vertex-converter.ts` `parseBlock`：条件展开透传到 MermaidNodeData
4. `vertex-serializer.ts`：
   - `serializeVertex` 路由：icon/img/form/pos/assetWidth/assetHeight/constraint 任一存在，或 shape 非 jison 16 种 → `formatShapeData`
   - `formatShapeData`：`data.shape` 为 undefined 时省略 `shape:` 键（官方 icon/image 语法可不写 shape）

### 根因 D：边 ID 元数据 `e1@{...}` 被误建为节点（4 用例）

**现象**：`A e1@==> B` + `e1@{ animate: true }` 中，`e1@{...}` 走 addVertex 路径创建了节点 e1，animate/curve 丢失。项目 jison linkStyle **不支持 animate 语法**（仅支持 interpolate，flow.jison:566-579），故不能转 linkStyle 形式序列化，必须保留官方 `e1@{ animate: true, curve: xxx }` 形式。

**修复**：

1. `recognizer/types.ts` `LinkStyleTarget` 新增 `{ kind: 'edgeId'; edgeId: string }` 成员；LinkStyleBlock 类型注释说明 edgeId 变体语义（承载官方 `e1@{...}` 边元数据行，非 linkStyle 语句）
2. `flowchart-recognizer.ts` `addVertex`：metadata 非空 且 id 命中已产出 EdgeBlock 的 edgeId → 产出 `LinkStyleBlock{target:{kind:'edgeId',edgeId}, styles:[], animate: doc.animate ?? doc.animation, interpolate: doc.curve}`，**不产出 VertexBlock**（对齐 FlowDB.addVertex 的 edge 复用检查）。**时序约束**：官方语法要求边先定义后写元数据行；顺序颠倒的垃圾输入会退化为建成与边撞名的顶点（容错路径，对齐官方 FlowDB 行为，不做额外防御）
3. `style-converter.ts` LinkStyleConverter.parse：edgeId 分支 → 按用户定义 id 找边，`data.animate`/`data.interpolate` 落模型
4. `registry.ts` `serializeLinkStyleBlocks`：
   - 有用户定义 id 且（animate 或 interpolate 非空）的边 → 产出 `e1@{ animate: xxx, curve: yyy }` 行（新 block 构造函数，rawText 按官方格式），并从按索引分组中排除其 animate/interpolate（styles 仍走索引 linkStyle，索引保持全体边序号不重排——官方 linkStyle 索引即全体边创建顺序）
   - 无用户 id 的边：维持现有按索引分组（interpolate/styles）；animate 无法表达时不产出（官方语法要求边 id 才能动画）
   - **同步删除 `createLinkStyleIndicesBlock` 的 animatePart 死路径**（产出 `linkStyle N animate xxx` 形式 jison 无法解析，现状未触发，属埋雷）

### 根因 E：子图塌缩（1 用例，数据丢失级）

**现象**：`subgraph one ... end` + `one --> two`，边端点纯引用 VertexBlock 携带 `isSubgraph: false`，merge 覆盖子图的 `true` → 序列化时按普通顶点处理，内部节点/边全部丢失（6 节点→2 节点）。

**修复**（`vertex-converter.ts` `parseBlock`）：仅"定义型" VertexBlock 断言 `isSubgraph: false`：
- `isDefinition` 判定字段集 = 根因 A `full` 分类同一字段集（label/shape/labelType/props/icon/form/pos/img/assetWidth/assetHeight/constraint 任一非 undefined），**两处共用同一判断函数，禁止各写一份**（code-standards §四 一个概念只表达一次）
- 纯引用型（边端点）省略 isSubgraph 字段，mergeNode 跳过 undefined 保留已有 `true`

### 根因 F：click 事件拆行（审计语义通过，忠实度修正）

**现象**：`click A callback "Tooltip"` 序列化为 `click A callback` + `click A "Tooltip"` 两行（jison setClickEvent/setTooltip 分两次调用所致）。且第二行 `click A "Tooltip"` re-parse 时走 jison `CLICK STR` 规则，tooltip 被误解析为 link——语义实际有损。

**修复**（`registry.ts` serialize 第 7 步）：
- **合并键 = nodeId + 事件系**：call 系字段（functionName/functionArgs）合并为一行；href 系字段（link/linkTarget）合并为一行。同节点两系并存时产出两行（对齐官方：jison clickStatement 无 call+href 组合规则，合并为一行会产生不可解析代码）
- tooltip 归属规则：并入首个非 undefined 的事件系行；两系都有 tooltip 时各自保留
- **click 格式化收敛到一处**：`registry.ts createClickBlock` 复用 `click-serializer.ts` 的 `formatClickEvent`（当前两套并存，registry 不复用 click-serializer 属重复逻辑）；同时补全 `formatClickEvent` 缺失组合（href+tooltip 无 target 时静默丢 tooltip）

### 附带 G：边 length 序列化核对

`B ---->|No| E` 的 length=4 若未序列化则补全（edge-serializer 按 length 重复 `-`/`=`/`.` 字符）。实现时先验证现状再决定。

## 实现效果描述（核心产物）

| 输入（官方文档示例） | 修复前序列化 | 修复后期望序列化 | 语义对比 |
|---------------------|-------------|-----------------|---------|
| `A --> B` | `A[A]\nB[B]\nA --> B` | `A --> B` | ✅ 一致 |
| `flowchart LR\n  id` | `id[id]` | `id` | ✅ 一致 |
| `` markdown["`...`"] `` | `markdown[~...~]` | `` markdown["`...`"] `` | ✅ 一致 |
| `A@{ icon:"fa:user", form:"square", label:"User Icon", pos:"t", h:60 }` | `A[User Icon]` | 语义等价（键序可能重排，shape 键省略） | ✅ 一致 |
| `A e1@==> B` + `e1@{ animate: true }` | `e1[e1]` 节点 + animate 丢失 | `A e1@==> B` + `e1@{ animate: true }` | ✅ 一致 |
| `subgraph one a1-->a2 end` + `one --> two` | 塌缩为 `one[one]` 丢内部 | 结构完整保留 | ✅ 一致 |
| `click A callback "Tooltip"` | 两行 click | `click A callback "Tooltip"` 单行 | ✅ 一致 |
| 子图内 `a1-->a2`（隐式节点） | `a1[a1]` 物化 | 仅边行 | ✅ 一致 |

**验收标准**：审计脚本 152 用例语义对比全部通过；serializer 既有测试全绿；双端 typecheck 通过。

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/src/recognizer/types.ts` | 修改 | VertexBlock 新增 shapeData 字段；LinkStyleTarget 新增 edgeId 成员 | serializer |
| `packages/serializer/src/recognizer/flowchart-recognizer.ts` | 修改 | addVertex 承载 shapeData 字段 + 边元数据路由 | serializer |
| `packages/serializer/src/converter/flowchart/vertex-converter.ts` | 修改 | isSubgraph 条件断言 + shapeData 透传 | serializer |
| `packages/serializer/src/converter/flowchart/style-converter.ts` | 修改 | LinkStyleConverter.parse 新增 LinkStyleTarget edgeId 分支（实现位于该文件 :249-277） | serializer |
| `packages/serializer/src/converter/registry.ts` | 修改 | 顶点三分类序列化 + click 分系合并 + 边元数据产出 + createClickBlock 复用 formatClickEvent + 删 animatePart 死路径 | serializer |
| `packages/serializer/src/serializer/flowchart/vertex-serializer.ts` | 修改 | markdown 格式 + shapeData 路由/省略 shape | serializer |
| `packages/serializer/src/serializer/flowchart/click-serializer.ts` | 修改 | formatClickEvent 组合补全（href+tooltip 无 target），成为 click 格式化唯一实现 | serializer |
| `packages/serializer/src/serializer/flowchart/edge-serializer.ts` | 修改（如需要） | length 序列化核对 | serializer |

无跨包变更，无模块边界违反（全部在 serializer 包内）。

## 调用路径

```
parse:  jison → recognizer.addVertex（shapeData 贯通/边元数据路由）
        → VertexBlock(新字段) / LinkStyleBlock(edgeId)
        → vertex-converter（isSubgraph 条件断言 + 透传）/ linkStyle-converter（edgeId 分支）
        → MermaidNodeData.icon/form/... / MermaidEdgeData.animate/interpolate

serialize: registry.serialize
        → edgeReferencedIds 计算 → dfsSerialize 顶点三分类（full/bare/skip）
        → serializeVertex（markdown `` format + formatShapeData 省略 shape）
        → serializeLinkStyleBlocks（e1@{...} 产出）
        → click 按 nodeId 合并 → ClickBlock 单行
```

## 接口签名（效果契约）

```typescript
// recognizer/types.ts
interface VertexBlock extends RecognizedBlock {
  // ... 现有字段
  readonly icon?: string;                    // shapeData icon（如 "fa:user"）
  readonly form?: 'circle' | 'square' | 'rounded';
  readonly pos?: 't' | 'b';
  readonly img?: string;
  readonly assetWidth?: number;              // shapeData w（数字字符串转 number）
  readonly assetHeight?: number;             // shapeData h
  readonly constraint?: 'on' | 'off';
}

type LinkStyleTarget =
  | { kind: 'default' }
  | { kind: 'indices'; indices: readonly number[] }
  | { kind: 'edgeId'; edgeId: string };      // 新增：e1@{...} 边元数据

// registry.ts（模块级私有）
function classifyVertexNode(
  node: MermaidNode,
  edgeReferencedIds: ReadonlySet<string>,
): 'full' | 'bare' | 'skip';
// 效果：决定顶点是否/如何产出独立定义行（根因 A 三分类规则见上表）
// 约束：直接读 model.data 原值，禁止 label===id 归一

function createEdgeMetaBlock(
  edgeId: string,
  animate: boolean | 'fast' | 'slow' | undefined,
  curve: string | undefined,
): LinkStyleBlock;
// 效果：产出官方 `e1@{ animate: xxx, curve: yyy }` 单行（仅非空字段）

function mergeClickEventsByFamily(
  events: readonly FlowClickEvent[],
): readonly FlowClickEvent[];
// 效果：按 nodeId+事件系（call 系/href 系）合并，同系字段级首个非 undefined 胜出；
//       同节点两系并存时保留两行（jison clickStatement 无 call+href 组合规则）

// 共享判断函数（根因 A 与根因 E 共用同一字段集，一处定义两处引用）
function hasExplicitVisualContent(data: MermaidNodeData): boolean;
// 效果：label/shape/labelType/props/icon/form/pos/img/assetWidth/assetHeight/constraint
//       任一非 undefined 时返回 true（full 分类与 isDefinition 判定的统一实现）
```

## 评审记录

- 2026-07-26 设计创建
- 2026-07-26 独立子 Agent 审查：无 P0，3 P1 + 7 P2。修订回设计：
  - P1-1 根因 F 合并键细化为 nodeId+事件系（call/href 两系分开合并，防止产出 jison 不可解析代码）
  - P1-2 文件清单纠错（linkStyle-converter.ts → style-converter.ts；click 格式化收敛为 click-serializer.ts 唯一实现，registry 复用）
  - P1-3 isDefinition 字段集与根因 A full 分类统一为共享判断函数 hasExplicitVisualContent
  - P2 采纳：classify 禁止 label===id 归一、删 animatePart 死路径、e1 时序约束声明、markdown 转义 `"`、LinkStyleBlock edgeId 变体注释、full 分类 label 回退已知限制声明、效果表措辞修正
- 2026-07-26 修订完成，待用户确认

## 落地验证记录

（实现完成后填写）
