# classDiagram 重构 — 模块5：编辑器（property-panel 集成 + 节点库 + onConnect）

## 状态

[已执行] — 模块5 L2-1~L2-11 全部完成（2026-07-06）。验证：editor typecheck + build 通过，双端 typecheck 通过，vscode-extension build 通过，443 tests 全部通过，子Agent 验证 10 个验证点全部通过。

### 执行记录

- L2-1（property-panel classDiagram 节点分支重构）：✅ 已完成（按 node.type 三分发到 ClassEditor+MemberEditor/NoteEditor/NamespaceEditor）
- L2-2（property-panel classDiagram 边分支重构）：✅ 已完成（按 edge.type 分发到 RelationEditor）
- L2-3（删除本地次品 MemberEditor）：✅ 已完成（删除原 521-624 行 function MemberEditor，复用专用 member-editor.tsx，删除 CLASS_RELATION_OPTIONS 和 ClassRelationType import）
- L2-4（ClassEditor 接入）：✅ 已完成（class-editor.tsx 现有实现完整，property-panel 直接 import 使用）
- L2-5（MemberEditor 接入）：✅ 已完成（专用 member-editor.tsx 直接接入，property-panel 包装 onChange → onUpdateNode(nodeId, { members })）
- L2-6（RelationEditor 重构双端字段）：✅ 已完成（relationType1/relationType2/cardinality1/cardinality2/lineType/relationLabel + RELATION_TYPE_OPTIONS 6 选项 + LINE_TYPE_OPTIONS 2 选项）
- L2-7（NoteEditor 重构节点编辑模式）：✅ 已完成（编辑 data.label + associatedClassId select + onSelectClassId 回调，两者都支持关联表达）
- L2-8（NamespaceEditor 重构节点编辑模式）：✅ 已完成（编辑 data.label + 只读展示 containedClasses，无创建/删除按钮）
- L2-9（辅助函数实现）：✅ 已完成（inferAssociatedClassId/buildClassOptions/inferContainedClasses/handleSelectNoteClassId 四个辅助函数 + PropertyPanelProps 扩展 edges/onUpdateEdges + graph-canvas handleUpdateEdges 回调）
- L2-10（components/class/index.ts 导出 5 个专用编辑器）：✅ 已完成（index.ts 已导出 ClassEditor/MemberEditor/RelationEditor/NoteEditor/NamespaceEditor）
- L2-11（双端代码同步）：✅ 已完成（web-editor/vscode-extension 无独立 property-panel，复用 @mermaid2aichat/editor 包，双端 typecheck + vscode-extension build 通过）

### 验证结果

- ✅ editor typecheck 通过
- ✅ editor build 通过
- ✅ web-editor typecheck 通过
- ✅ vscode-extension typecheck 通过
- ✅ vscode-extension build 通过
- ✅ 443 tests 全部通过
- ✅ 子Agent 独立验证 10 个验证点全部通过

## 模块信息

- **模块名称**: 编辑器（Editor）
- **所属层级**: L1 模块5（范式A三层架构之外的编辑层）
- **开始时间**: 2026-07-03 08:28 (Asia/Shanghai)
- **职责**: 接入 5 个专用编辑器到 property-panel（按 node.type/edge.type 分发），重构 NoteEditor/NamespaceEditor 为节点编辑模式，RelationEditor 按模块2 双端字段重构，删除本地次品 MemberEditor，复用专用 member-editor.tsx
- **依赖**:
  - 模块2（MermaidEdgeData 双端字段：relationType1/relationType2/cardinality1/cardinality2）
  - 模块4（节点/边组件类型：ClassBoxFlowNode/NoteFlowNode/NamespaceFlowNode/ClassRelationEdge + onConnect classDiagram 分支 + 节点库 note/namespace 模板）
- **下游消费者**: 无（顶层模块，直接面向用户交互）

## L1 设计分析

### 设计目标

接入 5 个专用编辑器到 property-panel，修复当前 8 个 P0 缺陷 + 5 个 P1 缺陷，实现 classDiagram 完整编辑功能：

| # | 缺陷 | 等级 | 当前位置 |
|---|------|------|---------|
| 1 | 缺失 stereotype 编辑器（class-editor.tsx 已实现但未接入） | P0 | property-panel.tsx:298-303 |
| 2 | 缺失 generics 编辑器（class-editor.tsx 已实现但未接入） | P0 | property-panel.tsx:298-303 |
| 3 | 缺失 note 节点编辑分支（无 note 节点选中表单） | P0 | property-panel.tsx:270-335 |
| 4 | 缺失 namespace 节点编辑分支（无 namespace 节点选中表单） | P0 | property-panel.tsx:270-335 |
| 5 | 本地 MemberEditor 混淆属性类型与方法返回类型 | P0 | property-panel.tsx:576-585 |
| 6 | 本地 MemberEditor 方法无参数输入框 | P0 | property-panel.tsx:586-593 |
| 7 | 缺失关系基数（cardinality）编辑 | P0 | property-panel.tsx:412-430 |
| 8 | 缺失关系标签编辑 | P0 | property-panel.tsx:412-430 |
| 9 | 缺失 annotations 编辑器 | P1 | property-panel.tsx:298-303 |
| 10 | classDiagram 节点无类型分支（class-box/note/namespace 走同一通用流程） | P1 | property-panel.tsx:270-335 |
| 11 | 本地 MemberEditor 与专用 member-editor.tsx 重复实现 | P1 | property-panel.tsx:521-624 |
| 12 | onConnect classDiagram 新建边无 relationType 默认值 | P1 | graph-canvas.tsx:493-500 |
| 13 | 缺失 NoteEditor/NamespaceEditor 的 metadata 读写回调 | P1 | graph-canvas.tsx |
| 14 | 本地 MemberEditor 仅一个"添加成员"按钮，无法直接添加方法 | P2 | property-panel.tsx:619 |
| 15 | 缺失关系方向（实线/虚线）编辑 | P2 | property-panel.tsx:412-430 |
| 16 | 缺失双端关系支持 | P2 | property-panel.tsx:412-430 |

### 输入输出契约

```
输入:
  - 选中节点（MermaidNode，type='class-box'/'class-note'/'class-namespace'）
  - 选中边（MermaidEdge，type='class-relation'）
  - onUpdateNode(id, Partial<MermaidNode['data']>)
  - onUpdateEdge(id, Partial<MermaidEdge['data']>)

输出:
  - 用户编辑表单（5 个专用编辑器按 node.type/edge.type 分发）
  - 编辑回调走 applyCanvasChange 管线 → serialize → assemble → 更新代码编辑器
```

