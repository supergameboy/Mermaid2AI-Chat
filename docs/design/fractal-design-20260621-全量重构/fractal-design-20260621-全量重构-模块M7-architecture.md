# 模块 M7 — Architecture 全量重构设计文档

## 状态
[已执行] — v4 根因修复完成（2026-06-23）。所有架构缺陷和逻辑漏洞已修复并通过验证：typecheck 5 包通过、serializer 测试 472 通过（含 architecture 47）、server 测试 27 通过。v4 最终形态：ArchitectureGroupInfo 仅含 `{ id }`，group 的 title/in/icon 全部通过 node 属性表达（单一数据源）；边箭头支持 4 种类型 `--`/`-->`/`<--`/`<-->`。

## v4 根因修复说明（2026-06-23）

### v4 最终形态（单一数据源原则）
**ArchitectureGroupInfo 仅含 `{ id: string }`**，完全作为 group 索引。group 的所有属性通过 `nodes[]` 中的 arch-group 节点表达：
- `title` → `node.data.label`（与其他节点类型一致）
- `in`（父 group）→ `node.parentId`（与其他节点类型一致）
- `icon` → `node.data.archIcon`（与 service 的 icon 统一）
- `id` → 保留在 `metadata.groups[i].id`（作为 group 索引）

### v4 修复内容
1. **icon 单一数据源**：移除 `ArchitectureGroupInfo.icon`，icon 统一存储在 `node.data.archIcon`（与 service 统一）
2. **onChange prop 移除**：group-panel.tsx 的 icon 更新通过 `onUpdateNode`（更新 `node.data.archIcon`），不再需要 `onChange`
3. **handleUpdateGroup 移除**：不再需要（icon 通过 onUpdateNode 更新）
4. **边箭头 4 种类型支持**：tokenizer/parser/serializer 全链路支持 `--`/`-->`/`<--`/`<-->`
5. **时序问题修复**：handleAddLayoutHint/handleUpdateLayoutHint/handleDeleteLayoutHint/handleToggleLayoutMember 全部改为同步计算模式（避免 metadataRef.current 时序问题）
6. **嵌套 group round-trip 测试**：新增 sortGroupsByNesting 拓扑排序验证

## v4 修订说明（2026-06-22）

### v3 审查发现的问题（子 Agent 独立审查）
1. **架构缺陷 1.1**：metadata.groups[i].nodeIds 和 nodes[j].parentId 双写破坏单一数据源
2. **架构缺陷 1.2**：现有 7 个回调与 v3 新增 5 个回调职责重叠
3. **架构缺陷 1.3**：group 嵌套移动缺乏循环引用检测
4. **逻辑漏洞 2.1**：NodeLibrary 的 onAddNode/onDrop 缺乏 architecture 专门逻辑
5. **逻辑漏洞 2.2**：selectedNodeId 和 selectedGroupId 同时存在，选中状态混乱
6. **逻辑漏洞 2.3**：handleDeleteNodeRecursive 强制递归删除子节点，不符合用户预期
7. **逻辑漏洞 2.4**：ArchitectureTreePanel 缺少 group 属性编辑联动
8. **逻辑漏洞 2.5**：边箭头类型 UI 编辑路径未描述
9. **v3 完整性问题**：layout hints UI 编辑入口完全缺失

### 用户决策（全选推荐方案）
1. **缺陷 1.1 修复**：移除 `ArchitectureGroupInfo.nodeIds`，group 成员通过 `nodes.filter(n => n.parentId === groupId)` 派生。单一数据源是 `parentId`。
2. **漏洞 2.3 修复**：两种删除模式 + UI 确认对话框。`handleDeleteGroup(groupId, { recursive: boolean })`，UI 弹出确认对话框让用户选择"递归删除子节点"或"保留子节点（提升为顶层）"。
3. **v3 完整性修复**：M7 内补齐 layout hints UI。新增 `ArchitectureLayoutPanel` 组件，编辑 `layout:row [a, b, c]` 语法。
4. **缺陷 1.2 修复**：废弃冗余回调（handleDeleteNode/handleDeleteGroup/handleRemoveGroupMember），统一到 v3 新增回调（handleDeleteNodeRecursive/handleMoveToGroup）。

### v4 修订内容
1. **类型修改**：`ArchitectureGroupInfo` 移除 `nodeIds` 字段，成员通过 parentId 派生
2. **文件清单新增**：`architecture-layout-panel.tsx`（layout hints UI）
3. **文件清单修改**：serializer 的 architecture-parser.ts/architecture-serializer.ts（适配无 nodeIds）、editor 的 graph-canvas.tsx（废弃冗余回调）、property-panel.tsx（选中状态互斥）
4. **接口签名更新**：ArchitectureTreePanel props 明确化、新增 ArchitectureLayoutPanel、handleDeleteGroup 支持两种模式、handleMoveToGroup 添加循环引用检测
5. **决策新增**：决策 10（layout hints UI）、决策 11（废弃冗余回调）、决策 12（选中状态互斥联合类型）

## v3 修订说明（2026-06-22）

### 偏差描述
M7 设计文档决策 7（完整 group 编辑 UI）和编辑路径（第 116-126 行）明确描述了：
- 右键画布 → "添加 service/junction/group" → 创建新节点
- 右键服务 → "添加到 group" → 选择 group
- 拖拽服务进/出 group
- ArchitectureGroupPanel 中点击移除按钮

但实际实现（截至 2026-06-22）完全缺失：
1. **没有"添加 group"入口** — NodeLibrary 只有 `rect 服务`/`rounded 组件`，没有 arch-group；GraphCanvas 没有 `handleAddGroup`
2. **没有"添加 junction"入口** — NodeLibrary 没有 arch-junction；GraphCanvas 没有 `handleAddJunction`
3. **没有树形结构总览面板** — mindmap 有 `MindmapTreePanel` 提供树形可视化编辑，architecture 完全没有对等的 `ArchitectureTreePanel`
4. **group 嵌套 group 无法 UI 编辑** — service 面板的 group 下拉只支持单层归属，无法表达 group 嵌套 group
5. **group 面板提示"拖拽服务节点到 group 内"** — 但这只是添加成员到已存在 group，不是创建 group

### 修复方案
1. 新增 `ArchitectureTreePanel` 组件（对标 `MindmapTreePanel`），提供：
   - 树形总览视图（group → service/junction 嵌套结构）
   - 添加 group（顶层或嵌套到其他 group）
   - 添加 service/junction（可选归属 group）
   - 删除节点（递归删除子节点）
   - 移动节点到其他 group（改变 parentId）
   - 选中节点同步画布
2. NodeLibrary 补齐 arch-group/arch-junction/arch-service 三个入口
3. GraphCanvas 集成树形编辑回调：handleAddGroup/handleAddJunction/handleAddService/handleDeleteNodeRecursive/handleMoveToGroup

### 对标参考
- `packages/editor/src/components/mindmap/mindmap-tree-panel.tsx` — M6 已实现的树形面板
- `packages/editor/src/graph-canvas.tsx` 第 634-691 行 — mindmap 的 handleAddChild/handleAddSibling 实现模式

## 类型引用说明
本模块类型引用 M0 `packages/serializer/src/types.ts`，不重新定义。ArchitectureAST 层类型（ArchitectureDBService/ArchitectureDBJunction/ArchitectureDBGroup/ArchitectureDBEdge）为本模块特有，用于 DB 内部数据结构。M0 已统一提供手写解析器基础（`packages/serializer/src/parser/handwritten/`），M7 直接使用 M0 提供的基础，不再有方案冲突。

