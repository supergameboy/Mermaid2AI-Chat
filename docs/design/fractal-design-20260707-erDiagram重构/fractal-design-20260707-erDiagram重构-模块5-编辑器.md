# erDiagram 重构 — 模块5 编辑器 设计文档

## 状态
[已执行] — L1 决策方案C（完整样式系统 + 可视化 classDef）已实现并验证（typecheck + 测试通过）

## 实现验证记录（2026-07-07）
- ✅ editor 包 typecheck 通过
- ✅ editor 包测试 443/443 通过
- ✅ web-editor typecheck 通过
- ✅ vscode-extension typecheck 通过
- ✅ serializer 包测试 1036/1036 通过

## 设计偏差与修订
1. **parseStylesToNodeStyle 导出**（已修复）：设计文档假设可从 serializer import，实际未导出。用户确认方案A（从 serializer 包导出），已修改 browser.ts + 修订本设计文档
2. **MermaidShapeType 缺少 'er-subgraph'**（已修复）：模块4 ErSubgraphComponent 使用 'er-subgraph' 类型，但 MermaidShapeType 未包含。已修改 types.ts 新增
3. **metadata 透传链路断裂**（已修复，子 Agent 审查发现 P0）：双端 App.tsx（web-editor + vscode-extension）均未传 `syncMetadata` 给 `<Canvas>`，导致 GraphCanvas metadata state 始终 undefined，ClassDefEditor 在初始加载时永不渲染（property-panel.tsx L123 条件 `metadata && onUpdateMetadata` 失败）。这是 pre-existing 缺陷（architecture groups/layoutHints 同样受影响），但模块5 ClassDefEditor 强依赖 metadata 放大了影响。修复：扩展 deriveGraphFields 返回 metadata + store/App.tsx 新增 metadata 派生字段 + 双端 App.tsx 传 syncMetadata。涉及文件：
   - `packages/web-editor/src/store.ts`（deriveGraphFields + state + 初始值）
   - `packages/web-editor/src/App.tsx`（Canvas 调用传 syncMetadata）
   - `packages/vscode-extension/webview/src/App.tsx`（deriveGraphFields + metadata state + updateActiveCanvas + Canvas 调用传 syncMetadata）
4. **handleCodeChange 不传 metadata 给 applyCanvasChange**（已修复，子 Agent 审查发现 P1）：graph-canvas.tsx L961 `applyCanvasChange({ nodes, edges, recalculate: { layout: true } })` 未传 `metadata: newMetadata`。虽然原代码 L956-L957 调用 `setMetadata(newMetadata)`，但 setMetadata 异步，applyCanvasChange 同步执行时 `metadataRef.current` 仍是旧值（applyCanvasChange L355 `effectiveMetadata = newMetadata ?? metadataRef.current`）。导致代码编辑后 emitCanvasChange 发送的 canvas 携带旧 metadata。修复：直接传 `metadata: newMetadata` 给 applyCanvasChange，移除冗余的 setMetadata 调用（applyCanvasChange 内部已同步 setMetadata）。涉及文件：`packages/editor/src/graph-canvas.tsx`

---

## 背景

### 模块定位
模块5（编辑器）是 erDiagram 重构的交互层，承接模块4（渲染器）的视觉呈现，提供画布编辑能力：
- **property-panel 集成**：选中节点/边时编辑属性
- **节点库**：从节点库添加新节点到画布
- **onConnect**：连接两个节点时创建关系边

### 设计目标（来自 L0 总规划决策4）
- **画布编辑参考已完成的图（classDiagram/sequence）**——不出现操作缺失、断裂或逻辑不一致
- **复用项目已有设施**——property-panel.tsx 三分发模式、node-templates.ts 模板注册表、onConnect diagramType 分支
- **字段对齐模块2 重构**——消费 erCardA/erCardB/erRoleA/erIdentification 新字段

### 当前 ER 编辑设施现状（调研结论）