### 参考样板

- 5 个专用编辑器组件：`packages/editor/src/components/class/*.tsx`（已实现但死代码）
- 范式A flowchart property-panel 集成：`packages/editor/src/components/flowchart/*.tsx`（ShapeSwitcher/EdgeStyleEditor/SubgraphEditor）
- ER/State/Mindmap/Architecture 专用编辑器集成：`packages/editor/src/components/{er,state,mindmap,architecture}/index.ts`
- 模块4 节点/边组件类型：`ClassBoxFlowNode`/`NoteFlowNode`/`NamespaceFlowNode`/`ClassRelationEdge`

### 关键设计点

#### 设计点1：property-panel classDiagram 分发架构

当前 property-panel 对 classDiagram 节点/边走通用流程，无类型分支。需要按 node.type 三分发（class-box/class-note/class-namespace）+ edge.type 分发（class-relation）到 5 个专用编辑器。

三种分发策略：
- **策略A**：最小改动（仅接入 ClassEditor/MemberEditor/RelationEditor，note/namespace 走通用 label input）
- **策略B**：全部接入（5 个专用编辑器全部接入，NoteEditor/NamespaceEditor 重构为节点编辑模式）
- **策略C**：分层架构（全局元数据区 + 节点编辑区 + 边编辑区）

#### 设计点2：note/namespace 关联表达方式（与模块4 对齐）

模块4 已确认 note/namespace 作为独立画布节点：
- note 节点（class-note）+ note-edge 连线表达 note→class 关联
- namespace 节点（class-namespace）+ parentId 嵌套表达 namespace 包含类

当前 NoteEditor/NamespaceEditor 是基于 metadata.classNotes/namespaces 数组模式实现的，与模块4 冲突（两套数据源违反单一数据源）。

**核心决策**：NoteEditor/NamespaceEditor 是否重构为节点编辑模式（编辑选中节点的 data），还是保留 metadata 数组模式（需补齐 6 个 metadata 处理器）？

#### 设计点3：RelationEditor 双端字段重构（对齐模块2）

模块2 已确认 MermaidEdgeData 字段重构：
- 删除：relationType/startRelationType/endRelationType/classCardinality
- 新增：relationType1/relationType2/cardinality1/cardinality2

当前 RelationEditor 是基于旧字段（relationType/classCardinality.from/to）实现的，需重构为双端字段。

#### 设计点4：本地 MemberEditor 处理方式

property-panel.tsx:521-624 有一个本地次品 MemberEditor（混淆属性类型与方法返回类型、方法无参数输入框、仅一个"添加成员"按钮）。专用 member-editor.tsx 实现完整（区分属性/方法两套表单、独立 parameters/returnType 字段、添加属性+添加方法两个按钮）。

**核心决策**：删除本地次品 MemberEditor，复用专用 member-editor.tsx。

#### 设计点5：onConnect 与节点库（与模块4 协同）

模块4 L2-7（onConnect classDiagram 分支）和 L2-8（节点库 note/namespace 模板）已覆盖 onConnect 修复和节点库补全。模块5 不重复，但需确保 property-panel 能正确编辑这些新建的节点/边。

## 技术调研结论

### 5 个专用编辑器组件现状（全部死代码但实现完整）

| 组件 | 文件 | 行数 | 编辑字段 | 回调签名 | 接入难度 |
|------|------|------|---------|---------|---------|
| ClassEditor | class-editor.tsx | 109 | label/stereotype(9选项)/generics/annotations | onUpdate(Partial<MermaidNode['data']>) | 直接接入 |
| MemberEditor（专用版） | member-editor.tsx | 197 | members[](visibility/name/type/parameters/returnType/isStatic/isAbstract) | onChange(NodeMember[]) | 直接接入（替换本地次品） |
| RelationEditor | relation-editor.tsx | 122 | relationType(7选项)/classCardinality.from/to/relationLabel | onUpdate(Partial<MermaidEdge['data']>) | 需重构双端字段 |
| NoteEditor | note-editor.tsx | 135 | classId/position/label（基于 metadata.classNotes 数组） | onCreate/onUpdate(index)/onDelete(index) | 需重构为节点编辑模式 |
| NamespaceEditor | namespace-editor.tsx | 175 | name/包含类（基于 metadata.namespaces 数组） | onCreate(name)/onUpdate(old,new)/onDelete(name) | 需重构为节点编辑模式 |

### property-panel.tsx 当前 classDiagram 分支缺陷（带行号）

**节点分支（NodePropertyEditor，270-335）**：
- 270-335：classDiagram 节点无类型分支，class-box/class-note/class-namespace 走同一通用流程
- 298-303：只调用本地 `<MemberEditor>`，未调用 ClassEditor
- 521-624：本地次品 MemberEditor（混淆属性类型与方法返回类型、方法无参数输入框、仅"添加成员"按钮）
- 完全缺失 stereotype/generics/annotations 编辑器
- 完全缺失 note 节点编辑分支
- 完全缺失 namespace 节点编辑分支

**边分支（EdgePropertyEditor，351-451）**：
- 412-430：classDiagram 边分支仅一个内联 `<select>` 编辑 relationType
- 完全缺失基数（cardinality）编辑
- 完全缺失关系标签编辑
- 完全缺失方向（实线/虚线）编辑
- 完全缺失双端关系支持

### graph-canvas.tsx 回调现状

| 回调 | 行号 | 签名 | 用途 |
|------|------|------|------|
| handleUpdateNode | 818-826 | (id, Partial<MermaidNode['data']>) => void | 节点数据更新（走 applyCanvasChange） |
| handleUpdateEdge | 828-833 | (id, Partial<MermaidEdge['data']>) => void | 边数据更新（走 applyCanvasChange） |
| handleUpdateNodeFull | 928-932 | (id, Partial<MermaidNode>) => void | 节点完整更新（architecture 专用） |
| handleUpdateEdgeFull | 935-939 | (id, Partial<MermaidEdge>) => void | 边完整更新（architecture 专用） |

**关键发现**：所有属性面板更新均走 applyCanvasChange 管线，符合单一数据源原则。专用编辑器回调只需通过 onUpdateNode/onUpdateEdge 透传 Partial 数据，无需新建管线。

**NoteEditor/NamespaceEditor 缺口**：当前 graph-canvas.tsx 无 handleCreateNote/handleUpdateNote/handleDeleteNote/handleCreateNamespace 等 metadata 处理器，PropertyPanelProps 也未声明对应 props。若保留 metadata 数组模式，需补齐 6 个处理器 + 扩展 Props 接口。

### 节点库现状