## 背景
当前 architecture 实现存在严重缺陷（语法完全错误，与官方 architecture-beta 语法不兼容）：
1. **语法完全错误** — 当前使用 `group X ... end` + `service A --> B`，官方语法是 `group id(icon)[title]` + `service id(icon)[title] in group` + `A:L -- R:B`
2. **icon 完全不支持** — 官方 `service db(database)[Database]` 中的 `database` 是 icon 类型，当前完全丢弃
3. **方向边语法完全错误** — 官方 `db:L -- R:server` 表示 db 的左边连接 server 的右边，当前用 `A --> B` 完全错误
4. **junction 完全不支持** — 官方 `junction fanout` 用于连接汇聚点，当前完全缺失
5. **group 语法错误** — 官方 `group api(cloud)[API]` 中 `cloud` 是 icon，`API` 是 title，当前用 `group group1[Group Label]` 语法错误
6. **`in` 关键字不支持** — 官方 `service db(database)[Database] in api` 表示 db 属于 api 组，当前用嵌套 `group ... end` 完全错误
7. **边方向（L/R/T/B）不支持** — 官方边必须指定源/目标节点的连接方向，当前完全缺失
8. **边箭头类型不支持** — 官方 `-->` 表示有箭头，`--` 表示无箭头，当前不区分
9. **layout hints 不支持** — 官方 `layout:row [a, b, c]` 用于布局提示，当前完全缺失
10. **group 嵌套不支持** — 官方支持 group 嵌套 group，当前仅支持单层

参考官方实现：
- `mermaid-develop/packages/mermaid/src/diagrams/architecture/architectureDb.ts` — ArchitectureDB
- `mermaid-develop/packages/mermaid/src/diagrams/architecture/architectureTypes.ts` — 完整类型定义
- `mermaid-develop/packages/mermaid/src/diagrams/architecture/architectureParser.ts` — Langium 解析器
- `mermaid-develop/packages/examples/src/examples/architecture.ts` — 3 个官方示例

## L0 决策依据
- **L0 决策 1**: 方案A 自研 jison 移植 → M7 决策 1: 方案B 移植官方 ArchitectureDB（注意：官方用 Langium，需移植为自研解析器）
- **L0 决策 2**: 方案B 保留 React Flow + 扩展 → M7 决策 2: 方案A React Flow + 自定义架构节点
- **L0 决策 3**: 方案C 按图表类型选择最佳布局 → M7 决策 3: dagre 布局（architecture 是图结构）
- **L0 决策 4**: 方案B 分模块重构 → M7 独立模块
- **L0 决策 5**: 方案A 保留 CanvasState 联合类型 → M7 决策 5: GraphCanvasState 扩展 architecture 专用字段
- **L0 决策 6**: 方案D 行为验证测试 → M7 决策 6: 行为验证测试
- **用户要求**: "必须保证编辑功能完整完善" → M7 决策 4: 方案B 完整编辑面板
- **project_memory**: "architecture group editing UI completely missing" P0 缺陷 → M7 决策 7: 完整 group 编辑 UI

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/src/parser/architecture-parser.ts` | 重写 | 自研解析器（移植官方 Langium 语法为手写解析器），解析 architecture-beta 完整语法 | packages/serializer |
| `packages/serializer/src/parser/architecture-db.ts` | 新增 | 官方 ArchitectureDB 移植（去除 DOM/D3/cytoscape 依赖） | packages/serializer |
| `packages/serializer/src/parser/architecture-types.ts` | 新增 | ArchitectureDBService/ArchitectureDBJunction/ArchitectureDBGroup/ArchitectureDBEdge 类型（AST 层，引用 M0 types.ts 的 ArchitectureDirection/ArchitectureAlignment）；**v4 复审修正：ArchitectureLayoutHint 定义在 M0 types.ts（非此处），因为 GraphMetadata.layoutHints 需要引用** | packages/serializer |
| `packages/serializer/src/parser/architecture-grammar.ts` | 新增 | 手写词法分析器 + 语法分析器（基于 M0 提供的 handwritten 基础，替代 Langium） | packages/serializer |
| `packages/serializer/src/serializer/architecture-serializer.ts` | 重写 | 完整序列化：groups/services/junctions/edges/layout hints | packages/serializer |
| `packages/serializer/src/types.ts` | 修改 | 引用 M0 已定义的 MermaidNodeData.archIcon/archIconText/archIsJunction、MermaidEdgeData.archEdge、GraphMetadata.groups/archEdges（M7 不新增类型）；**v4 根因修复：ArchitectureGroupInfo 仅含 `{ id }`，移除 nodeIds/icon/title/in 字段** | packages/serializer |
| `packages/serializer/src/serializer/shared/architecture-helpers.ts` | 新增 | 方向对验证/边方向映射/group 嵌套深度计算/icon 类型映射；**v4：新增 deriveGroupMembers（从 parentId 派生成员）、detectCycle（循环引用检测）** | packages/serializer |
| `packages/serializer/src/parser/architecture-parser.test.ts` | 删除旧测试 | — | packages/serializer |
| `packages/serializer/src/serializer/architecture-serializer.test.ts` | 删除旧测试 | — | packages/serializer |
| `packages/serializer/src/serializer/architecture-serializer.behavior.test.ts` | 新增 | 行为验证测试（round-trip/官方示例/边界/编辑操作） | packages/serializer |
| `packages/editor/src/nodes/architecture-nodes.tsx` | 新增 | ArchServiceNode/ArchJunctionNode/ArchGroupNode React Flow 节点组件 | packages/editor |
| `packages/editor/src/nodes/architecture-icons.tsx` | 新增 | icon 渲染器（database/cloud/server/disk/internet 等 12+ icon 类型） | packages/editor |
| `packages/editor/src/architecture-canvas.tsx` | 新增 | Architecture 专用画布（基于 React Flow，注册架构节点类型，group 用 Parent Node） | packages/editor |
| `packages/editor/src/panels/architecture-service-panel.tsx` | 新增 | 服务属性编辑面板（id/icon/title/group/width/height） | packages/editor |
| `packages/editor/src/panels/architecture-edge-panel.tsx` | 新增 | 边属性编辑面板（lhsDir/rhsDir/arrow/title/into/group） | packages/editor |
| `packages/editor/src/panels/architecture-group-panel.tsx` | 新增 | 分组属性编辑面板（id/icon/title/嵌套关系/成员管理） | packages/editor |
| `packages/editor/src/panels/architecture-junction-panel.tsx` | 新增 | Junction 属性编辑面板（id/连接管理） | packages/editor |
| `packages/editor/src/components/architecture/architecture-tree-panel.tsx` | 新增（v3） | architecture 树形结构编辑面板（添加 group/junction/service/嵌套 group/删除/移动成员/选中同步），对标 MindmapTreePanel | packages/editor |
| `packages/editor/src/components/architecture/architecture-layout-panel.tsx` | 新增（v4） | layout hints 编辑面板（选择节点 + 排列方向 row/column + 添加/移除节点），编辑 `layout:row [a, b, c]` 语法 | packages/editor |
| `packages/editor/src/components/architecture/group-panel.tsx` | 修改（v4） | **v4 根因修复**：移除 onChange prop，icon 更新通过 onUpdateNode（更新 node.data.archIcon）；成员列表通过 `nodes.filter(n => n.parentId === groupId)` 派生 | packages/editor |
| `packages/editor/src/components/node-library.tsx` | 修改（v3） | 补齐 architecture 节点库入口：arch-group/arch-junction/arch-service（替代当前的 rect 服务/rounded 组件） | packages/editor |
| `packages/editor/src/graph-canvas.tsx` | 修改（v3+v4） | 集成 ArchitectureTreePanel + ArchitectureLayoutPanel；v3 新增 handleAddGroup/handleAddJunction/handleAddService/handleDeleteNodeRecursive/handleMoveToGroup；v4 废弃 handleDeleteNode/handleDeleteGroup/handleRemoveGroupMember，handleDeleteGroup 改为支持两种模式 + UI 确认对话框；**v4 根因修复：移除 handleUpdateGroup（icon 通过 onUpdateNode 更新）、时序问题修复（同步计算 newMetadata）、onDrop/onCanvasDoubleClick 添加 architecture 分支、mermaidCode useMemo 依赖添加 metadata** | packages/editor |
| `packages/editor/src/components/property-panel.tsx` | 修改（v4） | 选中状态改为联合类型 `selectedId: { type: 'node'|'group'|'edge'; id: string } | null`，消除 selectedNodeId/selectedGroupId 同时存在的混乱 | packages/editor |
| `packages/editor/src/index.ts` | 修改 | 导出 ArchitectureCanvas / architecture 节点类型 / ArchitectureTreePanel（v3）/ ArchitectureLayoutPanel（v4） | packages/editor |

## 调用路径

### 解析路径
```
用户输入 architecture-beta 代码
  ↓
