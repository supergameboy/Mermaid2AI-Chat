# erDiagram 全量重构设计 — 总规划

## 任务信息

- **开始时间**: 2026-07-07 01:14 (Asia/Shanghai)
- **项目名称**: mermaid 反向编辑器 — erDiagram 全量重构
- **设计目标**: 重新设计 erDiagram 图的代码序列化、画布渲染和画布编辑功能，实现标准形式识别、标准形式渲染、完整编辑功能
- **参考资源**:
  - 官方 mermaid 源码: `mermaid-develop/packages/mermaid/src/diagrams/er/`
  - 项目全量重构总规划: `docs/design/fractal-design-20260623-全量重构-总规划.md`（M4 即本设计前身）
  - classDiagram 重构样板（架构最相似）: `docs/design/fractal-design-20260703-classDiagram重构/fractal-design-20260703-classDiagram重构-总规划.md`
  - SequenceCanvas 统一化样板: `docs/design/sequence-canvas-unification.md`
  - 范式 A 主设计: `docs/design/modular-recognizer-converter-assembler.md`

## 用户原始诉求

> 项目架构已经更新，需要重新设计 erDiagram 图的代码序列化、画布渲染和画布编辑功能。标准形式识别、标准形式渲染、完整编辑功能。注意参考 `mermaid-develop`。原则：
> 1. 代码序列化效果严格按照 mermaid 官方编辑器实现效果，不出现项目代码拿到官方编辑器无法识别，或官方代码拿到项目出现差异的情况
> 2. 画布渲染参考官方编辑器的实现，但要兼顾画布编辑功能，尽量复用项目已经有的设施
> 3. 画布编辑参考已经完成的图的操作，不出现操作缺失、断裂或操作逻辑不一致的情况

## 探查结论（L0 输入）

### 当前实现现状

| 层级 | 完整度 | 说明 |
|------|--------|------|
| 序列化-解析层 | 完整 | jison + ErDB + AST Mapper，覆盖全部官方语法（范式 B） |
| 序列化-序列化层 | 完整 | 9 步输出：header/direction/accTitle/relationships/subgraphs/entities/classDef/class/style |
| 编辑器-节点组件层 | **简化** | ErBoxComponent 简单 flex 布局，未对齐官方 attributeBoxOdd/Even 分栏结构 |
| 编辑器-边组件层 | **简化** | ErEdgeComponent 用文本标签 `|o`/`o{` 替代 SVG marker，用 smoothStep 替代 curveBasis |
| 编辑器-属性面板层 | 已接入 | EntityEditor/AttributeEditor/RelationshipEditor 三件套已接入 property-panel |
| 编辑器-节点库层 | 已接入 | node-templates.ts 已注册 er-box 模板（line 95） |
| 编辑器-连线层 | 已接入 | graph-canvas.tsx 已识别 erDiagram 分支（line 5） |

### 已识别的具体问题

| # | 问题 | 等级 | 位置 |
|---|------|------|------|
| 1 | ErBoxComponent 不消费 node.data.style（固定背景色 #fff，忽略用户样式/classDef 编译样式） | P2 | `packages/editor/src/nodes/er/er-box.tsx:108` |
| 2 | ErBoxComponent 属性列表用 flex 单行布局，未对齐官方分栏矩形（type/name/keys/comment 四列 + 行交替底色 attributeBoxOdd/attributeBoxEven） | P1 | `packages/editor/src/nodes/er/er-box.tsx:136-154` |
| 3 | ErEdgeComponent 用文本标签 `|o`/`o{`/`|{`/`||`/`u` 替代官方 SVG marker（10 个 marker：5 cardinality × start/end），视觉与官方不一致 | P1 | `packages/editor/src/edges/er/er-edge.tsx:40-55, 122-163` |
| 4 | ErEdgeComponent 用 getSmoothStepPath（折线），官方用 curveBasis（贝塞尔曲线） | P2 | `packages/editor/src/edges/er/er-edge.tsx:90` |
| 5 | ErEdgeComponent 基数标签位置用路径 1/4 和 3/4 估算，官方用 path.getTotalLength() * 0.5 精确中点 | P2 | `packages/editor/src/edges/er/er-edge.tsx:100-103` |
| 6 | ErEdgeComponent 角色标签无 opaque relationshipLabelBox 背景（官方有） | P2 | `packages/editor/src/edges/er/er-edge.tsx:166-184` |
| 7 | 架构范式滞后：ER 仍用范式 B（parser/serializer），classDiagram 20260703 已迁移到范式 A（recognizer/converter/assembler），架构双轨 | P1 | `packages/serializer/src/parser/er/` + `packages/serializer/src/serializer/er/` |
| 8 | subgraph 节点（type='er-subgraph'）无专用渲染组件，复用 rect 形状，未对齐官方 subgraph 视觉 | P2 | `packages/editor/src/nodes/er/er-box.tsx`（无 er-subgraph 组件） |
| 9 | EntityClassInfo（classDef）无 UI 编辑入口，property-panel 未提供 classDef 编辑 | P2 | `packages/editor/src/components/property-panel.tsx` |
| 10 | AttributeEditor/RelationshipEditor 字段完整性待验证（对齐 class 20260703 模块5 的编辑能力） | P2 | `packages/editor/src/components/er/*.tsx` |