- `node-templates.ts:90`：classDiagram 仅 class-box 1 个模板
- 缺 class-note 模板（用户无法从节点库添加 note 节点）
- 缺 class-namespace 模板（用户无法从节点库添加 namespace 节点）
- 模块4 L2-8 已覆盖节点库补全

### onConnect 现状

- `graph-canvas.tsx:462-503`：仅 architecture 有特殊分支
- classDiagram 走默认分支，新建边 `data: { edgeStyle: 'arrow' }`，无 relationType 默认值
- 模块4 L2-7 已覆盖 onConnect classDiagram 分支（构造 class-relation 类型边，默认 relationType1/relationType2='none', lineType='line'）

### 范式A flowchart property-panel 集成模式

- property-panel.tsx 按 diagramType 分发到专用编辑器（flowchart→ShapeSwitcher/EdgeStyleEditor/SubgraphEditor）
- 专用编辑器组件接受 onUpdate 回调，透传 Partial 数据
- 无 metadata 处理器（flowchart 的 subgraph/style/classDef 等通过节点/边数据表达）
- classDiagram 应对齐此模式：5 个专用编辑器全部走 onUpdateNode/onUpdateEdge，无 metadata 处理器

## 三套设计方案

### 方案A：最小改动接入（保守稳健型）

**设计理念**：仅接入 ClassEditor/MemberEditor/RelationEditor 三个专用编辑器，note/namespace 节点走通用 label input，不接入 NoteEditor/NamespaceEditor。

**property-panel classDiagram 节点分支**：
- class-box → ClassEditor（label/stereotype/generics/annotations）+ MemberEditor（专用版，members[]）
- class-note → 通用 label input（编辑 data.label）
- class-namespace → 通用 label input（编辑 data.label）

**property-panel classDiagram 边分支**：
- class-relation → RelationEditor（双端字段重构）

**本地 MemberEditor 处理**：删除本地次品（521-624），复用专用 member-editor.tsx

**NoteEditor/NamespaceEditor 处理**：保留为死代码（或删除），不接入

**优势**：
- 改动最小，仅接入 3 个专用编辑器
- 无需重构 NoteEditor/NamespaceEditor
- 无需 metadata 处理器
- 修复 8 个 P0 缺陷中的 6 个（stereotype/generics/annotations/MemberEditor 混淆/基数/标签）

**劣势**：
- note 节点编辑能力弱（仅 label，无 classId 关联编辑）
- namespace 节点编辑能力弱（仅 label，无包含类展示）
- 2 个 P0 缺陷未修复（note 节点编辑分支/namespace 节点编辑分支）
- NoteEditor/NamespaceEditor 继续作为死代码存在

**适用场景**：优先追求最小改动，不介意 note/namespace 编辑能力弱

### 方案B：全部接入 + 节点编辑模式（平衡优化型，推荐）

**设计理念**：5 个专用编辑器全部接入，NoteEditor/NamespaceEditor 重构为节点编辑模式（编辑选中节点的 data），note/namespace 关联通过 note-edge 连线 + parentId 嵌套表达（对齐模块4），无需 metadata 处理器。

**property-panel classDiagram 节点分支（按 node.type 三分发）**：
- class-box → ClassEditor（label/stereotype/generics/annotations）+ MemberEditor（专用版，members[]）
- class-note → NoteEditor（重构为编辑选中 note 节点的 text，只读展示关联的 class）
- class-namespace → NamespaceEditor（重构为编辑选中 namespace 节点的 label，只读展示包含的类）

**property-panel classDiagram 边分支**：
- class-relation → RelationEditor（双端字段重构：relationType1/relationType2/cardinality1/cardinality2/lineType/relationLabel）

**本地 MemberEditor 处理**：删除本地次品（521-624），复用专用 member-editor.tsx

**NoteEditor 重构**：
- 从"编辑 metadata.classNotes 数组"改为"编辑选中 note 节点的 data.label（text）"
- 只读展示关联的 class（从 note-edge 连线推断 target classId → class 节点 label）
- 无创建/删除按钮（通过节点库拖拽创建 + 选中删除）
- 回调：onUpdateNode(noteNodeId, { label: text })

**NamespaceEditor 重构**：
- 从"编辑 metadata.namespaces 数组"改为"编辑选中 namespace 节点的 data.label"
- 只读展示包含的类（从 parentId 嵌套推断，过滤 parentId === namespaceNodeId 的类节点）
- 无创建/删除按钮（通过节点库拖拽创建 + 选中删除）
- 回调：onUpdateNode(namespaceNodeId, { label })

**onConnect + 节点库**：与模块4 L2-7/L2-8 协同（模块4 已覆盖）

**优势**：
- 5 个专用编辑器全部接入，classDiagram 编辑功能完整
- 单一数据源（note/namespace 数据全部在画布节点上）
- 无需 metadata 处理器，接口最简
- 5 个专用编辑器统一走 onUpdateNode/onUpdateEdge，回调一致
- 删除本地次品 MemberEditor，复用专用版
- RelationEditor 双端字段对齐模块2
- 修复全部 8 个 P0 缺陷 + 5 个 P1 缺陷
- 符合"做最对的，不做最简单的"

**劣势**：
- NoteEditor/NamespaceEditor 需重构（从 metadata 数组模式改为节点编辑模式）
- note 的 classId 关联通过 note-edge 连线表达，序列化时需要 Converter 从连线推断
- namespace 的包含关系通过 parentId 嵌套表达，序列化时需要 Converter 从 parentId 推断

**适用场景**：追求单一数据源 + 接口最简 + 对齐模块4 节点设计 + 完整编辑功能

### 方案C：分层架构 + 全局元数据区（前沿创新型）

**设计理念**：property-panel 引入分层架构（全局元数据区 + 节点编辑区 + 边编辑区），classDiagram 专用编辑器组合使用，支持全局元数据编辑（classDef/click/accTitle/accDescription）。

**property-panel 分层架构**：
- **全局元数据区**（无选中时）：显示全局指令编辑器（classDef/click/accTitle/accDescription）+ NoteEditor + NamespaceEditor（编辑 metadata.classNotes/namespaces 数组）
- **节点编辑区**（选中节点时）：按 node.type 分发到 ClassEditor/MemberEditor/NoteEditor/NamespaceEditor
- **边编辑区**（选中边时）：按 edge.type 分发到 RelationEditor

**NoteEditor/NamespaceEditor**：同时支持节点编辑模式（选中节点时）和数组编辑模式（全局元数据区），需同步逻辑

**引入 useClassDiagramMetadata hook**：封装 metadata 读写逻辑

