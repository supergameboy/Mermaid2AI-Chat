# Mermaid 代码解析/序列化重构设计文档

## 状态

[已执行]

## 背景

当前项目 Mermaid flowchart 的解析-编辑-序列化往返存在三类核心问题：

1. **原始代码格式丢失**：解析阶段虽将 `rawCode` 保留在 `GraphCanvasState.rawCode`，但该字段未进入持久化链（CanvasSnapshot → WebSocket → Server Store → 磁盘）。刷新页面后，服务端只同步 `nodes/edges/direction/metadata`，客户端被迫从画布状态全量序列化，导致用户原始缩进、空行、注释、语句顺序全部丢失。
2. **style 未解析/渲染**：
   - 解析时 `parseStylesToNodeStyle` 只识别 `fill/stroke/stroke-width/color`，其他 CSS 属性被丢弃。
   - `classDef` 样式虽已合并到 `data.style` 用于渲染，但 `data.styles` 仅保留 inline style，未保留完整原始样式列表，导致序列化时可能遗漏。
   - 边 `linkStyle` 的解析与序列化存在索引不一致风险。
3. **删除子图后出现 `Parse error ... got 'end'`**：增量序列化仅删除子图定义行，未同步删除对应的 `end` 行，导致 orphaned `end` 语句残留，再次解析时报错。

本次重构以官方 `mermaid-develop` / `mermaid-live-editor-develop` 为对标对象，在保留现有架构的前提下，补齐持久化链与序列化细节。

## 设计目标

1. **原始代码真源**：`rawCode` 随每一次 `canvas_edit` 进入服务端 Store，并随 `canvas_update` / reconnect_sync 回传客户端；磁盘持久化也保留 `rawCode`。
2. **style 完整往返**：inline `style`、classDef、linkStyle 的解析、渲染、序列化三端一致，不丢失任何原始 CSS 属性。
3. **子图删除安全**：删除子图时完整移除 `subgraph ... end` 块，不残留 `end`。
4. **解析器对齐**：形状、边、classDef、click/tooltip 等语义与官方 v11 保持一致，修复已知边界行为。

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/src/types.ts` | 修改 | `GraphCanvasUpdate` 增加 `rawCode?: string` 字段；`CanvasSnapshot` 增加 `rawCode?: string` 字段；各类 CanvasState 子类型（GraphCanvasState/GanttCanvasState/PieCanvasState/TimelineCanvasState/QuadrantCanvasState/XYChartCanvasState）增加 `rawCode?: string` 字段；新增 `withRawCode` 辅助函数 | serializer |
| `packages/editor/src/graph-canvas.tsx` | 修改 | `getCanvasSnapshot` 返回 `rawCode`；`handleCodeChange` 保证 `rawCode` 进入快照；增量序列化成功后更新 `rawCodeRef` | editor |
| `packages/web-editor/src/hooks/use-websocket.ts` | 修改 | `sendCanvasEdit` 将 `rawCode` 写入 `canvas_edit` payload | web-editor |
| `packages/server/src/store.ts` | 修改 | `updateActiveCanvas` / `updateActiveCanvasState` 保留并写入 `rawCode` | server |
| `packages/server/src/ws-server.ts` | 修改 | `canvas_edit` 处理时透传 `rawCode` 到 Store | server |
| `packages/serializer/src/parser/flowchart/flowchart-parser.ts` | 修改 | 扩展 `parseStylesToNodeStyle` 保留所有 CSS 属性；确保 `_sourceLine` 覆盖子图与节点 | serializer |
| `packages/serializer/src/serializer/flowchart/style-serializer.ts` | 修改 | 从 `data.styles` 全量输出，不截断属性 | serializer |
| `packages/serializer/src/serializer/flowchart/incremental-serializer.ts` | 修改 | 子图删除时删除整块 `subgraph ... end`；style 行删除逻辑对齐新增节点 | serializer |
| `packages/serializer/src/serializer/flowchart/subgraph-serializer.ts` | 修改 | 输出稳定的子图嵌套结构，避免空子图产生多余 `end` | serializer |
| `packages/serializer/test/flowchart/incremental-serializer.test.ts` | 修改 | 新增子图删除、style 保留用例 | serializer |
| `packages/serializer/test/flowchart/flowchart-round-trip-fix.test.ts` | 修改 | 新增原始格式保留、style 往返用例 | serializer |
| `packages/server/test/store.test.ts`（如存在）或新增 `packages/server/test/rawcode-persistence.test.ts` | 新增 | 验证 Store 读写保留 `rawCode` | server |

## 调用路径

### 1. rawCode 持久化链

```
用户修改 Mermaid 代码
  → CodeEditor.onChange
    → graph-canvas.handleCodeChange(code)
      → parseMermaid(code)
      → rawCodeRef.current = newCanvas.rawCode
      → applyCanvasChange({ nodes, edges, changeType: 'structural' })
        → setNodes / setEdges
        → setTimeout(onCanvasEdit(getCanvasSnapshot()))
          → getCanvasSnapshot() 返回 { nodes, edges, direction, metadata, rawCode }
            → web-editor.sendCanvasEdit(snapshot)
              → 构造 fullCanvas = { ...activeCanvas, ...snapshot }
                → WebSocket canvas_edit → server ws-server
                  → migrateCanvasState(payload)
                  → store.updateActiveCanvas({ nodes, edges, direction, metadata, rawCode })
                    → newCanvas 包含 rawCode
                  → broadcastCanvasUpdate(activeCanvas)  // 含 rawCode
                    → 其他客户端收到 canvas_update 含 rawCode
                      → graph-canvas useEffect(syncNodes/syncEdges/syncMetadata)
                      → 若 rawCode 变更，同步更新 rawCodeRef.current

