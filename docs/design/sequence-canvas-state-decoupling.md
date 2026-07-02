# SequenceCanvasState 解耦设计文档

## 状态

[已执行] — 全部 7 个阶段实施完成，全局 typecheck 5 包通过，vscode-extension build 成功，全量 1483 测试通过（serializer 1004 + server 36 + editor 443）

## 背景

### Bug 现象

用户在 flowchart 画布的代码编辑器中，把首行改成 `sequenceDiagram`，CodeEditor 显示提示"检测到 时序图（当前 流程图），提交后将切换"，但失焦/Ctrl+Enter 提交后**画布不切换**，仍停留在 flowchart。

### 根因分析

存在**架构层面的类型不一致**：

1. **类型层**：[types.ts:1199-1207](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/serializer/src/types.ts#L1199-L1207) 把 `'sequenceDiagram'` 归入 `GRAPH_DIAGRAM_TYPES`，导致 `isGraphCanvasState` 对 sequenceDiagram 返回 `true`

2. **渲染层**：[canvas.tsx:51](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/editor/src/canvas.tsx#L51) 把 sequenceDiagram 单独路由到 SequenceCanvas（专用 SVG 渲染器），**不经过 GraphCanvas**

3. **数据流断裂**：跨类型切换时（flowchart → sequenceDiagram），`extractSnapshot` 因 `isGraphCanvasState(sequenceCanvas) === true` 返回非 undefined 的 snapshot，导致 [App.tsx:75-78](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/web-editor/src/App.tsx#L75-L78) 的 `if (payload.snapshot === undefined)` 判断不成立，**不调用 `store.setActiveCanvas`**；同时服务端广播排除发送方，本端永远收不到切换信号

### 现有数据模型的根本缺陷

SequenceCanvas 当前借用 `GraphCanvasState` 的 `nodes/edges/metadata` 字段表示时序图数据：

- **参与者** → 编码为 `MermaidNode[]`（type='sequence-participant'）+ 重复存储到 `metadata.participants[]`（信息有损）
- **消息** → 编码为 `MermaidEdge[]`（type='sequence-message'）
- **Note/Block/Box/autonumber** → 全部塞进 `metadata` 各专属字段

这导致：

1. `MermaidNodeData` 类型膨胀（6 个 sequence 专用字段塞在通用类型里，违反单一职责）
2. `MermaidEdgeData` 类型膨胀（6 个 sequence 专用字段）
3. `GraphMetadata` 类型膨胀（5 个 sequence 专用字段）
4. 参与者双数据源（`metadata.participants[]` 与 `nodes[]` 信息有损重复）
5. `node.position`/`node.data.shape` 字段对 sequence 无意义但强制填充
6. `isGraphCanvasState` 语义模糊：字面意思"是 GraphCanvas 渲染的状态"（sequence 应 false），实际意思"用 nodes/edges 表示"（sequence 是 true）

### 设计目标

1. 定义独立的 `SequenceCanvasState` 类型，与时序图业务模型一一对应
2. 把 `sequenceDiagram` 从 `GraphDiagramType` 移除，新增 `SequenceDiagramType`
3. 修复 `isGraphCanvasState` 语义，使其对 sequenceDiagram 返回 `false`
4. 修复 `extractSnapshot` 行为，使跨类型切换时 snapshot=undefined，App.tsx 自动调用 `setActiveCanvas`
5. 清理 `MermaidNodeData`/`MermaidEdgeData`/`GraphMetadata` 的 sequence 专用字段
6. 不做向后兼容（开发阶段，直接重构到位）

---

## 文件清单

### packages/serializer

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/src/types.ts` | 修改 | 新增 SequenceCanvasState/SequenceParticipant/SequenceMessage/SequenceActorType；移除 sequenceDiagram 从 GraphDiagramType；修改 CanvasState 联合；新增 isSequenceCanvasState；修改 createEmptyCanvasState/migrateCanvasState；删除 GraphMetadata 的 sequence 字段；删除 MermaidNodeData/MermaidEdgeData 的 sequence 字段；删除 SequenceParticipantInfo | serializer |
| `packages/serializer/src/parser/sequence/sequence-parser.ts` | 修改 | `mapAstToCanvasState` 输出 SequenceCanvasState（不再构造 MermaidNode/MermaidEdge） | serializer |
| `packages/serializer/src/parser/sequence/sequence-ast-mapper.ts` | 修改 | `mapCanvasStateToAst` 输入 SequenceCanvasState（从 participants/messages/notes/blocks/boxes 构造 SequenceAST） | serializer |
| `packages/serializer/src/serializer/sequence/sequence-serializer.ts` | 修改 | `serializeSequence` 输入 SequenceCanvasState；从专用字段读取 | serializer |
| `packages/serializer/src/serializer/sequence/participant-serializer.ts` | 修改 | 从 `canvas.participants` 读取（不再遍历 canvas.nodes） | serializer |
| `packages/serializer/src/serializer/sequence/message-serializer.ts` | 修改 | 从 `canvas.messages` 读取（不再遍历 canvas.edges） | serializer |
| `packages/serializer/src/serializer/sequence/note-serializer.ts` | 修改 | 从 `canvas.notes` 读取 | serializer |
| `packages/serializer/src/serializer/sequence/block-serializer.ts` | 修改 | 从 `canvas.blocks` 读取 | serializer |
| `packages/serializer/src/parse-dispatcher.ts` | 修改 | 类型守卫更新（sequenceDiagram 走 sequence-parser，输出 SequenceCanvasState） | serializer |
| `packages/serializer/src/serialize-dispatcher.ts` | 修改 | 类型守卫更新（isSequenceCanvasState 走 serializeSequence） | serializer |
| `packages/serializer/src/browser.ts` | 修改 | 导出新类型和类型守卫 | serializer |

### packages/editor

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/editor/src/canvas.tsx` | 修改（**P0 阻塞**） | 用 `isSequenceCanvasState` 分发到 SequenceCanvas（替换 `diagramType === 'sequenceDiagram' && isGraphCanvasState` 错误条件）。**必须与类型层原子同步**，否则 SequenceCanvas 永远不渲染 | editor |
| `packages/editor/src/sequence/sequence-canvas.tsx` | 修改（**P0 阻塞**） | useState 改为 participants/messages/notes/blocks/boxes/autonumber；syncCanvas 同步 useEffect 重写；notifyUpdate 拼装 SequenceCanvasState；SequenceCanvasProps.syncCanvas 类型改为 SequenceCanvasState；**handleCodeChange 用 isSequenceCanvasState 替换 isGraphCanvasState**（否则同类型代码编辑全部失败）；**handleCreateMessage 改为创建 SequenceMessage**（不再创建 MermaidEdge） | editor |
| `packages/editor/src/sequence/participant-row.tsx` | 修改 | 消费 SequenceParticipant（不再消费 MermaidNode） | editor |
| `packages/editor/src/sequence/message-row.tsx` | 修改 | 消费 SequenceMessage（不再消费 MermaidEdge） | editor |
| `packages/editor/src/sequence/note-row.tsx` | 修改 | 消费 SequenceNoteInfo（不变，但来源从 metadata 改为 canvas.notes） | editor |
| `packages/editor/src/sequence/block-frame.tsx` | 修改 | 消费 SequenceBlockInfo（不变，但来源从 metadata 改为 canvas.blocks） | editor |
| `packages/editor/src/sequence/box-frame.tsx` | 修改 | 消费 SequenceBoxInfo（不变，但来源从 metadata 改为 canvas.boxes） | editor |
| `packages/editor/src/sequence/sequence-layout.ts` | 修改 | `calculateLayout` 输入 SequenceCanvasState 或 SequenceAST（类型签名更新） | editor |
| `packages/editor/src/sequence/use-sequence-reorder.ts` | 修改 | 操作 SequenceMessage[]（不再操作 MermaidEdge[]） | editor |
| `packages/editor/src/sequence/use-sequence-connect.ts` | 修改 | 创建 SequenceMessage（不再创建 MermaidEdge） | editor |
| `packages/editor/src/sequence/validate-activation-pairing.ts` | 修改 | 输入 SequenceMessage[]（不再输入 MermaidEdge[]） | editor |
| `packages/editor/src/services/canvas-emitter.ts` | 无需修改 | `extractSnapshot` 因 `isGraphCanvasState(sequenceCanvas) === false` 自动返回 undefined，**bug 自动修复** | editor |
| `packages/editor/src/services/code-converter.ts` | 无需修改 | 调用 `parseMermaid`/`serializeMermaid`，不直接做类型守卫；类型分发由 dispatcher 完成 | editor |
| `packages/editor/src/types.ts` | 修改 | CanvasProps 相关类型更新（如有 sequence 专用引用） | editor |
| `packages/editor/src/components/property-panel.tsx` | 修改（**P0 阻塞**） | **删除 sequence 死分支**：line 314-332 参与者类型分支（引用已删除的 `participantType` 字段）；line 477-495 消息线型分支（引用已删除的 `edge.data.messageType` 字段）。PropertyPanel 只在 GraphCanvas 使用，sequence 不走 GraphCanvas，分支永不执行，删除死代码 | editor |
| `packages/editor/src/components/sequence/participant-editor.tsx` | 修改（**P0 阻塞**） | 操作 SequenceParticipant（替代 MermaidNode）；**字段映射**：`data.sequenceBoxName`→`participant.boxId`、`data.sequenceLinks`→`participant.links`、`data.sequenceProperties`→`participant.properties`、`data.participantType`→`participant.actorType`；**actorType 下拉选项从 2 种扩展到 8 种**（SequenceActorType） | editor |
| `packages/editor/src/components/sequence/message-editor.tsx` | 修改（**P0 阻塞**） | 操作 SequenceMessage（替代 MermaidEdge）；**字段映射**：`data.messageType`→`message.messageType`、`data.activate`→`message.activate`、`data.deactivate`→`message.deactivate`、`data.sequence`→`message.sequence`、`message.source`→`message.from`、`message.target`→`message.to`、`data.label`→`message.label`；`participants` 参数类型 `SequenceParticipantInfo[]`→`SequenceParticipant[]` | editor |
| `packages/editor/src/components/sequence/note-editor.tsx` | 修改 | 操作 SequenceNoteInfo；`participants` 参数类型 `SequenceParticipantInfo[]`→`SequenceParticipant[]` | editor |
| `packages/editor/src/components/sequence/block-editor.tsx` | 修改 | 操作 SequenceBlockInfo | editor |
| `packages/editor/src/components/sequence/box-editor.tsx` | 修改 | 操作 SequenceBoxInfo；`participants` 参数类型 `SequenceParticipantInfo[]`→`SequenceParticipant[]` | editor |

### packages/server

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/server/src/store.ts` | 修改（**P1**） | `updateActiveCanvas` 的硬编码 diagramType 列表（line 352-358）必须用 `isGraphDiagramType()` 替换；sequence 画布走 `updateActiveCanvasState`（全量替换）路径 | server |
| `packages/server/src/bus/handlers/edit-canvas-handler.ts` | 无需修改 | 类型守卫 `isGraphCanvasState` 对 sequence 返回 false，自动走 else 分支（全量替换），行为正确 | server |
| `packages/server/src/bus/handlers/create-view-handler.ts` | 修改（**P1**） | line 51-52 `nodeCount`/`edgeCount` 用 `isGraphCanvasState`/`isSequenceCanvasState` 分别处理；sequence 画布返回 `participantCount`/`messageCount` | server |
| `packages/server/src/bus/handlers/get-input-handler.ts` | 修改（**P0 阻塞**） | **必须新增 sequence 分支**：line 72 当前 `if (!isGraphCanvasState(activeCanvas))` 会拒绝 sequence 画布；line 79/107 读 `nodes.length`/`edges.length` 对 SequenceCanvasState 不存在。必须用 `isSequenceCanvasState` 分支返回 `participantCount`/`messageCount` | server |

### packages/web-editor

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/web-editor/src/store.ts` | 无需修改 | `deriveGraphFields` 因 `isGraphCanvasState(sequenceCanvas) === false` 自动返回空数组；`setActiveCanvas` 接收 CanvasState 联合类型，自动兼容 | web-editor |
| `packages/web-editor/src/App.tsx` | 无需修改 | `handleCanvasChange` 的 `if (payload.snapshot === undefined)` 自动生效，**bug 自动修复** | web-editor |

### packages/vscode-extension

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/vscode-extension/webview/src/App.tsx` | 无需修改 | 同 web-editor，`handleCanvasChange` 自动正确 | vscode-extension |
| `packages/vscode-extension/src/panel-manager.ts` | 无需修改 | 透传 CanvasState，无类型守卫 | vscode-extension |
| `packages/vscode-extension/src/ws-client.ts` | 无需修改 | 透传 CanvasState，无类型守卫 | vscode-extension |

### 测试

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/test/sequence/sequence-parser.test.ts` | 修改 | helper 改为构造 SequenceCanvasState；断言改为读 participants/messages/notes/blocks/boxes | serializer |
| `packages/serializer/test/sequence/sequence-serializer.test.ts` | 修改 | helper 改为构造 SequenceCanvasState | serializer |
| `packages/serializer/test/sequence/sequence-ast-mapper.test.ts` | 修改 | helper 改为构造 SequenceCanvasState；验证事件排序算法（普通消息/Note/块开始/块结束按 messageSequence + priority 排序，AUTONUMBER 插入开头） | serializer |
| `packages/serializer/test/sequence/sequence-metadata.test.ts` | 修改 | 适配新类型 | serializer |
| `packages/serializer/test/sequence/sequence-serializer-central-connection.test.ts` | 修改 | 适配新类型 | serializer |
| `packages/serializer/test/sequence/round-trip/basic.test.ts` | 修改 | 适配新类型 | serializer |
| `packages/editor/test/sequence/sequence-layout.test.ts` | 修改 | 输入改为 SequenceCanvasState/SequenceAST | editor |
| `packages/editor/test/sequence/sequence-bounds.test.ts` | 修改 | 适配新类型 | editor |
| `packages/editor/test/sequence/validate-activation-pairing.test.ts` | 修改 | 输入改为 SequenceMessage[] | editor |
| `packages/editor/test/sequence/use-sequence-reorder.test.ts` | 修改 | 操作 MermaidEdge[] 改为 SequenceMessage[] | editor |
| `packages/editor/test/sequence/use-sequence-connect.test.ts` | 修改 | 创建 MermaidEdge 改为 SequenceMessage | editor |
| `packages/editor/test/sequence/components.test.tsx` | 修改 | 消费 SequenceParticipantInfo 改为 SequenceParticipant | editor |
| `packages/editor/test/sequence/dangling-activate-filter.test.ts` | 修改 | 适配新类型 | editor |
| `packages/editor/test/sequence/bounds-activations.test.ts` | 修改 | 适配新类型 | editor |
| `packages/editor/test/sequence/central-connection-render.test.tsx` | 修改 | 适配新类型 | editor |
| `packages/editor/test/sequence/arrow-markers.test.tsx` | 修改 | 适配新类型 | editor |
| `packages/editor/test/sequence/b3-cleanup-verify.test.ts` | 修改 | 适配新类型 | editor |
| `packages/server/test/integration/websocket-sync.test.ts` | 修改 | 使用 isGraphCanvasState 的地方补充 isSequenceCanvasState 分支 | server |

---

## 调用路径

### 路径 A：代码编辑触发跨类型切换（Bug 修复路径）

```
[用户编辑 CodeEditor textarea，把首行改成 sequenceDiagram]
  ↓
[CodeEditor.handleBlur]  (code-editor.tsx:65-71)
  ↓ onCodeChange(localCode)
  ↓
[GraphCanvas.handleCodeChange]  (graph-canvas.tsx:805-811)
  ↓ codeConverter.codeToCanvas(code) → parseMermaid → newCanvas: SequenceCanvasState
  ↓ newCanvas.diagramType ('sequenceDiagram') !== diagramType ('flowchart')
  ↓ canvasEmitter.emitCanvasChange(newCanvas)
  ↓
[CanvasEmitter.emitCanvasChange]  (canvas-emitter.ts:127-145)
  ↓ codeConverter.canvasToCode(newCanvas) → serializeSequence → mermaid
  ↓ extractSnapshot(newCanvas)
  ↓   ↓ isGraphCanvasState(newCanvas) === false  ← 修复后：sequenceDiagram 不在 GRAPH_DIAGRAM_TYPES
  ↓   ↓ return undefined  ← 关键修复点
  ↓ payload = { snapshot: undefined, fullState: newCanvas, mermaid }
  ↓ onCanvasChange(payload)
  ↓
[App.tsx.handleCanvasChange]  (web-editor App.tsx:73-81)
  ↓ if (payload.snapshot === undefined)  ← true（修复后）
  ↓   store.setActiveCanvas(payload.fullState)  ← 现在会执行！
  ↓ sendCanvasChange(payload)  → WebSocket → 服务端
  ↓
[store.setActiveCanvas]  (store.ts:203-208)
  ↓ activeCanvas = newCanvas (SequenceCanvasState)
  ↓ deriveGraphFields(canvas) → { nodes: [], edges: [], direction: 'TD' }  ← isGraphCanvasState false，返回空
  ↓
[Canvas 重渲染]  (canvas.tsx)
  ↓ syncCanvas.diagramType === 'sequenceDiagram'
  ↓ isSequenceCanvasState(syncCanvas) === true  ← 修复后：用正确的类型守卫
  ↓ <SequenceCanvas syncCanvas={syncCanvas} />  ← 挂载 SequenceCanvas，卸载 GraphCanvas
  ↓
[服务端]  (edit-canvas-handler.ts:42-43)
  ↓ broadcastCanvasUpdate(workspaceRoot, canvas, excludeClientId)
  ↓ 排除发送方，广播给其他客户端
  ↓
[其他客户端]  收到 canvas_update → store.setCanvasSync → 切换到 SequenceCanvas
```

### 路径 B：SequenceCanvas 内部编辑（同类型更新）

```
[用户在 SequenceCanvas 拖动参与者/编辑消息]
  ↓
[SequenceCanvas 交互 handler]
  ↓ setParticipants/setMessages/setNotes/...
  ↓ notifyUpdate()  (sequence-canvas.tsx:304-315)
  ↓
[notifyUpdate]  ← 修改后
  ↓ const canvas: SequenceCanvasState = {
  ↓   diagramType: 'sequenceDiagram',
  ↓   participants: participantsRef.current,
  ↓   messages: messagesRef.current,
  ↓   notes: notesRef.current,
  ↓   blocks: blocksRef.current,
  ↓   boxes: boxesRef.current,
  ↓   autonumber: autonumberRef.current,
  ↓   ...(accTitleRef.current ? { accTitle: accTitleRef.current } : {}),
  ↓   ...(accDescriptionRef.current ? { accDescription: accDescriptionRef.current } : {}),
  ↓   ...(rawCodeRef.current ? { rawCode: rawCodeRef.current } : {}),
  ↓ }
  ↓ canvasEmitter.emitCanvasChange(canvas)
  ↓
[CanvasEmitter.emitCanvasChange]
  ↓ extractSnapshot(canvas) === undefined  ← isGraphCanvasState false
  ↓ payload = { snapshot: undefined, fullState: canvas, mermaid }
  ↓ onCanvasChange(payload)
  ↓
[App.tsx.handleCanvasChange]
  ↓ if (payload.snapshot === undefined) store.setActiveCanvas(payload.fullState)
  ↓   ↓ deriveGraphFields 返回空（sequence 不是 graph）
  ↓   ↓ activeCanvas = canvas
  ↓   ↓ nodes/edges/direction 派生字段为空
  ↓ sendCanvasChange(payload) → 服务端
  ↓
[服务端]  广播给其他客户端（排除发送方）
  ↓
[本端]  store.activeCanvas 变化 → syncCanvas 变化 → SequenceCanvas useEffect 同步
  ↓ 但 SequenceCanvas 内部 state 已是最新（本地操作直接 setState）
  ↓ useEffect 比较引用，避免回环
```

### 路径 C：解析器数据流（code → SequenceCanvasState）

```
[parseMermaid(code)]  (parse-dispatcher.ts:110)
  ↓ detectDiagramType(code) === 'sequenceDiagram'
  ↓ parseSequence(code)  (sequence-parser.ts:441)
  ↓   ↓ jison 解析 → SequenceDB 收集
  ↓   ↓ SequenceDB.getData() → SequenceAST { actors, messages, notes, boxes, ... }
  ↓   ↓ mapAstToCanvasState(ast)  ← 修改后
  ↓     ↓ actors → participants: SequenceParticipant[]
  ↓     ↓   ↓ id = actorId
  ↓     ↓   ↓ label = actor.description || actor.name
  ↓     ↓   ↓ actorType = actor.type (8种)
  ↓     ↓   ↓ explicitlyDeclared = actor.explicitlyDeclared
  ↓     ↓   ↓ boxId = actor.box?.id（通过 boxes 反查）
  ↓     ↓   ↓ wrap/links/properties 透传
  ↓     ↓ messages (过滤 type=message) → messages: SequenceMessage[]
  ↓     ↓   ↓ id = `seq-msg-${sequence}`
  ↓     ↓   ↓ from = msg.from, to = msg.to
  ↓     ↓   ↓ label = msg.message
  ↓     ↓   ↓ messageType = LINETYPE_TO_ARROW_TYPE[msg.type]
  ↓     ↓   ↓ sequence = messageSequence
  ↓     ↓   ↓ activate/deactivate/create/destroy 透传
  ↓     ↓ notes → notes: SequenceNoteInfo[]（不变）
  ↓     ↓ blocks → blocks: SequenceBlockInfo[]（不变）
  ↓     ↓ boxes → boxes: SequenceBoxInfo[]（不变）
  ↓     ↓ autonumber = ast.sequenceNumbersEnabled
  ↓     ↓ accTitle/accDescription 透传
  ↓   ↓ return ParseResult<SequenceCanvasState>
  ↓
[CodeConverter.codeToCanvas]  缓存 rawCode
  ↓
[GraphCanvas/SequenceCanvas.handleCodeChange]  消费 SequenceCanvasState
```

### 路径 D：序列化器数据流（SequenceCanvasState → code）

```
[serializeMermaid(canvas)]  (serialize-dispatcher.ts)
  ↓ isSequenceCanvasState(canvas)  ← 修复后：用正确的类型守卫
  ↓ serializeSequence(canvas)  (sequence-serializer.ts:58)
  ↓   ↓ 输出 'sequenceDiagram\n'
  ↓   ↓ serializeParticipants(canvas.participants)  ← 修改后：从专用字段读
  ↓   ↓   ↓ 遍历 participants，输出 participant/actor/boundary/... 关键字
  ↓   ↓   ↓ box 内的参与者缩进输出（通过 boxes.actorKeys 判定）
  ↓   ↓ serializeMessagesWithBlocks(canvas.messages, canvas.blocks, canvas.notes)
  ↓   ↓   ↓ 按 sequence 排序 messages
  ↓   ↓   ↓ 插入 blocks（startMessage/endMessage 匹配）
  ↓   ↓   ↓ 插入 notes（messageIndex 匹配）
  ↓   ↓   ↓ serializeMessage(message) → 箭头语法 + +/- 后缀
  ↓   ↓ serializeBoxes(canvas.boxes)  ← 修改后：从专用字段读
  ↓   ↓ autonumber / accTitle / accDescription
  ↓   ↓ return mermaid code
  ↓
[CodeConverter.canvasToCode]  缓存 rawCode
```

---

## 接口签名

### 1. 新增类型：SequenceActorType

```typescript
/**
 * 时序图参与者关键字类型（对应 mermaid 语法）
 * 来源：对齐官方 mermaid sequenceDb actor.type
 */
export type SequenceActorType =
  | 'participant'
  | 'actor'
  | 'boundary'
  | 'collections'
  | 'control'
  | 'database'
  | 'entity'
  | 'queue';
```

### 2. 新增类型：SequenceParticipant

```typescript
/**
 * 时序图参与者（替代原 MermaidNode + metadata.participants 双数据源）
 *
 * 单一数据源：participants 数组是权威来源，不再重复存储到 metadata
 */
export interface SequenceParticipant {
  /** 参与者 id（jison 解析的字符串，如 'Alice'） */
  id: string;
  /** 显示标签（actor.description || actor.name） */
  label: string;
  /** 参与者关键字类型（决定渲染形状） */
  actorType: SequenceActorType;
  /** 是否显式声明（participant/actor 语句）vs 消息派生
   *  undefined 视为显式（UI 创建的参与者默认显式） */
  explicitlyDeclared?: boolean;
  /** 所属 box id（可选，通过 boxes 反查） */
  boxId?: string;
  /** 是否自动换行 */
  wrap?: boolean;
  /** 链接映射（值来自 JSON.parse，类型不确定） */
  links?: Record<string, unknown>;
  /** 属性映射（值来自 JSON.parse，类型不确定） */
  properties?: Record<string, unknown>;
}
```

### 3. 新增类型：SequenceMessage

```typescript
/**
 * 时序图消息（替代原 MermaidEdge + edge.data 双重编码）
 *
 * 单一数据源：messages 数组是权威来源
 * 删除原 MermaidEdge.edgeStyle（从 messageType 派生，不存储）
 */
export interface SequenceMessage {
  /** 消息 id（`seq-msg-${sequence}`） */
  id: string;
  /** 发送方参与者 id */
  from: string;
  /** 接收方参与者 id */
  to: string;
  /** 消息文本 */
  label: string;
  /** 箭头类型（26 种，对应 mermaid 语法） */
  messageType: SequenceArrowType;
  /** 时间序号（按顺序，Note/Block 不递增） */
  sequence: number;
  /** 激活（+ 后缀） */
  activate?: boolean;
  /** 停用（- 后缀） */
  deactivate?: boolean;
  /** create 语句 */
  create?: boolean;
  /** destroy 语句 */
  destroy?: boolean;
}
```

### 4. 新增类型：SequenceCanvasState

```typescript
/**
 * 时序图画布状态（独立于 GraphCanvasState）
 *
 * 设计依据：
 *   - 时序图使用时间轴布局（参与者水平 + 消息垂直），与 React Flow 的自由布局不匹配
 *   - SequenceCanvas 是专用 SVG 渲染器，不经过 GraphCanvas/React Flow
 *   - 字段与时序图业务模型一一对应，不借用 nodes/edges
 *
 * 单一数据源：
 *   - participants/messages/notes/blocks/boxes 各自独立数组，无重复存储
 *   - 不再有 metadata.participants 与 nodes 的有损重复
 */
export interface SequenceCanvasState {
  diagramType: 'sequenceDiagram';
  /** 参与者列表（权威数据源） */
  participants: SequenceParticipant[];
  /** 消息列表（权威数据源，按 sequence 排序） */
  messages: SequenceMessage[];
  /** 注释列表 */
  notes: SequenceNoteInfo[];
  /** 块结构列表（alt/opt/loop 等） */
  blocks: SequenceBlockInfo[];
  /** Box 分组列表 */
  boxes: SequenceBoxInfo[];
  /** 是否启用自动编号 */
  autonumber: boolean;
  /** Accessibility 标题 */
  accTitle?: string;
  /** Accessibility 描述 */
  accDescription?: string;
  /** 原始 Mermaid 代码（用于增量序列化保持格式） */
  rawCode?: string;
}
```

### 5. 修改：GraphDiagramType（移除 sequenceDiagram）

```typescript
/** 图结构类型集合（6种）— 共用 GraphCanvasState，由 GraphCanvas（React Flow）渲染 */
export type GraphDiagramType =
  | 'flowchart'
  | 'classDiagram'
  | 'erDiagram'
  | 'mindmap'
  | 'stateDiagram'
  | 'architecture';
// 注意：sequenceDiagram 已移除，独立为 SequenceDiagramType

/** 时序图类型（独立于 GraphDiagramType） */
export type SequenceDiagramType = 'sequenceDiagram';
```

### 6. 修改：DiagramType 联合

```typescript
export type DiagramType =
  | GraphDiagramType
  | SequenceDiagramType
  | ChartDiagramType;
```

### 7. 修改：CanvasState 联合

```typescript
export type CanvasState =
  | GraphCanvasState
  | SequenceCanvasState  // 新增
  | GanttCanvasState
  | PieCanvasState
  | TimelineCanvasState
  | QuadrantCanvasState
  | XYChartCanvasState;
```

### 8. 修改：GraphMetadata（删除 sequence 字段）

```typescript
export interface GraphMetadata {
  // 删除：participants?: SequenceParticipantInfo[];
  // 删除：blocks?: SequenceBlockInfo[];
  // 删除：notes?: SequenceNoteInfo[];
  // 删除：autonumber?: boolean;
  // 删除：sequenceBoxes?: SequenceBoxInfo[];
  /** classDiagram 专用: 命名空间信息 */
  namespaces?: ClassNamespaceInfo[];
  // ... 其他非 sequence 字段保持不变
  /** 通用: title */
  title?: string;
  /** 通用: accessibility 标题 */
  accTitle?: string;
  /** 通用: accessibility 描述 */
  accDescription?: string;
  // ... flowchart/stateDiagram/architecture/erDiagram 专用字段保持不变
}
```

### 9. 修改：MermaidNodeData（删除 sequence 字段）

```typescript
export type MermaidNodeData = {
  // ... 通用字段保持不变
  // 删除：sequenceActorType?: string;
  // 删除：sequenceActorWrap?: boolean;
  // 删除：sequenceBoxName?: string;
  // 删除：sequenceLinks?: Record<string, unknown>;
  // 删除：sequenceProperties?: Record<string, unknown>;
  // 删除：sequenceExplicitlyDeclared?: boolean;
  // 删除：participantType?: 'participant' | 'actor';  ← v3 新增删除（sequence 专用，重构后变死字段）
  // ... 其他类型专用字段保持不变
};
```

**说明**：`participantType` 字段（types.ts line 612-613）原仅用于 sequence 参与者类型。重构后 MermaidNode 不再用于 sequence（改用 SequenceParticipant.actorType），此字段变成死字段。按"禁止过渡期代码"原则一并删除。原 `property-panel.tsx` line 314-332 的 sequence 分支引用此字段，同步删除该死分支（详见第 25 节）。

### 10. 修改：MermaidEdgeData（删除 sequence 字段）

```typescript
export type MermaidEdgeData = {
  // ... 通用字段保持不变
  // 删除：messageType?: SequenceArrowType;
  // 删除：sequence?: number;
  // 删除：activate?: boolean;
  // 删除：deactivate?: boolean;
  // 删除：create?: boolean;
  // 删除：destroy?: boolean;
  // ... 其他类型专用字段保持不变
};
```

### 11. 新增类型守卫：isSequenceCanvasState

```typescript
/** 判断画布状态是否为时序图 */
export function isSequenceCanvasState(state: CanvasState): state is SequenceCanvasState {
  return state.diagramType === 'sequenceDiagram';
}
```

### 12. 修改：isGraphDiagramType（自动不再包含 sequenceDiagram）

```typescript
const GRAPH_DIAGRAM_TYPES: ReadonlySet<GraphDiagramType> = new Set([
  'flowchart',
  // 'sequenceDiagram',  ← 移除
  'classDiagram',
  'erDiagram',
  'mindmap',
  'stateDiagram',
  'architecture',
]);

export function isGraphDiagramType(type: DiagramType): type is GraphDiagramType {
  return GRAPH_DIAGRAM_TYPES.has(type as GraphDiagramType);
}
// 自动效果：isGraphDiagramType('sequenceDiagram') === false
// 自动效果：isGraphCanvasState(sequenceCanvasState) === false
```

### 13. 修改：createEmptyCanvasState

```typescript
export function createEmptyCanvasState(diagramType: DiagramType): CanvasState {
  if (diagramType === 'sequenceDiagram') {
    return {
      diagramType: 'sequenceDiagram',
      participants: [],
      messages: [],
      notes: [],
      blocks: [],
      boxes: [],
      autonumber: false,
    };
  }
  if (isGraphDiagramType(diagramType)) {
    return {
      diagramType,
      nodes: [],
      edges: [],
    };
  }
  switch (diagramType) {
    case 'gantt': /* ... 不变 */
    case 'pie': /* ... 不变 */
    case 'timeline': /* ... 不变 */
    case 'quadrantChart': /* ... 不变 */
    case 'xychart': /* ... 不变 */
    default:
      return { diagramType: 'flowchart', nodes: [], edges: [] };
  }
}
```

### 14. 修改：migrateCanvasState

```typescript
export function migrateCanvasState(state: unknown): CanvasState {
  if (typeof state !== 'object' || state === null) {
    return createEmptyCanvasState('flowchart');
  }
  const raw = state as Record<string, unknown>;
  const diagramType = raw.diagramType;
  const rawCode = typeof raw.rawCode === 'string' ? raw.rawCode : undefined;

  if (typeof diagramType !== 'string') {
    return withRawCode(migrateLegacyFlowchart(raw), rawCode);
  }

  const typedDiagramType = diagramType as DiagramType;

  // 新增：sequenceDiagram 独立分支
  if (typedDiagramType === 'sequenceDiagram') {
    return withRawCode(migrateSequenceCanvasState(raw), rawCode);
  }

  if (isGraphDiagramType(typedDiagramType)) {
    return withRawCode(migrateGraphCanvasState(raw, typedDiagramType), rawCode);
  }

  switch (typedDiagramType) {
    case 'gantt': /* ... 不变 */
    // ... 其他 chart 类型不变
  }
}

/**
 * 迁移 sequence 画布状态
 *
 * 设计决策（开发阶段原则）：
 *   - 项目当前为开发阶段，不需要向后兼容，不做数据迁移（institution.md 第10条）
 *   - 仅做结构校验：raw 必须包含 participants/messages/notes/blocks/boxes/autonumber 字段
 *   - 字段缺失或类型不匹配 → 抛错（程序错误不可包容，code-standards.md 第5条）
 *   - 禁止 fallback：不尝试从旧 GraphCanvasState 结构（nodes/edges/metadata）转换
 *     （institution.md 第7条：fallback 是掩盖主逻辑缺陷的低级做法）
 *
 * 测试数据修复：
 *   - 测试 helper 必须改为构造新类型（阶段 6 处理）
 *   - 不通过 migrateSequenceCanvasState 容错来兼容旧 helper
 */
function migrateSequenceCanvasState(raw: Record<string, unknown>): SequenceCanvasState {
  if (typeof raw.participants !== 'object' || raw.participants === null || !Array.isArray(raw.participants)) {
    throw new Error(`migrateSequenceCanvasState: participants 必须是数组，实际: ${typeof raw.participants}`);
  }
  if (!Array.isArray(raw.messages)) {
    throw new Error(`migrateSequenceCanvasState: messages 必须是数组，实际: ${typeof raw.messages}`);
  }
  if (!Array.isArray(raw.notes)) {
    throw new Error(`migrateSequenceCanvasState: notes 必须是数组，实际: ${typeof raw.notes}`);
  }
  if (!Array.isArray(raw.blocks)) {
    throw new Error(`migrateSequenceCanvasState: blocks 必须是数组，实际: ${typeof raw.blocks}`);
  }
  if (!Array.isArray(raw.boxes)) {
    throw new Error(`migrateSequenceCanvasState: boxes 必须是数组，实际: ${typeof raw.boxes}`);
  }
  if (typeof raw.autonumber !== 'boolean') {
    throw new Error(`migrateSequenceCanvasState: autonumber 必须是 boolean，实际: ${typeof raw.autonumber}`);
  }

  return {
    diagramType: 'sequenceDiagram',
    participants: raw.participants as SequenceParticipant[],
    messages: raw.messages as SequenceMessage[],
    notes: raw.notes as SequenceNoteInfo[],
    blocks: raw.blocks as SequenceBlockInfo[],
    boxes: raw.boxes as SequenceBoxInfo[],
    autonumber: raw.autonumber,
    ...(typeof raw.accTitle === 'string' ? { accTitle: raw.accTitle } : {}),
    ...(typeof raw.accDescription === 'string' ? { accDescription: raw.accDescription } : {}),
  };
}
```

### 15. 修改：parse-dispatcher.ts

```typescript
export function parseMermaid(code: string, options?: ParseOptions): ParseResult {
  const diagramType = options?.diagramType ?? detectDiagramType(code);

  switch (diagramType) {
    case 'sequenceDiagram':
      return parseSequence(code);  // 返回 ParseResult<SequenceCanvasState>
    case 'flowchart':
    case 'classDiagram':
    // ... 其他 graph 类型
      return parseGraph(code, diagramType);
    // ... chart 类型
  }
}
```

**needsLayout 标记逻辑**（P1-6 补充）：
- parse-dispatcher.ts line 203-205 `if (withCode.success && isGraphCanvasState(withCode.canvas))` 给图结构类型标记 `needsLayout: true`
- 类型层修复后对 SequenceCanvasState 返回 false → sequence 不再被标记 needsLayout
- **行为正确**：sequence 走专用 SequenceCanvas（SVG 时间轴布局），不需要 React Flow 自动布局
- 此处无需修改，自动正确

### 16. 修改：serialize-dispatcher.ts

**分发结构决策**（P1-4 补充）：保留 `switch (canvas.diagramType)` 分发结构，原因：
- diagramType 字段判断等价于类型守卫（discriminated union 的 discriminator）
- switch 穷尽性更好（新增 diagramType 时编译器提示未处理分支）
- 现有代码已用 switch（line 68 `case 'sequenceDiagram': return serializeSequence(canvas)`），保持一致性
- 仅需修改 `serializeSequence(canvas)` 的参数类型（canvas: CanvasState → 自动收窄为 SequenceCanvasState）

```typescript
export function serializeMermaid(canvas: CanvasState): { mermaid: string; errors: SerializeError[] } {
  switch (canvas.diagramType) {
    case 'sequenceDiagram':
      return serializeSequence(canvas);  // canvas 自动收窄为 SequenceCanvasState
    case 'flowchart':
    case 'classDiagram':
    // ... 其他 graph 类型
      return serializeGraph(canvas);
    // ... chart 类型
  }
}
```

### 17. 修改：CanvasEmitter.extractSnapshot（无需修改，自动正确）

```typescript
function extractSnapshot(canvas: CanvasState): CanvasSnapshot | undefined {
  if (!isGraphCanvasState(canvas)) {
    return undefined;  // ← sequenceDiagram 自动返回 undefined，bug 修复
  }
  // ... 提取 snapshot
}
```

### 18. 修改：canvas.tsx 分发器

```typescript
export function Canvas(props: CanvasDispatcherProps) {
  const { syncCanvas } = props;

  // 时序图 → SequenceCanvas（专用 SVG 渲染器，不使用 React Flow）
  if (isSequenceCanvasState(syncCanvas)) {  // ← 修复：用正确的类型守卫
    return (
      <SequenceCanvasErrorBoundary>
        <SequenceCanvas {...props} syncCanvas={syncCanvas} />
      </SequenceCanvasErrorBoundary>
    );
  }

  // 甘特图 → GanttCanvas
  if (isGanttCanvasState(syncCanvas)) { /* ... 不变 */ }

  // 其他图结构类型 → GraphCanvas（React Flow）
  if (isGraphCanvasState(syncCanvas)) { /* ... 不变 */ }

  // 数据图表类型 → SpecializedRenderer
  // ... 不变
}
```

### 19. 修改：SequenceCanvas 内部数据流

#### 19.1 组件 state 与 props 类型

```typescript
interface SequenceCanvasProps extends CanvasProps {
  syncCanvas: SequenceCanvasState;  // ← 类型收窄
}

function SequenceCanvas(props: SequenceCanvasProps) {
  const { syncCanvas, onCanvasChange } = props;

  // 内部 state（替代原 nodes/edges/metadata）
  const [participants, setParticipants] = useState<SequenceParticipant[]>(syncCanvas.participants);
  const [messages, setMessages] = useState<SequenceMessage[]>(syncCanvas.messages);
  const [notes, setNotes] = useState<SequenceNoteInfo[]>(syncCanvas.notes);
  const [blocks, setBlocks] = useState<SequenceBlockInfo[]>(syncCanvas.blocks);
  const [boxes, setBoxes] = useState<SequenceBoxInfo[]>(syncCanvas.boxes);
  const [autonumber, setAutonumber] = useState<boolean>(syncCanvas.autonumber);
  const [accTitle, setAccTitle] = useState<string | undefined>(syncCanvas.accTitle);
  const [accDescription, setAccDescription] = useState<string | undefined>(syncCanvas.accDescription);

  // refs（用于 notifyUpdate 拼装 canvas）
  const participantsRef = useRef(participants);
  const messagesRef = useRef(messages);
  const notesRef = useRef(notes);
  const blocksRef = useRef(blocks);
  const boxesRef = useRef(boxes);
  const autonumberRef = useRef(autonumber);
  const accTitleRef = useRef(accTitle);
  const accDescriptionRef = useRef(accDescription);
  // ref 同步：每次 render 后更新
  participantsRef.current = participants;
  messagesRef.current = messages;
  notesRef.current = notes;
  blocksRef.current = blocks;
  boxesRef.current = boxes;
  autonumberRef.current = autonumber;
  accTitleRef.current = accTitle;
  accDescriptionRef.current = accDescription;

  // syncCanvas → 内部 state 同步（替代原 syncCanvas.nodes/edges/metadata）
  useEffect(() => { setParticipants(syncCanvas.participants); }, [syncCanvas.participants]);
  useEffect(() => { setMessages(syncCanvas.messages); }, [syncCanvas.messages]);
  useEffect(() => { setNotes(syncCanvas.notes); }, [syncCanvas.notes]);
  useEffect(() => { setBlocks(syncCanvas.blocks); }, [syncCanvas.blocks]);
  useEffect(() => { setBoxes(syncCanvas.boxes); }, [syncCanvas.boxes]);
  useEffect(() => { setAutonumber(syncCanvas.autonumber); }, [syncCanvas.autonumber]);
  useEffect(() => { setAccTitle(syncCanvas.accTitle); }, [syncCanvas.accTitle]);
  useEffect(() => { setAccDescription(syncCanvas.accDescription); }, [syncCanvas.accDescription]);
```

#### 19.2 派生 SequenceAST + Layout（替代原 graphCanvas + mapCanvasStateToAst）

```typescript
  // 拼装当前 SequenceCanvasState（替代原 graphCanvas: GraphCanvasState）
  const canvasState = useMemo<SequenceCanvasState>(() => ({
    diagramType: 'sequenceDiagram',
    participants,
    messages,
    notes,
    blocks,
    boxes,
    autonumber,
    ...(accTitle !== undefined ? { accTitle } : {}),
    ...(accDescription !== undefined ? { accDescription } : {}),
  }), [participants, messages, notes, blocks, boxes, autonumber, accTitle, accDescription]);

  // mapCanvasStateToAst 签名变更为 (canvas: SequenceCanvasState) => SequenceAST
  const ast = useMemo(() => mapCanvasStateToAst(canvasState), [canvasState]);
  const layout = useMemo(() => calculateLayout(ast), [ast]);
```

#### 19.3 notifyUpdate（拼装 SequenceCanvasState 并 emit）

```typescript
  const notifyUpdate = useCallback(() => {
    const canvas: SequenceCanvasState = {
      diagramType: 'sequenceDiagram',
      participants: participantsRef.current,
      messages: messagesRef.current,
      notes: notesRef.current,
      blocks: blocksRef.current,
      boxes: boxesRef.current,
      autonumber: autonumberRef.current,
      ...(accTitleRef.current !== undefined ? { accTitle: accTitleRef.current } : {}),
      ...(accDescriptionRef.current !== undefined ? { accDescription: accDescriptionRef.current } : {}),
      ...(rawCodeRef.current ? { rawCode: rawCodeRef.current } : {}),
    };
    const newMermaid = canvasEmitter.emitCanvasChange(canvas);
    setMermaidCode(newMermaid);
  }, [canvasEmitter]);
```

#### 19.4 handleCodeChange（P0 阻塞：必须用 isSequenceCanvasState 替换 isGraphCanvasState）

**当前 bug 隐患**：原代码 line 366 `if (!isGraphCanvasState(newCanvas))` 在类型层修复后对 sequence 永远返回 true，导致同类型代码编辑全部进入错误分支。

```typescript
  const handleCodeChange = useCallback((code: string) => {
    const result = codeConverter.codeToCanvas(code);
    if (!result.success) {
      setCodeError(result.errors.map((e) => e.message).join('; '));
      return;
    }

    const newCanvas = result.canvas;

    // 跨类型切换：通过 emitCanvasChange 通知外部（payload.fullState 携带新 canvas）
    if (newCanvas.diagramType !== 'sequenceDiagram') {
      setCodeError(null);
      const newMermaid = canvasEmitter.emitCanvasChange(newCanvas);
      setMermaidCode(newMermaid);
      return;
    }

    // 同类型更新：用 isSequenceCanvasState 替换原 isGraphCanvasState
    // （修复后 isGraphCanvasState 对 sequence 永远 false，原逻辑会全部进入错误分支）
    if (!isSequenceCanvasState(newCanvas)) {
      setCodeError('内部错误：解析结果不是 SequenceCanvasState');
      return;
    }

    // 源头拦截：校验激活/停用配对（输入从 MermaidEdge[] 改为 SequenceMessage[]）
    if (!validateAndToast(newCanvas.messages)) {
      setCodeError('代码中存在激活/停用配对失配，画布保持上一份合法状态');
      return;
    }

    // 应用解析结果（直接写入专用字段，替代原 setNodes/setEdges/setMetadata）
    setParticipants(newCanvas.participants);
    setMessages(newCanvas.messages);
    setNotes(newCanvas.notes);
    setBlocks(newCanvas.blocks);
    setBoxes(newCanvas.boxes);
    setAutonumber(newCanvas.autonumber);
    if (newCanvas.accTitle !== undefined) setAccTitle(newCanvas.accTitle);
    if (newCanvas.accDescription !== undefined) setAccDescription(newCanvas.accDescription);
    setCodeError(null);
    setSelection(null);

    const newMermaid = canvasEmitter.emitCanvasChange(newCanvas);
    setMermaidCode(newMermaid);
  }, [codeConverter, canvasEmitter, validateAndToast]);
```

#### 19.5 handleCreateMessage（P0 阻塞：创建 SequenceMessage 替代 MermaidEdge）

**当前 bug 隐患**：原代码创建 `MermaidEdge`，类型层修复后 MermaidEdgeData 删除 sequence 字段，旧代码无法编译。

```typescript
  const handleCreateMessage = useCallback(
    (sourceId: string, targetId: string) => {
      // 修复：创建 SequenceMessage（替代 MermaidEdge）
      const newMessage: SequenceMessage = {
        id: `seq-msg-${Date.now()}`,
        from: sourceId,
        to: targetId,
        label: '',
        messageType: 'solid-arrow',  // 默认箭头类型
        sequence: messagesRef.current.length,  // 追加到末尾
      };
      setMessages((msgs) => [...msgs, newMessage]);
      // 自动选中新消息 + 进入编辑状态
      setSelection({ type: 'message', id: newMessage.id });
      setEditingMessageId(newMessage.id);
      setTimeout(() => notifyUpdate(), 0);
    },
    [notifyUpdate],
  );
```

#### 19.6 其他 handler 签名调整一览

所有操作 MermaidNode/MermaidEdge 的 handler 改为操作 SequenceParticipant/SequenceMessage：

| 原签名 | 新签名 |
|--------|--------|
| `handleAddParticipant(_shape: MermaidNode['data']['shape'])` 创建 MermaidNode + metadata.participants 双数据源 | `handleAddParticipant(actorType: SequenceActorType)` 创建 SequenceParticipant 单数据源 |
| `confirmParticipantEdit(id, newLabel)` 改 nodes + metadata.participants 双写 | `confirmParticipantEdit(id, newLabel)` 改 participants 单写 |
| `handleUpdateParticipant(id, data: Partial<MermaidNode['data']>)` 双写 | `handleUpdateParticipant(id, data: Partial<SequenceParticipant>)` 单写 |
| `handleUpdateMessage(id, data: Partial<MermaidEdge['data']>)` | `handleUpdateMessage(id, data: Partial<SequenceMessage>)` |
| `handleUpdateMessageSource/Target(id, source/target)` 改 edge.source/target | `handleUpdateMessageSource/Target(id, from/to)` 改 message.from/to |
| `handleReorderMessage` 操作 edgesRef + 重排 `data.sequence` | 操作 messagesRef + 重排 `sequence` 字段 |
| Delete 参与者：filter nodes + filter edges + filter metadata.participants/notes | Delete 参与者：filter participants + filter messages（from/to 引用）+ filter notes |
| Delete 消息：filter edges | Delete 消息：filter messages |
| `selectedParticipant = nodes.find(n => n.id === id)` | `selectedParticipant = participants.find(p => p.id === id)` |
| `selectedMessage = edges.find(e => e.id === id)` | `selectedMessage = messages.find(m => m.id === id)` |
| `sortedEdges = [...edges].sort(by data.sequence)` | `sortedMessages = [...messages].sort(by sequence)` |

#### 19.7 渲染层 props 适配

| 子组件 | 原消费类型 | 新消费类型 |
|--------|-----------|-----------|
| `ParticipantRow` | `MermaidNode` | `SequenceParticipant` |
| `MessageRow` | `MermaidEdge` | `SequenceMessage` |
| `NoteRow` | `SequenceNoteInfo`（来自 metadata.notes） | `SequenceNoteInfo`（来自 canvas.notes） |
| `BlockFrame` | `SequenceBlockInfo`（来自 metadata.blocks） | `SequenceBlockInfo`（来自 canvas.blocks） |
| `BoxFrame` | `SequenceBoxInfo`（来自 metadata.sequenceBoxes） | `SequenceBoxInfo`（来自 canvas.boxes） |
| `Lifeline` | `actorLayout` | `actorLayout`（不变，layout 内部类型） |
| `ActivationBar` | `activation` | `activation`（不变，layout 内部类型） |

#### 19.8 属性编辑器字段映射（P0 阻塞，必须与阶段 1 同 PR）

5 个属性编辑器（`packages/editor/src/components/sequence/`）的字段映射表：

**ParticipantEditor**（`participant-editor.tsx`）：

| 原字段（MermaidNodeData） | 新字段（SequenceParticipant） | 说明 |
|--------------------------|------------------------------|------|
| `participant: MermaidNode` | `participant: SequenceParticipant` | props 类型 |
| `onUpdate: (data: Partial<MermaidNode['data']>) => void` | `onUpdate: (data: Partial<SequenceParticipant>) => void` | 回调签名 |
| `data.label` | `participant.label` | 名称 |
| `data.participantType ?? 'participant'` | `participant.actorType` | 类型（2 种 → 8 种） |
| `data.sequenceBoxName` | `participant.boxId` | 所属 Box（boxName → boxId，更稳定） |
| `data.sequenceLinks` | `participant.links` | 链接 |
| `data.sequenceProperties` | `participant.properties` | 属性 |
| `onUpdate({ participantType: ... })` | `onUpdate({ actorType: ... })` | 类型更新 |
| `onUpdate({ sequenceBoxName: ... })` | `onUpdate({ boxId: ... })` | Box 更新 |
| `onUpdate({ sequenceLinks: parsed })` | `onUpdate({ links: parsed })` | 链接更新 |
| `onUpdate({ sequenceProperties: parsed })` | `onUpdate({ properties: parsed })` | 属性更新 |

`PARTICIPANT_TYPE_OPTIONS` 从 2 种扩展为 8 种（SequenceActorType）：
```typescript
const ACTOR_TYPE_OPTIONS: { value: SequenceActorType; label: string }[] = [
  { value: 'participant', label: 'Participant' },
  { value: 'actor', label: 'Actor' },
  { value: 'boundary', label: 'Boundary' },
  { value: 'collections', label: 'Collections' },
  { value: 'control', label: 'Control' },
  { value: 'database', label: 'Database' },
  { value: 'entity', label: 'Entity' },
  { value: 'queue', label: 'Queue' },
];
```

**MessageEditor**（`message-editor.tsx`）：

| 原字段（MermaidEdge + MermaidEdgeData） | 新字段（SequenceMessage） | 说明 |
|----------------------------------------|--------------------------|------|
| `message: MermaidEdge` | `message: SequenceMessage` | props 类型 |
| `participants: SequenceParticipantInfo[]` | `participants: SequenceParticipant[]` | 参与者列表类型 |
| `onUpdate: (data: Partial<MermaidEdge['data']>) => void` | `onUpdate: (data: Partial<SequenceMessage>) => void` | 回调签名 |
| `onUpdateSource: (source: string) => void` | `onUpdateFrom: (from: string) => void` | 源更新（重命名） |
| `onUpdateTarget: (target: string) => void` | `onUpdateTo: (to: string) => void` | 目标更新（重命名） |
| `message.source` | `message.from` | From 字段 |
| `message.target` | `message.to` | To 字段 |
| `data.label ?? ''` | `message.label` | 消息文本 |
| `data.messageType ?? 'solid-arrow'` | `message.messageType` | 箭头类型 |
| `data.activate === true` | `message.activate === true` | 激活 |
| `data.deactivate === true` | `message.deactivate === true` | 停用 |
| `typeof data.sequence === 'number' ? data.sequence + 1 : '未知'` | `message.sequence + 1` | 顺序 |

**NoteEditor / BoxEditor**（`note-editor.tsx` / `box-editor.tsx`）：

| 原字段 | 新字段 | 说明 |
|--------|--------|------|
| `participants: SequenceParticipantInfo[]` | `participants: SequenceParticipant[]` | 参与者列表类型（其他不变） |

**BlockEditor**（`block-editor.tsx`）：不引用被删除字段，无需字段映射（仅类型签名可能需要更新）


### 20. 修改：mapAstToCanvasState（sequence-parser.ts）

**P1 补充**：除 `mapAstToCanvasState` 函数签名变更外，还需修改：
- `SequenceParseResult.canvas` 字段类型：`GraphCanvasState` → `SequenceCanvasState`（line 73）
- `parseSequence` 失败分支的 `emptyCanvas`：`GraphCanvasState` → `SequenceCanvasState`（line 475-479）

```typescript
// SequenceParseResult 接口（line 73）
export interface SequenceParseResult {
  success: boolean;
  canvas: SequenceCanvasState;  // ← 修改：从 GraphCanvasState 改为 SequenceCanvasState
  errors: ParseError[];
}

// parseSequence 失败分支（line 475-479）
const emptyCanvas: SequenceCanvasState = {
  diagramType: 'sequenceDiagram',
  participants: [],
  messages: [],
  notes: [],
  blocks: [],
  boxes: [],
  autonumber: false,
};

// mapAstToCanvasState 函数
function mapAstToCanvasState(ast: SequenceAST): SequenceCanvasState {
  const participants: SequenceParticipant[] = [];
  for (const [id, actor] of ast.actors) {
    participants.push({
      id,
      label: actor.description || actor.name,
      actorType: normalizeActorType(actor.type),
      explicitlyDeclared: actor.explicitlyDeclared,
      ...(actor.box ? { boxId: actor.box.id } : {}),
      ...(actor.wrap ? { wrap: true } : {}),
      ...(actor.links ? { links: actor.links } : {}),
      ...(actor.properties ? { properties: actor.properties } : {}),
    });
  }

  const messages: SequenceMessage[] = [];
  for (const msg of ast.messages) {
    if (msg.type !== 'message') continue;  // 跳过 Note/Block/AUTONUMBER
    messages.push({
      id: `seq-msg-${msg.sequence}`,
      from: msg.from,
      to: msg.to,
      label: msg.message,
      messageType: LINETYPE_TO_ARROW_TYPE[msg.type],
      sequence: msg.sequence,
      ...(msg.activate ? { activate: true } : {}),
      ...(msg.deactivate ? { deactivate: true } : {}),
      // create/destroy 从 ast.createdActors/destroyedActors 派生
    });
  }

  // create/destroy 标记
  for (const [actorId, msgIdx] of ast.createdActors) {
    const msg = messages.find(m => m.sequence === msgIdx);
    if (msg && msg.to === actorId) msg.create = true;
  }
  for (const [actorId, msgIdx] of ast.destroyedActors) {
    const msg = messages.find(m => m.sequence === msgIdx);
    if (msg && msg.to === actorId) msg.destroy = true;
  }

  return {
    diagramType: 'sequenceDiagram',
    participants,
    messages,
    notes: mapNotes(ast),
    blocks: mapBlocks(ast),
    boxes: mapBoxes(ast),
    autonumber: ast.sequenceNumbersEnabled,
    ...(ast.accTitle ? { accTitle: ast.accTitle } : {}),
    ...(ast.accDescr ? { accDescription: ast.accDescr } : {}),
  };
}
```

### 20.1 修改：sequence-serializer.ts + 子模块（P1 补充）

**字段映射表**：

| 文件 | 原字段（GraphCanvasState） | 新字段（SequenceCanvasState） | 行号 |
|------|--------------------------|------------------------------|------|
| `sequence-serializer.ts` | `canvas as GraphCanvasState` | 直接使用 `canvas: SequenceCanvasState` | line 69 |
| `sequence-serializer.ts` | `graphCanvas.metadata?.accTitle` | `canvas.accTitle` | line 78 |
| `sequence-serializer.ts` | `graphCanvas.metadata?.accDescription` | `canvas.accDescription` | line 78 |
| `sequence-serializer.ts` | `graphCanvas.metadata?.autonumber` | `canvas.autonumber` | line 78 |
| `sequence-serializer.ts` | `graphCanvas.metadata?.sequenceBoxes` | `canvas.boxes` | line 78 |
| `sequence-serializer.ts` | `serializeMessagesWithBlocks(canvas: GraphCanvasState, ...)` | `serializeMessagesWithBlocks(canvas: SequenceCanvasState, ...)` | line 100, 128 |
| `sequence-serializer.ts` | `graphCanvas.nodes` | `canvas.participants` | line 100 |
| `participant-serializer.ts` | `serializeParticipants(nodes: MermaidNode[], boxes)` | `serializeParticipants(participants: SequenceParticipant[], boxes)` | line 34 |
| `participant-serializer.ts` | `node.data.sequenceExplicitlyDeclared` | `participant.explicitlyDeclared` | line 71 |
| `participant-serializer.ts` | `node.data.sequenceActorType` | `participant.actorType` | line 85 |
| `participant-serializer.ts` | `node.data.label` | `participant.label` | - |
| `participant-serializer.ts` | `node.id` | `participant.id` | - |
| `message-serializer.ts` | `serializeMessage(edge: MermaidEdge, indent)` | `serializeMessage(message: SequenceMessage, indent)` | line 108 |
| `message-serializer.ts` | `edge.data.messageType` | `message.messageType` | line 109+ |
| `message-serializer.ts` | `edge.source` / `edge.target` | `message.from` / `message.to` | - |
| `message-serializer.ts` | `edge.data.label` | `message.label` | - |
| `message-serializer.ts` | `edge.data.activate` / `edge.data.deactivate` | `message.activate` / `message.deactivate` | - |
| `message-serializer.ts` | `edge.data.create` / `edge.data.destroy` | `message.create` / `message.destroy` | - |
| `note-serializer.ts` | `canvas.metadata?.notes` | `canvas.notes` | - |
| `block-serializer.ts` | `canvas.metadata?.blocks` | `canvas.blocks` | - |

**SequenceActorType 与 PARTICIPANT_TYPE 关系**（P2-1 补充）：
- `PARTICIPANT_TYPE` 是 jison 解析器内部的数值常量枚举（`parser/sequence/types.ts`），保留不变（jison 内部使用）
- `SequenceActorType` 是 CanvasState 层的字符串字面量联合类型（8 种），是 SequenceParticipant.actorType 的类型
- 两者通过 `normalizeActorType(actor.type: number): SequenceActorType` 转换（在 mapAstToCanvasState 中调用）
- 序列化时通过 `actorTypeToString(actorType: SequenceActorType): string` 转换为 mermaid 关键字
- 不替换 PARTICIPANT_TYPE，因为它在 jison 解析层使用，与 CanvasState 层解耦

### 21. 修改：mapCanvasStateToAst（sequence-ast-mapper.ts）

```typescript
export function mapCanvasStateToAst(canvas: SequenceCanvasState): SequenceAST {
  const actors = new Map<string, Actor>();
  for (const p of canvas.participants) {
    actors.set(p.id, {
      name: p.id,
      description: p.label,
      type: p.actorType,
      explicitlyDeclared: p.explicitlyDeclared ?? true,
      ...(p.boxId ? { box: canvas.boxes.find(b => b.id === p.boxId) } : {}),
      ...(p.wrap ? { wrap: true } : {}),
      ...(p.links ? { links: p.links } : {}),
      ...(p.properties ? { properties: p.properties } : {}),
    });
  }
  
  const messages: Message[] = canvas.messages.map(m => ({
    from: m.from,
    to: m.to,
    message: m.label,
    type: ARROW_TYPE_TO_LINETYPE[m.messageType],
    sequence: m.sequence,
    activate: m.activate,
    deactivate: m.deactivate,
    // create/destroy 转换为 createdActors/destroyedActors
  }));
  
  const createdActors = new Map<string, number>();
  const destroyedActors = new Map<string, number>();
  for (const m of canvas.messages) {
    if (m.create) createdActors.set(m.to, m.sequence);
    if (m.destroy) destroyedActors.set(m.to, m.sequence);
  }
  
  return {
    actors,
    messages,
    notes: canvas.notes.map(/* ... */),
    boxes: canvas.boxes.map(/* ... */),
    createdActors,
    destroyedActors,
    sequenceNumbersEnabled: canvas.autonumber,
    accTitle: canvas.accTitle,
    accDescr: canvas.accDescription,
  };
}
```

### 22. 修改：GetInputHandler（packages/server/src/bus/handlers/get-input-handler.ts）

**P0 阻塞**：当前 line 72 `if (!isGraphCanvasState(activeCanvas))` 修复后对 sequence 返回 true（拒绝服务），line 79/107 读 `activeCanvas.nodes.length`/`activeCanvas.edges.length` 对 SequenceCanvasState 不存在。

#### 22.1 GetInputResult 接口扩展

```typescript
export interface GetInputResult {
  status: 'success' | 'already_consumed' | 'empty' | 'ai_content' | 'error';
  mermaid?: string;
  viewId: string;
  title: string | null;
  diagramType?: DiagramType;
  // 图结构类型专用
  nodeCount?: number;
  edgeCount?: number;
  direction?: FlowchartDirection;
  // 时序图专用（新增）
  participantCount?: number;
  messageCount?: number;
  // 通用
  canvasSource?: CanvasSource;
  lastConsumedAt?: number | null;
  message?: string;
  note?: string;
}
```

#### 22.2 handleActiveView 分支处理

```typescript
private handleActiveView(
  targetViewId: string,
  title: string | null,
  store: OperationContext['store'],
  broadcastEmitter: OperationContext['broadcastEmitter'],
  workspaceRoot: string,
  _context: OperationContext,
): OperationResult<GetInputResult> {
  const state = store.getState();
  const activeCanvas = state.getActiveCanvas();

  // 数据图表类型（gantt/pie 等）不支持 get_input
  if (!isGraphCanvasState(activeCanvas) && !isSequenceCanvasState(activeCanvas)) {
    return { success: true, data: { status: 'error', viewId: targetViewId, title, message: `不支持的图表类型: ${activeCanvas.diagramType}` } };
  }

  const consumedState = state.getActiveConsumed();

  // 空画布判断（按类型分支）
  const isEmpty = isSequenceCanvasState(activeCanvas)
    ? activeCanvas.participants.length === 0
    : activeCanvas.nodes.length === 0;
  if (isEmpty) {
    return { success: true, data: { status: 'empty', viewId: targetViewId, title, message: '画布为空，请先在编辑器中绘制内容' } };
  }

  if (consumedState.consumed) {
    return { success: true, data: { status: 'already_consumed', viewId: targetViewId, title, lastConsumedAt: consumedState.lastConsumedAt, canvasSource: consumedState.canvasSource, message: '画布已消费，用户需点击重新启用或编辑画布后再次询问' } };
  }

  if (consumedState.canvasSource === 'ai') {
    return { success: true, data: { status: 'ai_content', viewId: targetViewId, title, lastConsumedAt: consumedState.lastConsumedAt, message: '画布当前内容为AI生成，如需分析请先编辑画布' } };
  }

  // 成功读取：序列化 + 标记已消费 + 广播
  const serializeResult = serializeMermaid(activeCanvas);
  const newState = consumedReducer(consumedState, { type: 'CONSUME' });
  store.getState().updateActiveConsumed(newState);
  broadcastEmitter.broadcastConsumedUpdate(workspaceRoot, store.getState().getActiveConsumed());

  // 返回数据按类型分支填充
  if (isSequenceCanvasState(activeCanvas)) {
    return {
      success: true,
      data: {
        status: 'success',
        mermaid: serializeResult.mermaid,
        viewId: targetViewId,
        title,
        diagramType: 'sequenceDiagram',
        participantCount: activeCanvas.participants.length,
        messageCount: activeCanvas.messages.length,
        canvasSource: consumedState.canvasSource,
      },
    };
  }

  // 此处 activeCanvas 已收窄为 GraphCanvasState
  return {
    success: true,
    data: {
      status: 'success',
      mermaid: serializeResult.mermaid,
      viewId: targetViewId,
      title,
      nodeCount: activeCanvas.nodes.length,
      edgeCount: activeCanvas.edges.length,
      direction: activeCanvas.direction,
      canvasSource: consumedState.canvasSource,
    },
  };
}
```

#### 22.3 handleInactiveView 同步适配

```typescript
private async handleInactiveView(
  targetViewId: string,
  title: string | null,
  loader: OperationContext['loader'],
): Promise<OperationResult<GetInputResult>> {
  const content = await loader.loadViewContent(targetViewId);
  if (!content) {
    return { success: true, data: { status: 'error', viewId: targetViewId, title, message: `视图内容加载失败` } };
  }

  if (content.consumed.consumed) {
    return { success: true, data: { status: 'already_consumed', viewId: targetViewId, title, lastConsumedAt: content.consumed.lastConsumedAt, canvasSource: content.consumed.canvasSource, message: `视图 ${title ?? targetViewId} 已消费` } };
  }

  if (content.consumed.canvasSource === 'ai') {
    return { success: true, data: { status: 'ai_content', viewId: targetViewId, title, lastConsumedAt: content.consumed.lastConsumedAt, canvasSource: 'ai', message: `视图 ${title ?? targetViewId} 内容为AI生成，如需分析请先编辑` } };
  }

  const serializeResult = serializeMermaid(content.canvas);
  const canvas = content.canvas;

  // 按类型分支返回统计字段
  if (isSequenceCanvasState(canvas)) {
    return {
      success: true,
      data: {
        status: 'success',
        mermaid: serializeResult.mermaid,
        viewId: targetViewId,
        title,
        diagramType: 'sequenceDiagram',
        participantCount: canvas.participants.length,
        messageCount: canvas.messages.length,
        canvasSource: content.consumed.canvasSource,
        note: '读取非活动视图，未标记已消费',
      },
    };
  }

  const graphCanvas = isGraphCanvasState(canvas) ? canvas : null;
  return {
    success: true,
    data: {
      status: 'success',
      mermaid: serializeResult.mermaid,
      viewId: targetViewId,
      title,
      diagramType: canvas.diagramType,
      nodeCount: graphCanvas?.nodes.length ?? 0,
      edgeCount: graphCanvas?.edges.length ?? 0,
      direction: graphCanvas?.direction,
      canvasSource: content.consumed.canvasSource,
      note: '读取非活动视图，未标记已消费',
    },
  };
}
```

### 23. 修改：CreateViewHandler（packages/server/src/bus/handlers/create-view-handler.ts）

**P1**：line 51-52、line 101-108 读 `nodes.length`/`edges.length` 对 SequenceCanvasState 不存在。

```typescript
// 解析失败判断（line 51-55）
const graphCanvas = isGraphCanvasState(canvas) ? canvas : null;
const sequenceCanvas = isSequenceCanvasState(canvas) ? canvas : null;
const nodeCount = graphCanvas?.nodes.length ?? 0;
const participantCount = sequenceCanvas?.participants.length ?? 0;
const hasContent = nodeCount > 0 || participantCount > 0;
if (!parseResult.success && !hasContent && canvas.diagramType === detectedType) {
  return { success: false, error: 'Mermaid代码解析失败', data: { parseErrors } };
}

// 返回数据填充（line 100-111）
return {
  success: true,
  data: {
    viewId,
    diagramType: canvas.diagramType,
    nodeCount: graphCanvas?.nodes.length ?? 0,
    edgeCount: graphCanvas?.edges.length ?? 0,
    participantCount: sequenceCanvas?.participants.length ?? 0,
    messageCount: sequenceCanvas?.messages.length ?? 0,
    parseErrors,
  },
};
```

**CreateViewResult 接口扩展**：

```typescript
export interface CreateViewResult {
  viewId?: string;
  diagramType?: DiagramType;
  // 图结构类型
  nodeCount?: number;
  edgeCount?: number;
  // 时序图（新增）
  participantCount?: number;
  messageCount?: number;
  parseErrors: ParseError[];
}
```

### 24. 修改：Store.updateActiveCanvas（packages/server/src/store.ts）

**P1**：line 352-358 硬编码 diagramType 列表包含 `'sequenceDiagram'`，类型层修复后 sequence 不再走部分更新路径，必须用 `isGraphDiagramType()` 替换硬编码列表。

```typescript
updateActiveCanvas: (canvas) => {
  const state = get();
  if (!state.activeViewId) {
    return;
  }

  const currentCanvas = state.activeCanvas;

  // 修复：用 isGraphDiagramType 替换硬编码 diagramType 列表
  // 类型层修复后 sequenceDiagram 不再是 GraphDiagramType，自动走 else 分支（不更新）
  // sequence 画布的更新走 updateActiveCanvasState（全量替换）路径
  if (!isGraphDiagramType(currentCanvas.diagramType)) {
    // 数据图表类型和时序图类型不支持部分更新（应由 updateActiveCanvasState 处理）
    return;
  }

  // currentCanvas 已收窄为 GraphCanvasState（isGraphDiagramType 类型守卫）
  const graphCanvas = currentCanvas as GraphCanvasState;

  const newCanvas: GraphCanvasState = {
    diagramType: graphCanvas.diagramType,
    nodes: canvas.nodes ?? graphCanvas.nodes,
    edges: canvas.edges ?? graphCanvas.edges,
    direction: canvas.direction ?? graphCanvas.direction,
    metadata: canvas.metadata ?? graphCanvas.metadata,
    ...(canvas.rawCode !== undefined ? { rawCode: canvas.rawCode } : {}),
    ...(canvas.needsLayout !== undefined ? { needsLayout: canvas.needsLayout } : {}),
  };

  const newViews = state.views.map((v) =>
    v.id === state.activeViewId ? { ...v, updatedAt: Date.now() } : v
  );

  set({
    views: newViews,
    activeCanvas: newCanvas,
  });
},
```

**说明**：
- 原硬编码列表包含 7 个 diagramType（含 sequenceDiagram），修复后用 `isGraphDiagramType()` 函数式判断
- sequence 画布的本地编辑经 `updateActiveCanvasState` 路径（全量替换），不经 `updateActiveCanvas`
- 编辑器端 SequenceCanvas 通过 `payload.snapshot === undefined` 走 `setActiveCanvas`（web-editor） → 服务端 `updateActiveCanvasState`，路径正确

**updateActiveCanvasState 中 isGraphCanvasState 使用保持不变**（v3 补充）：
- store.ts line 415-417 `...(isGraphCanvasState(canvas) && canvas.needsLayout === undefined && isGraphCanvasState(currentCanvas) && currentCanvas.needsLayout !== undefined ? { needsLayout: currentCanvas.needsLayout } : {})` 用于保留 needsLayout
- 类型层修复后对 SequenceCanvasState 返回 false → 走 else 分支不保留 needsLayout
- 行为正确：sequence 画布没有 needsLayout 字段（专用字段不包含），不应保留
- 此处无需修改，自动正确

### 25. 修改：PropertyPanel（packages/editor/src/components/property-panel.tsx）

**P0 阻塞**：line 314-332 引用已删除的 `participantType` 字段，line 477-495 引用已删除的 `edge.data.messageType` 字段，类型层修复后编译失败。

**死代码分析**：
- PropertyPanel 仅在 `graph-canvas.tsx:1803` 被使用
- SequenceCanvas 不引用 PropertyPanel（仅 line 1143 有同名 className 容器，是不同组件）
- sequence 不走 GraphCanvas → PropertyPanel 永远不会收到 `diagramType === 'sequenceDiagram'` 的节点/边
- 两个 sequence 分支是死代码，删除符合"禁止过渡期代码"原则

**改动**：

```typescript
// NodePropertyEditor 中删除 line 314-332：
// {/* sequenceDiagram: 参与者类型 */}
// {diagramType === 'sequenceDiagram' && (
//   <label className="panel-label">
//     参与者类型
//     <select ... value={node.data.participantType ?? 'participant'} ...>
//       {PARTICIPANT_TYPE_OPTIONS.map(...)}
//     </select>
//   </label>
// )}
// ← 整段删除（引用已删除的 participantType 字段，且分支永不执行）

// EdgePropertyEditor 中删除 line 477-495：
// {/* sequenceDiagram: 消息线型 */}
// {diagramType === 'sequenceDiagram' && (
//   <label className="panel-label">
//     消息线型
//     <select ... value={edge.data.messageType ?? 'solid-arrow'} ...>
//       {SEQUENCE_MESSAGE_TYPE_OPTIONS.map(...)}
//     </select>
//   </label>
// )}
// ← 整段删除（引用已删除的 messageType 字段，且分支永不执行）
```

**附带清理**：
- 若 `PARTICIPANT_TYPE_OPTIONS` 和 `SEQUENCE_MESSAGE_TYPE_OPTIONS` 常量仅在这两个死分支使用，同步删除常量定义
- 用 Grep 验证：若其他文件引用则保留，否则删除

---

## 关键不变式与设计论证

### 不变式 I1：路径 B 无回环

**断言**：SequenceCanvas 本地操作 → notifyUpdate → emitCanvasChange → App.tsx.handleCanvasChange → store.setActiveCanvas → syncCanvas 变化 → SequenceCanvas useEffect 同步，此路径不会触发再次 notifyUpdate。

**论证**：
1. SequenceCanvas 内部 state（participants/messages/...）由两类来源更新：
   - 用户交互 handler 直接 setState（路径 B 起点）→ 不触发 useEffect 同步逻辑
   - syncCanvas 变化触发 useEffect setState（路径 B 终点）→ useEffect 仅做 `setParticipants(syncCanvas.participants)` 等纯赋值
2. useEffect 内部不调用 notifyUpdate，因此 syncCanvas → useEffect → setState 链路终止于 state 更新，不回环
3. setState 后触发重渲染，但 notifyUpdate 仅在用户交互 handler 中显式调用，不在 useEffect/render 中调用
4. 结论：路径 B 单向无回环

**与 GraphCanvas 路径对比**：
- GraphCanvas 内部 state 通过 `useNodesState`/`useEdgesState` 管理，本地操作通过 `onNodesChange`/`onEdgesChange` 直接 setState
- GraphCanvas 走 `payload.snapshot !== undefined` → `updateActiveCanvas`（部分更新），不走 `setActiveCanvas`
- 两端 useEffect 同步逻辑均不调用 notify 类回调，无回环

### 不变式 I2：GraphCanvas vs SequenceCanvas 更新路径不一致的合理性

**GraphCanvas 路径**：本地操作 → emitCanvasChange（snapshot !== undefined）→ App.tsx 不调用 setActiveCanvas → sendCanvasChange → 服务端 `updateActiveCanvas`（部分更新）→ 广播排除发送方 → 本端不收到自己的更新 → 本端 state 已是最新（本地乐观更新）

**SequenceCanvas 路径**：本地操作 → emitCanvasChange（snapshot === undefined）→ App.tsx 调用 setActiveCanvas → sendCanvasChange → 服务端 `updateActiveCanvasState`（全量替换）→ 广播排除发送方 → 本端不收到自己的更新 → 本端 state 已是最新（本地乐观更新）

**不一致的合理性论证**：
1. **GraphCanvas 用 snapshot 的原因**：React Flow 节点拖动产生大量微更新（每帧一次），snapshot 增量更新机制避免每次都序列化整个 canvas，性能更优
2. **SequenceCanvas 用 fullState 的原因**：时序图操作不频繁（添加参与者/消息/编辑文本），无高频微更新；且 SequenceCanvasState 字段较多（participants/messages/notes/blocks/boxes/autonumber），snapshot 增量机制设计成本高于收益
3. **两路径都不破坏单一数据源**：
   - GraphCanvas：服务端 Store.activeCanvas 是真相源，本端 nodes/edges 是本地副本，乐观更新 + 服务端广播排除发送方保证一致性
   - SequenceCanvas：服务端 Store.activeCanvas 是真相源，本端 participants/messages 是本地副本，乐观更新 + 服务端广播排除发送方保证一致性
4. **结论**：路径不一致是性能优化的合理设计，不违反单一数据源原则

### 不变式 I3：canvas.tsx 原子同步

**断言**：`canvas.tsx` 的分发器修复（用 `isSequenceCanvasState` 替换 `diagramType === 'sequenceDiagram' && isGraphCanvasState`）必须与类型层（阶段 1）原子同步，否则出现 P0 阻塞。

**论证**：
- 类型层修复后 `isGraphCanvasState(sequenceCanvasState) === false`
- 若 canvas.tsx 仍保留 `diagramType === 'sequenceDiagram' && isGraphCanvasState(syncCanvas)` 条件，该条件永远 false，SequenceCanvas 永远不渲染
- 用户现象：flowchart → sequenceDiagram 切换后画布空白
- **结论**：阶段 1（类型层）和阶段 3（canvas.tsx）必须在同一个 commit 中提交，禁止分阶段提交导致中间态 P0

### 不变式 I4：handleCodeChange 与 handleCreateMessage 原子同步

**断言**：SequenceCanvas 的 `handleCodeChange` 和 `handleCreateMessage` 必须在阶段 3 同步修改，否则出现 P0 阻塞。

**论证**：
- 类型层修复后 `MermaidEdgeData` 删除 sequence 字段，原 `handleCreateMessage` 创建的 `MermaidEdge` 无法编译
- 类型层修复后 `isGraphCanvasState(sequenceCanvasState) === false`，原 `handleCodeChange` line 366 `if (!isGraphCanvasState(newCanvas))` 永远 true，同类型代码编辑全部进入错误分支
- **结论**：阶段 3 内所有 SequenceCanvas handler 改动必须同步完成

---

## 实施阶段

> **原子性约束**：阶段 1+2+3+5 必须在同一个 PR 内完成，禁止拆分。理由：
> - 阶段 1 修复后阶段 3 的 `canvas.tsx`、`sequence-canvas.tsx`、`property-panel.tsx`、`participant-editor.tsx`、`message-editor.tsx` 立即出现 P0 阻塞（不变式 I3、I4，第 25/19.8 节）
> - 阶段 1 修复后阶段 5 的 `get-input-handler.ts`、`store.ts` 立即出现 P0 阻塞（接口签名 22、24 节）
> - 阶段 4（客户端）typecheck 依赖阶段 3 完成（web-editor/vscode-extension 引用 editor 包）
> - 阶段 6（测试）依赖阶段 1-5 全部完成（测试 helper 构造新类型）
> - 中间态 TSC 错误只记录不处理，最后统一收尾

### 阶段 1：类型层（packages/serializer/src/types.ts）

**职责**：定义新类型，修改联合类型和类型守卫

**改动**：
1. 新增 `SequenceActorType`、`SequenceParticipant`、`SequenceMessage`、`SequenceCanvasState`
2. 新增 `SequenceDiagramType`，从 `GraphDiagramType` 移除 `'sequenceDiagram'`
3. 修改 `DiagramType` 联合
4. 修改 `CanvasState` 联合（新增 `SequenceCanvasState`）
5. 新增 `isSequenceCanvasState` 类型守卫
6. 修改 `GRAPH_DIAGRAM_TYPES`（移除 sequenceDiagram）
7. 修改 `createEmptyCanvasState`、`migrateCanvasState`（新增 sequence 分支，按第 14 节实现，禁止 fallback）
8. 删除 `GraphMetadata` 的 sequence 字段
9. 删除 `MermaidNodeData` 的 sequence 字段
10. 删除 `MermaidEdgeData` 的 sequence 字段
11. 删除 `SequenceParticipantInfo`（被 `SequenceParticipant` 替代）

**验证**：`pnpm --filter @mermaid2aichat/serializer typecheck`（预期有大量错误，因为下游依赖尚未适配）

### 阶段 2：解析器/序列化器（packages/serializer）

**职责**：适配新类型，输入输出 SequenceCanvasState

**改动**：
1. `sequence-parser.ts`：`mapAstToCanvasState` 输出 SequenceCanvasState（按第 20 节实现）
2. `sequence-ast-mapper.ts`：`mapCanvasStateToAst` 输入 SequenceCanvasState（按第 21 节实现，**保留事件排序算法**：普通消息/Note/块开始/块结束按 messageSequence + priority 排序，AUTONUMBER 插入开头）
3. `sequence-serializer.ts` + 子模块：读取 SequenceCanvasState 专用字段
4. `parse-dispatcher.ts`、`serialize-dispatcher.ts`：类型守卫更新
5. `browser.ts`：导出新类型

**验证**：`pnpm --filter @mermaid2aichat/serializer typecheck`（测试预期失败，待阶段 6 修复）

### 阶段 3：编辑器（packages/editor）— **P0 阻塞，必须与阶段 1 原子同步**

**职责**：SequenceCanvas 内部数据流重构，canvas 分发器修复

**改动**：
1. `canvas.tsx`：用 `isSequenceCanvasState` 分发（按第 18 节实现，**不变式 I3**）
2. `sequence-canvas.tsx`：
   - useState 改为专用字段（按第 19.1 节）
   - syncCanvas 同步 useEffect 重写（按第 19.1 节）
   - notifyUpdate 拼装 SequenceCanvasState（按第 19.3 节）
   - **handleCodeChange 用 isSequenceCanvasState 替换 isGraphCanvasState**（按第 19.4 节，**不变式 I4**）
   - **handleCreateMessage 改为创建 SequenceMessage**（按第 19.5 节，**不变式 I4**）
   - 其他 handler 签名调整（按第 19.6 节表）
3. `sequence/` 子组件：消费新类型（按第 19.7 节表）
4. `sequence/sequence-layout.ts`、`use-sequence-reorder.ts`、`use-sequence-connect.ts`、`validate-activation-pairing.ts`：类型签名更新
5. `components/property-panel.tsx`：**删除 sequence 死分支**（按第 25 节实现，P0 阻塞）
6. `components/sequence/` 属性编辑器：按第 19.8 节字段映射表操作新类型；**participant-editor.tsx 的 actorType 下拉选项从 2 种扩展到 8 种**（SequenceActorType）

**验证**：`pnpm --filter @mermaid2aichat/editor typecheck`

### 阶段 4：客户端（packages/web-editor, vscode-extension）

**职责**：验证自动修复，无需改动

**验证**：
- `pnpm --filter @mermaid2aichat/web-editor typecheck`
- `pnpm --filter @mermaid2aichat/vscode-extension typecheck`
- 预期通过（store.ts/App.tsx 不需要改，类型守卫自动正确，**bug 自动修复**）

### 阶段 5：服务端（packages/server）— **P0 阻塞，必须与阶段 1 原子同步**

**职责**：类型守卫更新，新增 sequence 分支

**改动**：
1. `store.ts`：`updateActiveCanvas` 用 `isGraphDiagramType()` 替换硬编码列表（按第 24 节实现）
2. `bus/handlers/get-input-handler.ts`：新增 sequence 分支（按第 22 节实现）
3. `bus/handlers/create-view-handler.ts`：line 51-52、line 101-108 用类型守卫分别处理（按第 23 节实现）
4. `bus/handlers/edit-canvas-handler.ts`：无需修改（类型守卫自动走 else 分支）

**验证**：`pnpm --filter @mermaid2aichat/server typecheck`

### 阶段 6：测试修复

**职责**：所有 sequence 测试 helper 改为构造 SequenceCanvasState

**改动**：
1. `packages/serializer/test/sequence/` 下所有测试 helper
2. `packages/editor/test/sequence/` 下所有测试 helper
3. round-trip 测试
4. `packages/server/test/integration/websocket-sync.test.ts`：补充 isSequenceCanvasState 分支

**验证**：`pnpm test`

### 阶段 7：端到端验证

**验证**：
1. `pnpm typecheck`（全量）
2. `pnpm test`（全量）
3. `pnpm --filter @mermaid2aichat/vscode-extension build`
4. 手动验证：
   - flowchart 画布编辑代码为 sequenceDiagram，失焦后**自动切换**到时序图画布
   - 时序图画布编辑代码为 flowchart，失焦后**自动切换**到流程图画布
   - 时序图内部编辑（拖动参与者、编辑消息）正常
   - 多客户端同步正常
   - Toolbar 下拉切换正常
   - MCP 工具 create_view/get_input 正常

---

## 验证方式

### 单元测试
- `packages/serializer/test/sequence/`：覆盖 parser/serializer/ast-mapper 的新类型行为
- `packages/editor/test/sequence/`：覆盖 layout/validate-activation-pairing 的新类型行为

### 集成测试
- `packages/serializer/test/sequence/round-trip/`：往返一致性（parse → serialize → 比对）

### 双端 typecheck
```bash
pnpm --filter @mermaid2aichat/web-editor typecheck
pnpm --filter @mermaid2aichat/vscode-extension typecheck
```

### VSCode 插件 build
```bash
pnpm --filter @mermaid2aichat/vscode-extension build
```

### 手动验证（端到端）
1. 启动 web-editor，创建 flowchart 画布
2. 在 CodeEditor 把首行改成 `sequenceDiagram`，编辑参与者代码
3. 失焦 → **画布应自动切换到时序图**（修复前：不切换；修复后：切换）
4. 反向验证：在时序图画布把首行改成 `flowchart`，失焦 → 切换回流程图
5. 时序图内部编辑：拖动参与者、编辑消息、添加 Note/Block，验证画布更新
6. 多客户端：开两个 web-editor，一个切换图类型，另一个应同步切换

---

## 评审检查点

- [ ] 设计是否符合「做最对的，不做最简单的」
- [ ] 设计是否引入 fallback 掩盖缺陷（v2 已修订：删除 migrateSequenceCanvasState 容错 fallback，改为结构校验抛错）
- [ ] 设计是否破坏单一数据源
- [ ] 设计是否保留过渡期代码
- [ ] 设计是否与现有架构冲突
- [ ] 文件清单已明确，模块边界无违反
- [ ] 调用路径已画出，数据流转无断裂
- [ ] 接口签名已定义，类型严格无 `any`
- [ ] bug 修复路径已验证：extractSnapshot 对 SequenceCanvasState 返回 undefined → App.tsx 调用 setActiveCanvas → 画布切换
- [ ] 客户端（web-editor/vscode-extension）无需改动，自动修复
- [ ] **P0 阻塞项已识别并标注**：
  - [ ] canvas.tsx 分发器修复（不变式 I3）
  - [ ] sequence-canvas.tsx handleCodeChange + handleCreateMessage 修复（不变式 I4）
  - [ ] get-input-handler.ts 新增 sequence 分支（第 22 节）
  - [ ] store.ts updateActiveCanvas 用 isGraphDiagramType 替换硬编码列表（第 24 节）
  - [ ] **property-panel.tsx 删除 sequence 死分支**（v3 新增，第 25 节）
  - [ ] **participant-editor.tsx 字段映射**（v3 新增，第 19.8 节）
  - [ ] **message-editor.tsx 字段映射**（v3 新增，第 19.8 节）
  - [ ] **MermaidNodeData.participantType 字段删除**（v3 新增，第 9 节）
- [ ] **P1 重大问题已识别并标注**：
  - [ ] create-view-handler.ts 用类型守卫分别处理（第 23 节）
  - [ ] migrateSequenceCanvasState 禁止 fallback（第 14 节）
  - [ ] **sequence-parser.ts 的 SequenceParseResult.canvas 和 emptyCanvas 类型变更**（v3 新增，第 20 节）
  - [ ] **sequence-serializer.ts + 子模块字段映射**（v3 新增，第 20.1 节）
  - [ ] **serialize-dispatcher.ts 保留 switch 分发结构**（v3 新增，第 16 节）
  - [ ] **parse-dispatcher.ts needsLayout 自动跳过说明**（v3 新增，第 15 节）
  - [ ] **store.ts updateActiveCanvasState 中 isGraphCanvasState 使用说明**（v3 新增，第 24 节）
- [ ] **不变式已论证**：
  - [ ] I1：路径 B 无回环（useEffect 不调用 notifyUpdate）
  - [ ] I2：GraphCanvas vs SequenceCanvas 更新路径不一致的合理性（性能优化，不破坏单一数据源）
  - [ ] I3：canvas.tsx 原子同步（必须与阶段 1 同 PR）
  - [ ] I4：handleCodeChange/handleCreateMessage 原子同步（必须与阶段 1 同 PR）
- [ ] **原子性约束已明确**：阶段 1+2+3+5 必须同 PR，禁止拆分；阶段 4 依赖阶段 3；阶段 6 依赖阶段 1-5

---

## 评审记录

- 评审时间：2026-07-02
- 评审结论：待用户确认
- 设计依据：
  - [client-sync-standards.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/.trae/rules/client-sync-standards.md)：双端同步标准
  - [code-standards.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/.trae/rules/code-standards.md)：模块边界（serializer 不引用 React/DOM，editor 不引用 MCP/WS）
  - [institution.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/.trae/rules/institution.md)：架构缺陷必须解决、单一数据源、禁止 fallback 掩盖缺陷
  - [design-first.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/.trae/rules/design-first.md)：设计先行
- 修订历史：
  - v1：2026-07-02 初版，基于 bug 根因分析和现有数据模型探查
  - v2：2026-07-02 第一轮子 Agent 审查后修订，解决 P0/P1 问题：
    - 文件清单：补充 packages/editor 的 canvas.tsx（P0）、sequence-canvas.tsx（P0）、code-converter.ts（无需修改）、participant-editor.tsx（actorType 8 种）；新增 packages/server 的 get-input-handler.ts（P0）；更新 store.ts（P1）、create-view-handler.ts（P1）、edit-canvas-handler.ts（无需修改）；补充 9 个测试文件
    - 接口签名：第 14 节 migrateSequenceCanvasState 删除容错 fallback，改为结构校验抛错（institution.md 第7条）；第 19 节补充 handleCodeChange、handleCreateMessage、其他 handler 签名表、渲染层 props 适配表；新增第 22 节 GetInputHandler sequence 分支；新增第 23 节 CreateViewHandler 类型守卫分别处理；新增第 24 节 Store.updateActiveCanvas 用 isGraphDiagramType 替换硬编码列表
    - 新增"关键不变式与设计论证"章节：I1 路径 B 无回环、I2 GraphCanvas vs SequenceCanvas 更新路径不一致合理性、I3 canvas.tsx 原子同步、I4 handleCodeChange/handleCreateMessage 原子同步
    - 实施阶段：标注 P0 阻塞阶段（3、5）、原子性约束（阶段 1+2+3+5 同 PR）、补充阶段 5 改动清单
    - 评审检查点：补充 P0/P1 阻塞项检查、不变式论证检查、原子性约束检查
  - v3：2026-07-02 第二轮子 Agent 审查后修订，解决遗留 P0/P1 问题：
    - **第 9 节**：补充删除 `MermaidNodeData.participantType` 字段（sequence 专用，重构后变死字段）
    - **文件清单**：新增 `property-panel.tsx`（P0 删除 sequence 死分支）；细化 `participant-editor.tsx`、`message-editor.tsx`、`note-editor.tsx`、`box-editor.tsx` 的字段映射说明
    - **第 19.8 节**：新增属性编辑器字段映射表（ParticipantEditor/MessageEditor/NoteEditor/BoxEditor/BlockEditor）
    - **新增第 25 节**：PropertyPanel 删除 sequence 死分支（line 314-332、line 477-495）
    - **第 20 节**：补充 SequenceParseResult.canvas 和 emptyCanvas 类型变更
    - **新增第 20.1 节**：sequence-serializer.ts + 子模块（participant-serializer/message-serializer/note-serializer/block-serializer）字段映射表；SequenceActorType 与 PARTICIPANT_TYPE 关系说明
    - **第 15 节**：补充 parse-dispatcher needsLayout 标记对 sequence 自动跳过的说明
    - **第 16 节**：明确 serialize-dispatcher 保留 switch 分发结构（穷尽性更好）
    - **第 24 节**：补充 updateActiveCanvasState 中 isGraphCanvasState 使用保持不变的说明
    - **实施阶段**：阶段 3 改动补充 property-panel.tsx 和属性编辑器字段映射；原子性约束补充阶段 4/6 依赖关系