**优势**：
- property-panel 分层清晰，全局元数据与节点/边编辑分离
- 支持全局元数据编辑（classDef/click/accTitle/accDescription）
- NoteEditor/NamespaceEditor 灵活支持两种模式

**劣势**：
- property-panel 重构幅度大（引入分层架构影响其他图类型）
- note/namespace 两套数据源（节点 + metadata 数组），需要同步逻辑，违反单一数据源
- 需 6 个 metadata 处理器 + useClassDiagramMetadata hook
- 实现复杂度高
- 与模块4 的"note/namespace 作为独立节点"设计部分冲突

**适用场景**：追求 property-panel 分层架构 + 全局元数据编辑能力（不推荐，违反单一数据源）

## L1 决策记录

| 时间戳 | 决策点 | 方案A | 方案B | 方案C | 用户选择 | 选择理由 |
|--------|--------|-------|-------|-------|----------|----------|
| 08:35 | property-panel classDiagram 编辑架构 | 最小改动（3 编辑器接入） | 全部接入+节点编辑模式（5 编辑器） | 分层架构+全局元数据区 | 方案B（推荐） | 5 个专用编辑器全部接入，classDiagram 编辑功能完整；单一数据源（note/namespace 数据全部在画布节点上）；无需 metadata 处理器，接口最简；5 个专用编辑器统一走 onUpdateNode/onUpdateEdge，回调一致；修复全部 8 个 P0 + 5 个 P1 缺陷；符合"做最对的，不做最简单的" |
| 08:35 | note 关联表达方式 | 画布连线表达 | NoteEditor 表单选择 | 两者都支持 | 两者都支持（用户补充确认） | 用户选择"两者都支持"：画布连线和表单选择都支持，双向同步。数据源统一为 note-edge 连线（单一数据源），表单选择是编辑 note-edge 的一种方式（用户选择 classId → property-panel 自动创建/更新/删除 note-edge）。画布连线变化 → 表单自动更新；表单选择变化 → note-edge 自动更新。兼顾可视化直观和表单操作明确性 |

## 文件清单（基于方案B）

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/editor/src/components/property-panel.tsx` | 修改 | classDiagram 节点分支按 node.type 三分发（class-box→ClassEditor+MemberEditor / class-note→NoteEditor / class-namespace→NamespaceEditor）；边分支按 edge.type 分发（class-relation→RelationEditor）；删除本地次品 MemberEditor（521-624）；import 5 个专用编辑器；新增 inferAssociatedClassLabel/inferContainedClasses 辅助函数 | packages/editor/src/components |
| `packages/editor/src/components/class/class-editor.tsx` | 修改 | 现有实现完整，微调 props 接口对齐模块4 ClassBoxFlowNode.data 字段（label/generics/stereotype/annotations）；回调走 onUpdate(Partial<MermaidNode['data']>) | packages/editor/src/components/class |
| `packages/editor/src/components/class/member-editor.tsx` | 修改 | 现有实现完整（区分属性/方法两套表单、独立 parameters/returnType 字段、添加属性+添加方法两个按钮），直接接入替换本地次品；回调走 onChange(NodeMember[])，property-panel 包装为 onUpdate({ members }) | packages/editor/src/components/class |
| `packages/editor/src/components/class/relation-editor.tsx` | 修改 | 从单端字段重构为双端字段（relationType1/relationType2 各 6 选项 none/AGGREGATION/EXTENSION/COMPOSITION/DEPENDENCY/LOLLIPOP + cardinality1/cardinality2 + lineType 2 选项 line/dotted + relationLabel）；对齐模块2 MermaidEdgeData 字段；回调走 onUpdate(Partial<MermaidEdge['data']>) | packages/editor/src/components/class |
| `packages/editor/src/components/class/note-editor.tsx` | 修改 | 从 metadata.classNotes 数组模式重构为节点编辑模式：编辑选中 note 节点的 data.label（text，textarea）；只读展示关联的 class（从 note-edge 连线推断 associatedClassLabel）；无创建/删除按钮（通过节点库拖拽创建 + 选中删除）；回调走 onUpdate(Partial<MermaidNode['data']>) | packages/editor/src/components/class |
| `packages/editor/src/components/class/namespace-editor.tsx` | 修改 | 从 metadata.namespaces 数组模式重构为节点编辑模式：编辑选中 namespace 节点的 data.label；只读展示包含的类（从 parentId 嵌套推断 containedClasses，过滤 parentId === namespaceNodeId 的 class-box 节点）；无创建/删除按钮（通过节点库拖拽创建 + 选中删除）；回调走 onUpdate(Partial<MermaidNode['data']>) | packages/editor/src/components/class |
| `packages/editor/src/components/class/index.ts` | 修改 | 导出 5 个专用编辑器（ClassEditor/MemberEditor/RelationEditor/NoteEditor/NamespaceEditor），供 property-panel import | packages/editor/src/components/class |

**双端代码同步**（与模块2 L2-11、模块4 L2-9 协同）：

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/web-editor/src/App.tsx` | 修改 | 同步 property-panel classDiagram 分支变更（如 web-editor 有独立 property-panel） | packages/web-editor/src |
| `packages/vscode-extension/webview/src/App.tsx` | 修改 | 同步 property-panel classDiagram 分支变更 | packages/vscode-extension/webview/src |

**模块边界**：所有改动在 `packages/editor/src` 内（+ 双端 webview 同步），不跨包。5 个专用编辑器为纯 React 组件，不引用 server/MCP/WebSocket 服务端。所有更新走 applyCanvasChange 管线，符合单一数据源原则。

**与模块4 协同**：
- 模块4 L2-7（onConnect classDiagram 分支）和 L2-8（节点库 note/namespace 模板）已覆盖 onConnect 修复和节点库补全
- 模块5 不重复 onConnect/节点库改动，但需确保 property-panel 能正确编辑模块4 新建的 class-relation 边和 note/namespace 节点

## 调用路径

### property-panel 分发路径（选中节点/边 → 专用编辑器渲染）

```
PropertyPanel 接收 selectedNode / selectedEdge
  ↓
  ├─ NodePropertyEditor（选中节点时）
  │   ↓ diagramType === 'classDiagram' 分支
  │   ↓ node.type 三分发：
  │     ├─ 'class-box' → ClassEditor（label/stereotype/generics/annotations）
  │     │                + MemberEditor（members[]，区分属性/方法两套表单）
  │     ├─ 'class-note' → NoteEditor（编辑 data.label，只读展示 associatedClassLabel）
  │     │                  + inferAssociatedClassLabel(node.id, edges, nodes) 辅助
  │     └─ 'class-namespace' → NamespaceEditor（编辑 data.label，只读展示 containedClasses）
  │                              + inferContainedClasses(node.id, nodes) 辅助
  │
  └─ EdgePropertyEditor（选中边时）
      ↓ diagramType === 'classDiagram' && edge.type === 'class-relation' 分支
      ↓ → RelationEditor（双端字段：relationType1/relationType2/cardinality1/cardinality2/lineType/relationLabel）
```