ArchitectureParser.parse(source)
  ↓
ArchitectureGrammar.parse(source)  // 手写词法 + 语法分析
  ├─ 'group id(icon)[title]' → ArchitectureDB.addGroup({ id, icon, title })
  ├─ 'service id(icon)[title] in groupId' → ArchitectureDB.addService({ id, type:'service', icon, title, in: groupId })
  ├─ 'junction id' → ArchitectureDB.addJunction({ id, type:'junction' })
  ├─ 'A:L -- R:B' → ArchitectureDB.addEdge({ lhsId:A, lhsDir:'L', rhsId:B, rhsDir:'R' })
  ├─ 'A:L --> R:B' → ArchitectureDB.addEdge({ lhsId:A, lhsDir:'L', rhsId:B, rhsDir:'R', lhsInto:true })
  ├─ 'A:L -- R:B : Title' → ArchitectureDB.addEdge({ ..., title:'Title' })
  └─ 'layout:row [a, b, c]' → ArchitectureDB.addLayoutHint({ direction:'row', members:['a','b','c'] })
  ↓
ArchitectureDB.getDataStructures()  // 构建 adjList/spatialMaps/groupAlignments
  ↓
ArchitectureDB.getNodes()/getGroups()/getEdges()/getLayoutHints()
  ↓
mapToGraphCanvasState(data)
  ├─ ArchitectureDBService → MermaidNode.data.archIcon=icon, archIconText=title, shape='arch-service', parentId=in
  ├─ ArchitectureDBJunction → MermaidNode.data.archIsJunction=true, shape='arch-junction'
  ├─ ArchitectureDBGroup → GraphMetadata.groups[] (ArchitectureGroupInfo), 作为 Parent Node
  └─ ArchitectureDBEdge → MermaidEdge.data.archEdge (ArchitectureEdgeInfo)
  ↓
layoutCanvas(nodes, edges, 'TD')  // dagre 布局，考虑 layoutHints
  ↓
返回 GraphCanvasState
```

### 序列化路径
```
GraphCanvasState (architecture)
  ↓
ArchitectureSerializer.serialize(canvas)
  ↓
1. 输出 'architecture-beta'
2. 输出 groups（递归处理嵌套）：
   group id(icon)[title]
3. 输出 services 和 junctions：
   service id(icon)[title] in groupId
   junction id
4. 输出 edges：
   A:L -- R:B           // 无箭头
   A:L --> R:B          // 有箭头（rhsInto 或 lhsInto）
   A:L -- R:B : Title   // 带标题
5. 输出 layout hints（如有）：
   layout:row [a, b, c]
  ↓
返回 { mermaid, errors }
```

### 编辑路径
```
用户在 ArchitectureCanvas 上操作
  ├─ 拖拽服务节点 → onNodesChange → setNodes → handleCodeChange → ArchitectureSerializer → WebSocket canvas_edit
  ├─ 连接两个服务 → 弹出方向选择器（L/R/T/B）→ onConnect with direction → handleCodeChange
  ├─ 双击服务 → 打开 ArchitectureServicePanel → 编辑 icon/title/group → handleCodeChange
  ├─ 双击边 → 打开 ArchitectureEdgePanel → 编辑 lhsDir/rhsDir/箭头类型(4种)/title → handleCodeChange
  ├─ 双击 group → 打开 ArchitectureGroupPanel → 编辑 icon(通过 onUpdateNode)/title/成员 → handleCodeChange
  ├─ 双击 junction → 打开 ArchitectureJunctionPanel → 编辑 id/连接 → handleCodeChange
  ├─ 右键服务 → "添加到 group" → 选择 group → 更新 parentId → handleCodeChange
  └─ 右键画布 → "添加 service/junction/group" → 创建新节点 → handleCodeChange
```

### 树形编辑路径（v3 新增，v4 修订）
```
用户在 ArchitectureTreePanel 上操作（对标 MindmapTreePanel）
  ├─ 点击"添加 group"（顶层或嵌套）
  │   ↓
  │   handleAddGroup(parentId?: string)
  │   ├─ 创建 MermaidNode { type:'arch-group', data:{ label:'新分组' } }
  │   ├─ 若 parentId 提供 → 设置 parentId + extent:'parent'（嵌套 group）
  │   ├─ **v4：不更新 metadata.groups.nodeIds（已移除该字段）**
  │   ├─ 更新 metadata.groups（新增 ArchitectureGroupInfo，v4：仅含 { id }，title/in/icon 通过 node 派生）
  │   └─ onCanvasEdit(snapshot with metadata) → ArchitectureSerializer → WebSocket canvas_edit
  │
  ├─ 点击"添加 service"（可选归属 group）
  │   ↓
  │   handleAddService(groupId?: string)
  │   ├─ 创建 MermaidNode { type:'arch-service', data:{ label:'新服务', archIcon:'server' } }
  │   ├─ 若 groupId 提供 → 设置 parentId + extent:'parent'（**v4：成员关系由 parentId 表达，不更新 nodeIds**）
  │   └─ onCanvasEdit → ArchitectureSerializer → WebSocket canvas_edit
  │
  ├─ 点击"添加 junction"（可选归属 group）
  │   ↓
  │   handleAddJunction(groupId?: string)
  │   ├─ 创建 MermaidNode { type:'arch-junction', data:{ archIsJunction:true } }
  │   ├─ 若 groupId 提供 → 设置 parentId + extent:'parent'
  │   └─ onCanvasEdit → ArchitectureSerializer → WebSocket canvas_edit
  │
  ├─ 点击"删除节点"（group/service/junction）— **v4：两种模式 + UI 确认对话框**
  │   ↓
  │   handleDeleteNodeRecursive(nodeId, options?: { recursive?: boolean })
  │   ├─ 若是 service/junction：
  │   │   ├─ 删除节点 + 相关 edges
  │   │   └─ **v4：无需更新 metadata.groups（成员由 parentId 派生，删除即自动移除）**
  │   ├─ 若是 group：
  │   │   ├─ **UI 弹出确认对话框**（由 GraphCanvas 触发，不在 TreePanel 内）
  │   │   ├─ 选项 A "递归删除子节点"（recursive=true）：
  │   │   │   ├─ 递归删除所有子节点（service/junction/嵌套 group）
  │   │   │   └─ 删除相关 edges
  │   │   ├─ 选项 B "保留子节点（提升为顶层）"（recursive=false）：
  │   │   │   ├─ 清除子节点的 parentId（提升为顶层）
  │   │   │   └─ 删除 group 节点 + 相关 edges
  │   │   └─ 更新 metadata.groups（移除被删 group）
  │   └─ onCanvasEdit → ArchitectureSerializer → WebSocket canvas_edit
  │
  ├─ 拖拽节点到其他 group（或"移动到 group"下拉选择）— **v4：循环引用检测**
  │   ↓
  │   handleMoveToGroup(nodeId, targetGroupId | null)
  │   ├─ **v4 循环引用检测**：若 targetGroupId 是 nodeId 的后代（含自身），拒绝操作并报错
  │   │   └─ 使用 architecture-helpers.ts 的 detectCycle(nodes, nodeId, targetGroupId)
  │   ├─ 更新 node.parentId（null 表示移出 group）
  │   ├─ 更新 node.extent（'parent' 或 undefined）
  │   ├─ **v4：无需更新 metadata.groups.nodeIds（已移除）**
  │   └─ onCanvasEdit → ArchitectureSerializer → WebSocket canvas_edit
  │
  └─ 点击树形项 → 选中节点（**v4：联合类型选中状态**）
      ├─ onSelectNode(nodeId) → setSelectedId({ type: 'node', id: nodeId })
      └─ onSelectGroup(groupId) → setSelectedId({ type: 'group', id: groupId })
      → PropertyPanel 根据 selectedId.type 显示对应面板