| 设施 | 当前实现 | 缺陷（与 class 重构对比） |
|------|---------|--------------------------|
| **property-panel.tsx** | 三分发：ER 节点 → EntityEditor + AttributeEditor + NodeStyleEditor；ER 边 → RelationshipEditor | ⚠️ 结构基本正确<br>❌ 缺少 er-subgraph 分支（选中 er-subgraph 节点时无专用编辑器）<br>❌ RelationshipEditor 用旧字段 `cardinality.from/to` + `erRole`（模块2 重构为 `erCardA/erCardB/erRoleA`）<br>❌ 无 classDef 编辑（官方 erDiagram 支持 classDef 全局样式指令） |
| **node-templates.ts** | ER 只有 1 个模板：`{ type: 'er-box', label: '实体' }` | ❌ 缺少 er-subgraph 模板（用户无法从节点库添加 er-subgraph） |
| **onConnect** | ER 走默认分支：创建 `edge_${Date.now()}` + type='floating'/'smoothstep' + data={edgeStyle:'arrow'} | ❌ 未创建 `er-relation` 类型边<br>❌ 未初始化 erCardA/erCardB/erRoleA/erIdentification 字段<br>❌ 与 classDiagram 分支模式不一致（class 有专用 class-relation 分支） |
| **EntityEditor** | 编辑实体名 + 别名 | ✅ 结构正确，无需改动 |
| **AttributeEditor** | 添加/编辑/删除属性（type/name/keys/comment） | ✅ 结构正确，无需改动 |

### class 重构参考样板（已调研）

**property-panel.tsx classDiagram 分支**（property-panel.tsx L237-L279）：
- 按 node.type 三分发：class-box → ClassEditor + MemberEditor / class-note → NoteEditor / class-namespace → NamespaceEditor
- 每个编辑器有专用组件，完整替代通用编辑

**onConnect classDiagram 分支**（graph-canvas.tsx L603-L645）：
- note-edge 子分支：source/target 是 note 节点时，规范化方向（class=source/note=target）
- class-relation 子分支：默认 relationType1/relationType2='none'，用户可在 property-panel 编辑

**node-templates.ts classDiagram 模板**（node-templates.ts L90-L92）：
- 3 个模板：class-box / class-note / class-namespace

---

## L1 设计分析

### 核心设计问题

1. **RelationshipEditor 字段迁移**：如何从旧字段（cardinality.from/to + erRole）迁移到新字段（erCardA/erCardB/erRoleA）？
2. **er-subgraph 编辑器**：如何新增 ErSubgraphEditor（编辑 label/dir）？
3. **onConnect erDiagram 分支**：如何创建 er-relation 类型边并初始化默认值？
4. **classDef 编辑**：是否在模块5 实现 classDef 全局样式指令编辑？
5. **节点库 er-subgraph 模板**：如何新增 er-subgraph 模板？

### 设计约束

- **模块边界**（code-standards.md §7）：`packages/editor` 禁止引用 MCP/WebSocket 服务端
- **单一职责**：每个编辑器只做一件事
- **严格 TypeScript**：禁止 `any`，禁止 `!` 非空断言
- **字段对齐模块2**：必须消费 erCardA/erCardB/erRoleA/erIdentification 新字段
- **操作完整性**：节点库 / property-panel / onConnect 三处必须全覆盖，无断裂

---

## 三套设计方案

### 方案A：保守稳健型 — 最小改动补全操作

- **设计理念**：在当前 ER 编辑设施基础上做最小改动，仅补全操作缺失，不引入 classDef 编辑
- **用户体验**：操作完整，但无 classDef 高级样式编辑
- **优势**：
  - 改动量最小，风险最低
  - 复用现有 EntityEditor / AttributeEditor / RelationshipEditor 结构
  - 不引入 classDef 编辑的复杂度
- **劣势**：
  - classDef 全局样式指令无法在画布编辑（用户需手写代码）
  - class-apply / style 指令同样无法编辑
  - 与 class 重构的完整性有差距（class 支持 classDef 编辑）