### 编辑回调路径（用户编辑 → applyCanvasChange → serialize → assemble → 更新代码）

```
用户在 property-panel 编辑表单
  ↓ 专用编辑器触发 onUpdateNode(nodeId, Partial<MermaidNode['data']>)
  │                或 onUpdateEdge(edgeId, Partial<MermaidEdge['data']>)
  │ MemberEditor 特殊：onChange(NodeMember[]) → property-panel 包装为 onUpdateNode(nodeId, { members })
  ↓ property-panel 透传到 handleUpdateNode / handleUpdateEdge
  ↓ graph-canvas.tsx:818-833 map nodes/edges → applyCanvasChange
  ↓ serialize → Converter.serializeBlock 反向产出 Block
  ↓ assemble → Assembler 栈式拼装代码
  ↓ 更新代码编辑器
  ↓ 用户视觉感知
```

### note 关联推断路径（画布连线 → NoteEditor 表单回显 + 表单选择 → 画布连线更新）

```
【画布连线 → 表单回显】
用户选中 note 节点（type='class-note'）
  ↓ property-panel 调用 inferAssociatedClassId(noteNodeId, edges)
  ↓ 查找 edges 中 type='note-edge' 且 source===noteNodeId 的边
  ↓ 返回 note-edge.target（关联 classId）
  ↓ NoteEditor 表单 select 当前值 = associatedClassId

【表单选择 → 画布连线更新】
用户在 NoteEditor 表单选择 classId（或选择"无"）
  ↓ NoteEditor 触发 onSelectClassId(classId)
  ↓ property-panel 调用 handleSelectNoteClassId(noteNodeId, classId, edges, applyCanvasChange)
  ↓ 查找现有 note-edge（source===noteNodeId && type==='note-edge'）
  ↓ classId === undefined：删除现有 note-edge
  ↓ classId !== undefined && 现有 note-edge 存在：更新 note-edge.target = classId
  ↓ classId !== undefined && 无现有 note-edge：创建新 note-edge
  ↓ applyCanvasChange({ edges: newEdges })
  ↓ 画布连线更新 → NoteEditor 表单自动更新（inferAssociatedClassId 重新推断）

【画布拖拽连线 → 表单更新】
用户从 note 节点拖拽连线到 class 节点
  ↓ onConnect 创建 note-edge（模块4 onConnect note-edge 分支）
  ↓ 画布连线更新
  ↓ NoteEditor 重新渲染，inferAssociatedClassId 推断新 classId
  ↓ 表单 select 当前值自动更新
```

### namespace 包含类推断路径（parentId 嵌套 → NamespaceEditor 只读展示）

```
用户选中 namespace 节点（type='class-namespace'）
  ↓ property-panel 调用 inferContainedClasses(namespaceNodeId, nodes)
  ↓ 过滤 nodes 中 parentId===namespaceNodeId 且 type==='class-box' 的节点
  ↓ 返回 containedClasses: readonly MermaidNode[]
  ↓ NamespaceEditor 只读展示 containedClasses（类名列表）
```

**跨模块调用点**：
- property-panel.tsx → components/class/index.ts（import 5 个专用编辑器）
- property-panel.tsx → graph-canvas.tsx 的 handleUpdateNode/handleUpdateEdge（透传 onUpdate 回调）
- 无新增 metadata 处理器（5 个专用编辑器全部走 onUpdateNode/onUpdateEdge）

## 接口签名

### ClassEditor（class-editor.tsx，微调 props 对齐模块4）

```typescript
export interface ClassEditorProps {
  readonly classNode: MermaidNode;  // 选中 class-box 节点
  readonly onUpdate: (data: Partial<MermaidNode['data']>) => void;  // 走 handleUpdateNode
}

export function ClassEditor(props: ClassEditorProps): JSX.Element;
// 编辑字段（对齐模块4 ClassBoxFlowNode.data）：
// - label（input，类名，不含泛型）
// - stereotype（select，9 选项：空/interface/abstract/annotation/enum/protocol/exception/metaclass/stereotype）
// - generics（input，泛型参数如 'T'，显示为 <T>）
// - annotations（input，逗号分隔的额外注解）
```

### MemberEditor（member-editor.tsx，直接接入替换本地次品）

```typescript
export interface MemberEditorProps {
  readonly members: readonly NodeMember[];
  readonly onChange: (members: NodeMember[]) => void;
}

export function MemberEditor(props: MemberEditorProps): JSX.Element;
// 编辑字段（每成员）：
// - visibility（select，5 选项：+/-/#/~/空）
// - name（input）
// - 属性分支（!isMethod）：type（属性类型）
// - 方法分支（isMethod）：parameters（参数）+ returnType（返回类型）
// - isStatic（checkbox）
// - isAbstract（checkbox）
// 工厂函数：createAttribute() / createMethod()
// 按钮：添加属性 + 添加方法（两个独立按钮）

// property-panel 包装：onChange(members) → onUpdateNode(nodeId, { members })
```

### RelationEditor（relation-editor.tsx，重构为双端字段）

```typescript
export interface RelationEditorProps {
  readonly relation: MermaidEdge;  // 选中 class-relation 边
  readonly onUpdate: (data: Partial<MermaidEdge['data']>) => void;  // 走 handleUpdateEdge
}

export function RelationEditor(props: RelationEditorProps): JSX.Element;
// 编辑字段（对齐模块2 MermaidEdgeData 双端字段）：
// - relationType1（select，6 选项：none/AGGREGATION(0)/EXTENSION(1)/COMPOSITION(2)/DEPENDENCY(3)/LOLLIPOP(4)）
//   → 映射到 markerStart（5 种 Start marker，none=无 marker）
// - relationType2（select，6 选项：同上）
//   → 映射到 markerEnd（5 种 End marker，none=无 marker）
// - cardinality1（input，左基数，placeholder "1, 0..*, 1..1"）
// - cardinality2（input，右基数，placeholder "0..*, 1, 1..n"）
// - lineType（select，2 选项：line(0)/dotted(1)）
// - relationLabel（input，关系标签）

// RELATION_TYPE_OPTIONS 常量（6 选项，对齐模块1 RelationBlock.relationType1/2）：
export const RELATION_TYPE_OPTIONS: readonly { value: number | 'none'; label: string }[] = [
  { value: 'none', label: '无' },
  { value: 0, label: '聚合 (Aggregation ◇)' },
  { value: 1, label: '继承 (Extension △)' },
  { value: 2, label: '组合 (Composition ◆)' },
  { value: 3, label: '依赖 (Dependency →)' },
  { value: 4, label: '棒糖 (Lollipop ○)' },
];

// LINE_TYPE_OPTIONS 常量（2 选项，对齐模块1 RelationBlock.lineType）：
export const LINE_TYPE_OPTIONS: readonly { value: number; label: string }[] = [
  { value: 0, label: '实线' },
  { value: 1, label: '虚线' },
];
```