```

### Layout Hints 编辑路径（v4 新增）
```
用户在 ArchitectureLayoutPanel 上操作（编辑 layout:row [a, b, c] 语法）
  ├─ 点击"添加 layout hint"
  │   ↓
  │   handleAddLayoutHint(direction: 'row' | 'column', members: string[])
  │   ├─ 创建 ArchitectureLayoutHint { direction, members }
  │   ├─ 更新 metadata.layoutHints（新增项）
  │   └─ onCanvasEdit → ArchitectureSerializer → WebSocket canvas_edit
  │
  ├─ 编辑现有 layout hint
  │   ↓
  │   handleUpdateLayoutHint(index, updates: Partial<ArchitectureLayoutHint>)
  │   ├─ 更新 metadata.layoutHints[index]
  │   └─ onCanvasEdit → ArchitectureSerializer → WebSocket canvas_edit
  │
  ├─ 移除 layout hint
  │   ↓
  │   handleDeleteLayoutHint(index)
  │   ├─ 从 metadata.layoutHints 移除
  │   └─ onCanvasEdit → ArchitectureSerializer → WebSocket canvas_edit
  │
  └─ 添加/移除成员
      ↓
      handleToggleLayoutMember(hintIndex, nodeId)
      ├─ 切换成员是否在 layout hint 中
      └─ onCanvasEdit → ArchitectureSerializer → WebSocket canvas_edit
```

### 数据结构（v3 明确，v4 修订）
```
ArchitectureTreePanel 数据来源：
  ├─ nodes: MermaidNode[]（arch-service/arch-junction/arch-group 统一在 nodes 数组中）
  ├─ metadata.groups: ArchitectureGroupInfo[]（**v4 根因修复：仅含 { id }，移除 nodeIds/icon/title/in**）
  ├─ metadata.layoutHints: ArchitectureLayoutHint[]（v4 新增）
  └─ 选中状态：**v4 联合类型** selectedId: { type: 'node'|'group'|'edge'; id: string } | null

树形结构构建（**v4：复用 mindmap 的 buildChildrenMap**）：
  ├─ 顶层：parentId 为 undefined 的节点（含 group 和不属于任何 group 的 service/junction）
  ├─ group 子项：parentId === group.id 的节点（service/junction/嵌套 group）
  └─ 嵌套 group：group 的 parentId 指向父 group

**v4 单一数据源原则**：
  - group 的成员关系**唯一**由 `nodes[].parentId` 表达
  - `metadata.groups` 仅存储 group 的元信息（id/icon/title），不存储成员列表
  - 派生成员：`nodes.filter(n => n.parentId === groupId)`
  - 添加/删除/移动节点时，只需更新 `node.parentId`，无需同步 `metadata.groups`
```

### 跨模块调用点
- `packages/serializer` → `packages/editor`：通过 CanvasState 类型传递
- `packages/editor` → `packages/serializer`：通过 onCodeChange 回调间接调用
- `packages/vscode-extension` / `packages/web-editor`：通过 WebSocket 接收 CanvasState，渲染 ArchitectureCanvas

### 跨进程边界
- WebSocket `canvas_update` / `canvas_edit` 消息：CanvasState 联合类型
- webview ↔ extension：postMessage 传递 CanvasState

## 接口签名

### ArchitectureDB（移植官方）

```typescript
// 类型引用自 M0 types.ts
import type {
  MermaidNode,
  MermaidEdge,
  MermaidNodeData,
  MermaidEdgeData,
  GraphMetadata,
  ArchitectureDirection,
  ArchitectureAlignment,
  ArchitectureGroupInfo,
  ArchitectureEdgeInfo,
} from 'packages/serializer/src/types';

/** ArchitectureDB 内部服务节点（AST 层） */
interface ArchitectureDBService {
  id: string;
  type: 'service';
  edges: ArchitectureDBEdge[];
  icon?: string;
  iconText?: string;
  title?: string;
  in?: string;  // 所属 group id
  width?: number;
  height?: number;
}

/** ArchitectureDB 内部 Junction 节点（AST 层，连接汇聚点） */
interface ArchitectureDBJunction {
  id: string;
  type: 'junction';
  edges: ArchitectureDBEdge[];
  in?: string;
  width?: number;
  height?: number;
}

/** ArchitectureDB 内部节点联合类型（AST 层） */
type ArchitectureDBNode = ArchitectureDBService | ArchitectureDBJunction;

/** ArchitectureDB 内部分组（AST 层） */
interface ArchitectureDBGroup {
  id: string;
  icon?: string;
  title?: string;
  in?: string;  // 支持嵌套 group
}

/** ArchitectureDB 内部边（AST 层） */
interface ArchitectureDBEdge {
  lhsId: string;
  lhsDir: ArchitectureDirection;
  lhsInto?: boolean;  // 是否箭头指向 lhs
  lhsGroup?: boolean;  // lhs 是否是 group
  rhsId: string;
  rhsDir: ArchitectureDirection;
  rhsInto?: boolean;  // 是否箭头指向 rhs
  rhsGroup?: boolean;
  title?: string;
}

/** 布局提示（AST 层，M7 特有，非 MermaidNodeData/MermaidEdgeData） */
interface ArchitectureLayoutHint {
  direction: 'row' | 'column';
  members: string[];
}

/** ArchitectureDB 移植版 */
class ArchitectureDB {
  clear(): void;
  addService(service: Omit<ArchitectureDBService, 'edges'>): void;
  getServices(): ArchitectureDBService[];
  addJunction(junction: Omit<ArchitectureDBJunction, 'edges'>): void;
  getJunctions(): ArchitectureDBJunction[];
  getNodes(): ArchitectureDBNode[];
  getNode(id: string): ArchitectureDBNode | null;
  addGroup(group: ArchitectureDBGroup): void;
  getGroups(): ArchitectureDBGroup[];
  addEdge(edge: ArchitectureDBEdge): void;
  getEdges(): ArchitectureDBEdge[];
  addLayoutHint(hint: ArchitectureLayoutHint): void;
  getLayoutHints(): ArchitectureLayoutHint[];
  getDataStructures(): {
    adjList: Record<string, Partial<Record<string, string>>>;
    spatialMaps: Record<string, number[]>[];
    groupAlignments: Record<string, Record<string, ArchitectureAlignment>>;
  };
}
```

> **说明**：M0 已定义 `ArchitectureGroupInfo` / `ArchitectureEdgeInfo` 作为 CanvasState 层类型（存入 GraphMetadata.groups / GraphMetadata.archEdges / MermaidEdgeData.archEdge）。ArchitectureDB 内部 AST 类型（ArchitectureDBService/ArchitectureDBJunction/ArchitectureDBGroup/ArchitectureDBEdge）是 DB 内部数据结构，与 M0 类型不冲突。

### ArchitectureParser

```typescript
class ArchitectureParser implements DiagramParser<GraphCanvasState> {
  readonly diagramType = 'architecture' as const;
  parse(source: string, errorCollector?: ErrorCollector): TypedParseResult<GraphCanvasState>;
}
```

### ArchitectureSerializer

```typescript
class ArchitectureSerializer implements DiagramSerializer<GraphCanvasState> {
  readonly diagramType = 'architecture' as const;
  serialize(canvas: GraphCanvasState): SerializeResult;
}
```

### 类型扩展（types.ts）

> M0 已统一定义 `MermaidNodeData` / `MermaidEdgeData` / `GraphMetadata` 及 Architecture 专用子类型（`ArchitectureDirection` / `ArchitectureAlignment` / `ArchitectureGroupInfo` / `ArchitectureEdgeInfo`），M7 直接引用，不重新定义。

**v4 根因修复：ArchitectureGroupInfo 仅含 `{ id: string }`**

```typescript
// v4 最终形态的 ArchitectureGroupInfo（在 M0 types.ts 中修改）：
interface ArchitectureGroupInfo {
  id: string;
  // v4 根因修复：移除 icon/title/in 字段，group 属性全部通过 node 表达
  // - title → node.data.label（与其他节点类型一致）
  // - in（父 group）→ node.parentId（与其他节点类型一致）
  // - icon → node.data.archIcon（与 service 的 icon 统一）
  // - id → 保留在此结构中（作为 group 索引）
}