- **适用场景**：快速补全操作，接受 classDef 缺失
- **技术建议**：
  - RelationshipEditor：替换字段消费（cardinality.from/to → erCardA/erCardB，erRole → erRoleA）
  - ErSubgraphEditor：新增，编辑 label/dir
  - property-panel.tsx：新增 er-subgraph 分支
  - node-templates.ts：新增 er-subgraph 模板
  - onConnect：新增 erDiagram 分支，创建 er-relation 边，默认 erCardA/erCardB='only-one' / erIdentification='identifying'
  - 不实现 classDef 编辑

### 方案B：平衡优化型 — 套用 class 模式 + classDef 编辑（推荐）

- **设计理念**：全面对齐 class 重构的编辑设施完整性，补全 er-subgraph 编辑 + classDef 全局样式编辑
- **用户体验**：操作完整，支持 classDef/style 全局样式指令编辑
- **优势**：
  - 操作完整性对齐 class 重构（无断裂）
  - classDef 编辑支持官方 erDiagram 全部指令
  - 字段消费对齐模块2 重构
  - 复用 property-panel.tsx 三分发模式
- **劣势**：
  - 改动量较大（新增 ErSubgraphEditor + ClassDefEditor + onConnect 分支）
  - classDef 编辑需设计全局样式指令的 UI（非节点级）
- **适用场景**：追求操作完整性对齐 class 重构
- **技术建议**：
  - **RelationshipEditor 重写**：消费新字段 erCardA/erCardB/erRoleA
    - erCardA → source 端基数 select（5 种，含 md-parent）
    - erCardB → target 端基数 select（4 种，排除 md-parent）
    - erRoleA → 角色标签 input
    - erIdentification → 关系类型 select（identifying/non-identifying）
  - **ErSubgraphEditor 新增**：编辑 er-subgraph 节点的 label/dir
    - label → 子图名称 input
    - dir → 方向 select（LR/RL/TB/BT，可选）
  - **property-panel.tsx 修改**：新增 er-subgraph 分支（在 erDiagram 分支内按 node.type 二分发）
  - **node-templates.ts 修改**：新增 er-subgraph 模板（label='子图'，order=20）
  - **onConnect 修改**：新增 erDiagram 分支
    - 创建 er-relation 类型边
    - 默认 erCardA='only-one' / erCardB='only-one' / erIdentification='identifying' / erRoleA=undefined
  - **ClassDefEditor 新增**（可选，全局样式指令编辑）
    - 编辑 canvas.metadata.erClasses（classDef 指令，ErClassInfo[]）
    - 编辑 canvas.metadata.erClassApplyClasses（class-apply 指令，ErClassApplyInfo[]）
    - 编辑 node.data.styles（style 指令，按节点 ID 索引）
    - 挂载到 property-panel 的"未选中"状态（全局样式编辑入口）

### 方案C：前沿创新型 — 完整样式系统 + 可视化 classDef

- **设计理念**：在方案B 基础上，实现完整的 classDef 可视化样式系统，支持 CSS 预览和实时应用
- **用户体验**：可视化 classDef 编辑，实时预览样式效果
- **优势**：
  - classDef 编辑体验最佳（可视化预览）
  - 支持样式继承和级联
  - 与官方 erRenderer 的 cssCompiledStyles 完全对齐
- **劣势**：
  - 改动量最大（需设计完整的样式系统）
  - classDef 可视化编辑器复杂度高（CSS 解析 + 预览渲染）
  - 与项目其他图表的样式编辑模式不一致（其他图表无可视化 classDef）
  - 模块5 范围膨胀，偏离"编辑器"职责
- **适用场景**：追求 classDef 可视化编辑体验
- **技术建议**：
  - 在方案B 基础上，新增 ClassDefPreview 组件（实时预览 classDef 样式效果）
  - 新增 StyleInheritanceGraph 组件（可视化样式继承关系）
  - 集成 cssCompiledStyles 到渲染层（模块4 已设计 cssCompiledStyles 字段）

---

## 用户交互设计

