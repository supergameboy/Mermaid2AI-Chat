# 模块化重构设计文档：识别器/转换器/组装器分离 + 消息总线

## 状态
[未执行]

## Context（背景）

当前 mermaid 反向编辑器存在三类架构缺陷，需通过模块化重构解决：

1. **serializer 识别+生成耦合**：`serializeSubgraphNode` 同时承担"识别 isSubgraph/isDirectChild" + "生成 subgraph/vertex/edge 文本" + "递归层级管理" 三职责；`inferSourceLines` 用正则二次识别行类型。全量+增量两套序列化路径并存，违反单一数据源。
2. **editor 画布↔代码转换内嵌**：`graph-canvas.tsx:1578` 的 `mermaidCode` useMemo 内嵌序列化器选择 + rawCode/previousCanvas ref；10+ 处 `setTimeout(onCanvasEdit)` 散落，出口分散。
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

| 文件路径 | 操作 | 职责 |
|---------|------|------|
| `packages/serializer/src/recognizer/types.ts` | 新增 | RecognizedBlock 联合类型（10+ 种 BlockType） |
| `packages/serializer/src/recognizer/flowchart-recognizer.ts` | 新增 | flowchart 识别器：jison parse + 行号映射，输出 RecognizedBlock[] |
| `packages/serializer/src/recognizer/index.ts` | 新增 | 识别器注册表 + 入口 `recognize(code, diagramType)` |
| `packages/serializer/src/converter/types.ts` | 新增 | IBlockConverter 双向接口 + ConverterContext |
| `packages/serializer/src/converter/flowchart/vertex-converter.ts` | 新增 | vertex RecognizedBlock ↔ MermaidNode 双向转换 |
| `packages/serializer/src/converter/flowchart/edge-converter.ts` | 新增 | edge RecognizedBlock ↔ MermaidEdge 双向转换 |
| `packages/serializer/src/converter/flowchart/subgraph-converter.ts` | 新增 | subgraph-open/close ↔ MermaidNode(isSubgraph) + parentId 栈管理 |
| `packages/serializer/src/converter/flowchart/style-converter.ts` | 新增 | classDef/class-apply/style/linkStyle ↔ metadata 双向转换 |
| `packages/serializer/src/converter/flowchart/click-converter.ts` | 新增 | click ↔ metadata.flowClickEvents 双向转换 |
| `packages/serializer/src/converter/flowchart/direction-converter.ts` | 新增 | direction ↔ canvas.direction 双向转换 |
| `packages/serializer/src/converter/flowchart/title-converter.ts` | 新增 | title/accTitle/accDescription ↔ metadata 双向转换 |
| `packages/serializer/src/converter/flowchart/index.ts` | 新增 | flowchart Converter 注册表 `Map<BlockType, IBlockConverter>` |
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
| `packages/editor/src/graph-canvas.tsx` | 修改 | 删除 mermaidCode useMemo + handleCodeChange parseMermaid + rawCodeRef/previousCanvasRef，改用 CodeConverter + CanvasEmitter；10+ 处 setTimeout 改为统一 emitCanvasChange |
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
| `packages/server/src/bus/broadcast-emitter.ts` | 新增 | 广播发射器：封装 6 个 broadcast 方法为单一 emitBroadcast |
| `packages/server/src/bus/handlers/create-view-handler.ts` | 新增 | CreateView 操作处理（统一 MCP + WS 入口） |
| `packages/server/src/bus/handlers/switch-view-handler.ts` | 新增 | SwitchView 操作处理 |
| `packages/server/src/bus/handlers/close-view-handler.ts` | 新增 | CloseView 操作处理 |
| `packages/server/src/bus/handlers/edit-canvas-handler.ts` | 新增 | EditCanvas 操作处理 |
| `packages/server/src/bus/handlers/reset-consumed-handler.ts` | 新增 | ResetConsumed 操作处理 |
| `packages/server/src/bus/handlers/edit-viewport-handler.ts` | 新增 | EditViewport 操作处理 |
| `packages/server/src/bus/handlers/rename-view-handler.ts` | 新增 | RenameView 操作处理 |
| `packages/server/src/bus/handlers/reorder-views-handler.ts` | 新增 | ReorderViews 操作处理 |
| `packages/server/src/bus/handlers/consume-canvas-handler.ts` | 新增 | ConsumeCanvas 操作处理（get_input 专用） |
| `packages/server/src/bus/handlers/get-input-handler.ts` | 新增 | GetInput 操作处理 |
| `packages/server/src/bus/handlers/index.ts` | 新增 | Handler 注册入口 |
| `packages/server/src/bus/index.ts` | 新增 | bus 目录入口 |
| `packages/server/src/ws-server.ts` | 修改 | handleMessage 委托 MessageBus.dispatch；6 个 broadcast 方法委托 BroadcastEmitter |
| `packages/server/src/tools/create-view.ts` | 修改 | 删除重复业务逻辑，构造 CreateView Operation 委托 MessageBus |
| `packages/server/src/tools/get-input.ts` | 修改 | 构造 GetInput Operation 委托 MessageBus |
| `packages/server/src/tools/list-views.ts` | 修改 | 构造 ListViews Operation（只读查询） |
| `packages/server/src/index.ts` | 修改 | 启动时初始化 MessageBus，注册所有 Handler |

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
              → RecognizedBlock[]（带 sourceLine/原始顺序）
        → Assembler.assemble(blocks, diagramType, options)
          → FlowchartAssembler.assemble
            → ContextStack stack = new ContextStack()
            → 遍历 blocks:
                subgraph-open → stack.push({indent: +2, subgraphId}) + 输出 "subgraph id[title]"
                subgraph-close → stack.pop() + 输出 "end"
                vertex/edge/style/click/direction/title → 输出 indent + block.code
                edge → 检查 sourceLine 是否在某个 subgraph [startLine, endLine] 内，决定输出位置
            → 返回 mermaid 代码字符串（保留原始格式）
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
  /** 原始行号（0-based，对应 rawCode） */
  readonly sourceLine: number;
  /** 原始行文本（保留格式，用于 Assembler 还原） */
  readonly rawText: string;
  /** 缩进级别（subgraph 嵌套深度，由 Recognizer 推断） */
  readonly indent: number;
}