// v4 新增：GraphMetadata 添加 layoutHints 字段
interface GraphMetadata {
  groups?: ArchitectureGroupInfo[];
  archEdges?: ArchitectureEdgeInfo[];
  /** v4 新增：architecture layout hints */
  layoutHints?: ArchitectureLayoutHint[];
}

// v4 新增：ArchitectureLayoutHint 类型（M7 特有，用于 UI 编辑 layout 语法）
interface ArchitectureLayoutHint {
  direction: 'row' | 'column';
  members: string[];  // 节点 ID 列表
}
```

```typescript
// M7 不新增 types.ts 类型，全部引用 M0 已定义类型：
import type {
  MermaidNode,
  MermaidEdge,
  MermaidNodeData,
  MermaidEdgeData,
  GraphMetadata,
  ArchitectureDirection,
  ArchitectureAlignment,
  ArchitectureGroupInfo,
  ArchitectureEdgeInfo,
  ArchitectureLayoutHint,  // v4 新增
} from 'packages/serializer/src/types';

// M0 已定义的 Architecture 相关字段（供 M7 使用，无需重新声明）：
// - MermaidNodeData.archIcon: string
// - MermaidNodeData.archIconText: string
// - MermaidNodeData.archIsJunction: boolean
// - MermaidEdgeData.archEdge: ArchitectureEdgeInfo
// - GraphMetadata.groups: ArchitectureGroupInfo[]（v4：移除 nodeIds）
// - GraphMetadata.archEdges: ArchitectureEdgeInfo[]
// - GraphMetadata.layoutHints: ArchitectureLayoutHint[]（v4 新增）
```

### 编辑器组件

```typescript
/** Architecture 专用画布 */
function ArchitectureCanvas(props: {
  canvas: GraphCanvasState;
  onCanvasChange: (canvas: GraphCanvasState) => void;
}): JSX.Element;

/** Architecture 节点类型注册 */
const architectureNodeTypes: NodeTypes = {
  'arch-service': ArchServiceNode,
  'arch-junction': ArchJunctionNode,
  'arch-group': ArchGroupNode,
};

/** 服务属性面板 */
function ArchitectureServicePanel(props: {
  node: MermaidNode;
  groups: ArchitectureGroupInfo[];
  onChange: (updates: Partial<MermaidNode>) => void;
  onDelete: () => void;
}): JSX.Element;

/** 边属性面板 */
function ArchitectureEdgePanel(props: {
  edge: MermaidEdge;
  nodes: MermaidNode[];
  onChange: (updates: Partial<MermaidEdge>) => void;
  onDelete: () => void;
}): JSX.Element;

/** 分组属性面板（v4 根因修复：移除 onChange，icon 通过 onUpdateNode 更新） */
function ArchitectureGroupPanel(props: {
  group: ArchitectureGroupInfo;
  nodes: MermaidNode[];
  groups: ArchitectureGroupInfo[];
  onUpdateNode?: (id: string, data: Partial<MermaidNode['data']>) => void;
  onDelete: () => void;
  onMoveToGroup: (nodeId: string, targetGroupId: string | null) => void;
}): JSX.Element;

/** Junction 属性面板 */
function ArchitectureJunctionPanel(props: {
  node: MermaidNode;
  onChange: (updates: Partial<MermaidNode>) => void;
  onDelete: () => void;
}): JSX.Element;

/** Architecture 树形结构编辑面板（v3 新增，v4 修订，对标 MindmapTreePanel） */
function ArchitectureTreePanel(props: {
  /** 所有节点（arch-service/arch-junction/arch-group 统一在 nodes 中） */
  nodes: MermaidNode[];
  /** 所有 groups（从 metadata.groups 读取，v4 根因修复：仅含 { id }，title/in/icon 通过 node 派生） */
  groups: ArchitectureGroupInfo[];
  /** v4：联合类型选中状态，消除 selectedNodeId/selectedGroupId 同时存在的混乱 */
  selectedId: { type: 'node'; id: string } | { type: 'group'; id: string } | null;
  /** 添加 group（可选父 group ID 实现嵌套） */
  onAddGroup: (parentId?: string) => void;
  /** 添加 service（可选所属 group ID） */
  onAddService: (groupId?: string) => void;
  /** 添加 junction（可选所属 group ID） */
  onAddJunction: (groupId?: string) => void;
  /** v4：删除节点，group 支持两种模式（recursive 递归删除子节点 / 非 recursive 保留子节点提升为顶层） */
  onDeleteNode: (nodeId: string, options?: { recursive?: boolean }) => void;
  /** v4：移动节点到其他 group，含循环引用检测（targetGroupId 为 null 表示移出 group） */
  onMoveToGroup: (nodeId: string, targetGroupId: string | null) => void;
  /** 选中节点回调（同步画布选中） */
  onSelectNode: (nodeId: string) => void;
  /** 选中 group 回调（同步画布选中 + PropertyPanel 切换到 ArchitectureGroupPanel） */
  onSelectGroup: (groupId: string) => void;
}): JSX.Element;

/** Architecture Layout Hints 编辑面板（v4 新增） */
function ArchitectureLayoutPanel(props: {
  /** 所有节点（供选择成员） */
  nodes: MermaidNode[];
  /** 当前 layout hints（从 metadata.layoutHints 读取） */
  layoutHints: ArchitectureLayoutHint[];
  /** 添加 layout hint */
  onAddLayoutHint: (direction: 'row' | 'column', members: string[]) => void;
  /** 更新 layout hint */
  onUpdateLayoutHint: (index: number, updates: Partial<ArchitectureLayoutHint>) => void;
  /** 删除 layout hint */
  onDeleteLayoutHint: (index: number) => void;
  /** 切换成员是否在 layout hint 中 */
  onToggleLayoutMember: (hintIndex: number, nodeId: string) => void;
}): JSX.Element;

/** v4：选中状态联合类型（替代 selectedNodeId + selectedGroupId） */
type SelectedId =
  | { type: 'node'; id: string }
  | { type: 'group'; id: string }
  | { type: 'edge'; id: string }
  | null;

/** v4 新增：architecture-helpers.ts 工具函数签名 */

/** 从 nodes 中派生指定 group 的成员（基于 parentId） */
function deriveGroupMembers(nodes: MermaidNode[], groupId: string): MermaidNode[];