### 节点编辑交互（property-panel）
- **选中 er-box**：显示 EntityEditor + AttributeEditor + NodeStyleEditor
- **选中 er-subgraph**（方案B/C）：显示 ErSubgraphEditor（label + dir）
- **选中 er-relation 边**：显示 RelationshipEditor（erCardA/erCardB/erRoleA/erIdentification）

### 节点库交互
- **er-box 模板**：点击/拖拽添加实体节点
- **er-subgraph 模板**（方案B/C）：点击/拖拽添加子图节点

### 连接交互（onConnect）
- **er-box → er-box**：创建 er-relation 边，默认 erCardA/erCardB='only-one' / erIdentification='identifying'
- **er-box → er-subgraph**：不允许（subgraph 不可连接）
- **er-subgraph → er-box**：不允许（subgraph 不可连接）

### 全局样式编辑（方案B/C）
- **未选中状态**：property-panel 显示 ClassDefEditor（全局样式指令编辑入口）
- **classDef 指令**：添加/编辑/删除 classDef（className + style）
- **class-apply 指令**：将 classDef 应用到指定节点
- **style 指令**：直接为节点应用样式

---

## 数据流转设计

### property-panel 数据流
```
GraphCanvasState
  → graph-canvas.tsx selectedNode/selectedEdge
  → PropertyPanel(diagramType='erDiagram', selectedNode, selectedEdge, onUpdateNode, onUpdateEdge)
  → 按 node.type 分发:
    - 'er-box' → EntityEditor + AttributeEditor + NodeStyleEditor
    - 'er-subgraph' → ErSubgraphEditor (方案B/C)
  → 按 edge.type 分发:
    - 'er-relation' → RelationshipEditor
  → onUpdate(id, data) → applyCanvasChange → 更新 CanvasState
```

### onConnect 数据流
```
用户拖拽连接 er-box A → er-box B
  → graph-canvas.tsx onConnect(connection)
  → diagramType === 'erDiagram' 分支
  → 创建 MermaidEdge:
    {
      id: `er-relation-${Date.now()}`,
      source: connection.source,
      target: connection.target,
      type: 'er-relation',
      data: {
        erCardA: 'only-one',
        erCardB: 'only-one',
        erIdentification: 'identifying',
        erRoleA: undefined,
      },
    }
  → addEdge(newEdge, edges)
  → applyCanvasChange → 更新 CanvasState
```

### 节点库数据流
```
用户点击/拖拽 er-subgraph 模板
  → NodeLibrary onAddNode('er-subgraph') / onDrop
  → graph-canvas.tsx addNodeFromLibrary('er-subgraph')
  → 创建 MermaidNode:
    {
      id: `er-subgraph-${Date.now()}`,
      type: 'er-subgraph',
      position: { x, y },
      data: { label: '新子图', dir: undefined },
    }
  → applyCanvasChange → 更新 CanvasState
```

---

## 推荐 L2 子功能划分（基于方案C，已确认）

基于方案C（已确认），模块5 可划分为以下 L2 子功能：

| L2 子功能 | 职责 | 文件 |
|----------|------|------|
| L2-1 RelationshipEditor 重写 | 消费新字段 erCardA/erCardB/erRoleA/erIdentification | relationship-editor.tsx |
| L2-2 ErSubgraphEditor 新增 | 编辑 er-subgraph 节点的 label/dir | er-subgraph-editor.tsx |
| L2-3 property-panel.tsx 接入 | 新增 er-subgraph 分支 + classDef 编辑入口 | property-panel.tsx |
| L2-4 node-templates.ts 接入 | 新增 er-subgraph 模板 | node-templates.ts |
| L2-5 onConnect erDiagram 分支 | 创建 er-relation 边 + 初始化默认值 | graph-canvas.tsx |
| L2-6 ClassDefEditor 新增 | 全局样式指令编辑（classDef/class-apply/内联 style） | class-def-editor.tsx |
| L2-7 ClassDefPreview 新增 | 实时预览 classDef 样式效果（复用 ErBoxComponent） | class-def-preview.tsx |
| L2-8 StyleInheritanceGraph 新增 | 可视化样式继承关系（树形结构） | style-inheritance-graph.tsx |