### 架构范式现状

项目存在两套并存的架构范式（与 class 重构前完全一致）：

| 维度 | 范式 A（新派，flowchart 独占） | 范式 B（sequence / class / er 共用） |
|------|---------------------|--------------------------|
| 实现位置 | `recognizer/` + `converter/flowchart/` + `assembler/` | `parser/sequence/` + `parser/class/` + `parser/er/` + `serializer/sequence/` + `serializer/class/` + `serializer/er/` |
| 设计文档 | `modular-recognizer-converter-assembler.md` [已执行] | `fractal-design-20260621-...-模块M4-er.md` [未执行] |
| 解析器 | Recognizer（jison yy 适配器产出 RecognizedBlock 流） | DB（jison yy 适配器 mutate DB）+ AST Mapper |
| 序列化器 | Converter.serializeBlock 反向产出 Block + Assembler 栈式拼装 | 专用 Serializer（按子域分文件） |
| 数据流 | 双向对称（parse/serialize 共用 Block 类型） | 双向不对称（AST 与 CanvasState 双向映射） |
| 注册机制 | RecognizerRegistry / ConverterRegistry / Assembler 按 diagramType 路由 | parse-dispatcher.ts switch 分发 |

**关键证据**：
- classDiagram 20260703 总规划 L0 决策1 用户已选择"方案B：套用范式A三层架构"，理由"与 flowchart 架构对齐，复用三层架构，消除长期技术债，符合 institution.md '禁止过渡期代码' 原则"
- ER 与 class 结构高度相似（entity-box + attributes/members + relationships + subgraphs + classDef），应同步迁移

### 官方 mermaid-develop erDiagram 实现对照

#### erTypes.ts（数据模型）
- `EntityNode`: id/label/attributes[]/alias/shape='erBox'/look/cssClasses/cssStyles/cssCompiledStyles/labelType='markdown'/colorIndex
- `Attribute`: type/name/keys[]('PK'|'FK'|'UK')/comment
- `Relationship`: entityA/roleA/entityB/relSpec
- `RelSpec`: cardA/cardB/relType('IDENTIFYING'|'NON_IDENTIFYING')
- `ErSubGraph`: classes/cssStyles/dir/id/nodes/title/labelType

#### erDb.ts（数据库）
- ErDB 类：entities Map + relationships[] + classes Map + subGraphs[] + subGraphLookup Map
- Cardinality: ZERO_OR_ONE / ZERO_OR_MORE / ONE_OR_MORE / ONLY_ONE / MD_PARENT
- Identification: NON_IDENTIFYING / IDENTIFYING
- getData() 返回 { nodes, edges, other, config, direction }：
  - subGraph → nodes（isGroup=true, shape='rect'）
  - entity → nodes（spread EntityNode, isGroup=false）
  - relationship → edges：arrowTypeStart=cardB.toLowerCase(), arrowTypeEnd=cardA.toLowerCase(), pattern=solid/dashed, curve='basis', label=roleA, labelpos='c', classes='relationshipLine'