磁盘持久化（切换视图/关闭时）
  → loader.saveViewContent({ canvas, consumed, viewport })
    → canvas 已含 rawCode
```

### 2. style 解析-渲染-序列化

```
Mermaid 源码
  → flowchart-parser.parseFlowchartCode
    → FlowDB 收集 vertices / edges / classes
    → mapAstToCanvasState
      → 对每个 vertex：
        - classDef 样式按声明顺序合并为 data.style（渲染用）
        - inline styles 原始数组写入 data.styles（序列化用）
        - 扩展 parseStylesToNodeStyle 输出所有 CSS 属性到 data.style
      → 对每条 edge：
        - edge.style 写入 data.styles
        - 渲染时 FlowchartEdge 读取 data.styles
  → editor 渲染
    → ShapeRenderer / FlowchartEdge 使用 data.style
  → 序列化
    → style-serializer.serializeNodeStyles 读取 data.styles 全量输出
    → style-serializer.serializeLinkStyles 读取 edge.data.styles 全量输出
```

### 3. 子图删除

```
用户删除子图
  → graph-canvas 删除子图节点及其子节点
  → applyCanvasChange({ ..., changeType: 'structural' })
  → mermaidCode useMemo
    → applyIncrementalChanges(rawCode, canvas, previousCanvas)
      → 检测到子图节点删除
      → 读取被删子图 node.data._sourceLine
      → 扫描 rawCode 找到匹配的 subgraph ... end 块
      → 将块内所有行号加入 linesToDelete
      → 降序删除
    → 输出无残留 end 的代码
```

## 接口签名

### 1. `GraphCanvasUpdate`（serializer）

```typescript
export interface GraphCanvasUpdate {
  nodes?: MermaidNode[];
  edges?: MermaidEdge[];
  direction?: FlowchartDirection;
  metadata?: GraphMetadata;
  /** 新增：原始 Mermaid 代码，用于增量序列化保留格式 */
  rawCode?: string;
}
```

### 2. `CanvasSnapshot`（editor）

```typescript
export interface CanvasSnapshot {
  nodes: MermaidNode[];
  edges: MermaidEdge[];
  direction: FlowchartDirection;
  metadata?: GraphMetadata;
  /** 新增：原始 Mermaid 代码 */
  rawCode?: string;
}
```

### 3. `parseStylesToNodeStyle`（修改行为，不修改签名）

```typescript
function parseStylesToNodeStyle(styles: string[]): NodeStyle | undefined;
```

行为变更：不再过滤非 `fill/stroke/stroke-width/color` 属性，将所有 `key:value` 对写入返回对象。`NodeStyle` 索引签名已允许任意 CSS 属性。

### 4. 增量序列化新增辅助（internal）

```typescript
/** 返回 subgraph 定义行对应的 end 行索引（含嵌套） */
function findSubgraphBlockRange(
  lines: string[],
  startLine: number,
): { start: number; end: number } | null;
```

### 5. `getCanvasSnapshot`（editor）

```typescript
const getCanvasSnapshot = useCallback((): CanvasSnapshot => {
  const base = {
    nodes: nodesRef.current,
    edges: edgesRef.current,
    direction: directionRef.current,
    rawCode: rawCodeRef.current,
  };
  // ... mindmap / architecture 分支保留原逻辑并加入 rawCode
}, [diagramType]);
```

## 关键决策

### 决策 1：rawCode 应该放在 CanvasSnapshot 还是单独通道？

- **选项 A**：新增独立 `onCanvasRawCodeChange` 通道，与 `onCanvasEdit` 并行。
- **选项 B**：将 `rawCode` 作为 `CanvasSnapshot` 可选字段，随每一次编辑一起发送。
- **选择 B（推荐）**：`rawCode` 是画布状态的自然延伸，与 `nodes/edges/direction` 同时产生、同时变更。合并到 `CanvasSnapshot` 可减少消息类型与同步复杂度，且对无 rawCode 场景（如旧客户端、数据图表类型）保持兼容。

### 决策 2：updateActiveCanvas 是否覆盖 rawCode？

- **选项 A**：只有当 payload 显式携带 `rawCode` 时才更新。
- **选项 B**：始终用 payload.rawCode 覆盖，未提供时清空。
- **选择 A（推荐）**：未来可能有无 rawCode 的编辑来源（如旧版本客户端、纯画布操作）。仅在有值时更新，避免误清空已有 rawCode。Server Store 当前 activeCanvas 已含 rawCode 时，若 payload 未提供则保留原值。

### 决策 3：子图删除在增量序列化中如何处理？

- **选项 A**：检测到子图删除直接回退全量序列化。
- **选项 B**：在增量序列化中完整删除 `subgraph ... end` 块。
- **选择 B（推荐）**：子图删除是常见操作，直接全量会丢失原始格式。通过 `_sourceLine` + 块范围扫描可安全删除，保留其他未变更内容的格式。

### 决策 4：classDef 样式与 inline style 的优先级？

- **选项 A**：classDef 优先。
- **选项 B**：inline style 优先（后覆盖 classDef）。
- **选择 B（推荐）**：对齐官方 Mermaid 行为与 CSS 惯例，直接写在节点上的 style 拥有最高优先级。

### 决策 5：是否保留 `data.style` 和 `data.styles` 两个字段？

- **选项 A**：合并为单一字段，同时存储原始字符串与渲染对象。
- **选项 B**：保留 `data.style`（渲染用结构化对象）和 `data.styles`（序列化用原始字符串数组）。
- **选择 B（推荐）**：两者职责不同，合并会增加序列化/反序列化复杂度。`data.style` 由 classDef + inline 合并生成；`data.styles` 仅保存 inline style 原始语句，确保序列化时不丢失 classDef 应用关系。

## 测试策略

1. **serializer 单元测试**：
   - 新增 `rawCode` 在 `GraphCanvasUpdate` 类型中可赋值。
   - 新增子图删除往返测试：删除嵌套子图后重新解析无 `got 'end'` 错误。
   - 新增 style 全属性测试：`style A fill:#f9f,stroke:#333,stroke-width:4px,color:#fff,font-size:12px` 解析后 `data.style` 含全部属性，`data.styles` 原样保留。
   - 新增 classDef + inline style 优先级测试。