---

## 文件清单（基于方案C，已确认）

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/editor/src/components/er/relationship-editor.tsx` | 修改 | RelationshipEditor 重写：消费新字段 erCardA/erCardB/erRoleA/erIdentification | packages/editor |
| `packages/editor/src/components/er/er-subgraph-editor.tsx` | 新增 | ErSubgraphEditor：编辑 er-subgraph 节点的 label/dir | packages/editor |
| `packages/editor/src/components/er/class-def-editor.tsx` | 新增 | ClassDefEditor：全局样式指令编辑（classDef/class-apply/内联 style），消费 metadata.erClasses + metadata.erClassApplyClasses + node.data.styles | packages/editor |
| `packages/editor/src/components/er/class-def-preview.tsx` | 新增 | ClassDefPreview：复用 ErBoxComponent 渲染 mini 预览（L2 决策2 方案A） | packages/editor |
| `packages/editor/src/components/er/style-inheritance-graph.tsx` | 新增 | StyleInheritanceGraph：树形结构可视化 classDef → class-apply → 节点 继承关系（L2 决策3 方案A） | packages/editor |
| `packages/editor/src/components/er/index.ts` | 修改 | 导出 ErSubgraphEditor + ClassDefEditor + ClassDefPreview + StyleInheritanceGraph | packages/editor |
| `packages/editor/src/components/property-panel.tsx` | 修改 | 新增 er-subgraph 分支（erDiagram 内按 node.type 二分发）+ 未选中状态挂载 ClassDefEditor（L2 决策1 方案A） | packages/editor |
| `packages/editor/src/components/node-templates.ts` | 修改 | 新增 er-subgraph 模板 | packages/editor |
| `packages/editor/src/graph-canvas.tsx` | 修改 | onConnect 新增 erDiagram 分支（创建 er-relation 边） | packages/editor |
| `packages/serializer/src/browser.ts` | 修改 | 导出 parseStylesToNodeStyle（供模块5 ClassDefPreview import 复用，单一数据源，设计偏差修复） | packages/serializer |

---

## 调用路径

### property-panel 调用路径
```
GraphCanvasState
  → graph-canvas.tsx selectedNode/selectedEdge
  → PropertyPanel
  → diagramType === 'erDiagram' 分支
  → selectedNode.type === 'er-box' → EntityEditor + AttributeEditor + NodeStyleEditor
  → selectedNode.type === 'er-subgraph' → ErSubgraphEditor
  → selectedEdge.type === 'er-relation' → RelationshipEditor
  → onUpdate(id, data) → applyCanvasChange → CanvasState
```

### onConnect 调用路径
```
用户拖拽连接
  → graph-canvas.tsx onConnect(connection)
  → diagramType === 'erDiagram' 分支
  → 创建 er-relation 边（默认 erCardA/erCardB='only-one' / erIdentification='identifying'）
  → addEdge + applyCanvasChange → CanvasState
```

### 节点库调用路径
```
用户点击/拖拽节点模板
  → NodeLibrary onAddNode('er-box' | 'er-subgraph')
  → graph-canvas.tsx addNodeFromLibrary
  → 创建 MermaidNode（type='er-box' | 'er-subgraph'）
  → applyCanvasChange → CanvasState
```

---

## 接口签名（基于方案C，已确认）

### RelationshipEditor（重写）

```typescript
/** RelationshipEditor — erDiagram 关系属性编辑面板（消费模块2 新字段） */
export const RelationshipEditor: React.NamedExoticComponent<RelationshipEditorProps>;

export interface RelationshipEditorProps {
  relationshipEdge: MermaidEdge;
  onUpdate: (data: Partial<MermaidEdge['data']>) => void;
}