#### erDiagram.jison（语法）
- 实体定义：`entityName { attributes }` 或 `entityName[alias] { attributes }` 或 `entityName[alias]:::className { attributes }`
- 关系定义：`entityName relSpec entityName : role`（relSpec = cardinality relType cardinality）
- cardinality 符号：`|o`(ZERO_OR_ONE) / `o{`(ZERO_OR_MORE) / `|{`(ONE_OR_MORE) / `||`(ONLY_ONE) / `u`(MD_PARENT)
- relType 符号：`--`(IDENTIFYING) / `..`(NON_IDENTIFYING) / `.-` / `-.`(NON_IDENTIFYING)
- 属性：`attributeType attributeName [attributeKeyTypeList] [attributeComment]`
- attributeKeyType: PK / FK / UK（逗号分隔多个）
- subgraph: `subgraph "title" { direction LR; NODE1; NODE2; class id className }`
- classDef: `classDef id style1,style2,...`
- class: `class nodeId className`
- style: `style nodeId style1,style2,...`
- direction: TB / BT / RL / LR
- accTitle / accDescr / accDescr multiline

#### erRenderer.js（渲染）
- D3 + dagre-d3-es 布局
- 实体盒：drawAttributes() 计算列宽（maxTypeWidth/maxNameWidth/maxKeyWidth/maxCommentWidth），插入 rect 形成 4 列分栏，行交替 attributeBoxOdd/attributeBoxEven
- 关系线：drawRelationshipFromLayout() 用 curveBasis，stroke-dasharray='8,8' 表达 NON_IDENTIFYING
- 10 个 SVG marker（erMarkers.js）：ONLY_ONE/ZERO_OR_ONE/ONE_OR_MORE/ZERO_OR_MORE/MD_PARENT × START/END，含 circle（零或一）/crow's foot path（多）/双竖线（仅一）/菱形（MD_PARENT）
- 角色标签：路径中点 + opaque relationshipLabelBox 背景

## L0 决策记录

| 序号 | 时间戳 | 决策点 | 方案A | 方案B | 方案C | 用户选择 | 选择理由 |
|------|--------|--------|-------|-------|-------|----------|----------|
| 1 | 01:14 | 架构范式选择 | 延续范式B补全编辑 | 套用范式A三层架构 | 范式A+增强 | **方案C** | 比方案B更激进：ErDB 的 subgraph 嵌套和 classDef 编译样式逻辑前置到 Recognizer，Converter 仅做纯映射。架构更纯，Recognizer 承担语义整理，Converter 退化为无副作用的类型映射器 |
| 2 | 01:14 | 数据模型策略 | 维持当前扩展字段 | GraphCanvasState+metadata子对象 | 拆出ErCanvasState | **方案B** | 维持 GraphCanvasState 复用 applyCanvasChange 管线，er 专用字段收敛到 metadata 子对象（erSubgraphs/erClasses），节点/边强类型字段（alias/erRole/cardinality/erIdentification）在 MermaidNodeData/MermaidEdgeData 定义 |
| 3 | 01:14 | 画布渲染模式 | 复用GraphCanvas+现有组件 | GraphCanvas+重构组件对齐官方 | 自研ErCanvas纯SVG | **方案B** | 复用 GraphCanvas（React Flow），重构 ErBox/ErSubgraph/ErEdge 组件对齐官方 erRenderer：属性分栏矩形+行交替底色、10个SVG marker、curveBasis路径、relationshipLabelBox。复用 ShapeGeometry 几何体系 |
| 4 | 01:14 | L1 模块划分 | 按层划分3模块 | 按功能划分5模块 | 按范式划分5模块 | **方案C** | 对齐范式A架构，5模块职责单一：识别器/转换器/装配器/渲染器/编辑器，与 class 20260703 完全对齐 |

### L0 决策综合解读

用户全部选择对齐 class 20260703 的方案（决策1 选择更激进的方案C），核心设计方向：

1. **架构范式 A+增强**：新建 recognizer/er-recognizer + converter/er + assembler/er-assembler，删除老路径（parser/er + serializer/er）。Recognizer 承担 ErDB 的 subgraph 嵌套整理 + classDef 编译样式逻辑（getCompiledStyles/makeUniq/subgraphNodeCache），Converter 退化为纯类型映射器
2. **数据模型**：GraphCanvasState 复用，er 专用字段收敛到 metadata.erSubgraphs/metadata.erClasses + 节点/边强类型扩展字段
3. **画布渲染**：GraphCanvas（React Flow）+ 重构 ErBox/ErSubgraph/ErEdge 对齐官方 erRenderer 视觉
4. **5 模块顺序执行**：识别器 → 转换器 → 装配器 → 渲染器 → 编辑器，前模块是后模块依赖