/** vertex 识别块 */
export interface VertexBlock extends RecognizedBlock {
  readonly type: 'vertex';
  readonly nodeId: string;
}

/** edge 识别块 */
export interface EdgeBlock extends RecognizedBlock {
  readonly type: 'edge';
  readonly sourceId: string;
  readonly targetId: string;
  /** 行内是否同时定义了 source 顶点（A[Hello] --> B） */
  readonly hasSourceVertexDef: boolean;
  readonly hasTargetVertexDef: boolean;
}

/** subgraph 开启块 */
export interface SubgraphOpenBlock extends RecognizedBlock {
  readonly type: 'subgraph-open';
  readonly subgraphId: string;
  readonly title: string;
  readonly classNames: readonly string[];
  readonly hasExplicitDir: boolean;
  readonly dir: string | undefined;
}

/** subgraph 关闭块 */
export interface SubgraphCloseBlock extends RecognizedBlock {
  readonly type: 'subgraph-close';
}

// classDef / class-apply / style / linkStyle / click / direction / title / accTitle / accDescription / comment / blank 块结构类似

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
  recognize(code: string): readonly FlowchartRecognizedBlock[];
}

/** 识别器注册表 */
export interface RecognizerRegistry {
  get(diagramType: DiagramType): IBlockRecognizer;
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

/** 双向块转换器接口 */
export interface IBlockConverter<TBlock extends RecognizedBlock, TModel> {
  parseBlock(block: TBlock, context: ConverterContext): TModel;
  serializeBlock(model: TModel, context: ConverterContext): TBlock;
}

/** 转换上下文（跨 Converter 共享状态） */
export interface ConverterContext {
  /** subgraph 父子栈（parse 时维护） */
  readonly parentStack: ReadonlyArray<string>;
  /** 节点 ID → 已转换的 MermaidNode */
  readonly nodesIndex: ReadonlyMap<string, MermaidNode>;
  /** 元数据收集器 */
  readonly metadataCollector: IMetadataCollector;
}

/** 元数据收集器 */
export interface IMetadataCollector {
  addClassDef(info: FlowClassDefInfo): void;
  addClickEvent(event: FlowClickEvent): void;
  setDirection(dir: FlowchartDirection): void;
  setTitle(title: string): void;
  setAccTitle(accTitle: string): void;
  setAccDescription(desc: string): void;
  build(): GraphMetadata;
}
```

```typescript
// packages/serializer/src/converter/registry.ts

export interface ConverterRegistry {
  parseBlocks(
    blocks: readonly FlowchartRecognizedBlock[],
    diagramType: DiagramType,
  ): ParseResult;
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

/** subgraph 行范围（用于边归属判断） */
export interface SubgraphRange {
  readonly subgraphId: string;
  readonly startLine: number;
  readonly endLine: number;
}

/** Assembler 接口 */
export interface IAssembler {
  assemble(blocks: readonly FlowchartRecognizedBlock[]): string;
}
```

```typescript
// packages/serializer/src/assembler/index.ts

export interface AssembleOptions {
  /** 是否保留原始格式（注释/空行/顺序），默认 true */
  readonly preserveFormat: boolean;
}

export function assemble(
  canvas: CanvasState,
  options?: AssembleOptions,
): SerializeResult;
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
}

/** 画布发射器接口 */
export interface CanvasEmitter {
  emitCanvasChange(payload: CanvasChangePayload): void;
}

export function createCanvasEmitter(
  onCanvasChange: (payload: CanvasChangePayload) => void,
): CanvasEmitter;
```

### server — MessageBus

```typescript
// packages/server/src/bus/types.ts

export type Operation =
  | CreateViewOperation | SwitchViewOperation | CloseViewOperation
  | EditCanvasOperation | ResetConsumedOperation | EditViewportOperation
  | RenameViewOperation | ReorderViewsOperation
  | ConsumeCanvasOperation | GetInputOperation | ListViewsOperation;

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
  emitBroadcast(
    type: WsServerMessage['type'],
    workspaceRoot: string,
    payload: unknown,
    excludeClientId?: string,
  ): void;
}
```

---

## 关键设计决策

### 决策1：增量序列化器删除
**删除** `incremental-serializer.ts`（420+行）。理由：违反单一数据源 + fallback 掩盖缺陷（`findSubgraphDefinitionLine` 用正则兜底定位行号）。格式保留职责由新 Assembler 通过 `RecognizedBlock.sourceLine + rawText + ContextStack` 承接，注释/空行作为独立 blockType 保留在 block 流中。

### 决策2：栈式组装器 API
采用显式 `ContextStack`，`StackFrame = { indent, subgraphId }`（删除原设计的 `blockType` 冗余字段）。不用递归 depth 因为：递归隐式栈无法应对跨 subgraph 边归属判断；显式栈可查询栈状态；显式栈便于调试。

### 决策3：subgraph 边归属修复
当前跨 subgraph 边被提到顶层输出（违反可逆性），本次修复为按原始位置输出。Assembler 维护 `subgraphRanges: SubgraphRange[]`，遍历 EdgeBlock 时根据 `EdgeBlock.sourceLine` 判断是否落在某个 subgraph `[startLine, endLine]` 范围内，决定输出位置。

### 决策4：转换器注册机制
采用 `Map<BlockType, IBlockConverter>`，类似 mermaid 核心库的 [DiagramDefinition 注册表](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/mermaid-develop/packages/mermaid/src/diagram-api/types.ts#L86-L102)。Converter 是无状态纯函数集合，适合注册表模式。

### 决策5：消息总线 API
采用 **Command Bus 模式**（Operation 联合类型 + Handler 1:1 映射 + OperationContext 依赖注入）。不用 EventEmitter 因为事件松散难追踪、多订阅者顺序未定义、错误处理分散。

### 决策6：MermaidNodeData 扩展字段类型化
删除 `[key:string]:unknown` 索引签名，显式声明 isSubgraph/_sourceLine/dir/hasExplicitDir/subgraphNodes/styles/labelType/props/clickUrl/linkTarget/icon/form/pos/img/assetWidth/assetHeight/constraint/haveCallback 等。删除 `readField` 辅助函数，改为直接字段访问。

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

---

## 实施阶段

| # | 阶段 | 依赖 | 验证 | 风险 |
|---|------|------|------|------|
| 1 | serializer 类型层重构（删索引签名 + 类型化扩展字段） | 无 | `pnpm --filter @mermaid2aichat/serializer typecheck && test` | editor 包内 TSC 错误（中间态，记录不处理，最后统一收尾） |
| 2 | Recognizer 层（4文件新增） | 1 | 新增 `recognizer/flowchart-recognizer.test.ts` 覆盖 10+ 种块识别 | 行号映射与原 `inferSourceLines` 行为不一致（需对比测试） |
| 3 | Converter 层（9文件新增） | 1, 2 | 新增 `converter/flowchart/*.test.ts` 覆盖双向转换 | subgraph-converter 栈式 parentId 管理与原 mapAstToCanvasState 行为不一致 |
| 4 | Assembler 层（4文件新增，含 ContextStack + 边归属修复） | 3 | 新增 `assembler/flowchart-assembler.test.ts` 覆盖格式保留 + 边归属 | 跨 subgraph 边归属修复可能破坏现有快照测试（需更新快照） |
| 5 | 切换 parseMermaid/serializeMermaid 入口 + 删除老路径 | 4 | 全量 `pnpm test` + 双端 typecheck + VSCode build | 老测试用例可能依赖已删除的 API |
| 6 | editor CodeConverter + CanvasEmitter 服务 | 5 | `pnpm --filter @mermaid2aichat/editor typecheck && test` + 手动验证往返一致性 | onCanvasChange 出口变更影响 web-editor/vscode-extension |
| 7 | 双端同步（web-editor + vscode-extension） | 6 | 双端 typecheck + VSCode build | 双端行为不一致 |
| 8 | server MessageBus | 5 | `pnpm --filter @mermaid2aichat/server typecheck && test` + MCP 工具集成测试 | MCP 工具与 WS handler 业务逻辑合并后行为不一致 |
| 9 | 收尾（统一处理 TSC 错误 + 文档更新） | 1-8 | 全量 typecheck + lint + test + build | 无 |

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