// 消费字段（MermaidEdgeData，模块2 重构后）:
//   data.erCardA?: ERCardinality          — A 端基数（source 端，5 种含 md-parent）
//   data.erCardB?: ERCardinality          — B 端基数（target 端，4 种排除 md-parent）
//   data.erRoleA?: string                 — A 端角色标签
//   data.erIdentification?: ERIdentification — 关系类型（identifying/non-identifying）
```

### ErSubgraphEditor（新增）

```typescript
/** ErSubgraphEditor — erDiagram 子图属性编辑面板 */
export const ErSubgraphEditor: React.NamedExoticComponent<ErSubgraphEditorProps>;

export interface ErSubgraphEditorProps {
  subgraphNode: MermaidNode;
  onUpdate: (data: Partial<MermaidNode['data']>) => void;
}

// 消费字段:
//   data.label: string                    — 子图名称
//   data.dir?: FlowchartDirection         — 子图方向（LR/RL/TB/BT，可选，复用项目已有的 FlowchartDirection 类型）
```

### ClassDefEditor（新增，方案C 核心）

```typescript
/** ClassDefEditor — erDiagram 全局样式指令编辑面板（消费模块2 字段） */
export const ClassDefEditor: React.NamedExoticComponent<ClassDefEditorProps>;

export interface ClassDefEditorProps {
  /** classDef 指令列表（来自 canvas.metadata.erClasses，类型为 ErClassInfo[]） */
  classDefs: ErClassInfo[];
  /** class-apply 指令列表（来自 canvas.metadata.erClassApplyClasses，类型为 ErClassApplyInfo[]） */
  classApplies: ErClassApplyInfo[];
  /** 全部节点列表（用于 StyleInheritanceGraph 展示节点继承关系，以及读取各节点的 data.styles 编辑内联 style 指令） */
  nodes: MermaidNode[];
  /** 更新 classDef 指令（写入 canvas.metadata.erClasses） */
  onUpdateClassDefs: (classDefs: ErClassInfo[]) => void;
  /** 更新 class-apply 指令（写入 canvas.metadata.erClassApplyClasses） */
  onUpdateClassApplies: (classApplies: ErClassApplyInfo[]) => void;
  /** 更新节点内联样式（写入 node.data.styles，按节点 ID 索引） */
  onUpdateNodeStyles: (nodeId: string, styles: string[]) => void;
}
```

**字段对齐说明**（对齐模块2 设计点5）：
- `classDefs` → `canvas.metadata.erClasses`（ErClassInfo[]，classDef 指令累积）
- `classApplies` → `canvas.metadata.erClassApplyClasses`（ErClassApplyInfo[]，class-apply 指令累积）
- `nodes` → `canvas.nodes`（MermaidNode[]，读取各节点 `node.data.styles` 编辑内联 style 指令）
- **不使用** `canvas.metadata.classDefs` / `canvas.metadata.classApplies` / `canvas.metadata.styles`（这些字段名与模块2 不一致，模块2 统一为 `erClasses` / `erClassApplyClasses` / `node.data.styles`）
- **不使用** `ErApplyInfo` / `ErStyleInfo` 类型名（与模块2 不一致，模块2 统一为 `ErClassApplyInfo`；内联 style 直接用 `string[]` 存储在 `node.data.styles`，无独立类型）

### onConnect erDiagram 分支

```typescript
// graph-canvas.tsx onConnect 内新增 erDiagram 分支
if (diagramType === 'erDiagram') {
  const newEdge: MermaidEdge = {
    id: `er-relation-${Date.now()}`,
    source: connection.source,
    target: connection.target,
    sourceHandle: connection.sourceHandle ?? null,
    targetHandle: connection.targetHandle ?? null,
    type: 'er-relation',
    data: {
      erCardA: 'only-one',
      erCardB: 'only-one',
      erIdentification: 'identifying',
      // erRoleA 默认 undefined（用户可在 property-panel 编辑）
    },
  };
  const newEdges = addEdge(newEdge, edgesRef.current);
  applyCanvasChange({ nodes: nodesRef.current, edges: newEdges });
  return;
}
```

### ClassDefPreview（新增，方案C 可视化预览）

```typescript
/** ClassDefPreview — 实时预览 classDef 样式效果（复用 ErBoxComponent 渲染） */
export const ClassDefPreview: React.NamedExoticComponent<ClassDefPreviewProps>;