2. **editor 集成测试**：
   - `getCanvasSnapshot` 返回值包含 `rawCode`。
   - `handleCodeChange` 后 `rawCodeRef.current` 与解析输入一致。

3. **server 测试**：
   - `updateActiveCanvas` 传入 `rawCode` 后 `getActiveCanvas().rawCode` 一致。
   - `updateActiveCanvas` 不传 `rawCode` 时保留原值。

4. **端到端验证**：
   - 启动 web-editor + server，输入带注释/空行/style 的 Mermaid 代码，刷新页面后代码编辑器内容保持原格式。
   - 删除子图后不再报错。

5. **回归测试**：
   - `pnpm test` 全量通过。
   - `pnpm typecheck` 无新增错误。

## 风险与回退

| 风险 | 影响 | 缓解措施 |
|------|------|----------|
| 新增 `rawCode` 字段导致旧版客户端/服务端协议不兼容 | 中 | 字段为 optional；旧版忽略时行为与现状一致（格式丢失），新版生效 |
| `rawCode` 与 `nodes/edges` 不一致导致增量序列化失败 | 中 | 增量序列化失败时回退全量序列化，保证可用性 |
| 子图块范围扫描错误误删其他内容 | 低 | 通过 `_sourceLine` + `subgraph` 关键字双重校验；新增测试覆盖嵌套场景 |
| `parseStylesToNodeStyle` 放宽后可能将非法值写入 `data.style` | 低 | `NodeStyle` 使用索引签名，渲染层读取时做默认值回退（仅对缺失值） |

## 评审记录

- 2026-06-24：基于用户问题梳理与现有代码分析生成设计文档，待用户确认后进入实现。
- 2026-06-24：实现完成。关键验证：serializer 971 测试、editor 110 测试、server 42 测试全部通过；新增 subgraph 删除（含嵌套、连续操作场景）与 style 任意 CSS 属性往返测试；serializer/server typecheck 通过；editor 包仍保留 pre-existing 的 `gantt-renderer.tsx` 类型错误（与本重构无关）。
- 2026-06-24：增量序列化子图删除增加 `findSubgraphDefinitionLine` 按 ID 回退定位，修复 `_sourceLine` 在连续增量编辑后过时导致的子图块定位失败。
- 2026-06-29：v2 修订——文件清单对齐代码实际位置。原设计将 `CanvasSnapshot` 列在 `packages/editor/src/types.ts`（editor 模块），实际 `CanvasSnapshot` 定义在 `packages/serializer/src/types.ts`（serializer 模块，line 1389），editor 包仅做 `export type { CanvasSnapshot };` 重导出。这与 code-standards.md 第4章「数据模型一致性」一致——核心数据模型统一在 serializer 定义，其他包 import 引用。修订内容：①文件清单中 `CanvasSnapshot` 行从 `editor/src/types.ts` 改为 `serializer/src/types.ts`；②合并 `GraphCanvasUpdate` 与 `CanvasSnapshot` 两行为同一文件条目，并补充实际新增的 8 处 `rawCode?: string` 字段（6 个 CanvasState 子类型 + GraphCanvasUpdate + CanvasSnapshot）和 `withRawCode` 辅助函数。