### NoteEditor（note-editor.tsx，重构为节点编辑模式 + 两者都支持关联表达）

```typescript
export interface NoteEditorProps {
  readonly noteNode: MermaidNode;  // 选中 class-note 节点
  readonly associatedClassId: string | undefined;  // 从 note-edge 推断的关联 classId（用于表单 select 当前值）
  readonly classOptions: readonly { id: string; label: string }[];  // 可选 class 列表（从 nodes 过滤 type==='class-box'）
  readonly onUpdate: (data: Partial<MermaidNode['data']>) => void;  // 编辑 note text
  readonly onSelectClassId: (classId: string | undefined) => void;  // 用户选择 classId，property-panel 负责创建/更新/删除 note-edge
}

export function NoteEditor(props: NoteEditorProps): JSX.Element;
// 编辑字段：
// - label（textarea，note 文本，编辑 data.label）
// - associatedClassId（select，关联 class，双向同步 note-edge 连线）
//   - 选项：无 + classOptions（从 nodes 过滤 type==='class-box'，显示 label）
//   - 选择"无"：删除现有 note-edge（onSelectClassId(undefined)）
//   - 选择 class：创建/更新 note-edge 的 target（onSelectClassId(classId)）
//   - 也支持画布拖拽连线（onConnect 创建 note-edge，表单自动更新）
// 无创建/删除按钮（通过节点库拖拽创建 + 选中删除）
//
// 双向同步逻辑（property-panel 负责，NoteEditor 只触发 onSelectClassId）：
// - 画布连线变化 → note-edge 更新 → NoteEditor 的 associatedClassId 自动更新（从 note-edge 推断）
// - 表单选择变化 → onSelectClassId → property-panel 创建/更新/删除 note-edge → 画布连线变化
```

### NamespaceEditor（namespace-editor.tsx，重构为节点编辑模式）

```typescript
export interface NamespaceEditorProps {
  readonly namespaceNode: MermaidNode;  // 选中 class-namespace 节点
  readonly containedClasses: readonly MermaidNode[];  // 从 parentId 嵌套推断的包含类（只读展示）
  readonly onUpdate: (data: Partial<MermaidNode['data']>) => void;  // 走 handleUpdateNode
}

export function NamespaceEditor(props: NamespaceEditorProps): JSX.Element;
// 编辑字段：
// - label（input，namespace 名称，编辑 data.label）
// - containedClasses（只读展示，从 parentId 嵌套推断）
//   - 有值：显示类名列表（chip 形式）
//   - 无值：显示提示 "拖拽 class 节点到 namespace 内以包含"
// 无创建/删除按钮（通过节点库拖拽创建 + 选中删除）
```

### 辅助函数（property-panel.tsx 新增）

```typescript
/** 从 note-edge 连线推断关联的 classId（NoteEditor 表单 select 当前值） */
function inferAssociatedClassId(
  noteNodeId: string,
  edges: readonly MermaidEdge[]
): string | undefined;

/** 从 nodes 过滤 class-box 节点构建 classOptions（NoteEditor 表单 select 选项） */
function buildClassOptions(
  nodes: readonly MermaidNode[]
): readonly { id: string; label: string }[];

/** 从 parentId 嵌套推断包含的类（NamespaceEditor 只读展示用） */
function inferContainedClasses(
  namespaceNodeId: string,
  nodes: readonly MermaidNode[]
): readonly MermaidNode[];

/** 用户在 NoteEditor 选择 classId 时，创建/更新/删除 note-edge（两者都支持的核心处理器） */
function handleSelectNoteClassId(
  noteNodeId: string,
  classId: string | undefined,
  edges: readonly MermaidEdge[],
  applyCanvasChange: (change: { edges: readonly MermaidEdge[] }) => void
): void;
// 实现逻辑：
// - 查找现有 note-edge（source===noteNodeId && type==='note-edge'）
// - classId === undefined：删除现有 note-edge（如有）
// - classId !== undefined && 现有 note-edge 存在：更新 note-edge.target = classId
// - classId !== undefined && 无现有 note-edge：创建新 note-edge { source: noteNodeId, target: classId, type: 'note-edge', data: { edgeStyle: 'dotted' } }
```

### property-panel classDiagram 分发逻辑（伪代码）

```typescript
// NodePropertyEditor classDiagram 分支
if (diagramType === 'classDiagram') {
  if (node.type === 'class-box') {
    return (
      <>
        <ClassEditor classNode={node} onUpdate={(data) => onUpdateNode(node.id, data)} />
        <MemberEditor
          members={node.data.members ?? []}
          onChange={(members) => onUpdateNode(node.id, { members })}
        />
      </>
    );
  }
  if (node.type === 'class-note') {
    const associatedClassId = inferAssociatedClassId(node.id, edges);
    const classOptions = buildClassOptions(nodes);
    return (
      <NoteEditor
        noteNode={node}
        associatedClassId={associatedClassId}
        classOptions={classOptions}
        onUpdate={(data) => onUpdateNode(node.id, data)}
        onSelectClassId={(classId) => handleSelectNoteClassId(node.id, classId, edges, applyCanvasChange)}
      />
    );
  }
  if (node.type === 'class-namespace') {
    const containedClasses = inferContainedClasses(node.id, nodes);
    return (
      <NamespaceEditor
        namespaceNode={node}
        containedClasses={containedClasses}
        onUpdate={(data) => onUpdateNode(node.id, data)}
      />
    );
  }
}

// EdgePropertyEditor classDiagram 分支
if (diagramType === 'classDiagram' && edge.type === 'class-relation') {
  return <RelationEditor relation={edge} onUpdate={(data) => onUpdateEdge(edge.id, data)} />;
}
```

## 用户交互设计

### 节点编辑交互

