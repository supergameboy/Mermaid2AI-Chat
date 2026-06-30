# 模块化重构设计文档：识别器/转换器/组装器分离 + 消息总线

## 状态
[已执行] — Stage 1（serializer 类型层重构）已完成，editor 包连带清理已完成；
Stage 2（Recognizer/Converter 层骨架 + 接口签名固化）已完成；
Stage 3（flowchart-recognizer.ts 实现 + recognize 入口接入）已完成；
Stage 4（Converter 层 9 文件实现）已完成，含决策 15-18 映射梳理与图论分析验证；
Stage 5（Assembler 层 4 文件实现）已完成，含 P2-2 错误处理对齐修复与 P3-3 冗余防御代码清理；
Stage 6（切换 parseMermaid/serializeMermaid 入口 + 删除老路径）已完成，含 12 个测试失败根因全量修复；
Stage 7（双端同步：web-editor + vscode-extension）已完成，含图论分析验证；
Stage 8（server MessageBus：bus 基础设施 + Handler 实现 + 改造现有代码）已完成，含图论分析验证与 P3 dead code 清理（consumed-state-machine CREATE_VIEW 事件删除）；
Stage 9（收尾：统一处理 TSC 错误 + 文档更新）已完成，含 editor 11 个 optional 字段默认值修复（shape ?? 'rect' / label ?? node.id，与 shape-boundary.ts / 序列化层一致）与 websocket-sync 集成测试 MessageBus 初始化适配；
图论分析验证发现的 P0/P1/P2 问题已全量修复。
整个重构项目已完成（注：设计文档原 Stage 2「Recognizer 层」拆分为骨架 + 实现两步执行，骨架称 Stage 2，实现称 Stage 3；原 Stage 4-9 顺延为 Stage 5-10）。

### Stage 6 测试失败根因修复记录（入口切换 + 老路径删除）

入口切换后 27 个测试失败，经根因分析归并为 12 个根因，全量修复完成（2026-06-30）。最终状态：serializer 测试 922 passed, 0 failed；typecheck 0 errors。

| 根因 | 等级 | 修复方式 |
|------|------|---------|
| 1. _sourceLine 缺失（决策10 jison 适配器不提供行号，incremental-serializer 依赖 _sourceLine 定位 rawCode 行） | P0 | 删除 incremental-serializer.ts（420+行）+ 测试 + 导出（决策1）。23 个失败随被测代码删除自然消失。graph-canvas.tsx 的 import 中间态 TSC 错误由 serializer dist 旧版本暂时遮蔽，Stage 7 处理 |
| 2. resolveShape fallback | P0 | types.ts + vertex-converter.ts（前序） |
| 3. Title frontmatter | P0 | registry.ts + assembler/index.ts（前序） |
| 4. linkStyle animate | P1 | recognizer/types.ts + registry.ts + style-converter.ts + flowchart-recognizer.ts（前序） |
| 5. subgraph 空格 | P1 | subgraph-converter.ts（前序） |
| 6. accDescr 缩写 | P1 | registry.ts（前序） |
| 7. click 字段 | P0 | 3 个测试文件 + registry.ts createClickBlock（前序） |
| 8. subgraphNodes 未填充（SubgraphOpenConverter.parseBlock 时子节点尚未注册） | P1 | registry.ts buildCanvas post-process：遍历 nodes 按 parentId 分组，为 isSubgraph=true 的节点构建 data.subgraphNodes（从 parentId 关系推导，对齐老 flowchart-parser.ts mapVertexToNode 的 subGraph.nodes 逻辑） |
| 9. 类型校验失效（原 serializeFlowchart 专用入口拒绝非 flowchart 类型，Stage 6 切换到 serializeMermaid 通用入口后契约失效） | P2 | 删除 flowchart-behavior.test.ts "应拒绝非 flowchart 类型" 测试块。serializeMermaid 按 diagramType switch 分发到 13 种类型，传入 sequenceDiagram 时正常调用 serializeSequence，不应报错 |
| 10. 尾部换行 | P2 | assembler/index.ts（前序） |
| 11. data.style 对象未构建（老 flowchart-parser.ts 的 parseStylesToNodeStyle + mapVertexToNode.mergedStyle 逻辑在新架构中缺失，StyleConverter 只追加 data.styles 数组） | P1 | style-converter.ts 新增 parseStylesToNodeStyle 纯函数（解析 style 字符串数组为 NodeStyle 对象，对齐老 flowchart-parser.ts parseStylesToNodeStyle）+ mergeNodeStyles 函数（合并 classDef + direct styles 到 data.style，对齐老 mapVertexToNode.mergedStyle 优先级）；registry.ts buildCanvas post-process 调用 mergeNodeStyles（避免 ClassApplyConverter 顺序依赖） |
| 12. round-trip parse | P2 | label 可选 + linkStyle positions 规范化（前序+本次） |

**buildCanvas post-process 模式**：在所有 block 处理完后统一构建派生数据（data.style、data.subgraphNodes），避免 Converter 之间的顺序依赖问题（ClassApplyConverter.parseBlock 时 metadata.flowClassDefs 可能还未填充；SubgraphOpenConverter.parseBlock 时子节点尚未注册）。post-process 在 buildCanvas 顶部执行，对齐老 flowchart-parser.ts mapVertexToNode 的合并逻辑。

**Stage 6 文件清单（实际执行）**：

| 文件路径 | 操作 | 说明 |
|---------|------|------|
| `packages/serializer/src/serializer/flowchart/incremental-serializer.ts` | 删除 | 420+行增量序列化路径，违反单一数据源 + fallback 掩盖缺陷 |
| `packages/serializer/test/flowchart/incremental-serializer.test.ts` | 删除 | 23 个测试随被测代码删除自然消失 |
| `packages/serializer/test/flowchart/debug-round-trip.test.ts` | 删除 | linkStyle 调试临时测试，问题已修复（normalizeLinkStylePositions） |
| `packages/serializer/src/serializer/flowchart/index.ts` | 修改 | 移除 incremental-serializer 的 re-export |
| `packages/serializer/src/browser.ts` | 修改 | 移除 isIncrementalChange/applyIncrementalChanges 公共导出 |
| `packages/serializer/src/converter/flowchart/style-converter.ts` | 修改 | 新增 parseStylesToNodeStyle + mergeNodeStyles 纯函数 |
| `packages/serializer/src/converter/registry.ts` | 修改 | buildCanvas 添加两步 post-process（mergeNodeStyles + subgraphNodes 推导） |
| `packages/serializer/test/flowchart/flowchart-behavior.test.ts` | 修改 | 删除失效的"应拒绝非 flowchart 类型"测试块（serializeMermaid 通用入口契约） |

### Stage 5 图论分析验证修复记录（Assembler 层）

经子 Agent 独立图论分析验证，发现并修复以下问题（2026-06-30）：

| 等级 | 问题 | 修复 |
|------|------|------|
| P2-2 | `assemble` 入口 `catch (err)` catch-all 掩盖程序错误，与 `parseBlocks` 只 catch `SubgraphStackError` 的模式不一致 | 移除 try/catch — serialize 方向输入是 model（已过 parse 校验），LIFO 不配对是程序错误，应 throw 暴露 bug（对齐 `parseBlocks` 的 `throw err` 模式）；errors 数组保留为 `[]`（预留接口，目前无"非致命错误"场景） |
| P3-3 | `ContextStack.current()` 的 `?? DEFAULT_FRAME` 冗余防御代码（`noUncheckedIndexedAccess` 未启用，类型上永不为 undefined；构造函数初始化 + pop underflow 检查保证栈永不为空） | 移除 `?? DEFAULT_FRAME`，直接返回栈顶；同步更新 `IContextStack` 接口注释 |
| P3-1 | 设计文档 Stage 编号矛盾：状态区用拆分后编号（Stage 4=Converter），实施阶段表格用原始编号（Stage 4=Assembler） | 统一为拆分后编号，实施阶段表格从 9 行扩展为 10 行 |
| P3-2 | 设计文档 AssembleOptions 位置标注仍写 `index.ts`，实际已移到 `types.ts`（避免 IAssembler → AssembleOptions 循环依赖） | 更新注释为 `// packages/serializer/src/assembler/types.ts` |

### Stage 1 图论分析验证修复记录

经子 Agent 独立图论分析验证，发现并修复以下问题（2026-06-30）：

| 等级 | 问题 | 修复 |
|------|------|------|
| P0 | state-composite 方向标签 dead read（state-parser 从未设置 data.direction，组件方向标签永远不显示） | state-parser.ts:160 添加 `...(dbNode.dir ? { dir: dbNode.dir } : {})` |
| P1 | er-subgraph `data.direction` 未在 MermaidNodeData 中声明（通过 spread 绕过决策6 类型契约） | 统一为 `dir` 字段：er-parser.ts:123 `direction` → `dir`；er-subgraph.tsx 移除 `direction` 扩展，改读 `data.dir` |
| P2 | sequence-canvas.tsx 3 处 `(metadata as Record<string,unknown>)['field']` cast 遗漏 | 移除 cast，改为 `metadata.sequenceBoxes` / `metadata.createdActors` / `metadata.destroyedActors` 直接访问 |
| P2 | shape-boundary.ts `InternalNode` 未泛型化，导致 `(node.data ?? {}) as Record<string,unknown>` cast | 改为 `InternalNode<MermaidNode>`，移除 cast，`data.shape` 直接类型安全访问；floating-edge.tsx 和 flowchart-edge.tsx 调用方同步泛型化 `useInternalNode<MermaidNode>` |
| P3 | state-nodes.tsx 注释残留 `data.nodeKind` 引用 | 移除注释中的旧字段引用 |

**字段统一决策**：flowchart/erDiagram/stateDiagram 三种 subgraph 方向统一使用 `data.dir` 字段（types.ts:626 已显式声明），消除 `direction`/`dir` 命名分裂。

### Stage 3 图论分析验证修复记录（Recognizer 层实现）

经子 Agent 独立图论分析验证 flowchart-recognizer.ts 实现，发现并修复以下问题（2026-06-30）：

| 等级 | 问题 | 修复 |
|------|------|------|
| P1 | StyleBlock 类型已定义、StyleConverter 已注册，但 RecognizerCollector 完全未产出 StyleBlock — jison flow.jison line 558-559 的 styleStatement 规则复用 `yy.addVertex(idString, undefined, undefined, stylesOpt)` 传递 style 语句，addVertex 误产出 VertexBlock | 在 addVertex 开头识别 style 语句调用模式（textObj === undefined && type === undefined && style 非空 && 其他参数全 undefined），产出 StyleBlock 并按 COMMA 拆分 nodeIds（对齐 setClass 逻辑），return early |
| P1 | 多目标 style 语句 `style A,B fill:#fff` 的 idString 未按 COMMA 拆分，产出单个 nodeId="A,B" 的 VertexBlock | 同上修复一并解决：`id.split(',')` 拆分多目标 |
| P3 | flowJisonParser.yy 在异常路径下未重置（与原 flowchart-parser.ts 的 finally 块行为不一致） | recognize 方法添加 try/finally，finally 中 `flowJisonParser.yy = {}` |

**设计-实现差异记录**（不修复，记录为已知限制）：

1. **pendingStack 简化为单数组**（决策11 偏差）：设计文档决策11 描述 `pendingStack: PendingList[]`（栈结构），实际实现简化为单数组 `private blocks: FlowchartRecognizedBlock[]`。等价性论证：jison addSubGraph 调用顺序保证嵌套 subgraph 先调用、外层后调用，单数组 + addSubGraph 清空重包装即可正确维护层级。详见 flowchart-recognizer.ts:17-29 注释。

2. **shapeData 节点元数据未完整承载**：仅处理 shape 字段（覆盖 type），其他字段（icon/form/pos/img/assetWidth/assetHeight/imageAspectRatio/constraint 等）未承载到 VertexBlock。原因：VertexBlock 接口未声明这些字段。待 Stage 4 VertexConverter 实现时决策是否扩展 VertexBlock 接口。