## L1 模块划分（已确认）

按范式 A 三层架构 + 渲染层 + 编辑层，划分 5 个 L1 模块（顺序执行）：

| 模块 | 名称 | 职责 | 主要文件 | 依赖 |
|------|------|------|---------|------|
| 模块1 | 识别器（Recognizer） | jison yy 适配器，产出 ErRecognizedBlock[] 流；**前置 ErDB 的 subgraph 嵌套整理（makeUniq/subgraphNodeCache）和 classDef 编译样式逻辑（getCompiledStyles）**，Block 携带已整理的语义 | `packages/serializer/src/recognizer/er-recognizer.ts` + 扩展 `recognizer/types.ts` | 无（底层） |
| 模块2 | 转换器（Converter） | Block ↔ MermaidNode/MermaidEdge/GraphMetadata **纯映射**（无副作用，不整理语义）；按 blockType 分发到子转换器 | `packages/serializer/src/converter/er/*.ts` + `converter/er/index.ts` | 模块1（Block 类型） |
| 模块3 | 装配器（Assembler） | 基于 ContextStack 栈式拼装代码，管理 subgraph 嵌套缩进 | `packages/serializer/src/assembler/er-assembler.ts` + 注册到 `assembler/index.ts` | 模块2（serialize 产出的 Block[]） |
| 模块4 | 渲染器（节点/边组件） | 重构 ErBox/ErSubgraph/ErEdge 对齐官方 erRenderer：属性分栏+SVG marker+curveBasis+relationshipLabelBox，复用 ShapeGeometry | `packages/editor/src/nodes/er/*.tsx` + `edges/er/*.tsx` | 模块2（数据模型字段） |
| 模块5 | 编辑器（property-panel 集成+节点库+onConnect） | 接入 er 专用编辑器到 property-panel（含 classDef 编辑），扩展节点库模板，验证 onConnect 创建 er-relation 边 | `packages/editor/src/components/er/*.tsx` + `components/node-templates.ts` + `graph-canvas.tsx` onConnect 分支 | 模块4（节点/边组件类型） |

**执行顺序**：模块1 → 模块2 → 模块3 → 模块4 → 模块5（严格顺序，前模块是后模块的依赖）

**老路径删除计划**（模块3 完成后执行，对齐 flowchart Stage 6 / class 20260703 模式）：
- 删除 `packages/serializer/src/parser/er/er-parser.ts`（功能由 er-recognizer + er-converter 接管）
- 删除 `packages/serializer/src/parser/er/er-db.ts`（功能由 er-recognizer 的 ErRecognizerCollector 接管）
- 删除 `packages/serializer/src/serializer/er/*.ts` 全部（功能由 er-converter + er-assembler 接管）
- 保留 `packages/serializer/src/parser/er/types.ts` 和 `constants.ts`（被 er-recognizer 和 er-converter 复用）
- 保留 `packages/serializer/src/parser/er/er-db.ts` 中的 subgraph 整理逻辑（makeUniq/subgraphNodeCache）迁移到 er-recognizer
- 保留 `packages/serializer/src/parser/jison/er-parser.js`（jison 生成的解析器，被 er-recognizer 调用）

## 设计总览（L1 + L2 阶段已确认）

### L1 决策汇总（5 模块）

| 模块 | 决策 | 用户选择 | 选择理由摘要 |
|------|------|----------|-------------|
| 模块1 识别器 | L1 整体方案 | 方案B：完整增强 | 完全实现 L0 决策1 方案C 的"Converter 退化为纯类型映射器"目标；三项语义整理集中在 Recognizer 职责清晰 |
| 模块2 转换器 | L1 整体方案 | 方案B：套用模式+ER优化 | 套用 class Converter 模式 + ER 特化优化 |
| 模块2 转换器 | MermaidEdgeData 字段重构 | 删除旧字段+新增双端字段 | 删除 cardinality 对象字段和 erRole 单端字段，新增 erCardA/erCardB/erRoleA 双端对称字段 |
| 模块3 装配器 | L1 整体方案 | 方案B：套用模式+ER特化 | ErAssembler 薄包装 baseAssembler.assembleBlocks |
| 模块4 渲染器 | L1 整体方案 | 方案B：套用 class 模式+ER特化 | 套用 class 重构已验证模式，视觉关键点全部对齐官方 |
| 模块5 编辑器 | L1 整体方案 | 方案C：完整样式系统+可视化classDef | classDef 可视化编辑体验最佳，与官方 cssCompiledStyles 完全对齐 |