export interface ClassDefPreviewProps {
  /** 待预览的 classDef 信息（ErClassInfo，来自 canvas.metadata.erClasses） */
  classDef: ErClassInfo;
}

// 实现策略（L2 决策2 方案A：mini ErBoxComponent）：
//   - 复用模块4 ErBoxComponent 渲染组件，通过 CSS transform: scale(0.5) 缩小尺寸
//   - 构造 mock 节点数据（label='PreviewEntity' + 示例 attributes）
//   - 将 classDef.styles 转换为 NodeStyle 传入 ErBoxComponent.data.style
//   - 预览效果与实际画布渲染 100% 一致
```

### StyleInheritanceGraph（新增，方案C 样式继承可视化）

```typescript
/** StyleInheritanceGraph — 可视化 classDef → class-apply → 节点 的样式继承关系（树形结构） */
export const StyleInheritanceGraph: React.NamedExoticComponent<StyleInheritanceGraphProps>;

export interface StyleInheritanceGraphProps {
  /** classDef 指令列表（来自 canvas.metadata.erClasses） */
  classDefs: ErClassInfo[];
  /** class-apply 指令列表（来自 canvas.metadata.erClassApplyClasses） */
  classApplies: ErClassApplyInfo[];
  /** 全部节点列表（用于展示叶子节点 + 读取各节点的 data.styles 内联样式） */
  nodes: MermaidNode[];
  /** 选中节点回调（点击树叶子节点时选中画布对应节点） */
  onSelectNode?: (nodeId: string) => void;
}

// 实现策略（L2 决策3 方案A：树形结构）：
//   - 树根：classDef（ErClassInfo.id）
//   - 树枝：class-apply（ErClassApplyInfo，按 className 匹配 classDef）
//   - 树叶：node（MermaidNode，按 apply.ids 匹配）
//   - 递归渲染树节点，支持折叠/展开
//   - 叶子节点点击触发 onSelectNode 回调
```

### node-templates 新增

```typescript
// node-templates.ts NODE_TEMPLATES 数组新增
{ type: 'er-subgraph', label: '子图', order: 20, diagramTypes: ['erDiagram'], iconMode: 'shape-preview' },
```

---

## L1 决策记录

| 序号 | 时间戳 | 决策点 | 方案A | 方案B | 方案C | 用户选择 | 选择理由 |
|------|--------|--------|-------|-------|-------|----------|----------|
| 1 | 01:55 | 模块5 整体编辑器方案 | 保守稳健型最小改动 | 套用 class 模式+classDef 编辑 | 完整样式系统+可视化 classDef | 方案C | 追求 classDef 可视化编辑体验最佳；支持 CSS 预览和实时应用；与官方 erRenderer 的 cssCompiledStyles 完全对齐；样式继承可视化提升用户理解 |

---

## 评审记录

- **评审时间**：2026-07-07 01:50
- **评审结论**：用户确认方案C（完整样式系统 + 可视化 classDef）
- **修订历史**：
  - 2026-07-07 01:50 — 创建文档，提供三套方案供用户选择
  - 2026-07-07 01:55 — 用户确认方案C，L1 决策已记录

---

## 备注

- L1 决策已确认：方案C（完整样式系统 + 可视化 classDef），详见 [模块5 L2 细化文档](./fractal-design-20260707-erDiagram重构-模块5-L2细化.md)
- L2 关键决策已确认：决策1方案A（property-panel 未选中状态挂载）+ 决策2方案A（mini ErBoxComponent 预览）+ 决策3方案A（树形结构）
- 下一步：进入实现阶段（按 L2 子功能划分表逐个实现），或进入 L3 组件级细化（接口签名 + 实现细节）