3. **shapeData 边元数据未承载**：`@{ animate, animation, curve }` 等边元数据未承载到 EdgeBlock。原因：EdgeBlock 接口未声明，且 MermaidEdgeData 未显式声明 animation 字段。待 Stage 4 EdgeConverter 实现时决策。

4. **hasSourceVertexDef / hasTargetVertexDef 均设为 false**：jison addLink 不提供"边是否同时定义了 source/target 顶点"信息。Converter 可通过 vertexId 集合判断是否需要创建顶点（重复 VertexBlock 会更新已有 MermaidNode）。

5. **CommentBlock / BlankBlock 无法产出**：jison parser 不识别注释（%% ...）和空行，preprocessCode 会将它们替换为等长换行保持行号一致。决策14 已说 serialize 方向不保留注释/空行，parse 方向也不产出（已知限制）。

6. **代码重复问题**：SHAPE_ALIAS_MAP（100+ 条目）、mapVertexType、mapEdgeStyle、destructLink/destructStartLink/destructEndLink/countChar 重复自 flowchart-parser.ts 和 flow-db.ts。Stage 6 切换入口时统一提取共享模块（如 `parser/flowchart/shared.ts`）。

7. **mapVertexType 在 type=undefined 时返回 undefined**：与 flowchart-parser.ts 的 `return 'rect'` 不一致。设计差异：VertexBlock.shape 允许 undefined（类型为 `MermaidShapeType | undefined`），由 Converter 决定默认值。不算 bug。

**关键实现决策**：

- **StyleBlock 分流机制**：jison flow.jison line 558-559 的 styleStatement 规则复用 `yy.addVertex` 传递 style 语句。RecognizerCollector.addVertex 在方法开头识别此调用模式（textObj === undefined && type === undefined && style 非空 && classes/dir/props/metadata 全 undefined），分流产出 StyleBlock 而非 VertexBlock。shapeData 路径因 metadata !== undefined 不会误判。
- **pendingStack 单数组实现**：addSubGraph 调用时将 blocks 当作 childBlocks，为所有 child 递增 indent（+2），创建 SubgraphOpenBlock + SubgraphCloseBlock（indent=0，由外层 addSubGraph 递增），清空 blocks 重新加入 [openBlock, ...childBlocks, closeBlock]。嵌套 subgraph 通过递归 addSubGraph 自动累加 indent。
- **yy 注入与重置**：`flowJisonParser.yy = collector` 注入适配器实例，try/finally 保证异常路径下 yy 重置为 `{}`。

### Stage 4 映射梳理决策记录（Converter 层实现前置）

进入 Stage 4（Converter 层实现）前，对 15 种 Block → AST 节点（MermaidNode/MermaidEdge/GraphMetadata）的完整映射关系进行梳理，识别 4 个设计偏差并经用户决策（2026-06-30）：

| 决策 | 问题 | 决策结果 | 影响接口/类型 |
|------|------|----------|---------------|
| 决策15 | ClickBlock 双重处理路径：原 flowchart-parser.ts 同时设置节点字段（tooltip/clickUrl/linkTarget/haveCallback）+ metadata 累积（flowClickEvents/flowTooltips），数据冗余 | **仅 metadata 累积路径**：ClickConverter 仅调用 metadataCollector.addClickEvent 累积到 flowClickEvents/flowTooltips，不再调用 ctx.updateNode 设置节点字段。节点字段（tooltip/clickUrl/clickCallback/linkTarget/haveCallback）由渲染层从 metadata 读取 | ClickConverter.parseBlock 实现路径；渲染层（editor）读取路径需同步调整 |
| 决策16 | LinkStyleBlock default interpolate 累积路径缺失：IMetadataCollector 只有 setLinkStyleDefault(styles)，原 flow-db.ts updateLinkInterpolate 支持 pos==='default' 设置 edges.defaultInterpolate → metadata.flowDefaultInterpolate | **扩展 setLinkStyleDefault 签名**：setLinkStyleDefault(styles: readonly string[], interpolate?: string)，一次调用同时处理 styles 和 interpolate，对应 GraphMetadata.flowDefaultStyle + flowDefaultInterpolate | IMetadataCollector.setLinkStyleDefault 签名（converter/types.ts） |
| 决策17 | VertexBlock 重复注册（同一 nodeId 多次出现，如 `A[Hello] --> A[World]` 边定义时顺便更新节点标签）的 merge 语义 | **merge 字段优先级**：registerNode 时检测 nodeId 已存在则按字段优先级 merge（后定义的非 undefined 字段覆盖前定义的），对齐 mermaid FlowDB.addVertex 行为 | ConverterContext.registerNode 实现语义（接口签名不变，行为契约明确） |
| 决策18 | MermaidEdgeData.animate 字段类型不足：FlowEdge.animation 是 'fast'\|'slow'，但 MermaidEdgeData 仅有 animate?: boolean，serialize 方向无法还原动画速度 | **扩展 animate 为联合类型**：MermaidEdgeData.animate?: boolean \| 'fast' \| 'slow'，保留速度信息 | MermaidEdgeData.animate 类型（types.ts）；需审计所有消费方（渲染器、UI 组件、序列化器） |

**完整映射表**：见下方"接口签名"区的 Block 字段 → AST 节点字段映射注释。

## Context（背景）

当前 mermaid 反向编辑器存在三类架构缺陷，需通过模块化重构解决：

1. **serializer 识别+生成耦合**：`serializeSubgraphNode` 同时承担"识别 isSubgraph/isDirectChild" + "生成 subgraph/vertex/edge 文本" + "递归层级管理" 三职责；`inferSourceLines` 用正则二次识别行类型。全量+增量两套序列化路径并存，违反单一数据源。
2. **editor 画布↔代码转换内嵌**：`graph-canvas.tsx:1599` 的 `mermaidCode` useMemo 内嵌序列化器选择 + rawCode/previousCanvas ref；实测 25 处 `setTimeout(onCanvasEdit)` 散落，出口分散。
3. **server 业务逻辑重复**：MCP 工具 `create-view.ts:91-141` 与 WS handler `ws-server.ts:149-183` 各实现一遍"保存旧视图→创建→保存新视图→广播"。

用户已确认 4 个架构决策：①全栈三层重构 ②AST 节点类型识别粒度 ③双向转换器 ④server 端统一消息总线。

---

## mermaid 官方实现对照评估

### mermaid 核心库（mermaid-develop）现状

| 维度 | mermaid flowchart 派系（jison） | mermaid 新派（Langium / architecture 等） | 我们方案 |
|------|-------------------------------|------------------------------------------|----------|
| **识别器** | jison grammar 动作内嵌，**无独立识别器，无 AST** | Langium 声明式语法，**产出显式 AST** | 拆分独立 Recognizer，产出 RecognizedBlock 流 |
| **转换器** | jison 动作直接 mutate DB，**DB = 识别+转换+状态三合一** | `populateDb` 函数独立转换 AST → DB | 独立 Converter，双向 parse/serialize |
| **组装器** | **完全不存在**（单向 code→DB→SVG） | **完全不存在** | 新增 Assembler + ContextStack |
| **层级管理** | subgraph 靠**成员名单反推**（倒序覆盖 parentDB，无栈、无父指针） | AST **显式 `in` 父指针** | 栈式组装 + parentId |
| **错误处理** | 直接抛异常 | Langium 抛 `MermaidParseError` | ErrorCollector 不中断 |