### L2 关键决策汇总

| 模块 | L2 决策点 | 用户选择 | 选择理由摘要 |
|------|----------|----------|-------------|
| 模块4 渲染器 | 4列分栏布局策略 | 方案C：flex+固定宽度 | 与项目其他节点布局模式一致；复用 CLASS_BOX_CONSTANTS 常量管理模式 |
| 模块4 渲染器 | curveBasis 实现策略 | 方案A：D3 line().curve(curveBasis) | d3-shape 已在依赖中无需新增；路径精度 100% 对齐官方 |
| 模块5 编辑器 | classDef 编辑器挂载位置 | 方案A：property-panel 未选中状态 | 复用 property-panel 空间；语义清晰（未选中=全局编辑） |
| 模块5 编辑器 | classDef 预览实现策略 | 方案A：mini ErBoxComponent | 预览效果与实际画布渲染 100% 一致；复用模块4 渲染组件 |
| 模块5 编辑器 | 样式继承可视化策略 | 方案A：树形结构 | 语义清晰；实现简单；与常见 UI 模式一致 |

### 文档清单

| 文档 | 状态 | 路径 |
|------|------|------|
| 总规划 | [未执行] | `fractal-design-20260707-erDiagram重构-总规划.md` |
| 模块1 识别器 | [未执行] — L1 决策已确认 | `fractal-design-20260707-erDiagram重构-模块1-识别器.md` |
| 模块2 转换器 | [未执行] — L1 决策已确认 | `fractal-design-20260707-erDiagram重构-模块2-转换器.md` |
| 模块3 装配器 | [未执行] — L1 决策已确认 | `fractal-design-20260707-erDiagram重构-模块3-装配器.md` |
| 模块4 渲染器 | [未执行] — L1 决策已确认 | `fractal-design-20260707-erDiagram重构-模块4-渲染器.md` |
| 模块4 L2 细化 | [未执行] — L2 决策已确认 | `fractal-design-20260707-erDiagram重构-模块4-L2细化.md` |
| 模块5 编辑器 | [未执行] — L1 决策已确认 | `fractal-design-20260707-erDiagram重构-模块5-编辑器.md` |
| 模块5 L2 细化 | [未执行] — L2 决策已确认 | `fractal-design-20260707-erDiagram重构-模块5-L2细化.md` |

### 下一步：验证流程

进入 fractal-designer 第六阶段验证流程，使用子 Agent 独立验证全部设计文档：
- 验证维度：需求满足度 / 文档一致性 / 技术设计合理性 / 完整性
- 验证约束：仅传递文档列表 + 验证原则，保证验证客观性

## 参考资源

- 官方 mermaid 源码: `mermaid-develop/packages/mermaid/src/diagrams/er/`
- 官方渲染器: `mermaid-develop/packages/mermaid/src/diagrams/er/erRenderer.js`
- 官方 marker: `mermaid-develop/packages/mermaid/src/diagrams/er/erMarkers.js`
- 项目范式 A 主设计: `docs/design/modular-recognizer-converter-assembler.md`
- 项目 applyCanvasChange 管线: `docs/design/unify-code-change-with-pipeline.md`
- 项目画布重计算管道: `docs/design/canvas-recompute-pipeline.md`
- 项目形状几何统一: `docs/design/shape-geometry-unification.md`
- 项目节点库: `docs/design/reusable-node-library.md`
- 项目 rawCode 持久化: `docs/design/mermaid-parser-serializer-refactor.md`
- SequenceCanvas 统一化样板: `docs/design/sequence-canvas-unification.md`
- classDiagram 重构样板（架构最相似）: `docs/design/fractal-design-20260703-classDiagram重构/`