/** 检测移动 nodeId 到 targetGroupId 是否会形成循环引用 */
function detectCycle(nodes: MermaidNode[], nodeId: string, targetGroupId: string | null): boolean;
```

## 关键决策

### 决策 1：方案B 移植官方 ArchitectureDB（基于 M0 手写解析器基础）
**选择**: 移植官方 `architectureDb.ts` + 基于 M0 手写解析器基础（`packages/serializer/src/parser/handwritten/`）实现 architecture 语法解析
**理由**: 
- L0 决策 1 已定"自研 jison 移植"
- M0 已统一提供手写解析器基础（`packages/serializer/src/parser/handwritten/`），M7 直接复用，不再有方案冲突
- 官方 architecture 使用 Langium（LL 解析器），但 Langium 引入过重，M0 手写解析器基础更轻量
- 官方 ArchitectureDB 完整支持 service/junction/group/edge/layout hints
- institution.md "做最对的，不做最简单的"
**实现要点**:
- 复制 `architectureDb.ts`，删除 `D3Element`/`cytoscape`/`getConfig` 依赖
- 基于 M0 `packages/serializer/src/parser/handwritten/` 提供的词法/语法分析基础，扩展 architecture 专用语法
- 手写词法分析器：识别 `architecture-beta`/`group`/`service`/`junction`/`in`/`layout`/方向 `L/R/T/B`/`--`/`-->`/`:`/`(`/`)`/`[`/`]`
- 手写语法分析器：递归下降，按行解析
- `getDataStructures` 保留（用于布局算法的邻接表/空间映射）

### 决策 2：方案A React Flow + 自定义架构节点
**选择**: 使用 React Flow，注册 3 种架构节点类型，group 用 Parent Node
**理由**:
- L0 决策 2 已定"保留 React Flow + 扩展"
- architecture 是图结构（节点+边），React Flow 天然适合
- group 用 React Flow Parent Node 机制（parentId）实现嵌套
**节点类型映射**:
| ArchitectureNodeType | React Flow NodeType | 形状 |
|---------------------|---------------------|------|
| service | arch-service | 带图标的矩形 |
| junction | arch-junction | 实心圆（连接点） |
| group | arch-group | 带标题的圆角矩形（Parent Node） |

### 决策 3：dagre 布局 + layout hints
**选择**: 使用 dagre 布局，考虑 layout hints
**理由**:
- L0 决策 3 "按图表类型选择最佳布局"
- architecture 是图结构，dagre 适合
- layout hints 提供额外的布局约束（row/column 排列）
**实现要点**:
- 先按 layout hints 分组排列节点
- 再用 dagre 处理剩余节点的自动布局
- group 作为 Parent Node，子节点相对定位

### 决策 4：方案B 完整编辑面板
**选择**: 实现 ArchitectureServicePanel / ArchitectureEdgePanel / ArchitectureGroupPanel / ArchitectureJunctionPanel
**理由**:
- 用户要求"必须保证编辑功能完整完善"
- project_memory 记录的 P0 缺陷："architecture group editing UI completely missing"
**面板功能**:
- ArchitectureServicePanel: 编辑 id/icon/title/group/width/height
- ArchitectureEdgePanel: 编辑 lhsDir/rhsDir/arrow/title/into/group（方向用 4 方向按钮选择器）
- ArchitectureGroupPanel: 编辑 id/icon/title/嵌套关系/成员管理（拖拽服务进/出 group）
- ArchitectureJunctionPanel: 编辑 id/查看连接的边

### 决策 5：保留 CanvasState 作为数据模型
**选择**: GraphCanvasState 扩展 architecture 专用字段
**理由**:
- L0 决策 5 "保留 CanvasState 联合类型"
- 单一数据源原则
- WebSocket 消息统一使用 CanvasState 联合类型

### 决策 6：边方向用 Handle 位置表达
**选择**: 边的 lhsDir/rhsDir（存于 MermaidEdgeData.archEdge: ArchitectureEdgeInfo）映射到 React Flow Handle 位置（L=Left, R=Right, T=Top, B=Bottom）
**理由**:
- React Flow Handle 支持 Top/Bottom/Left/Right 四个位置
- 与 architecture 的 L/R/T/B 方向完美对应
- 视觉上清晰显示连接方向
**实现要点**:
- ArchServiceNode/ArchJunctionNode/ArchGroupNode 渲染 4 个 Handle（Top/Bottom/Left/Right）
- 边的 sourceHandle = archEdge.lhsDir 对应的 Handle，targetHandle = archEdge.rhsDir 对应的 Handle
- 编辑时拖拽 Handle 创建边，自动设置 archEdge.lhsDir/rhsDir

### 决策 7：完整 group 编辑 UI（修复 P0 缺陷）+ 树形编辑面板（v3 强化，v4 修订删除模式）
**选择**: 实现 ArchitectureGroupPanel + 拖拽服务进/出 group + **ArchitectureTreePanel 树形编辑面板**（对标 MindmapTreePanel）+ **v4：两种删除模式 + UI 确认对话框**
**理由**:
- project_memory 记录的 P0 缺陷："architecture group editing UI completely missing"
- group 是 architecture 的核心概念，必须完整支持
- **v3 补充理由**：反向编辑器的核心价值是 UI 编辑→代码→AI 读取，缺失树形编辑 UI 会迫使用户写代码完成 group 嵌套等操作，消解项目存在意义
- 对标 M6 mindmap 已实现的 MindmapTreePanel，architecture 作为同样有层级结构的图表必须有对等编辑能力
- **v4 补充理由**：删除 group 时强制递归删除子节点不符合用户预期（用户可能只想删除 group 容器保留子节点），提供两种模式 + UI 确认对话框
**实现要点**:
- 创建 group：右键画布 → "添加 group" → 输入 id/icon/title；或 ArchitectureTreePanel 顶部"添加 group"按钮
- 添加 service/junction：NodeLibrary 提供 arch-service/arch-junction 入口；或 ArchitectureTreePanel 提供"添加 service/junction"按钮
- 添加服务到 group：右键服务 → "添加到 group" → 选择 group；或拖拽服务到 group 内；或 ArchitectureTreePanel 中拖拽节点到 group
- 从 group 移除服务：在 ArchitectureGroupPanel 中点击移除按钮；或拖拽服务到 group 外；或 ArchitectureTreePanel 中"移动到 group"下拉选择
- 嵌套 group：group 的 `in` 字段指向父 group，parentId 链表达嵌套；ArchitectureTreePanel 支持添加 group 时选择父 group
- **树形总览**：ArchitectureTreePanel 提供完整的树形结构视图，显示 group → service/junction 嵌套关系，支持选中/添加/删除/移动操作
- **v4 删除模式**：`handleDeleteNodeRecursive(nodeId, { recursive?: boolean })`
  - recursive 默认 false（仅删除节点本身，与 v3 handleDeleteNode 行为一致）
  - recursive=true：递归删除 group + 所有子节点
  - recursive=false：删除 group，子节点 parentId 清除（提升为顶层）
  - UI 弹出确认对话框让用户选择删除模式（VScode webview 禁止原生对话框，必须用自定义模态对话框）

### 决策 9：NodeLibrary 入口补齐（v3 新增，v4 修订）
**选择**: NodeLibrary 的 architecture 分类补齐 arch-group/arch-junction/arch-service 三个入口（替代当前的 rect 服务/rounded 组件）
**理由**:
- 当前 NodeLibrary 的 architecture 分类只有 `rect 服务`/`rounded 组件`，完全错误（rect/rounded 是 flowchart 形状，不是 architecture 节点类型）
- architecture 的节点类型是 arch-service/arch-junction/arch-group，必须提供对应的拖拽入口
- 用户应该能从 NodeLibrary 拖拽 arch-group 到画布创建分组，而不是写代码
**实现要点**:
- SHAPES_BY_TYPE.architecture 改为：
  - `{ type: 'arch-service', label: '服务', icon: '▭' }`
  - `{ type: 'arch-junction', label: '连接点', icon: '●' }`
  - `{ type: 'arch-group', label: '分组', icon: '▢' }`
- **v4：MermaidShapeType 复用 M0 已定义的 arch-service/arch-junction/arch-group**（M0 types.ts 第 90-93 行已定义，无需扩展）
- **v4：onAddNode 和 onDrop 的 architecture 分支逻辑**：
  - 检测 `diagramType === 'architecture'`，根据 shape 创建对应类型节点
  - arch-group：创建 MermaidNode + 同步更新 metadata.groups（新增 ArchitectureGroupInfo）
  - arch-service/arch-junction：创建 MermaidNode，若拖拽到 group 内部（通过 `reactFlow.screenToFlowPosition` + 检测 group 节点 bounds）则设置 parentId
  - 不破坏现有 flowchart/sequence/class/er/state/mindmap 的逻辑（通过 diagramType 分支隔离）

### 决策 10：Layout Hints UI 编辑（v4 新增）
**选择**: 新增 ArchitectureLayoutPanel 组件，提供 layout hints 的完整 UI 编辑
**理由**:
- v3 审查发现 layout hints UI 编辑入口完全缺失，用户被迫写代码 `layout:row [a, b, c]`，违背反向编辑器核心价值
- 用户决策"M7 内补齐 layout hints UI"
- layout hints 是 architecture 的布局约束，影响 dagre 布局算法的执行结果
**实现要点**:
- ArchitectureLayoutPanel 组件：
  - 显示所有 layout hints 列表（direction + members）
  - 添加 layout hint：选择方向（row/column）+ 选择成员节点（多选）
  - 编辑 layout hint：修改方向、添加/移除成员
  - 删除 layout hint
- GraphCanvas 集成：
  - handleAddLayoutHint/handleUpdateLayoutHint/handleDeleteLayoutHint/handleToggleLayoutMember 回调
  - 更新 metadata.layoutHints
- 序列化：architecture-serializer.ts 输出 `layout:row [a, b, c]` 语法
- 解析：architecture-parser.ts 解析 `layout:row [a, b, c]` 语法到 metadata.layoutHints

### 决策 11：废弃冗余回调，统一到 v3 新增回调（v4 新增，复审修正命名）
**选择**: 废弃 handleDeleteNode/handleDeleteGroup/handleRemoveGroupMember，统一到 v3 新增的 handleDeleteNodeRecursive/handleMoveToGroup
**理由**:
- v3 审查发现现有 7 个回调与 v3 新增 5 个回调职责重叠，行为冲突
- handleDeleteNode（不递归）vs handleDeleteNodeRecursive（递归）— 行为冲突
- handleDeleteGroup（保留子节点）vs handleDeleteNodeRecursive（递归删除）— 行为相反
- handleRemoveGroupMember vs handleMoveToGroup(nodeId, null) — 功能重复
- 用户决策"废弃冗余回调，统一到 v3 新增回调"
- **v4 复审修正**：保留 `handleDeleteNodeRecursive` 名称（不重命名为 handleDeleteNode），避免与 v3 的 handleDeleteNode（不递归）命名冲突
**实现要点**:
- 废弃 `handleDeleteNode`、`handleDeleteGroup`、`handleRemoveGroupMember`
- 保留 `handleDeleteNodeRecursive`（**v4 复审：不重命名**，支持 options.recursive 参数）
  - recursive 默认 false（与 v3 handleDeleteNode 行为一致，仅删除节点本身）
  - recursive=true：递归删除 group + 所有子节点
  - recursive=false：删除 group，子节点 parentId 清除（提升为顶层）
- 保留 `handleMoveToGroup`（替代 handleRemoveGroupMember）
- PropertyPanel 的调用点改为调用 `handleDeleteNodeRecursive`
- ArchitectureGroupPanel 的"移除成员"按钮改为调用 `onMoveToGroup(memberId, null)`
- ArchitectureGroupPanel 的"删除 group"按钮改为调用 `onDeleteNodeRecursive(groupId, { recursive })`，由 GraphCanvas 弹出确认对话框让用户选择删除模式

### 决策 12：选中状态互斥联合类型（v4 新增）
**选择**: 用联合类型 `SelectedId` 替代 `selectedNodeId + selectedGroupId`，强制互斥
**理由**:
- v3 审查发现 selectedNodeId 和 selectedGroupId 同时存在，选中状态可能混乱
- 现有代码 selectedGroupId 从未被设置为有效值，导致 group 面板永远不会显示
- 联合类型强制互斥，避免"同时选中 group 和 service"的歧义状态
**实现要点**:
- 新增类型：`type SelectedId = { type: 'node'; id: string } | { type: 'group'; id: string } | { type: 'edge'; id: string } | null`
- GraphCanvas 状态：`const [selectedId, setSelectedId] = useState<SelectedId>(null)`
- onSelectionChange 回调：检测选中节点类型（arch-group → { type: 'group' }，其他 → { type: 'node' }，边 → { type: 'edge' }）
- PropertyPanel 根据 selectedId.type 显示对应面板
- ArchitectureTreePanel 的 onSelectNode/onSelectGroup 回调设置对应 selectedId

### 决策 13：边箭头类型 UI 编辑（v4 补充，已实现）
**选择**: ArchitectureEdgePanel 提供边箭头类型（4 种）的 UI 编辑
**理由**:
- v3 审查发现边箭头类型 UI 编辑路径未描述
- ArchitectureEdgeInfo 有 lhsInto/rhsInto 字段，需要 UI 编辑入口
**实现要点**（v4 已完成）:
- ArchitectureEdgePanel 添加"箭头类型"选择器（4 种）：
  - `--`（lhsInto=false, rhsInto=false）：无箭头
  - `-->`（lhsInto=false, rhsInto=true）：右箭头
  - `<--`（lhsInto=true, rhsInto=false）：左箭头
  - `<-->`（lhsInto=true, rhsInto=true）：双向箭头
- 编辑时更新 MermaidEdge.data.archEdge.lhsInto/rhsInto
- **v4 根因修复**：tokenizer/parser/serializer 全链路支持 4 种箭头操作符
  - tokenizer: 识别 `<` 字符开头的 `<--` 和 `<-->` 操作符
  - parser: parseEdge 支持 4 种箭头操作符匹配
  - serializer: deriveArrowOperator 根据 lhsInto/rhsInto 组合输出对应操作符

### 决策 8：icon 类型映射表
**选择**: 预定义 12+ icon 类型的 SVG 渲染器
**理由**:
- 官方支持 database/cloud/server/disk/internet 等多种 icon
- icon 是 architecture 图表的视觉核心
**icon 类型**:
| icon 名 | SVG 形状 |
|---------|---------|
| database | 圆柱体 |
| cloud | 云形 |
| server | 服务器机箱 |
| disk | 磁盘 |
| internet | 地球 |
| web | 浏览器窗口 |
| mobile | 手机 |
| desktop | 显示器 |
| api | API 图标 |
| auth | 锁 |
| files | 文件夹 |
| user | 人形 |

## 评审检查点

- [x] 文件清单已明确，模块边界无违反（serializer 不引用 React/DOM，editor 不引用 MCP/WebSocket）
- [x] 调用路径已画出，数据流转无断裂（解析→DB→getDataStructures→mapToCanvasState→布局→渲染；编辑→序列化→WebSocket；**v3 新增：树形编辑→metadata 同步→序列化**；**v4 新增：layout hints 编辑路径、循环引用检测**）
- [x] 接口签名已定义，类型严格无 `any`（ArchitectureDB/ArchitectureParser/ArchitectureSerializer/编辑器组件全部 typed；**v3 新增：ArchitectureTreePanel**；**v4 新增：ArchitectureLayoutPanel、SelectedId 联合类型、ArchitectureLayoutHint**）
- [x] 无架构缺陷（service/junction/group/edge/layout hints/方向边/icon 全部支持，P0 缺陷修复；**v3 修复：树形编辑 UI 缺失**；**v4 修复：单一数据源破坏（移除 nodeIds）、回调职责重叠（废弃冗余）、循环引用检测缺失、选中状态混乱、layout hints UI 缺失、边箭头类型 UI 缺失**）
- [x] 设计符合"做最对的，不做最简单的"（移植官方 DB + 手写解析器而非简化；**v3：对标 MindmapTreePanel**；**v4：layout hints UI + 两种删除模式 + 联合类型选中**）
- [x] 无 fallback 掩盖缺陷（不支持的场景报错而非静默丢弃）
- [x] 无过渡期代码（直接重写，不保留旧实现）
- [x] 无与现有架构冲突（CanvasState 联合类型不变，仅扩展字段；**v4：复用 M0 已定义的 MermaidShapeType arch-service/arch-junction/arch-group**）
- [x] **v3 新增**：反向编辑器核心价值保障（UI 编辑→代码→AI 读取，不让用户写代码完成 group 嵌套等操作）
- [x] **v4 新增**：单一数据源原则（group 成员关系唯一由 parentId 表达，移除 nodeIds 冗余）
- [x] **v4 新增**：循环引用检测（handleMoveToGroup 拒绝移动到后代 group）

## 评审记录
- 评审时间：2026-06-21（v1/v2）、2026-06-22（v3）、2026-06-22（v4）、2026-06-23（v4 根因修复）
- 评审结论：v4 根因修复完成，已通过验证（typecheck 5 包通过、serializer 测试 472 通过、server 测试 27 通过）
- 修订历史：
  - v1（2026-06-21）：初始设计
  - v2（2026-06-21）：M0 类型统一后修订
    - 移除 ArchitectureDirection/ArchitectureAlignment 重定义，改为从 M0 types.ts import
    - 移除 ArchitectureService/ArchitectureJunction/ArchitectureGroup/ArchitectureEdge 重定义
    - AST 层类型重命名为 ArchitectureDBService/ArchitectureDBJunction/ArchitectureDBGroup/ArchitectureDBEdge（避免与 M0 ArchitectureGroupInfo/ArchitectureEdgeInfo 重名）
    - 移除 ArchitectureNodeType/MermaidNodeData/MermaidEdgeData/GraphCanvasState 重定义
    - **移除手写解析器与M0冲突说明** — M0 已统一提供手写解析器基础（`packages/serializer/src/parser/handwritten/`），M7 直接复用
    - 编辑器组件 groups 参数类型改为 ArchitectureGroupInfo（M0 定义）
    - 解析路径字段映射更新为 M0 定义的字段名（archIcon/archIconText/archIsJunction/archEdge）
    - 所有 Architecture 专用子类型（ArchitectureGroupInfo/ArchitectureEdgeInfo）引用 M0 定义
  - v3（2026-06-22）：架构缺陷修复 — 补齐树形编辑 UI
    - **触发原因**：用户质疑"树形编辑功能可以通过代码编辑实现？项目就是用UI编辑转代码，然后让AI读取，你让用户写代码，那这个项目存在的意义是什么？"
    - **偏差识别**：v1/v2 设计文档决策 7 和编辑路径描述了"右键画布添加 group/junction"、"拖拽服务进/出 group"等 UI 编辑入口，但实际实现完全缺失，导致用户被迫写代码
    - **状态变更**：`[未执行]` → `[有冲突]`（实现偏离设计）
    - **文件清单新增**：`packages/editor/src/components/architecture/architecture-tree-panel.tsx`（对标 MindmapTreePanel）
    - **文件清单修改**：`packages/editor/src/components/node-library.tsx`（补齐 arch-group/arch-junction/arch-service 入口）、`packages/editor/src/graph-canvas.tsx`（集成树形编辑回调）
    - **调用路径新增**：树形编辑路径（handleAddGroup/handleAddService/handleAddJunction/handleDeleteNodeRecursive/handleMoveToGroup）+ 数据结构说明（metadata.groups 与 nodes 中 arch-group 节点的双视图同步）
    - **接口签名新增**：ArchitectureTreePanel 组件签名（含 9 个 props：nodes/groups/selectedNodeId/selectedGroupId/onAddGroup/onAddService/onAddJunction/onDeleteNode/onMoveToGroup/onSelectNode/onSelectGroup）
    - **决策 7 强化**：完整 group 编辑 UI + 树形编辑面板（对标 MindmapTreePanel）
    - **决策 9 新增**：NodeLibrary 入口补齐（arch-group/arch-junction/arch-service 替代错误的 rect 服务/rounded 组件）
    - **评审检查点新增**：反向编辑器核心价值保障（不让用户写代码完成 group 嵌套等操作）
  - v4（2026-06-22）：架构缺陷修复 — 子 Agent 审查 + 用户决策
    - **触发原因**：v3 子 Agent 独立审查发现 3 个架构缺陷 + 5 个逻辑漏洞 + layout hints UI 缺失
    - **用户决策**：全选推荐方案（移除 nodeIds / 两种删除模式 + UI 确认 / 补齐 layout hints UI / 废弃冗余回调）
    - **类型修改**：`ArchitectureGroupInfo` 移除 `nodeIds` 字段，成员通过 parentId 派生（修复单一数据源破坏）
    - **类型新增**：`ArchitectureLayoutHint` 类型（定义在 M0 types.ts）、`GraphMetadata.layoutHints` 字段、`SelectedId` 联合类型（复用 M0 已定义的 MermaidShapeType arch-service/arch-junction/arch-group）
    - **文件清单新增**：`packages/editor/src/components/architecture/architecture-layout-panel.tsx`（layout hints UI）
    - **文件清单修改**：serializer 的 types.ts/architecture-parser.ts/architecture-serializer.ts（适配无 nodeIds）、editor 的 graph-canvas.tsx（废弃冗余回调 + 集成 ArchitectureLayoutPanel）、property-panel.tsx（选中状态联合类型）、group-panel.tsx（成员派生）
    - **调用路径新增**：Layout Hints 编辑路径（handleAddLayoutHint/handleUpdateLayoutHint/handleDeleteLayoutHint/handleToggleLayoutMember）
    - **调用路径修订**：树形编辑路径（handleDeleteNodeRecursive 支持两种模式、handleMoveToGroup 添加循环引用检测、选中状态改为联合类型）
    - **接口签名新增**：ArchitectureLayoutPanel 组件签名、SelectedId 联合类型
    - **接口签名修订**：ArchitectureTreePanel props（selectedId 联合类型、onDeleteNode 支持 options.recursive、onMoveToGroup 含循环引用检测）
    - **决策 7 修订**：两种删除模式 + UI 确认对话框（recursive true/false）
    - **决策 9 修订**：MermaidShapeType 扩展、onAddNode/onDrop 的 architecture 分支逻辑
    - **决策 10 新增**：Layout Hints UI 编辑（ArchitectureLayoutPanel 组件）
    - **决策 11 新增**：废弃冗余回调（handleDeleteNode/handleDeleteGroup/handleRemoveGroupMember），统一到 v3 新增回调
    - **决策 12 新增**：选中状态互斥联合类型（SelectedId）
    - **决策 13 新增**：边箭头类型 UI 编辑（ArchitectureEdgePanel 添加箭头方向选择器）
    - **评审检查点新增**：单一数据源原则、循环引用检测
  - v4 根因修复（2026-06-23）：单一数据源原则彻底落实
    - **触发原因**：子 Agent 审查发现 icon 双写不一致（metadata.groups[i].icon 和 node.data.archIcon 同时存在，UI 更新只更新前者）
    - **类型修改**：`ArchitectureGroupInfo` 移除 `icon`/`title`/`in` 字段，仅保留 `{ id }`（完全作为 group 索引）
    - **单一数据源落实**：group 的 title/in/icon 全部通过 node 属性表达（title→node.data.label, in→node.parentId, icon→node.data.archIcon）
    - **UI 修复**：group-panel.tsx 移除 onChange prop，icon 更新通过 onUpdateNode（更新 node.data.archIcon）
    - **回调移除**：handleUpdateGroup 不再需要（icon 通过 onUpdateNode 更新）
    - **时序问题修复**：handleAddLayoutHint/handleUpdateLayoutHint/handleDeleteLayoutHint/handleToggleLayoutMember 全部改为同步计算 newMetadata（避免 metadataRef.current 时序问题）
    - **边箭头 4 种类型全链路支持**：tokenizer 识别 `<` 字符开头的 `<--`/`<-->` 操作符；parser parseEdge 支持 4 种箭头匹配；serializer deriveArrowOperator 根据 lhsInto/rhsInto 组合输出对应操作符
    - **测试新增**：嵌套 group round-trip 测试（sortGroupsByNesting 拓扑排序验证）、`<--`/`<-->` 解析+序列化+round-trip 测试
    - **验证结果**：typecheck 5 包通过、serializer 测试 472 通过（含 architecture 47）、server 测试 27 通过