- **class-box 节点选中**：property-panel 显示 ClassEditor（label/stereotype/generics/annotations）+ MemberEditor（members[]，区分属性/方法两套表单）
  - 用户编辑 label → 实时更新节点 data.label
  - 用户选择 stereotype → 实时更新节点 data.stereotype（渲染层显示 «interface» 等）
  - 用户输入 generics → 实时更新节点 data.generics（渲染层显示 <T>）
  - 用户编辑 annotations → 实时更新节点 data.annotations
  - 用户添加属性/方法 → MemberEditor 工厂函数 createAttribute()/createMethod()
  - 用户编辑成员 visibility/name/type/parameters/returnType/isStatic/isAbstract → 实时更新节点 data.members[]

- **class-note 节点选中**：property-panel 显示 NoteEditor（label textarea + 关联 class select，两者都支持）
  - 用户编辑 label → 实时更新节点 data.label
  - 用户选择关联 class（select 下拉）→ property-panel 自动创建/更新/删除 note-edge（表单选择方式）
  - 用户拖拽 note 节点到 class 节点连线 → onConnect 创建 note-edge → NoteEditor 表单自动更新（画布连线方式）
  - 双向同步：画布连线变化 → 表单更新；表单选择变化 → 画布连线更新
  - 数据源统一为 note-edge 连线（单一数据源）

- **class-namespace 节点选中**：property-panel 显示 NamespaceEditor（label input + 包含类只读展示）
  - 用户编辑 label → 实时更新节点 data.label
  - 用户看到包含的类（只读，从 parentId 嵌套推断）
  - 用户想包含 class → 拖拽 class 节点到 namespace 内（设置 parentId）

### 边编辑交互

- **class-relation 边选中**：property-panel 显示 RelationEditor（双端字段）
  - 用户选择 relationType1 → 实时更新边 data.relationType1（渲染层 markerStart 变化）
  - 用户选择 relationType2 → 实时更新边 data.relationType2（渲染层 markerEnd 变化）
  - 用户编辑 cardinality1/cardinality2 → 实时更新边 data.cardinality1/cardinality2
  - 用户选择 lineType → 实时更新边 data.lineType（实线/虚线）
  - 用户编辑 relationLabel → 实时更新边 data.relationLabel

### 节点库交互（与模块4 L2-8 协同）

- 用户从节点库拖拽 class-box/note/namespace 模板到画布 → 创建对应类型节点
- 选中新建节点 → property-panel 自动显示对应专用编辑器

### 连线交互（与模块4 L2-7 协同）

- 用户从 class 节点 Handle 拖拽到另一 class 节点 → onConnect 创建 class-relation 边（默认 relationType1/relationType2='none'）
- 选中新建边 → property-panel 自动显示 RelationEditor（用户可编辑双端关系类型）
- 用户从 note 节点拖拽到 class 节点 → onConnect 创建 note-edge（虚线连接）
- 用户拖拽 class 节点到 namespace 节点内 → 自动设置 parentId（namespace 嵌套）

## 数据流转设计

### 编辑数据流（用户编辑 → 代码更新）

```
1. 用户选中节点/边
   ↓ PropertyPanel 接收 selectedNode/selectedEdge + nodes/edges（用于辅助推断）
2. property-panel 按 diagramType + node.type/edge.type 分发
   ↓ 5 个专用编辑器渲染表单（NoteEditor/NamespaceEditor 调用辅助函数推断只读信息）
3. 用户编辑表单
   ↓ 专用编辑器触发 onUpdateNode/onUpdateEdge
   │ MemberEditor 特殊：onChange(members) → property-panel 包装为 onUpdateNode(nodeId, { members })
4. property-panel 透传到 handleUpdateNode/handleUpdateEdge
   ↓ graph-canvas.tsx:818-833 map nodes/edges
5. applyCanvasChange({ nodes: newNodes, edges: newEdges })
   ↓ 触发 recompute（如需重新布局）
6. serialize → Converter.serializeBlock 反向产出 Block
   ↓ class Block: 从 node.data.members[] 产出 member 代码
   ↓ relation Block: 从 edge.data.relationType1/relationType2/cardinality1/cardinality2/lineType/relationLabel 产出关系代码
   ↓ note Block: 从 note 节点 data.label + note-edge 推断 classId 产出 `note for ClassName "text"` 代码
   ↓ namespace Block: 从 namespace 节点 data.label + parentId 嵌套推断包含类产出 `namespace Name { class1; class2; }` 代码
7. assemble → Assembler 栈式拼装代码（管理 namespace 嵌套缩进）
8. 更新代码编辑器
   ↓ 用户视觉感知
```

### 关键不变量

1. **property-panel classDiagram 节点按 node.type 三分发**：class-box → ClassEditor+MemberEditor，class-note → NoteEditor，class-namespace → NamespaceEditor
2. **property-panel classDiagram 边按 edge.type 分发**：class-relation → RelationEditor
3. **5 个专用编辑器统一走 onUpdateNode/onUpdateEdge**：回调一致，无 metadata 处理器
4. **单一数据源**：note/namespace 数据全部在画布节点上（data.label），关联通过 note-edge 连线 + parentId 嵌套表达
5. **NoteEditor 节点编辑模式 + 两者都支持关联表达**：编辑 data.label，关联 class 通过 select 表单选择（onSelectClassId → handleSelectNoteClassId 创建/更新/删除 note-edge）+ 画布拖拽连线（onConnect 创建 note-edge）双向同步；数据源统一为 note-edge 连线（单一数据源）；inferAssociatedClassId 从 note-edge 推断当前关联用于表单回显
6. **NamespaceEditor 节点编辑模式**：编辑 data.label，包含类从 parentId 嵌套推断（只读，inferContainedClasses 辅助）
7. **RelationEditor 双端字段**：relationType1（markerStart）+ relationType2（markerEnd）+ cardinality1/cardinality2 + lineType + relationLabel，对齐模块2 MermaidEdgeData
8. **MemberEditor 专用版替换本地次品**：区分属性/方法两套表单，独立 parameters/returnType 字段，添加属性+添加方法两个按钮
9. **MemberEditor 包装**：onChange(members) → onUpdateNode(nodeId, { members })
10. **无创建/删除按钮**：note/namespace 通过节点库拖拽创建 + 选中删除

## L2 子功能划分