**关键证据**：
- [Diagram.ts:17-46](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/mermaid-develop/packages/mermaid/src/Diagram.ts#L17-L46) 编排入口：detectType → `parser.yy = db` → `parser.parse(text)` 直接 mutate DB
- [flow.jison:367-392](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/mermaid-develop/packages/mermaid/src/diagrams/flowchart/parser/flow.jison#L367-L392) `statement` 规则：识别+采集在 grammar 动作里同一步
- [flowDb.ts:1096-1185](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/mermaid-develop/packages/mermaid/src/diagrams/flowchart/flowDb.ts#L1096-L1185) `getData()` 倒序遍历 subGraphs 反推 parentDB（"成员名单法"）
- [architectureParser.ts:8-35](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/mermaid-develop/packages/mermaid/src/diagrams/architecture/architectureParser.ts#L8-L35) `populateDb` 独立转换器（Langium 派典范）
- [architecture.langium:35-44](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/mermaid-develop/packages/parser/src/language/architecture/architecture.langium#L35-L44) 显式 `in` 父指针

### mermaid 官方编辑器（mermaid-live-editor）现状

| 维度 | mermaid-live-editor | 我们方案 |
|------|---------------------|----------|
| **代码↔画布** | 单向：`code → mermaid.render() → SVG`，无中间模型 | 双向：`code ↔ MermaidNode/Edge 数据模型 ↔ React Flow 画布` |
| **消息机制** | 无事件总线，纯 Svelte 5 Runes 响应式 + URL hash 分享 | server 引入 MessageBus + WebSocket 双端同步 |
| **栈式思维** | 三槽位历史栈 + 语义去重键 + 不可变快照 | 状态机/历史栈可借鉴 |

**可借鉴的优秀设计（5 处）**：
1. [state.svelte.ts:144-153](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/mermaid-live-editor-develop/src/lib/util/state.svelte.ts#L144-L153) **单一写入闸门** `update(mutate)`：所有 mutation 集中入口，防漏写。→ 我们 CodeConverter 借鉴此模式
2. [state.svelte.ts:54](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/mermaid-live-editor-develop/src/lib/util/state.svelte.ts#L54) **Readonly 外部接口** `inputState: Readonly<State>`：外部只读，写必须走 `update()`。→ 我们 Store 接口设计借鉴
3. [historyState.svelte.ts:54-55](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/mermaid-live-editor-develop/src/lib/components/History/historyState.svelte.ts#L54-L55) **历史去重键** 只取语义字段（code+mermaid），排除 pan/zoom。→ 我们历史栈去重键只取 `{nodes, edges}`，排除 viewport/selection
4. [DiagramDefinition 注册表](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/mermaid-develop/packages/mermaid/src/diagram-api/types.ts#L86-L102) 插件化、可扩展。→ 我们的 Recognizer/Converter/Assembler 注册表
5. **`populateDb` 独立转换器模式**（Langium 派）→ 我们的 Converter 直接借鉴此结构

**必须避免的反模式（4 处）**：
1. mermaid `addVertex` 兼任 edge 后处理（[flowDb.ts:154-168](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/mermaid-develop/packages/mermaid/src/diagrams/flowchart/flowDb.ts#L154-L168)）：命名误导+职责混淆
2. mermaid subgraph 父子靠成员名单反推：节点归属歧义，同一节点多 subgraph 时"最后写的赢"
3. mermaid-live-editor `autoSync.ts` 命名误导：实际是渲染节流，叫 autoSync 让人以为是双向同步
4. mermaid-live-editor `setTimeout(reload, 500)` 切换 zenuml 时强制刷新：fallback 掩盖主逻辑缺陷

### 评估结论

**我们方案的定位**：补齐 mermaid 完全缺失的能力（Assembler 反序列化），并解决 mermaid 已知耦合（识别+转换+状态三合一）。三层架构 + 栈式组装 + MessageBus 是**正确方向**，对应 mermaid 的三大缺陷。

**风险评估**：
- Assembler 是 mermaid 完全没有的能力，需从零写，工作量大但无可借鉴的现成实现
- 栈式组装 vs mermaid 成员名单反推是不同范式，需重新设计 subgraph 边归属（已在决策中修复为按原始位置输出）
- jison parser 输出的是 mutate 后的 DB 状态，不是显式 AST，我们的 Recognizer 需从 jison DB 状态 + 原始行号映射提取 RecognizedBlock，是技术难点

**与 mermaid 核心库的兼容性**：我们项目已复用 mermaid jison parser（在 packages/serializer/src/parser/jison/），重构后仍复用 jison 做 lex+grammar 识别，但 jison 动作不再 mutate DB，而是产出 RecognizedBlock 流，由 Converter 接管转换。这与 mermaid 的 `parser.yy = db` 模式不同，需要在 jison 包装层做改造。

---

## 文件清单

### 1.1 serializer 包 — Recognizer/Converter/Assembler 三层

> **边界澄清**：本设计的 `recognizer/` 是 flowchart **AST 节点块**识别（vertex/edge/subgraph-open/...），与已存在的 `detector/` 目录（`detectDiagramType` @ [detector/index.ts:56](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/serializer/src/detector/index.ts#L56)，识别 flowchart/sequence/class/... 12 种图表**类型**）是不同层次的识别，二者不冲突。`detector/` 目录**保留不变**，本设计不改动。

| 文件路径 | 操作 | 职责 |
|---------|------|------|
| `packages/serializer/src/recognizer/types.ts` | 新增 | RecognizedBlock 联合类型（10+ 种 BlockType） |
| `packages/serializer/src/recognizer/flowchart-recognizer.ts` | 新增 | flowchart 识别器：jison parse + 行号映射，输出 RecognizedBlock[] |
| `packages/serializer/src/recognizer/index.ts` | 新增 | 识别器注册表 + 入口 `recognize(code, diagramType)` |
| `packages/serializer/src/converter/types.ts` | 新增 | IModelBlockConverter/ISideEffectBlockConverter 双向接口 + ConverterContext + BlockConvertResult/AssembleResult（命名修订：消除与 types.ts 全局 ParseResult/SerializeResult 冲突） |
| `packages/serializer/src/converter/flowchart/vertex-converter.ts` | 新增 | vertex RecognizedBlock ↔ MermaidNode 双向转换 |
| `packages/serializer/src/converter/flowchart/edge-converter.ts` | 新增 | edge RecognizedBlock ↔ MermaidEdge 双向转换 |
| `packages/serializer/src/converter/flowchart/subgraph-converter.ts` | 新增 | subgraph-open/close ↔ MermaidNode(isSubgraph) + parentId 栈管理 |
| `packages/serializer/src/converter/flowchart/style-converter.ts` | 新增 | classDef/class-apply/style/linkStyle ↔ metadata 双向转换 |
| `packages/serializer/src/converter/flowchart/click-converter.ts` | 新增 | click ↔ metadata.flowClickEvents 双向转换 |
| `packages/serializer/src/converter/flowchart/direction-converter.ts` | 新增 | direction ↔ canvas.direction 双向转换 |
| `packages/serializer/src/converter/flowchart/title-converter.ts` | 新增 | title/accTitle/accDescription ↔ metadata 双向转换 |
| `packages/serializer/src/converter/flowchart/index.ts` | 新增 | flowchart Converter 注册表 `Map<BlockType, BlockConverterEntry>` |
| `packages/serializer/src/converter/registry.ts` | 新增 | 通用 Converter 注册表（按 diagramType 路由） |
| `packages/serializer/src/assembler/types.ts` | 新增 | StackFrame + IContextStack + IAssembler 接口 |
| `packages/serializer/src/assembler/context-stack.ts` | 新增 | 显式栈实现：push/pop/current/currentIndent/depth |
| `packages/serializer/src/assembler/flowchart-assembler.ts` | 新增 | 基于 ContextStack + subgraphRanges 组装代码（修复跨 subgraph 边归属） |
| `packages/serializer/src/assembler/index.ts` | 新增 | Assembler 入口 `assemble(canvas, options)` 按 diagramType 路由 |
| `packages/serializer/src/types.ts` | 修改 | 删除 `MermaidNodeData` 的 `[key:string]:unknown` 索引签名，显式类型化扩展字段；新增 `BlockType` 联合类型 |
| `packages/serializer/src/parse-dispatcher.ts` | 修改 | `parseMermaid` 改走 recognize → converter.parseBlocks |
| `packages/serializer/src/serialize-dispatcher.ts` | 修改 | `serializeMermaid` 改走 converter.serialize → assembler.assemble |
| `packages/serializer/src/parser/flowchart/flowchart-parser.ts` | 修改 | 删除 `inferSourceLines`（由 block-recognizer 接管），仅保留 jison 解析核心 |
| `packages/serializer/src/serializer/flowchart/incremental-serializer.ts` | 删除 | 增量序列化路径删除（420+行），统一走 Assembler |
| `packages/serializer/src/serializer/flowchart/flowchart-serializer.ts` | 删除 | 老的扁平分阶段序列化器删除，由 flowchart-assembler 取代 |
| `packages/serializer/src/serializer/flowchart/subgraph-serializer.ts` | 删除 | 老的递归 depth 序列化器删除，由 subgraph-converter + ContextStack 取代 |
| `packages/serializer/src/serializer/flowchart/vertex-serializer.ts` | 修改 | 改为纯函数 `serializeVertex(node): string`，被 vertex-converter 复用 |
| `packages/serializer/src/serializer/flowchart/edge-serializer.ts` | 修改 | 改为纯函数 `serializeEdge(edge): string`，被 edge-converter 复用 |
| `packages/serializer/src/browser.ts` | 修改 | 导出新 API：recognize/assemble/ContextStack/BlockType；移除 incremental-serializer 导出 |

**模块边界验证**：所有新增文件均不引用 React/DOM，仅依赖 jison（已有）、`./types.js`、各 AST 类型。✅

### 1.2 editor 包 — CodeConverter/CanvasEmitter 服务

| 文件路径 | 操作 | 职责 |
|---------|------|------|
| `packages/editor/src/services/code-converter.ts` | 新增 | 独立服务：封装 parseMermaid + serializeMermaid，管理 rawCode/previousCanvas 缓存，单写入闸门模式 |
| `packages/editor/src/services/canvas-emitter.ts` | 新增 | 统一画布出口：合并 onCanvasEdit/onCanvasUpdate 为单一 emitCanvasChange |
| `packages/editor/src/services/index.ts` | 新增 | services 目录入口 |
| `packages/editor/src/graph-canvas.tsx` | 修改 | 删除 mermaidCode useMemo（[line 1599-1646](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/editor/src/graph-canvas.tsx#L1599-L1646)，含 3 分支：[拖动跳过 1601-1603](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/editor/src/graph-canvas.tsx#L1601-L1603) / [增量序列化分支 1616-1629](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/editor/src/graph-canvas.tsx#L1616-L1629)（依赖 incremental-serializer）/ [全量序列化 1640-1645](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/editor/src/graph-canvas.tsx#L1640-L1645)）+ [handleCodeChange parseMermaid :784](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/editor/src/graph-canvas.tsx#L784) + [rawCodeRef :154](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/editor/src/graph-canvas.tsx#L154) + [previousCanvasRef :160](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/editor/src/graph-canvas.tsx#L160) + [isDraggingRef :163](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/editor/src/graph-canvas.tsx#L163) + [mermaidCodeCache ref :165](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/editor/src/graph-canvas.tsx#L165)，改用 CodeConverter + CanvasEmitter；25 处 setTimeout 改为统一 emitCanvasChange |
| `packages/editor/src/sequence/sequence-canvas.tsx` | 修改 | 复用 CodeConverter + CanvasEmitter |
| `packages/editor/src/gantt-canvas.tsx` | 修改 | 复用 CodeConverter + CanvasEmitter |
| `packages/editor/src/canvas.tsx` | 修改 | 分发器调用 services |
| `packages/editor/src/types.ts` | 修改 | 合并 onCanvasEdit/onCanvasUpdate 为 onCanvasChange(payload) |
| `packages/editor/src/index.ts` | 修改 | 导出 CodeConverter/CanvasEmitter 服务 |

**模块边界验证**：services 目录仅引用 `@mermaid2aichat/serializer`，不引用 MCP/WS。✅

### 1.3 server 包 — MessageBus

| 文件路径 | 操作 | 职责 |
|---------|------|------|
| `packages/server/src/bus/types.ts` | 新增 | Operation 联合类型 + Handler 接口 + OperationContext |
| `packages/server/src/bus/message-bus.ts` | 新增 | Command Bus 实现：register + dispatch |
| `packages/server/src/bus/broadcast-emitter.ts` | 新增 | 广播发射器：emitBroadcast 通用方法 + 6 个便捷方法（内部读 store 构造 payload） |
| `packages/server/src/bus/handlers/create-view-handler.ts` | 新增 | CreateView 操作处理（统一 MCP + WS 入口） |
| `packages/server/src/bus/handlers/switch-view-handler.ts` | 新增 | SwitchView 操作处理 |
| `packages/server/src/bus/handlers/close-view-handler.ts` | 新增 | CloseView 操作处理 |
| `packages/server/src/bus/handlers/edit-canvas-handler.ts` | 新增 | EditCanvas 操作处理 |
| `packages/server/src/bus/handlers/reset-consumed-handler.ts` | 新增 | ResetConsumed 操作处理 |
| `packages/server/src/bus/handlers/edit-viewport-handler.ts` | 新增 | EditViewport 操作处理 |
| `packages/server/src/bus/handlers/rename-view-handler.ts` | 新增 | RenameView 操作处理 |
| `packages/server/src/bus/handlers/reorder-views-handler.ts` | 新增 | ReorderViews 操作处理 |
| `packages/server/src/bus/handlers/get-input-handler.ts` | 新增 | GetInput 操作处理（读取画布 + 标记已消费 + 广播，合并原 ConsumeCanvas 职责） |
| `packages/server/src/bus/handlers/list-views-handler.ts` | 新增 | ListViews 操作处理（只读查询） |
| `packages/server/src/bus/handlers/index.ts` | 新增 | Handler 注册入口 |
| `packages/server/src/bus/index.ts` | 新增 | bus 目录入口 |
| `packages/server/src/ws-server.ts` | 修改 | handleMessage 委托 MessageBus.dispatch；6 个 broadcast 方法委托 BroadcastEmitter；WsClientConnection 添加 clientId |
| `packages/server/src/workspace-registry.ts` | 修改 | WorkspaceContext 添加 loader 字段（getOrCreate 时创建，Store 和 Handler 共享同一份） |
| `packages/server/src/tools/create-view.ts` | 修改 | 删除重复业务逻辑，构造 CreateView Operation 委托 MessageBus |
| `packages/server/src/tools/get-input.ts` | 修改 | 构造 GetInput Operation 委托 MessageBus |
| `packages/server/src/tools/list-views.ts` | 修改 | 构造 ListViews Operation 委托 MessageBus |
| `packages/server/src/mcp-server.ts` | 修改 | 启动时初始化 MessageBus，注入 wsServer + registry；createSession 中注入 messageBus 到 tools |

**模块边界验证**：bus 目录引用 `@mermaid2aichat/serializer` + `./store.js` + `./persistence.js`，不引用 React。✅

### 1.4 web-editor + vscode-extension（双端同步）

| 文件路径 | 操作 | 职责 |
|---------|------|------|
| `packages/web-editor/src/App.tsx` | 修改 | 切换到统一 onCanvasChange 出口 |
| `packages/vscode-extension/webview/src/App.tsx` | 修改 | 同步 web-editor 改动 |
| `packages/vscode-extension/src/panel-manager.ts` | 修改 | 同步乐观更新逻辑 |
| `packages/vscode-extension/src/ws-client.ts` | 修改 | 同步消息类型定义（本次无协议变更，仅类型对齐） |

---

## 调用路径

### 正向（代码 → 画布）

```
CodeEditor.onCodeChange
  → graph-canvas handleCodeChange
  → CodeConverter.codeToCanvas(code)  [editor 包内单写入闸门]
    → parseMermaid(code, options)  [跨包：editor → serializer]
      → detectDiagramType(code) → DiagramType
      → RecognizerRegistry.recognize(code, diagramType)
        → FlowchartRecognizer.recognize
          → preprocessCode(code)  // 清理 frontmatter/指令/注释，行号一致
          → flowJisonParser.parse(processedCode)  // 复用 mermaid jison
          → buildBlockStream(jisonState, originalCode) → RecognizedBlock[]
      → ConverterRegistry.parseBlocks(blocks, diagramType)
        → FlowchartConverterRegistry.parseBlocks
          → 按 blockType 分发到对应 Converter.parseBlock()
            vertex-converter → MermaidNode
            edge-converter → MermaidEdge
            subgraph-converter → MermaidNode(isSubgraph) + parentId
            style-converter → metadata.flowClassDefs / node.data.styles
            click-converter → metadata.flowClickEvents
            direction-converter → canvas.direction
            title-converter → metadata.title/accTitle/accDescription
        → GraphCanvasState { diagramType, nodes, edges, direction, metadata, rawCode }
    → CodeConverter 缓存 rawCode → 返回 GraphCanvasState
  → applyCanvasChange({ nodes, edges, layout: true })
  → React Flow 渲染
```

**验证**：无断裂（CodeConverter 唯一入口）；无死循环（单向数据流）；单一数据源（rawCode 缓存由 CodeConverter 独占）。

### 逆向（画布 → 代码）

```
React Flow onNodesChange/onEdgesChange/onConnect
  → applyCanvasChange
  → CanvasEmitter.emitCanvasChange(snapshot)
    → CodeConverter.canvasToCode(canvas)  [editor 包内]
      → serializeMermaid(canvas)  [跨包：editor → serializer]
        → ConverterRegistry.serialize(canvas, diagramType)
          → FlowchartConverterRegistry.serialize
            → 遍历 canvas.nodes/edges/metadata，按 blockType 调用 Converter.serializeBlock()
              → RecognizedBlock[]（含 rawText，由 Converter 生成；原始顺序）
        → Assembler.assemble(blocks, options)  [P1-5 修订：diagramType 在入口 assemble(canvas) 层路由]
          → FlowchartAssembler.assemble
            → ContextStack stack = new ContextStack()
            → 遍历 blocks:
                subgraph-open → stack.push({indent: +2, subgraphId}) + 输出 "subgraph id[title]"
                subgraph-close → stack.pop() + 输出 "end"
                vertex/edge/style/click/direction/title → 输出 indent + block.rawText（严重-3 决策：统一用 rawText）
                edge → 从 MermaidEdgeData.subgraphId 判断输出到对应 subgraph 内部，顶层 subgraphId 输出到顶层（决策3 + P1-6 方案B，替代原 sourceLine 行号范围方案）
            → 返回 mermaid 代码字符串（保留缩进与顺序格式；注释/空行在 model 中转阶段丢失，决策14）
      → CodeConverter 更新 rawCode 缓存
    → onCanvasChange(payload)  [统一出口]
      → App.tsx 乐观更新本地 state
      → 发送 WsClientMessage { type: 'canvas_edit', payload: CanvasState }
        ↓ [跨进程边界：WebSocket]
        WsServer 收到 canvas_edit
          → 构造 EditCanvasOperation
          → MessageBus.dispatch(op)
            → EditCanvasHandler.handle
              → store.updateActiveCanvas(payload)
              → consumedReducer(consumed, { type: 'CANVAS_EDIT' })
              → BroadcastEmitter.emitBroadcast('canvas_update', workspaceRoot, excludeClient=sender)
                → 其他客户端收到 canvas_update → 更新本地 state
```

**验证**：无断裂（CodeConverter 唯一序列化入口）；无死循环（服务端广播排除发送方）；单一数据源（rawCode 缓存独占）。

### MCP/WS 统一（MessageBus 分发）

```
路径 A：MCP 工具调用
  MCP Server 收到 create_view
  → create-view.ts handler
  → 构造 CreateViewOperation（不再直接操作 Store）
  → MessageBus.dispatch(op)

路径 B：WS 消息
  WsClientConnection.handleMessage(buffer)
  → JSON.parse → WsClientMessage
  → 构造 Operation（如 EditCanvasOperation）
  → MessageBus.dispatch(op)

路径 A + B 汇合：MessageBus 分发
  → 根据 operation.type 查找 Handler
  → handler.handle(op, context)
    context = { store, persistence, broadcastEmitter, workspaceRoot, loader }
  → Handler 内部:
      1. 操作 Store（store.updateActiveCanvas / store.createView / ...）
      2. 操作 persistence（await persistence.saveViewContent(...)）
      3. 触发广播（broadcastEmitter.emitBroadcast(...)）
  → 返回 OperationResult（成功/失败 + 数据）
  → MCP handler 格式化为 JSON 返回给 AI
     或 WS handler 不返回（已通过广播通知）
```

**验证**：无断裂（所有业务逻辑统一在 Handler）；无死循环（Handler 不再触发新 Operation）；单一数据源（Store 操作仅通过 Handler，禁止 tools/ws-server 直接操作 Store）。

---

## 接口签名

### serializer — Recognizer 层

```typescript
// packages/serializer/src/recognizer/types.ts

/** flowchart AST 节点块类型枚举 */
export type FlowchartBlockType =
  | 'vertex' | 'edge' | 'subgraph-open' | 'subgraph-close'
  | 'classDef' | 'class-apply' | 'style' | 'linkStyle' | 'click'
  | 'direction' | 'title' | 'accTitle' | 'accDescription'
  | 'comment' | 'blank';

/** 识别块基接口 */
export interface RecognizedBlock {
  readonly type: FlowchartBlockType;
  /** 原始行号（0-based，对应 rawCode；决策10 方案B 适配器下 jison 不提供行号，可能为 undefined） */
  readonly sourceLine: number | undefined;
  /** 原始行文本（保留格式，用于 Assembler 还原） */
  readonly rawText: string;
  /** 缩进级别（subgraph 嵌套深度，由 Recognizer 推断） */
  readonly indent: number;
}

/** vertex 识别块 */
export interface VertexBlock extends RecognizedBlock {
  readonly type: 'vertex';
  readonly nodeId: string;
  /** 节点标签文本（A[Hello] 中的 Hello，对齐 FlowVertex.text） */
  readonly label: string | undefined;
  /** 标签类型（markdown 标签语法 <|...|>，对齐 FlowVertex.labelType） */
  readonly labelType: FlowLabelType | undefined;
  /** 形状类型（A[] → rect, A() → rounded, 等；对齐 FlowVertex.type / MermaidShapeType） */
  readonly shape: MermaidShapeType | undefined;
  /** 内联样式（vertex 定义时附带的 style 语句，通常为空，对齐 FlowVertex.styles） */
  readonly inlineStyles: readonly string[];
  /** 内联 class（vertex 定义时附带，如 A[Hello]:::className，对齐 FlowVertex.classes） */
  readonly inlineClasses: readonly string[];
  /** 节点方向（vertex 定义时附带，通常为空，方向多由 subgraph 继承，对齐 FlowVertex.dir；类型对齐决策6 data.dir） */
  readonly dir: FlowchartDirection | undefined;
  /** 节点属性（A[|field:value|Hello] 语法，对齐 FlowVertex.props） */
  readonly props: Readonly<Record<string, unknown>> | undefined;
}

/** edge 识别块 */
export interface EdgeBlock extends RecognizedBlock {
  readonly type: 'edge';
  readonly sourceId: string;
  readonly targetId: string;
  /** 行内是否同时定义了 source 顶点（A[Hello] --> B） */
  readonly hasSourceVertexDef: boolean;
  /** 行内是否同时定义了 target 顶点（A --> B[World]） */
  readonly hasTargetVertexDef: boolean;
  /** 边样式（线型 × 箭头头类型，对应 MermaidEdgeStyle） */
  readonly edgeStyle: MermaidEdgeStyle;
  /** 边标签文本（A -->|label| B 中的 label） */
  readonly label: string | undefined;
  /** 标签类型（对齐 FlowEdge.labelType，markdown/string/text 三种；P1-1 修订，从 'markdown'|undefined 改为 FlowLabelType|undefined） */
  readonly labelType: FlowLabelType | undefined;
  /** 边长度（影响布局，A ---|5| B 中的 5） */
  readonly length: number | undefined;
  /** 显式边 ID（用于 linkStyle 索引定位，A ---|edgeId:label| B） */
  readonly edgeId: string | undefined;
  /** 行内 class 简写应用的 class 名列表（A --> B:::className 语法，对齐 FlowEdge.classes；非 class-apply 语法，class-apply 是独立 ClassApplyBlock） */
  readonly classNames: readonly string[];
  /**
   * subgraphId 已移到 MermaidEdgeData.subgraphId（P1-6 方案B）。
   * 由 Converter.parseBlock(EdgeBlock, ctx) 时从 ctx.currentParent() 读取栈顶 subgraphId 设置到 MermaidEdgeData.subgraphId。
   * 原因：jison addSubGraph 在子内容解析完后调用（顺序倒置），需 pendingStack 机制回溯包装，
   * subgraphId 在 EdgeBlock 层无法准确推断，放到 MermaidEdgeData 由 Converter 在 parse 时设置更准确。
   * 详见决策11 pendingStack 机制。
   */
}

/** subgraph 开启块 */
export interface SubgraphOpenBlock extends RecognizedBlock {
  readonly type: 'subgraph-open';
  readonly subgraphId: string;
  /** subgraph 标题（无显式标题时为空字符串，Converter 序列化时若 title 为空则输出 `subgraph id` 不带 [title]） */
  readonly title: string;
  readonly classNames: readonly string[];
  readonly hasExplicitDir: boolean;
  /** subgraph 方向（对齐 FlowSubGraph.dir，类型对齐决策6 data.dir） */
  readonly dir: FlowchartDirection | undefined;
}

/** subgraph 关闭块 */
export interface SubgraphCloseBlock extends RecognizedBlock {
  readonly type: 'subgraph-close';
  /** 关闭的 subgraph ID（与对应 SubgraphOpenBlock.subgraphId 匹配，用于 LIFO 校验） */
  readonly subgraphId: string;
}

// === 指令型 block（parse 时通过 ctx.updateNode/updateEdge 应用副作用，serialize 由 ConverterRegistry.serialize 扫描产出）===

/** class 应用块（class nodeId className 或 class A,B,C className；mermaid idString 支持 COMMA，Recognizer 从 idString 拆分为 nodeIds） */
export interface ClassApplyBlock extends RecognizedBlock {
  readonly type: 'class-apply';
  /** 目标节点 ID 列表（从 idString 按 COMMA 拆分，可能多个） */
  readonly nodeIds: readonly string[];
  /** 应用的 class 名 */
  readonly className: string;
}

/** 节点样式块（style nodeId fill:#fff，支持多目标 style A,B fill:#fff；mermaid idString 支持 COMMA，Recognizer 从 idString 拆分为 nodeIds） */
export interface StyleBlock extends RecognizedBlock {
  readonly type: 'style';
  /** 目标节点 ID 列表（从 idString 按 COMMA 拆分，可能多个） */
  readonly nodeIds: readonly string[];
  /** 样式字符串列表（原始格式，Converter parse 时通过 ctx.updateNode 应用到 MermaidNodeData.styles） */
  readonly styles: readonly string[];
}

/** linkStyle 目标边标识（mermaid jison 只支持 default 和数字索引列表，不支持 edgeId；证据见 flow.jison:562-575） */
export type LinkStyleTarget =
  | { kind: 'default' }
  | { kind: 'indices'; indices: readonly number[] };

/** 边样式块（linkStyle default stroke:#f00 / linkStyle 0,1,2 stroke:#f00 / linkStyle 0 interpolate basis stroke:#f00） */
export interface LinkStyleBlock extends RecognizedBlock {
  readonly type: 'linkStyle';
  /** 目标边标识（判别联合，编译器保证分支覆盖；中等-1 修订，从 number|string 改为 LinkStyleTarget） */
  readonly target: LinkStyleTarget;
  /** 样式字符串列表（原始格式，Converter parse 时通过 ctx.updateEdge 应用到 MermaidEdgeData.styles） */
  readonly styles: readonly string[];
  /** 插值方式（对齐 INTERPOLATE 语法，如 linkStyle 0 interpolate basis stroke:#f00；关键修正-1 新增） */
  readonly interpolate: string | undefined;
}

// === 全局指令型 block（parse 时通过 ctx.metadataCollector 累积，serialize 由 ConverterRegistry.serialize 从 metadata 扫描产出）===

/** classDef 定义块（classDef className fill:#fff,stroke:#000） */
export interface ClassDefBlock extends RecognizedBlock {
  readonly type: 'classDef';
  readonly className: string;
  /** 样式字符串列表（原始格式，对齐 FlowClassDefInfo.styles，如 ["fill:#fff", "stroke:#000"]） */
  readonly styles: readonly string[];
  /** 文本样式字符串列表（color 相关，对齐 FlowClassDefInfo.textStyles） */
  readonly textStyles: readonly string[];
}

/** click 事件块（click nodeId callback "tooltip" / click nodeId href "url"） */
export interface ClickBlock extends RecognizedBlock {
  readonly type: 'click';
  readonly nodeId: string;
  /** 回调函数名 */
  readonly functionName: string | undefined;
  /** 回调函数参数 */
  readonly functionArgs: string | undefined;
  /** href 链接 */
  readonly link: string | undefined;
  /** 链接 target */
  readonly linkTarget: string | undefined;
  /** tooltip */
  readonly tooltip: string | undefined;
}

/** 方向块（direction TB） */
export interface DirectionBlock extends RecognizedBlock {
  readonly type: 'direction';
  readonly dir: FlowchartDirection;
}

/** 图表标题块（title xxx） */
export interface TitleBlock extends RecognizedBlock {
  readonly type: 'title';
  readonly title: string;
}

/** 无障碍标题块（accTitle: xxx） */
export interface AccTitleBlock extends RecognizedBlock {
  readonly type: 'accTitle';
  readonly accTitle: string;
}

/** 无障碍描述块（accDescription: xxx） */
export interface AccDescriptionBlock extends RecognizedBlock {
  readonly type: 'accDescription';
  readonly accDescription: string;
}

// === 格式保留型 block（parse 时无 model 产出，Assembler 原样输出 rawText）===

/** 注释块（%% comment） */
export interface CommentBlock extends RecognizedBlock {
  readonly type: 'comment';
  /** 注释内容（不含 %% 前缀，Assembler 输出时还原） */
  readonly text: string;
}

/** 空行块 */
export interface BlankBlock extends RecognizedBlock {
  readonly type: 'blank';
}

/** 识别结果（联合类型） */
export type FlowchartRecognizedBlock =
  | VertexBlock | EdgeBlock | SubgraphOpenBlock | SubgraphCloseBlock
  | ClassDefBlock | ClassApplyBlock | StyleBlock | LinkStyleBlock | ClickBlock
  | DirectionBlock | TitleBlock | AccTitleBlock | AccDescriptionBlock
  | CommentBlock | BlankBlock;
```

```typescript
// packages/serializer/src/recognizer/index.ts

/** 识别器接口 */
export interface IBlockRecognizer {
  /**
   * 识别代码产出 block 流。
   * 忠实产出全部 block（含注释/空行），不做过滤；过滤/格式选项由 Assembler 承担，故无 options 参数（轻微-1）。
   * recognize 入口的 diagramType 仅用于 Registry 路由，不透传给具体 recognizer。
   */
  recognize(code: string): readonly FlowchartRecognizedBlock[];
}

/** 识别器注册表 */
export interface RecognizerRegistry {
  /** 获取识别器；未注册的 diagramType 返回 undefined，由调用方（parse-dispatcher）回退到老路径（决策7；轻微-3） */
  get(diagramType: DiagramType): IBlockRecognizer | undefined;
}

/** 识别入口 */
export function recognize(
  code: string,
  diagramType: DiagramType,
): readonly FlowchartRecognizedBlock[];
```

### serializer — Converter 层

```typescript
// packages/serializer/src/converter/types.ts

/**
 * 有 model 的双向块转换器（1:1 映射）
 *
 * 适用于 VertexBlock/EdgeBlock/SubgraphOpenBlock 三种产出型 block：
 * - parseBlock: 从 block 产出 model（MermaidNode/MermaidEdge），或 null（无主产出）
 * - serializeBlock: 从 model 产出 block（含 rawText 字段，由 Converter 生成），或 null
 *
 * 严重-1 修订：从单一 IBlockConverter<TBlock, TModel> 拆分，
 * 12 种无 model 的 block（SubgraphClose/指令型/全局/格式保留）改用 ISideEffectBlockConverter，
 * 消除"无 model 的 block 强制绑定 TModel + 实现无意义的 serializeBlock"的接口契约矛盾。
 */
export interface IModelBlockConverter<TBlock extends RecognizedBlock, TModel> {
  /** parse：返回产出的 model，或 null（无主产出） */
  parseBlock(block: TBlock, context: ConverterContext): TModel | null;
  /** serialize：从 model 产出 block（含 rawText 字段，由 Converter 生成），或 null */
  serializeBlock(model: TModel, context: ConverterContext): TBlock | null;
}

/**
 * 无 model 的副作用型块转换器（仅 parse 方向）
 *
 * 适用于 12 种无 model 的 block：
 * - SubgraphCloseBlock: parse 时 ctx.popParent()
 * - 指令型 ClassApplyBlock/StyleBlock/LinkStyleBlock: parse 时通过 ctx.updateNode/updateEdge 应用副作用
 * - 全局指令型 ClassDefBlock/ClickBlock/DirectionBlock/TitleBlock/AccTitleBlock/AccDescriptionBlock: parse 时通过 ctx.metadataCollector 累积
 * - 格式保留型 CommentBlock/BlankBlock: parse 时无副作用，仅 Assembler 输出 rawText
 *
 * ClickBlock 路径决策15（仅 metadata 累积）：ClickConverter 仅调用 metadataCollector.addClickEvent，
 * 不再调用 ctx.updateNode 设置节点字段（tooltip/clickUrl/clickCallback/linkTarget/haveCallback）。
 * 节点字段由渲染层从 metadata.flowClickEvents/flowTooltips 读取（消除数据冗余，单一数据源）。
 *
 * serialize 方向：由 ConverterRegistry.serialize 扫描 canvas 全局产出 block（含 rawText），不走 1:1 serializeBlock。
 */
export interface ISideEffectBlockConverter<TBlock extends RecognizedBlock> {
  /** parse：执行副作用（更新 ctx 状态），无返回值 */
  parseBlock(block: TBlock, context: ConverterContext): void;
  // 无 serializeBlock 方法 — serialize 由 ConverterRegistry.serialize 扫描产出
}

/**
 * 转换上下文（跨 Converter 共享状态，parse 时可变）
 *
 * 严重-2 修订：提供受控方法收敛副作用，明确责任主体。
 * ConverterRegistry.parseBlocks 只负责按 type 分发，不触碰栈/index；
 * 各 Converter 调用对应受控方法执行副作用，责任主体明确，避免重复执行或遗漏执行。
 *
 * P1-2 修订：edgesIndex 重构为 edges + edgesById，支持 linkStyle 数字索引定位。
 */
export interface ConverterContext {
  // === parentStack 受控方法（parse 时 SubgraphOpenConverter.pushParent / SubgraphCloseConverter.popParent）===
  pushParent(subgraphId: string): void;
  popParent(): string | undefined;
  /** 获取栈顶 subgraphId（顶层为 undefined；EdgeConverter.parseBlock 时读取设置到 MermaidEdgeData.subgraphId，P1-6 方案B） */
  currentParent(): string | undefined;

  // === nodes 受控方法 ===
  /**
   * 注册新节点（VertexConverter/SubgraphOpenConverter.parseBlock 时调用）
   *
   * 决策17 merge 语义：若 nodeId 已存在则按字段优先级 merge（后定义的非 undefined 字段覆盖前定义的），
   * 对齐 mermaid FlowDB.addVertex 行为。支持 `A[Hello] --> A[World]` 这种边定义时顺便更新节点标签的场景。
   */
  registerNode(node: MermaidNode): void;
  /** 更新已有节点（StyleConverter/ClassApplyConverter.parseBlock 时调用） */
  updateNode(nodeId: string, mutate: (node: MermaidNode) => void): void;
  /** 获取节点（只读访问） */
  getNode(nodeId: string): MermaidNode | undefined;

  // === edges 受控方法（P1-2 修订：edges + edgesById 支持 linkStyle 数字索引定位）===
  /** 注册新边（EdgeConverter.parseBlock 时调用） */
  registerEdge(edge: MermaidEdge): void;
  /** 按数字索引更新边（LinkStyleConverter.parseBlock 时调用，target.kind === 'indices'） */
  updateEdgeByIndex(index: number, mutate: (edge: MermaidEdge) => void): void;
  /** 更新所有边（LinkStyleConverter.parseBlock 时调用，target.kind === 'default'） */
  updateAllEdges(mutate: (edge: MermaidEdge) => void): void;
  /** 获取边列表（只读访问，serialize 方向用） */
  getEdges(): readonly MermaidEdge[];

  // === 元数据收集器（全局指令型 block 累积）===
  metadataCollector: IMetadataCollector;
}

/** 元数据收集器（承载全局指令型 block 的累积） */
export interface IMetadataCollector {
  /** classDef 定义（classDef className fill:#fff,stroke:#000） */
  addClassDef(info: FlowClassDefInfo): void;
  /** click 事件（click nodeId callback "tooltip"） */
  addClickEvent(event: FlowClickEvent): void;
  /** 图表方向（direction TB） */
  setDirection(dir: FlowchartDirection): void;
  /** 图表标题（title xxx） */
  setTitle(title: string): void;
  /** 无障碍标题（accTitle: xxx） */
  setAccTitle(accTitle: string): void;
  /** 无障碍描述（accDescription: xxx） */
  setAccDescription(desc: string): void;
  /**
   * 默认边样式与插值（linkStyle default stroke:#f00 / linkStyle default interpolate basis stroke:#f00）
   *
   * 决策16 签名扩展：一次调用同时处理 styles 和 interpolate，对应 GraphMetadata.flowDefaultStyle + flowDefaultInterpolate。
   * 对应 LinkStyleBlock.target.kind === 'default' 的完整处理路径。
   * - styles: 样式字符串列表，累积到 metadata.flowDefaultStyle
   * - interpolate: 插值算法名（可选，对齐 INTERPOLATE 语法），累积到 metadata.flowDefaultInterpolate
   */
  setLinkStyleDefault(styles: readonly string[], interpolate?: string): void;
  /** 构建最终 GraphMetadata（不可变快照） */
  build(): GraphMetadata;
}

/** 块转换结果（中等-4 修订：显式定义；命名修订：从 ParseResult 改为 BlockConvertResult，消除与 types.ts:1508 全局 ParseResult 冲突） */
export interface BlockConvertResult {
  readonly canvas: CanvasState;
  readonly errors: readonly BlockConvertError[];
}

/** 组装结果（中等-4 修订：显式定义；命名修订：从 SerializeResult 改为 AssembleResult，消除与 types.ts:1518 全局 SerializeResult 冲突） */
export interface AssembleResult {
  readonly code: string;
  readonly errors: readonly AssembleError[];
}

/** 块转换错误（不中断，由 ErrorCollector 收集；命名修订：从 ParseError 改为 BlockConvertError，与全局行/列错误区分） */
export interface BlockConvertError {
  readonly block: FlowchartRecognizedBlock;
  readonly message: string;
}

/** 组装错误（命名修订：从 SerializeError 改为 AssembleError） */
export interface AssembleError {
  readonly message: string;
}
```

```typescript
// packages/serializer/src/converter/registry.ts

/**
 * ConverterRegistry 注册表 value 类型（中等-6 修订：判别 union 收窄分发）
 *
 * 分发时 switch(entry.type) + 类型收窄，编译器保证类型安全：
 * - 'vertex' → IModelBlockConverter<VertexBlock, MermaidNode>
 * - 'edge' → IModelBlockConverter<EdgeBlock, MermaidEdge>
 * - 'subgraph-open' → IModelBlockConverter<SubgraphOpenBlock, MermaidNode>
 * - 其他 12 种 → ISideEffectBlockConverter<对应 Block>
 */
export type BlockConverterEntry =
  | { type: 'vertex'; converter: IModelBlockConverter<VertexBlock, MermaidNode> }
  | { type: 'edge'; converter: IModelBlockConverter<EdgeBlock, MermaidEdge> }
  | { type: 'subgraph-open'; converter: IModelBlockConverter<SubgraphOpenBlock, MermaidNode> }
  | { type: 'subgraph-close'; converter: ISideEffectBlockConverter<SubgraphCloseBlock> }
  | { type: 'classDef'; converter: ISideEffectBlockConverter<ClassDefBlock> }
  | { type: 'class-apply'; converter: ISideEffectBlockConverter<ClassApplyBlock> }
  | { type: 'style'; converter: ISideEffectBlockConverter<StyleBlock> }
  | { type: 'linkStyle'; converter: ISideEffectBlockConverter<LinkStyleBlock> }
  | { type: 'click'; converter: ISideEffectBlockConverter<ClickBlock> }
  | { type: 'direction'; converter: ISideEffectBlockConverter<DirectionBlock> }
  | { type: 'title'; converter: ISideEffectBlockConverter<TitleBlock> }
  | { type: 'accTitle'; converter: ISideEffectBlockConverter<AccTitleBlock> }
  | { type: 'accDescription'; converter: ISideEffectBlockConverter<AccDescriptionBlock> }
  | { type: 'comment'; converter: ISideEffectBlockConverter<CommentBlock> }
  | { type: 'blank'; converter: ISideEffectBlockConverter<BlankBlock> };

export interface ConverterRegistry {
  /**
   * parse：按 blockType 分发到对应 Converter.parseBlock（P1-3 修订：职责明确）
   * - 产出型 block（vertex/edge/subgraph-open）→ IModelBlockConverter.parseBlock → model（累加到 ctx）
   * - 副作用型 block → ISideEffectBlockConverter.parseBlock → void（副作用通过 ctx 受控方法承载）
   * - ConverterRegistry.parseBlocks 只负责按 type 分发，不触碰栈/index（严重-2 决策）
   * 返回 BlockConvertResult { canvas, errors }
   */
  parseBlocks(
    blocks: readonly FlowchartRecognizedBlock[],
    diagramType: DiagramType,
  ): BlockConvertResult;

  /**
   * serialize：从 canvas 产出所有 blocks（P1-3 修订：职责明确）
   * - 产出型 block（vertex/edge/subgraph-open）→ IModelBlockConverter.serializeBlock（从 model 产出 block，含 rawText）
   * - 副作用型 block（指令型/全局）→ 扫描 canvas.nodes/edges/metadata 产出 block（含 rawText）
   * - SubgraphOpenBlock/SubgraphCloseBlock → 按 parentId 分组深度优先遍历产出（P1-4 修订）
   * - 格式保留型（comment/blank）→ serialize 方向不产出（model 中转阶段丢失，preserveIndent 不承诺保留，严重-4 决策）
   * 返回 blocks（含 rawText，由 Converter 生成；严重-3 决策）
   */
  serialize(
    canvas: CanvasState,
    diagramType: DiagramType,
  ): readonly FlowchartRecognizedBlock[];
}
```

### serializer — Assembler 层

```typescript
// packages/serializer/src/assembler/types.ts

/** 栈帧（简化版，删除冗余 blockType 字段） */
export interface StackFrame {
  /** 当前缩进级别（空格数） */
  readonly indent: number;
  /** 当前所属 subgraph ID（顶层为 undefined） */
  readonly subgraphId: string | undefined;
}

/** ContextStack 接口 */
export interface IContextStack {
  current(): StackFrame;
  currentIndent(): string;
  push(frame: StackFrame): void;
  pop(): StackFrame;
  depth(): number;
}

/** Assembler 接口 */
export interface IAssembler {
  /**
   * 组装 blocks 为代码字符串（P1-5 修订：签名统一，加 options 参数）
   * - 仅做文本拼接（indent + rawText），不做 model 转换
   * - SubgraphOpenBlock → push stack + 输出 "subgraph id[title]"
   * - SubgraphCloseBlock → pop stack + 输出 "end"
   * - 其他 block → 输出 indent + block.rawText（严重-3 决策：统一用 rawText）
   */
  assemble(
    blocks: readonly FlowchartRecognizedBlock[],
    options?: AssembleOptions,
  ): string;
}
```

```typescript
// packages/serializer/src/assembler/types.ts
// 注：AssembleOptions 从 index.ts 移到 types.ts，原因：IAssembler.assemble 签名引用
// AssembleOptions，若 AssembleOptions 在 index.ts 而 IAssembler 在 types.ts 会产生循环依赖。

export interface AssembleOptions {
  /**
   * 是否保留缩进与顺序格式，默认 true（严重-4 修订：从 preserveFormat 收缩语义）
   * - 保留：subgraph 嵌套缩进、block 输出顺序
   * - 不保留：扁平输出（调试用）
   * 注意：注释/空行在 model 中转阶段丢失，serialize 方向不还原（决策14）
   */
  readonly preserveIndent: boolean;
}

// packages/serializer/src/assembler/index.ts

/**
 * 入口：canvas → code（P1-5 修订：签名统一）
 * 内部调用 ConverterRegistry.serialize(canvas) → blocks，再 IAssembler.assemble(blocks) → code
 * 返回 AssembleResult { code, errors }
 *
 * P2-2 修订（错误处理对齐 parseBlocks 模式）：
 *   - serialize 方向输入是 model（已过 parse 校验），LIFO 不配对是程序错误（不可恢复）
 *   - 不 catch，让 throw 暴露 bug（对齐 parseBlocks 的 throw err 模式）
 *   - errors 数组保留为 []（预留接口，目前无"非致命错误"场景）
 */
export function assemble(
  canvas: CanvasState,
  options?: AssembleOptions,
): AssembleResult;
```

### editor — CodeConverter 服务

```typescript
// packages/editor/src/services/code-converter.ts

/** 画布↔代码转换服务（单写入闸门模式） */
export interface CodeConverter {
  /** 代码 → 画布状态 */
  codeToCanvas(code: string): ParseResult;
  /** 画布状态 → 代码 */
  canvasToCode(canvas: CanvasState): SerializeResult;
  /** 重置缓存（图表类型切换时调用） */
  resetCache(): void;
}

export function createCodeConverter(): CodeConverter;
```

```typescript
// packages/editor/src/services/canvas-emitter.ts

/** 画布变更快照（统一出口） */
export interface CanvasChangePayload {
  readonly snapshot: CanvasSnapshot;
  /** 完整 CanvasState（类型切换/数据图表类型时提供） */
  readonly fullState?: CanvasState;
  /**
   * 序列化后的 mermaid 代码（Stage 7 决策修订 2026-06-30）。
   *
   * 原 CanvasChangePayload 无 mermaid 字段，但调用路径要求 emitCanvasChange 内部
   * 调用 canvasToCode 生成 mermaid — 接口与路径矛盾。
   * 决策修订：payload 携带 mermaid 字段，由 emitCanvasChange 内部生成并传出，
   * App.tsx 既广播又喂 CodeEditor。单向数据流，无 ref 依赖。
   */
  readonly mermaid: string;
}

/** 画布发射器接口 */
export interface CanvasEmitter {
  emitCanvasChange(payload: CanvasChangePayload): void;
}

export function createCanvasEmitter(
  onCanvasChange: (payload: CanvasChangePayload) => void,
  codeConverter: CodeConverter,
): CanvasEmitter;
```

**Stage 7 决策修订（2026-06-30，3 个未明确决策点）**：

1. **mermaidCode 来源**：扩展 CanvasChangePayload 增加 `readonly mermaid: string` 字段。emitCanvasChange 内部调用 `codeConverter.canvasToCode(canvas)` 生成 mermaid，通过 payload 传给 App.tsx。GraphCanvas 删除 mermaidCode useMemo，CodeEditor 不再由 GraphCanvas 直接喂值（改由 App.tsx 从 payload 传入）。

2. **CodeConverter/CanvasEmitter 实例归属**：GraphCanvas/SequenceCanvas/GanttCanvas 内部 `useRef(createCodeConverter())` 创建，生命周期与组件一致。组件卸载时缓存自动清除。`resetCache()` 在 diagramType 切换时调用。

3. **22 处 setTimeout 消除**：重构为调用方同步构造 snapshot 传入 emitCanvasChange。每个 handler 先计算新 nodes/edges 数组（不用 setNodes 函数式更新），再 setNodes(新数组)，再同步构造 snapshot 调用 emitCanvasChange。消除 setTimeout(0) 依赖，数据流更清晰。getCanvasSnapshot() 函数删除（不再从 ref 读取）。

**Stage 7 文件清单（实际执行）**：

| 文件路径 | 操作 | 职责 |
|---------|------|------|
| `packages/editor/src/services/code-converter.ts` | 新增 | CodeConverter 接口 + createCodeConverter 工厂（管理 rawCode/previousCanvas 缓存） |
| `packages/editor/src/services/canvas-emitter.ts` | 新增 | CanvasEmitter 接口 + createCanvasEmitter 工厂 + CanvasChangePayload 类型（含 mermaid 字段） |
| `packages/editor/src/services/index.ts` | 新增 | services 目录入口 |
| `packages/editor/src/graph-canvas.tsx` | 修改 | 删除 mermaidCode useMemo + 4 个 ref + 22 处 setTimeout + applyIncrementalChanges import；改用 CodeConverter + CanvasEmitter；同步构造 snapshot |
| `packages/editor/src/sequence/sequence-canvas.tsx` | 修改 | 复用 CodeConverter + CanvasEmitter |
| `packages/editor/src/gantt-canvas.tsx` | 修改 | 删除 onCanvasUpdate prop + SpecializedShell 包装；通过 useCanvasChange hook 获取回调 |
| `packages/editor/src/canvas.tsx` | 修改 | 分发器适配新 onCanvasChange 出口；删除 onCanvasUpdate 字段；数据图表/gantt 分支统一用 SpecializedShell 包装 |
| `packages/editor/src/types.ts` | 修改 | 合并 onCanvasEdit/onCanvasUpdate 为 onCanvasChange(payload: CanvasChangePayload) |
| `packages/editor/src/index.ts` | 修改 | 导出 CodeConverter/CanvasEmitter/CanvasChangePayload 服务 |
| `packages/editor/src/specialized/shared/specialized-context.ts` | 新增 | CanvasChangeContext + useCanvasChange hook（renderer 通过 Context 获取 handleCanvasChange） |
| `packages/editor/src/specialized/shared/specialized-shell.tsx` | 修改 | 持有 CodeConverter + CanvasEmitter，通过 Context 暴露 handleCanvasChange；删除 serializeMermaid/parseMermaid 直接调用；删除 mermaidCode useMemo |
| `packages/editor/src/specialized/types.ts` | 修改 | 删除 onCanvasUpdate 字段（renderer 通过 Context 获取 handleCanvasChange） |
| `packages/editor/src/specialized/pie-renderer.tsx` | 修改 | 删除 onCanvasUpdate prop + SpecializedShell 包装；通过 useCanvasChange 获取回调 |
| `packages/editor/src/specialized/quadrant-renderer.tsx` | 修改 | 同 pie-renderer |
| `packages/editor/src/specialized/timeline-renderer.tsx` | 修改 | 同 pie-renderer |
| `packages/editor/src/specialized/xychart-renderer.tsx` | 修改 | 同 pie-renderer |


**Stage 8 执行记录（server MessageBus，2026-06-30 完成）**：

Stage 8 拆分为 4 个子阶段执行：8.1 bus 基础设施 + 8.2 Handler 实现 + 8.3 改造现有代码 + 8.4 验证。

| 文件路径 | 操作 | 职责 |
|---------|------|------|
| `packages/server/src/bus/types.ts` | 新增 | Operation 联合类型（10 种）+ OperationContext 接口 + IOperationHandler 接口 + OperationResult 类型 |
| `packages/server/src/bus/broadcast-emitter.ts` | 新增 | BroadcastEmitter 接口 + createBroadcastEmitter 工厂 + WsBroadcastPort 接口（打破 WsServer ↔ BroadcastEmitter 循环依赖） |
| `packages/server/src/bus/message-bus.ts` | 新增 | MessageBus 接口 + createMessageBus 工厂（dispatch 委托 Handler） |
| `packages/server/src/bus/handlers/*.ts` | 新增 | 10 个 Handler（CreateView/SwitchView/CloseView/EditCanvas/ResetConsumed/EditViewport/RenameView/ReorderViews/GetInput/ListViews） |
| `packages/server/src/bus/handlers/index.ts` | 新增 | registerHandlers 注册所有 Handler |
| `packages/server/src/bus/index.ts` | 新增 | bus 目录公共 API 入口 |
| `packages/server/src/workspace-registry.ts` | 修改 | WorkspaceContext 添加 loader 字段，StoreAndPersistence 改名 WorkspaceResources（含 store/persistence/loader） |
| `packages/server/src/ws-server.ts` | 重写 | 实现 WsBroadcastPort 接口 + handleMessage 委托 MessageBus + buildOperation 穷尽 switch + 删除 6 个 broadcast 方法 + clientId 索引 |
| `packages/server/src/mcp-server.ts` | 重写 | 初始化 MessageBus（5 步顺序解决循环依赖）+ createSession 改用 messageBus |
| `packages/server/src/tools/create-view.ts` | 重写 | 构造 CreateViewOperation 委托 MessageBus.dispatch，删除直接操作 store/persistence 逻辑 |
| `packages/server/src/tools/get-input.ts` | 重写 | 构造 GetInputOperation 委托 MessageBus.dispatch，删除全部业务逻辑 |
| `packages/server/src/tools/list-views.ts` | 重写 | 构造 ListViewsOperation 委托 MessageBus.dispatch，删除直接读 store 逻辑 |
| `packages/server/src/consumed-state-machine.ts` | 修改 | P3 dead code 清理：删除 CREATE_VIEW 事件分支（CREATE_VIEW 不是状态转换，是新视图初始 ConsumedState 构造，由 Handler 直接处理） |
| `packages/server/src/consumed-state-machine.test.ts` | 修改 | 删除 CREATE_VIEW 事件测试用例（5 个），20 测试通过 |

**关键架构决策（Stage 8 执行中确定）**：

1. **WsBroadcastPort 接口打破循环依赖**：WsServer 实现 WsBroadcastPort 接口，BroadcastEmitter 依赖此接口而非 WsServer 具体类，打破 WsServer ↔ BroadcastEmitter 循环依赖。
2. **初始化顺序（5 步）**：WsServer → BroadcastEmitter → contextFactory → MessageBus → registerHandlers → wsServer.setMessageBus。setMessageBus 在客户端连接前调用，未注入时 getMessageBus 抛异常（架构缺陷不可包容）。
3. **clientId 索引**：WsClientConnection 分配 randomUUID 作为 clientId，workspaceClients 从 `Map<string, Set>` 改为 `Map<string, Map<string, WsClientConnection>>`，便于 excludeClientId 匹配。
4. **buildOperation 穷尽 switch**：8 种 WsClientMessage 类型无 default 分支，TypeScript 穷尽性检查保证新增消息类型时编译失败。
5. **WorkspaceResources 共享 loader**：ViewContentLoader 在 WorkspaceRegistry.getOrCreate 时创建一份，Store 和 Handler 共享，避免重复创建。

**图论分析验证**：8 项检查全部通过（依赖方向、循环依赖、数据流、状态转换、消息穷尽性、广播排除、初始化顺序、模块边界）。

**最终验证状态**：server typecheck 0 errors；35 测试通过（consumed-state-machine 20 + websocket-sync 15）；整个 monorepo typecheck 0 errors；1067 测试通过（serializer 922 + editor 110 + server 35）。


### server — MessageBus

```typescript
// packages/server/src/bus/types.ts

export type Operation =
  | CreateViewOperation | SwitchViewOperation | CloseViewOperation
  | EditCanvasOperation | ResetConsumedOperation | EditViewportOperation
  | RenameViewOperation | ReorderViewsOperation
  | GetInputOperation | ListViewsOperation;

export interface CreateViewOperation {
  readonly type: 'create_view';
  readonly mermaid: string;
  readonly title: string | null;
  readonly diagramType: DiagramType | undefined;
  readonly workspaceRoot: string;
  readonly sessionId: string;
  readonly source: 'ai' | 'user';
}

export interface EditCanvasOperation {
  readonly type: 'edit_canvas';
  readonly canvas: CanvasState;
  readonly workspaceRoot: string;
  readonly excludeClientId?: string;
}

// 其他 Operation 结构类似

export interface OperationResult<T = unknown> {
  readonly success: boolean;
  readonly data?: T;
  readonly error?: string;
}

export interface IOperationHandler<TOp extends Operation = Operation> {
  handle(op: TOp, context: OperationContext): Promise<OperationResult>;
}

export interface OperationContext {
  readonly store: EditorStoreInstance;
  readonly persistence: PersistenceService;
  readonly broadcastEmitter: BroadcastEmitter;
  readonly workspaceRoot: string;
  // loader 从 WorkspaceContext 获取（getOrCreate 时创建一份，Store 和 Handler 共享）
  readonly loader: ViewContentLoader;
}
```

```typescript
// packages/server/src/bus/message-bus.ts

export interface MessageBus {
  dispatch<TOp extends Operation>(op: TOp): Promise<OperationResult>;
  register<TOp extends Operation>(
    type: TOp['type'],
    handler: IOperationHandler<TOp>,
  ): void;
}

export function createMessageBus(): MessageBus;
```

```typescript
// packages/server/src/bus/broadcast-emitter.ts

export interface BroadcastEmitter {
  // 通用广播（调用方传入已构造的 message，用于 reconnect_sync 等特殊场景）
  emitBroadcast(
    type: WsServerMessage['type'],
    workspaceRoot: string,
    payload: unknown,
    excludeClientId?: string,
  ): void;

  // 便捷方法（内部读 store + 构造 payload + 调用 emitBroadcast，避免 Handler 重复构造）
  broadcastCanvasUpdate(workspaceRoot: string, canvas: CanvasState, excludeClientId?: string): void;
  broadcastConsumedUpdate(workspaceRoot: string, consumed: ConsumedState): void;
  broadcastViewportUpdate(workspaceRoot: string, payload: ViewportPayload, excludeClientId?: string): void;
  broadcastViewsUpdate(workspaceRoot: string): void;
  broadcastActiveViewUpdate(workspaceRoot: string): void;
  broadcastViewsStateUpdate(workspaceRoot: string): void;
}
```

---

## 关键设计决策

### 决策1：增量序列化器删除
**删除** `incremental-serializer.ts`（420+行）。理由：违反单一数据源 + fallback 掩盖缺陷（`findSubgraphDefinitionLine` 用正则兜底定位行号）。格式保留职责由新 Assembler 通过 `RecognizedBlock.sourceLine + rawText + ContextStack` 承接，注释/空行作为独立 blockType 保留在 block 流中。

**连带拆除点**（基线后新增的运行时依赖，必须同步拆除）：
- `graph-canvas.tsx:1616-1629` 增量序列化分支（直接调用 `applyIncrementalChanges`）
- `graph-canvas.tsx:1634-1638` rawCode 直接返回分支（依赖增量序列化器的 rawCode 概念）
- `graph-canvas.tsx:163` `isDraggingRef`（拖动期间跳过序列化的标记）
- `graph-canvas.tsx:165` `mermaidCodeCache` ref（拖动期间返回缓存，避免 CodeEditor 重渲染）
- `graph-canvas.tsx:1601-1603` 拖动跳过 mermaidCode 序列化逻辑

这些拆除点在 Stage 6/7（切换入口 + editor CodeConverter 服务）一并完成，不允许遗留死代码。

### 决策2：栈式组装器 API
采用显式 `ContextStack`，`StackFrame = { indent, subgraphId }`（删除原设计的 `blockType` 冗余字段）。不用递归 depth 因为：递归隐式栈无法应对跨 subgraph 边归属判断；显式栈可查询栈状态；显式栈便于调试。

### 决策3：subgraph 边归属修复
当前跨 subgraph 边被提到顶层输出（违反可逆性），本次修复为按原始 subgraph 归属输出。

**subgraphId 位置**（P1-6 方案B 修订，2026-06-30）：subgraphId 字段从 EdgeBlock 移到 `MermaidEdgeData.subgraphId`（types.ts:754）。由 `EdgeConverter.parseBlock(EdgeBlock, ctx)` 时从 `ctx.currentParent()` 读取栈顶 subgraphId 设置到 `MermaidEdgeData.subgraphId`，顶层为 undefined。

**Assembler 遍历**：根据 `MermaidEdgeData.subgraphId` 判断输出到对应 subgraph 内部，顶层 subgraphId 输出到顶层。

**修订历史**：
1. 初版：EdgeBlock 携带 subgraphId，Assembler 遍历 EdgeBlock 时根据 EdgeBlock.subgraphId 判断
2. 第一轮修订（2026-06-30）：决策10 方案B 适配器下 jison 不提供行号，原"按 sourceLine 判断边归属"逻辑不可实现；改用 parser 上下文栈推断的 subgraphId，同步删除 `SubgraphRange` 类型
3. 第二轮修订（2026-06-30，P1-6 方案B）：jison addSubGraph 在子内容解析完后调用（顺序倒置），EdgeBlock 层无法准确推断 subgraphId；改为 subgraphId 移到 MermaidEdgeData，由 Converter.parseBlock 时从 ctx.currentParent() 读取栈顶设置。详见决策11 pendingStack 机制

### 决策4：转换器注册机制
采用 `Map<BlockType, BlockConverterEntry>`（判别 union 收窄分发，中等-6 修订），类似 mermaid 核心库的 [DiagramDefinition 注册表](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/mermaid-develop/packages/mermaid/src/diagram-api/types.ts#L86-L102)。Converter 是无状态纯函数集合，适合注册表模式。

**接口拆分**（严重-1 修订，2026-06-30）：原单一 `IBlockConverter<TBlock, TModel>` 拆分为：
- `IModelBlockConverter<TBlock, TModel>`（双向，Vertex/Edge/SubgraphOpen 三种产出型 block 用）
- `ISideEffectBlockConverter<TBlock>`（仅 parse 方向，12 种无 model 的 block 用）

`BlockConverterEntry` 为判别联合，分发时 `switch(entry.type)` + 类型收窄，编译器保证类型安全。

### 决策5：消息总线 API
采用 **Command Bus 模式**（Operation 联合类型 + Handler 1:1 映射 + OperationContext 依赖注入）。不用 EventEmitter 因为事件松散难追踪、多订阅者顺序未定义、错误处理分散。

### 决策6：MermaidNodeData 扩展字段类型化
删除 `[key:string]:unknown` 索引签名，显式声明 isSubgraph/_sourceLine/dir/hasExplicitDir/subgraphNodes/styles/labelType/props/clickUrl/linkTarget/icon/form/pos/img/assetWidth/assetHeight/constraint/haveCallback 等。删除 `readField` 辅助函数，改为直接字段访问。

**`_sourceLine` 字段契约修订**（2026-06-30）：与 RecognizedBlock.sourceLine 同步改为可选（`_sourceLine?: number`），原因同决策10 方案B 适配器不提供行号。types.ts:624-625 已是可选状态，注释从"用于增量序列化定位"更新为"原始行号（0-based，决策10 方案B 适配器下可能为 undefined；保留用于调试和日志，不参与核心数据流）"。

### 决策7：图表类型覆盖范围
本次重构仅做 flowchart（最复杂、增量序列化器所在），其他 11 种 DiagramType 暂走老路径。RecognizerRegistry/ConverterRegistry/Assembler 按 diagramType 路由预留接口。

**过渡策略**：TDD 循环 + 一次性替换。先建新模块与老模块并行，新模块通过测试后切换入口，老模块立即删除。不允许新模块与老模块长期并存；不允许 feature flag 切换。

### 决策8：editor CodeConverter 服务边界
薄封装 + 画布状态缓存（rawCode/previousCanvas），不承担 React Flow state 管理、布局算法、subgraph 坐标转换职责。借鉴 mermaid-live-editor 的 [单写入闸门 update(mutate)](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/mermaid-live-editor-develop/src/lib/util/state.svelte.ts#L144-L153) 模式，所有 code↔canvas 转换通过 CodeConverter 入口。

### 决策9：client-sync-standards.md 同步
web-editor 和 vscode-extension 共用 `@mermaid2aichat/editor` 包，CodeConverter/CanvasEmitter 在 editor 内，双端自动同步。App.tsx 调整 onCanvasEdit/onCanvasUpdate 双出口为统一 onCanvasChange。**本次无 WebSocket 消息类型变更**（仅 editor 内部抽象重构）。

### 决策10：jison parser 兼容性
我们项目已复用 mermaid jison parser（在 `packages/serializer/src/parser/jison/`）。重构后仍复用 jison 做 lex+grammar 识别，但 jison 动作不再 mutate DB，而是产出 RecognizedBlock 流。需要在 jison 包装层做改造：保留 mermaid jison 的 lex+grammar 文件（flow.jison），但替换 `parser.yy` 上下文为我们的 Recognizer 收集器（替代 FlowDB）。

**技术难点**：mermaid jison 的 `flow.jison` 语法动作直接调用 `yy.addVertex/addLink/addSubGraph/...`，我们要么：
- 方案A：fork 修改 `flow.jison` 语法动作，改为产出 AST 节点（侵入性大）
- 方案B：在 `flowJisonParser.parse` 包装层，让 `yy` 上下文（Recognizer 收集器）实现与 FlowDB 相同的方法签名（addVertex/addLink/...），但内部产出 RecognizedBlock 而非 mutate 状态（适配器模式，侵入性小）

**推荐方案B**（适配器模式），保留 mermaid jison 原文件不变，仅在 `parser.yy` 上下文做替换。

### 决策11：pendingStack 机制（P1-6 方案B）

**问题**：jison `addSubGraph` 在子内容解析完后调用（顺序倒置），无法在 addVertex/addLink 调用时知道当前所属 subgraph。证据见 [flow.jison:380-387](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/mermaid-develop/packages/mermaid/src/diagrams/flowchart/parser/flow.jison#L380-L387)：`subgraph SPACE textNoTags SQS text SQE separator document end { yy.addSubGraph(...) }`，addSubGraph 在 `end` 后调用。

**方案**：Recognizer 适配器维护层级化 pendingStack 机制：
1. Recognizer 内部维护 `pendingStack: PendingList[]`（栈结构，每个 PendingList 是当前层级的 block 列表）
2. `addVertex/addLink` 调用时 → 加入当前层级（pendingStack 栈顶 PendingList）
3. `addSubGraph` 调用时（子内容已解析完）→ 将栈顶 PendingList 包装为 `SubgraphOpenBlock + blocks + SubgraphCloseBlock`，加入上一层级
4. 解析完成 → 顶层 PendingList 即为最终的 RecognizedBlock[]

**与 ConverterContext.parentStack 的区别**：
- pendingStack 是 **Recognizer 内部**（code → blocks 方向）的层级回溯机制，解决 jison addSubGraph 顺序倒置问题
- ConverterContext.parentStack 是 **Converter 内部**（blocks → canvas 方向）的 subgraph 栈，由 SubgraphOpenConverter.pushParent / SubgraphCloseConverter.popParent 维护

**subgraphId 设置时机**：由于 pendingStack 机制，EdgeBlock 层无法在产出时知道 subgraphId（需等 addSubGraph 回溯后才知道层级）。因此 subgraphId 移到 `MermaidEdgeData.subgraphId`，由 `EdgeConverter.parseBlock(EdgeBlock, ctx)` 时从 `ctx.currentParent()` 读取栈顶设置（此时 SubgraphOpenBlock 已先于 EdgeBlock 处理，parentStack 已正确推入）。

**实现修订（Stage 3，2026-06-30）**：设计原描述 `pendingStack: PendingList[]`（栈结构）在实际实现中简化为单数组 `private blocks: FlowchartRecognizedBlock[]`。等价性论证：jison addSubGraph 调用顺序保证嵌套 subgraph 先调用、外层 subgraph 后调用，单数组 + addSubGraph 清空重包装即可正确维护层级，无需显式栈结构。addSubGraph 调用时：为当前 blocks 中所有 block 递增 indent（+2），创建 SubgraphOpenBlock + SubgraphCloseBlock（indent=0，由外层 addSubGraph 递增），清空 blocks 重新加入 `[openBlock, ...childBlocks, closeBlock]`。嵌套 subgraph 通过递归 addSubGraph 自动累加 indent。详见 flowchart-recognizer.ts:17-29 注释和 Stage 3 修订记录。

### 决策12：ConverterContext 受控方法职责分工（严重-2）

**问题**：ConverterContext 的四个可变状态（parentStack/nodesIndex/edgesIndex/metadataCollector）只标注"何时变"，未标注"由谁变"，存在重复执行或遗漏执行风险。

**方案**：ConverterContext 提供受控方法收敛副作用，明确责任主体：
- `pushParent/popParent/currentParent` — parentStack 受控方法，由 SubgraphOpenConverter/SubgraphCloseConverter 调用
- `registerNode/updateNode/getNode` — nodes 受控方法，由 VertexConverter/SubgraphOpenConverter 注册，StyleConverter/ClassApplyConverter 更新
- `registerEdge/updateEdgeByIndex/updateAllEdges/getEdges` — edges 受控方法（P1-2 修订：edges + edgesById 支持 linkStyle 数字索引），由 EdgeConverter 注册，LinkStyleConverter 更新
- `metadataCollector` — 全局指令型 block 累积，由 ClassDefConverter/ClickConverter/DirectionConverter/TitleConverter/AccTitleConverter/AccDescriptionConverter 调用

**职责划分**：
- `ConverterRegistry.parseBlocks` 只负责按 type 分发到对应 Converter，**不**触碰栈/index
- 各 Converter 负责调用对应受控方法执行副作用
- 责任主体明确，避免重复执行或遗漏执行

### 决策14：preserveFormat 语义收缩（严重-4）

**问题**：`AssembleOptions.preserveFormat` 注释说"保留原始格式（注释/空行/顺序）"，但数据流 `parse → blocks(含注释/空行) → models → canvas → serialize → blocks(无注释/空行) → assemble → code`，注释/空行在 models 阶段丢失。serialize 方向无法保留注释/空行，preserveFormat 默认 true 是误导。

**方案**：收缩语义为"保留缩进与顺序格式"，字段改名 `preserveFormat` → `preserveIndent`：
- 保留：subgraph 嵌套缩进、block 输出顺序
- 不保留：注释/空行（model 中转阶段丢失，serialize 方向不还原）
- 往返测试已"允许格式等价差异"（line 795），不要求逐字保留

**不采纳方案B（CodeConverter 缓存 CommentBlock/BlankBlock）的原因**：会重新引入决策1 已删除的 rawCode 缓存耦合，且注释/空行不是核心数据流，往返等价即可。

---

## 实施阶段

> 注：原 Stage 2「Recognizer 层」拆分为骨架（Stage 2）+ 实现（Stage 3）两步执行，后续阶段顺延。

| # | 阶段 | 依赖 | 验证 | 风险 |
|---|------|------|------|------|
| 1 | serializer 类型层重构（删索引签名 + 类型化扩展字段） | 无 | `pnpm --filter @mermaid2aichat/serializer typecheck && test` | editor 包内 TSC 错误（中间态，记录不处理，最后统一收尾） |
| 2 | Recognizer/Converter 层骨架（4文件新增 + 接口签名固化） | 1 | `pnpm --filter @mermaid2aichat/serializer typecheck` | 接口签名变更影响后续实现 |
| 3 | flowchart-recognizer.ts 实现 + recognize 入口接入 | 2 | 新增 `recognizer/flowchart-recognizer.test.ts` 覆盖 10+ 种块识别 | 行号映射与原 `inferSourceLines` 行为不一致（需对比测试） |
| 4 | Converter 层（9文件新增） | 1, 3 | 新增 `converter/flowchart/*.test.ts` 覆盖双向转换 | subgraph-converter 栈式 parentId 管理与原 mapAstToCanvasState 行为不一致 |
| 5 | Assembler 层（4文件新增，含 ContextStack + 边归属修复） | 4 | 新增 `assembler/flowchart-assembler.test.ts` 覆盖格式保留 + 边归属 | 跨 subgraph 边归属修复可能破坏现有快照测试（需更新快照） |
| 6 | 切换 parseMermaid/serializeMermaid 入口 + 删除老路径 | 5 | 全量 `pnpm test` + 双端 typecheck + VSCode build | 老测试用例可能依赖已删除的 API |
| 7 | editor CodeConverter + CanvasEmitter 服务 | 6 | `pnpm --filter @mermaid2aichat/editor typecheck && test` + 手动验证往返一致性 | onCanvasChange 出口变更影响 web-editor/vscode-extension |
| 8 | 双端同步（web-editor + vscode-extension） | 7 | 双端 typecheck + VSCode build | 双端行为不一致 |
| 9 | server MessageBus | 6 | `pnpm --filter @mermaid2aichat/server typecheck && test` + MCP 工具集成测试 | MCP 工具与 WS handler 业务逻辑合并后行为不一致 |
| 10 | 收尾（统一处理 TSC 错误 + 文档更新） | 1-9 | 全量 typecheck + lint + test + build | 无 |

---

## 验证方式（端到端）

1. **单元测试**：每个新模块配对 `.test.ts`，覆盖核心逻辑（识别/转换/组装）
2. **集成测试**：往返一致性测试（parse → serialize → 比对原始代码，允许格式等价差异）
3. **双端 typecheck**：`pnpm --filter @mermaid2aichat/web-editor typecheck && pnpm --filter @mermaid2aichat/vscode-extension typecheck`
4. **VSCode 插件 build**：`pnpm --filter @mermaid2aichat/vscode-extension build`
5. **手动验证**：
   - 用 mermaid2aichat 技能 `create_view` 推一个复杂 flowchart（含 subgraph 嵌套 + 跨 subgraph 边 + classDef + style）到画布
   - 在画布上拖动节点、改 label、增删节点，验证代码编辑器实时同步
   - 在代码编辑器修改代码，验证画布实时同步
   - 多客户端同时连接，验证 canvas_update 广播正确（排除发送方）
6. **MCP 工具验证**：`get_input` 读取画布、`list_views` 列出视图、`create_view` 创建新视图

---

## 评审记录

- 评审时间：2026-06-26
- 评审结论：待用户确认
- mermaid 官方实现对照：已完成（核心库 + live-editor 双向对照）
- 修订历史：
  - v1：删除 StackFrame.blockType 冗余字段（fractal-analyzer 审查建议）
  - v2：补充决策10 jison parser 兼容性方案（适配器模式）
  - v3：补充 mermaid 官方实现对照评估
  - v4：2026-06-29 代码基线对照审查 — 10 个核心决策全部仍有效，4 处文档偏差修订：
    - 行号引用更新：`graph-canvas.tsx:1578` → `:1599`，`:758` → `:784`（P3 文档偏差）
    - setTimeout 数量更新："10+ 处" → "实测 25 处"（P3 文档偏差）
    - 决策1 补充连带拆除点：graph-canvas.tsx 增量序列化分支 1616-1629 / rawCode 直接返回 1634-1638 / isDraggingRef :163 / mermaidCodeCache ref :165 / 拖动跳过 1601-1603（P2 方案完整性）
    - 文件清单 1.1 顶部补充 detector/ 边界澄清：detector/ 是图表类型识别，与本设计的 Recognizer（AST 节点块识别）不同层次，detector/ 保留不变（P3 命名澄清）
  - v5：2026-06-30 Stage 8 server MessageBus 设计修订（用户确认 3 项决策）：
    - BroadcastEmitter 接口：从单一 emitBroadcast 方法扩展为 emitBroadcast + 6 个便捷方法（避免 views_state_update 的 ActiveViewPayload 构造逻辑在 4 个 Handler 中重复）
    - Operation 列表：删除 ConsumeCanvasOperation（过度设计，无独立场景），合并到 GetInputOperation，总数从 11 降为 10
    - OperationContext.loader 来源：明确从 WorkspaceContext 获取（修改 WorkspaceRegistry，getOrCreate 时创建一份，Store 和 Handler 共享）
    - 文件清单同步：删除 consume-canvas-handler.ts；新增 list-views-handler.ts；新增 workspace-registry.ts 修改；index.ts 改为 mcp-server.ts（启动逻辑实际在 mcp-server.ts）