| L2 子功能 | 职责 | 文件 | 优先级 |
|----------|------|------|--------|
| L2-1 | property-panel classDiagram 节点分支重构（按 node.type 三分发到 ClassEditor+MemberEditor/NoteEditor/NamespaceEditor） | components/property-panel.tsx（修改） | P0 |
| L2-2 | property-panel classDiagram 边分支重构（按 edge.type 分发到 RelationEditor） | components/property-panel.tsx（修改） | P0 |
| L2-3 | 删除本地次品 MemberEditor（property-panel.tsx:521-624），import 复用专用 member-editor.tsx | components/property-panel.tsx（修改） | P0 |
| L2-4 | ClassEditor 接入（微调 props 对齐模块4 ClassBoxFlowNode.data 字段） | components/class/class-editor.tsx（修改） | P0 |
| L2-5 | MemberEditor 接入（直接复用专用版，property-panel 包装 onChange → onUpdate） | components/class/member-editor.tsx（修改） | P0 |
| L2-6 | RelationEditor 重构（双端字段 relationType1/relationType2/cardinality1/cardinality2/lineType/relationLabel + RELATION_TYPE_OPTIONS/LINE_TYPE_OPTIONS 常量） | components/class/relation-editor.tsx（修改） | P0 |
| L2-7 | NoteEditor 重构（节点编辑模式：编辑 data.label + 只读展示 associatedClassLabel + 无创建/删除按钮） | components/class/note-editor.tsx（修改） | P0 |
| L2-8 | NamespaceEditor 重构（节点编辑模式：编辑 data.label + 只读展示 containedClasses + 无创建/删除按钮） | components/class/namespace-editor.tsx（修改） | P0 |
| L2-9 | 辅助函数实现（inferAssociatedClassId 从 note-edge 推断 + buildClassOptions 构建 class 选项 + inferContainedClasses 从 parentId 推断 + handleSelectNoteClassId 创建/更新/删除 note-edge） | components/property-panel.tsx（修改） | P0 |
| L2-10 | components/class/index.ts 导出 5 个专用编辑器 | components/class/index.ts（修改） | P0 |
| L2-11 | 双端代码同步（property-panel classDiagram 分支变更同步到 web-editor/vscode-extension） | web-editor/src/ + vscode-extension/webview/src/（修改） | P1（与模块2 L2-11、模块4 L2-9 协同） |

## 验证清单

实现完成后需验证：
- [ ] `pnpm --filter @mermaid2aichat/editor typecheck` 通过
- [ ] `pnpm --filter @mermaid2aichat/editor build` 通过
- [ ] property-panel classDiagram 节点按 node.type 三分发（class-box/class-note/class-namespace）
- [ ] property-panel classDiagram 边按 edge.type 分发到 RelationEditor
- [ ] ClassEditor 接入（label/stereotype/generics/annotations 编辑）
- [ ] MemberEditor 接入专用版（区分属性/方法两套表单，parameters/returnType 独立字段，添加属性+添加方法两个按钮）
- [ ] 本地次品 MemberEditor 删除（property-panel.tsx:521-624 不再存在）
- [ ] RelationEditor 双端字段（relationType1/relationType2/cardinality1/cardinality2/lineType/relationLabel）
- [ ] RelationEditor RELATION_TYPE_OPTIONS（6 选项：none/AGGREGATION/EXTENSION/COMPOSITION/DEPENDENCY/LOLLIPOP）
- [ ] RelationEditor LINE_TYPE_OPTIONS（2 选项：line/dotted）
- [ ] NoteEditor 节点编辑模式（编辑 data.label + 关联 class select，两者都支持）
- [ ] NoteEditor 关联 class 双向同步（表单选择 → handleSelectNoteClassId 创建/更新/删除 note-edge + 画布连线 → inferAssociatedClassId 表单回显）
- [ ] NoteEditor classOptions 从 nodes 过滤 type==='class-box' 构建（buildClassOptions）
- [ ] NamespaceEditor 节点编辑模式（编辑 data.label，无创建/删除按钮）
- [ ] NamespaceEditor 只读展示包含类（从 parentId 嵌套推断，inferContainedClasses）
- [ ] 无 metadata 处理器（5 个专用编辑器全部走 onUpdateNode/onUpdateEdge）
- [ ] 辅助函数实现（inferAssociatedClassId/buildClassOptions/inferContainedClasses/handleSelectNoteClassId）
- [ ] components/class/index.ts 导出 5 个专用编辑器
- [ ] 双端代码同步（按 client-sync-standards.md 强制同步检查清单执行）
- [ ] pnpm --filter @mermaid2aichat/web-editor typecheck 通过
- [ ] pnpm --filter @mermaid2aichat/vscode-extension typecheck 通过
- [ ] pnpm --filter @mermaid2aichat/vscode-extension build 通过

## 评审记录

- **评审时间**: 2026-07-03 08:35（初版）+ 09:10（验证后修订）
- **评审结论**:
  - 初版：用户选择方案B（全部接入+节点编辑模式），note 关联表达用户未明确回答，按推荐选项（画布连线表达）推进
  - 验证后修订：验证子 Agent 发现模块4/5 用户决策点未实际询问（P2 流程违规），补充 AskUserQuestion 后用户确认 marker 策略=扩展为 10 个 marker、note 关联表达=两者都支持
  - note 关联表达修订为"两者都支持"：画布连线和表单选择双向同步，数据源统一为 note-edge 连线，NoteEditor 新增 associatedClassId/classOptions/onSelectClassId 接口，property-panel 新增 handleSelectNoteClassId 处理器
- **推荐方案**: 方案B（全部接入 + 节点编辑模式 + 两者都支持 note 关联表达）
- **修订历史**:
  - 2026-07-03 08:35：初版（方案B + 画布连线表达 note 关联）
  - 2026-07-03 09:10：验证后修订（note 关联表达改为两者都支持 + 新增 handleSelectNoteClassId 处理器 + onConnect note-edge 分支）

## 与其他模块的协同

| 协同模块 | 协同点 | 说明 |
|---------|--------|------|
| 模块2（转换器） | MermaidEdgeData 双端字段 | RelationEditor 重构依赖模块2 的 relationType1/relationType2/cardinality1/cardinality2 字段定义 |
| 模块4（渲染器） | 节点/边组件类型 | property-panel 分发依赖模块4 的 ClassBoxFlowNode/NoteFlowNode/NamespaceFlowNode/ClassRelationEdge 类型 |
| 模块4（渲染器） | onConnect classDiagram 分支 | 模块4 L2-7 已覆盖 onConnect 修复，模块5 不重复 |
| 模块4（渲染器） | 节点库 note/namespace 模板 | 模块4 L2-8 已覆盖节点库补全，模块5 不重复 |
| 模块2+4 | 双端代码同步 | 模块5 L2-11 与模块2 L2-11、模块4 L2-9 协同，统一同步到 web-editor/vscode-extension |
