# PropertyPanel 组件职责过重问题重构方案

> **文档类型**：重构方案
> **目标文件**：`packages/editor/src/components/property-panel.tsx`
> **调用方**：`packages/editor/src/graph-canvas.tsx#L1948`
> **导出入口**：`packages/editor/src/index.ts#L20`
> **创建日期**：2026-07-09

---

## 目录

1. [问题分析](#1-问题分析)
2. [收益分析](#2-收益分析)
3. [重构方案](#3-重构方案)
4. [代码示例](#4-代码示例)
5. [实施步骤](#5-实施步骤)
6. [回归测试范围](#6-回归测试范围)
7. [风险与对策](#7-风险与对策)

---

## 1. 问题分析

### 1.1 问题概述

`PropertyPanel` 组件位于 [property-panel.tsx](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/editor/src/components/property-panel.tsx)，是 Mermaid2AIChat 编辑器的属性编辑主入口。该组件承担了过多职责，违反单一职责原则（SRP）和开闭原则（OCP），导致代码复杂度高、难以维护和扩展。

### 1.2 当前代码结构

```
property-panel.tsx (711 行)
├── PropertyPanel (主组件，分发器) ──── 115-228 行
│   ├── 处理未选中状态（erDiagram 全局样式）
│   ├── 处理 architecture group 选中
│   └── 分发到 NodePropertyEditor / EdgePropertyEditor
├── NodePropertyEditor (节点属性编辑器) ──── 230-413 行
│   ├── stateDiagram 分支 → StatePropertyEditor
│   ├── mindmap 分支 → MindmapPropertyEditor
│   ├── classDiagram 分支（class-box / class-note / class-namespace 三分发）
│   ├── architecture 分支（junction / service）
│   ├── flowchart subgraph 分支 → SubgraphEditor
│   ├── erDiagram subgraph 分支 → ErSubgraphEditor
│   └── 通用兜底（label + ShapeSwitcher + EntityEditor + NodeStyleEditor）
├── EdgePropertyEditor (边属性编辑器) ──── 415-545 行
│   ├── classDiagram 分支 → RelationEditor
│   ├── stateDiagram 分支 → StateRelationEditor
│   ├── architecture 分支 → ArchitectureEdgePanel
│   ├── flowchart 分支 → EdgeStyleEditor
│   └── 通用兜底（label + RelationshipEditor）
├── NodeStyleEditor (通用样式编辑器) ──── 547-606 行
└── 辅助函数 ──── 608-711 行
    ├── inferAssociatedClassId
    ├── buildClassOptions
    ├── inferContainedClasses
    └── handleSelectNoteClassId
```

### 1.3 具体问题

#### 问题 1：主组件作为巨型分发器，职责过重

`PropertyPanel` 主组件同时承担了：
- **分发职责**：根据 `diagramType` 和选中状态分发到不同编辑器
- **业务逻辑**：erDiagram 未选中状态的全局样式编辑逻辑
- **状态派生**：从 `selectedId` 派生 `selectedGroup`
- **容错处理**：未选中任何元素时的默认提示

参考 [property-panel.tsx#L94-L228](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/editor/src/components/property-panel.tsx#L94-L228)：

```typescript
export function PropertyPanel({...}: PropertyPanelProps) {
  const selectedGroup = selectedId?.type === 'group'
    ? groups?.find((g) => g.id === selectedId.id) ?? null
    : null;

  if (!selectedNode && !selectedEdge && !selectedGroup) {
    if (diagramType === 'erDiagram' && metadata && onUpdateMetadata) {
      // erDiagram 全局样式逻辑（30+ 行）
    }
    return <默认提示 />;
  }

  if (diagramType === 'architecture' && selectedGroup && onDeleteNode && onMoveToGroup) {
    return <ArchitectureGroupPanel />;
  }

  if (selectedNode) {
    return <NodePropertyEditor />;
  }

  if (selectedEdge) {
    return <EdgePropertyEditor />;
  }

  return null;
}
```

#### 问题 2：NodePropertyEditor 包含 6 种图表类型的条件分支

参考 [property-panel.tsx#L230-L413](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/editor/src/components/property-panel.tsx#L230-L413)，`NodePropertyEditor` 内部包含大量嵌套条件判断：

```typescript
function NodePropertyEditor({...}) {
  // 分支 1：stateDiagram
  if (diagramType === 'stateDiagram') {
    return <StatePropertyEditor />;
  }

  // 分支 2：mindmap
  if (diagramType === 'mindmap') {
    return <MindmapPropertyEditor />;
  }

  // 分支 3：classDiagram（内部还有三分发）
  if (diagramType === 'classDiagram') {
    if (node.type === 'class-box') { return <ClassEditor + MemberEditor />; }
    if (node.type === 'class-note') { return <NoteEditor />; }
    if (node.type === 'class-namespace') { return <NamespaceEditor />; }
  }

  // 分支 4：architecture（内部还有二分发）
  if (diagramType === 'architecture' && onUpdateNodeFull && onDeleteNode) {
    if (isJunction) { return <ArchitectureJunctionPanel />; }
    return <ArchitectureServicePanel />;
  }

  // 分支 5：flowchart subgraph
  if (diagramType === 'flowchart' && isContainerNode(node) && onDeleteSubgraph) {
    return <SubgraphEditor />;
  }

  // 分支 6：erDiagram subgraph
  if (diagramType === 'erDiagram' && node.type === 'er-subgraph') {
    return <ErSubgraphEditor />;
  }

  // 兜底：通用编辑（label + ShapeSwitcher + EntityEditor + NodeStyleEditor）
  return <通用兜底 />;
}
```

#### 问题 3：EdgePropertyEditor 包含 5 种图表类型的条件分支

参考 [property-panel.tsx#L415-L545](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/editor/src/components/property-panel.tsx#L415-L545)，结构与 `NodePropertyEditor` 类似，存在相同的条件分支泛滥问题。

#### 问题 4：扩展性差，违反开闭原则

当前每新增一个图表类型，需要修改 3 个地方：
1. `PropertyPanel` 主组件（可能新增未选中状态逻辑）
2. `NodePropertyEditor`（新增节点编辑分支）
3. `EdgePropertyEditor`（新增边编辑分支）

这违反了"对扩展开放，对修改关闭"的开闭原则。

#### 问题 5：辅助函数与组件耦合

`handleSelectNoteClassId`、`inferAssociatedClassId` 等 classDiagram 专用辅助函数与通用组件混在一起，参见 [property-panel.tsx#L608-L711](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/editor/src/components/property-panel.tsx#L608-L711)，导致组件文件膨胀且职责模糊。

### 1.4 量化指标

| 指标 | 当前值 | 说明 |
|------|--------|------|
| 文件总行数 | 711 行 | 远超推荐的 300 行单文件上限 |
| 圈复杂度（Cyclomatic Complexity） | ~28 | 主组件 + NodePropertyEditor + EdgePropertyEditor 累计 |
| 条件分支数 | 15+ 个 | 嵌套 if 判断 |
| 图表类型耦合数 | 6 种 | flowchart / classDiagram / erDiagram / stateDiagram / mindmap / architecture |
| props 数量 | 17 个 | PropertyPanelProps 接口字段 |
| 可测试性 | 0% | 无独立单元测试 |

---

## 2. 收益分析

### 2.1 降低复杂度

| 维度 | 重构前 | 重构后 | 改善幅度 |
|------|--------|--------|----------|
| 主组件行数 | 711 行 | ~80 行 | ↓ 89% |
| 主组件圈复杂度 | ~28 | ~5 | ↓ 82% |
| 条件分支数 | 15+ | 0（策略查找） | ↓ 100% |
| 单一策略文件行数 | - | ~80-120 行 | 适中 |

### 2.2 提高可维护性

- **职责单一**：每个策略组件只负责一种图表类型的编辑逻辑
- **修改隔离**：修改某图表类型的编辑逻辑不会影响其他类型
- **代码定位**：通过文件名即可定位特定图表类型的编辑逻辑

### 2.3 增强扩展性

- **新增图表类型**：只需创建新策略文件并在注册表注册，无需修改核心组件
- **符合开闭原则**：对扩展开放（新增策略），对修改关闭（不改核心）
- **插件化能力**：策略可按需懒加载，支持动态注册

### 2.4 提升可测试性

- **独立测试**：每个策略组件可独立编写单元测试
- **测试简化**：无需模拟全部 17 个 props，只需模拟该策略关心的 props
- **覆盖率提升**：预计可测试性从 0% 提升至 90%+

---

## 3. 重构方案

### 3.1 设计模式选择

采用 **策略模式（Strategy Pattern）+ 注册表模式（Registry Pattern）**：

- **策略模式**：将每种图表类型的编辑逻辑封装为独立策略，统一接口
- **注册表模式**：集中管理所有策略，提供查找能力，支持扩展

### 3.2 架构对比

#### 当前架构（巨型分发器）

```
PropertyPanel (711 行，承担分发 + 业务逻辑)
├── NodePropertyEditor (6 种图表类型分支)
└── EdgePropertyEditor (5 种图表类型分支)
```

#### 目标架构（策略 + 注册表）

```
PropertyPanel (~80 行，纯分发)
├── PropertyEditorRegistry (策略注册表)
└── PropertyEditorStrategy (统一接口)
    ├── FlowchartNodeEditor / FlowchartEdgeEditor
    ├── ClassDiagramNodeEditor / ClassDiagramEdgeEditor
    ├── ErDiagramNodeEditor / ErDiagramEdgeEditor
    ├── StateDiagramNodeEditor / StateDiagramEdgeEditor
    ├── MindmapNodeEditor
    ├── ArchitectureNodeEditor / ArchitectureEdgeEditor / ArchitectureGroupEditor
    ├── ErDiagramGlobalEditor (未选中状态)
    └── DefaultEmptyEditor (默认提示)
```

### 3.3 目录结构设计

```
packages/editor/src/components/property-panel/
├── index.ts                          # 统一导出（保持对外 API 兼容）
├── property-panel.tsx                # 重构后的主组件（轻量分发器）
├── types.ts                          # 类型定义（Strategy 接口、Props）
├── registry.ts                       # 策略注册表
├── shared/
│   ├── node-style-editor.tsx         # 通用样式编辑器（迁移自原 NodeStyleEditor）
│   ├── default-empty-editor.tsx      # 默认未选中提示
│   └── default-node-editor.tsx       # 通用节点兜底编辑器
└── strategies/
    ├── flowchart-node-editor.tsx     # flowchart 节点编辑策略
    ├── flowchart-edge-editor.tsx     # flowchart 边编辑策略
    ├── class-diagram-node-editor.tsx # classDiagram 节点编辑策略
    ├── class-diagram-edge-editor.tsx # classDiagram 边编辑策略
    ├── class-diagram-helpers.ts      # classDiagram 辅助函数（迁移）
    ├── er-diagram-node-editor.tsx    # erDiagram 节点编辑策略
    ├── er-diagram-edge-editor.tsx    # erDiagram 边编辑策略
    ├── er-diagram-global-editor.tsx  # erDiagram 未选中全局样式策略
    ├── state-diagram-node-editor.tsx # stateDiagram 节点编辑策略
    ├── state-diagram-edge-editor.tsx # stateDiagram 边编辑策略
    ├── mindmap-node-editor.tsx       # mindmap 节点编辑策略
    ├── architecture-node-editor.tsx  # architecture 节点编辑策略
    ├── architecture-edge-editor.tsx  # architecture 边编辑策略
    └── architecture-group-editor.tsx # architecture 分组编辑策略
```

---

## 4. 代码示例

### 4.1 策略接口定义

```typescript
// packages/editor/src/components/property-panel/types.ts

import type {
  DiagramType,
  MermaidNode,
  MermaidEdge,
  ArchitectureGroupInfo,
  GraphMetadata,
} from '@mermaid2aichat/serializer';
import type { SelectedId } from './index.js';

/**
 * 选中上下文 — 策略判断和渲染的统一输入
 *
 * 将原 PropertyPanel 的 17 个 props 整合为结构化上下文，
 * 策略只需消费自己关心的字段，无需关心完整 props 透传。
 */
export interface PropertyEditorContext {
  /** 当前图表类型 */
  readonly diagramType: DiagramType;
  /** 选中的节点（未选中节点时为 null） */
  readonly selectedNode: MermaidNode | null;
  /** 选中的边（未选中边时为 null） */
  readonly selectedEdge: MermaidEdge | null;
  /** 选中状态联合类型（用于判断 group 选中） */
  readonly selectedId: SelectedId;
  /** 选中类型派生（'node' | 'edge' | 'group' | 'empty'） */
  readonly selectionKind: SelectionKind;
  /** 选中的 group（仅 architecture 且 selectedId.type === 'group' 时非 null） */
  readonly selectedGroup: ArchitectureGroupInfo | null;

  // === 全局数据 ===
  readonly nodes: readonly MermaidNode[];
  readonly groups: readonly ArchitectureGroupInfo[];
  readonly edges: readonly MermaidEdge[];
  readonly metadata: GraphMetadata | undefined;

  // === 回调函数 ===
  readonly onUpdateNode: (id: string, data: Partial<MermaidNode['data']>) => void;
  readonly onUpdateEdge: (id: string, data: Partial<MermaidEdge['data']>) => void;
  readonly onUpdateEdges?: (edges: MermaidEdge[]) => void;
  readonly onUpdateNodeFull?: (id: string, updates: Partial<MermaidNode>) => void;
  readonly onUpdateEdgeFull?: (id: string, updates: Partial<MermaidEdge>) => void;
  readonly onDeleteNode?: (id: string, options?: { recursive?: boolean }) => void;
  readonly onDeleteEdge?: (id: string) => void;
  readonly onMoveToGroup?: (nodeId: string, targetGroupId: string | null) => void;
  readonly onMoveToSubgraph?: (nodeId: string, subgraphId: string | null) => void;
  readonly onDeleteSubgraph?: (id: string) => void;
  readonly onUpdateMetadata?: (metadata: GraphMetadata) => void;
}

/** 选中类型枚举 */
export type SelectionKind = 'node' | 'edge' | 'group' | 'empty';

/**
 * 属性编辑器策略接口
 *
 * 每种图表类型 × 选中类型组合实现一个策略，
 * 通过 canHandle 判断是否能处理当前上下文，通过 render 渲染 UI。
 *
 * 设计要点：
 *   - canHandle 必须是纯函数，无副作用
 *   - render 返回 React.ReactNode，由调用方负责挂载
 *   - 策略之间无依赖，可独立测试
 */
export interface PropertyEditorStrategy {
  /** 策略唯一标识（用于调试和日志） */
  readonly id: string;

  /**
   * 判断该策略是否能处理当前上下文
   *
   * 实现示例：
   *   - FlowchartNodeEditor: ctx.diagramType === 'flowchart' && ctx.selectionKind === 'node'
   *   - ClassDiagramNoteEditor: ctx.diagramType === 'classDiagram'
   *       && ctx.selectionKind === 'node'
   *       && ctx.selectedNode?.type === 'class-note'
   *
   * 注意：注册表按优先级匹配，第一个返回 true 的策略胜出。
   * 因此更具体的策略应排在更通用的策略之前。
   */
  canHandle(ctx: PropertyEditorContext): boolean;

  /**
   * 渲染属性编辑器
   *
   * @param ctx 选中上下文（已通过 canHandle 校验）
   * @returns React 节点
   */
  render(ctx: PropertyEditorContext): React.ReactNode;
}
```

### 4.2 策略注册表

```typescript
// packages/editor/src/components/property-panel/registry.ts

import type { PropertyEditorStrategy, PropertyEditorContext } from './types.js';

/**
 * 属性编辑器策略注册表
 *
 * 职责：
 *   1. 管理所有策略的注册（register）
 *   2. 按注册顺序查找匹配策略（findStrategy）
 *   3. 支持策略优先级（先注册的优先匹配）
 *
 * 设计要点：
 *   - 单例模式（全局唯一实例 propertyEditorRegistry）
 *   - 注册顺序即优先级：更具体的策略先注册，通用兜底策略最后注册
 *   - findStrategy 是 O(n) 线性查找，n = 策略数量（当前 ~15，性能无忧）
 */
export class PropertyEditorRegistry {
  private readonly strategies: PropertyEditorStrategy[] = [];

  /**
   * 注册策略
   *
   * @param strategy 策略实例
   * @throws 若策略 id 重复则抛出错误（开发期防呆）
   */
  register(strategy: PropertyEditorStrategy): void {
    if (this.strategies.some((s) => s.id === strategy.id)) {
      throw new Error(`[PropertyEditorRegistry] 策略 id 重复: ${strategy.id}`);
    }
    this.strategies.push(strategy);
  }

  /**
   * 查找匹配策略
   *
   * 按注册顺序遍历，返回第一个 canHandle 返回 true 的策略。
   * 无匹配时返回 null（调用方负责兜底处理）。
   *
   * @param ctx 选中上下文
   * @returns 匹配的策略或 null
   */
  findStrategy(ctx: PropertyEditorContext): PropertyEditorStrategy | null {
    for (const strategy of this.strategies) {
      if (strategy.canHandle(ctx)) {
        return strategy;
      }
    }
    return null;
  }

  /** 获取已注册策略数量（用于测试和调试） */
  get size(): number {
    return this.strategies.length;
  }

  /** 获取所有策略 id（用于调试） */
  getStrategyIds(): readonly string[] {
    return this.strategies.map((s) => s.id);
  }
}

/** 全局注册表单例 */
export const propertyEditorRegistry = new PropertyEditorRegistry();
```

### 4.3 具体策略实现示例

#### 4.3.1 ClassDiagram 节点编辑策略

```tsx
// packages/editor/src/components/property-panel/strategies/class-diagram-node-editor.tsx

import type { PropertyEditorStrategy, PropertyEditorContext } from '../types.js';
import { ClassEditor, MemberEditor, NoteEditor, NamespaceEditor } from '../../class/index.js';
import {
  inferAssociatedClassId,
  buildClassOptions,
  inferContainedClasses,
  handleSelectNoteClassId,
} from './class-diagram-helpers.js';

/**
 * ClassDiagram 节点编辑策略
 *
 * 按 node.type 三分发：
 *   - class-box     → ClassEditor + MemberEditor
 *   - class-note    → NoteEditor（含关联 class 选择）
 *   - class-namespace → NamespaceEditor（只读展示包含的类）
 *
 * 由于三种子类型互斥，合并为单个策略，内部按 type 分发。
 * 若未来子类型增多，可拆分为 ClassBoxEditor / ClassNoteEditor / ClassNamespaceEditor 三个独立策略。
 */
export class ClassDiagramNodeEditor implements PropertyEditorStrategy {
  readonly id = 'class-diagram-node';

  canHandle(ctx: PropertyEditorContext): boolean {
    return ctx.diagramType === 'classDiagram' && ctx.selectionKind === 'node';
  }

  render(ctx: PropertyEditorContext): React.ReactNode {
    const { selectedNode, onUpdate, nodes, edges, onUpdateEdges } = ctx;
    if (!selectedNode) return null;

    // class-box：类属性 + 成员编辑
    if (selectedNode.type === 'class-box') {
      return (
        <div className="property-panel">
          <h3 className="panel-title">类属性</h3>
          <ClassEditor
            classNode={selectedNode}
            onUpdate={(data) => onUpdate(selectedNode.id, data)}
          />
          <MemberEditor
            members={selectedNode.data.members ?? []}
            onChange={(members) => onUpdate(selectedNode.id, { members })}
          />
        </div>
      );
    }

    // class-note：注释属性 + 关联 class 选择
    if (selectedNode.type === 'class-note') {
      const associatedClassId = inferAssociatedClassId(selectedNode.id, edges);
      const classOptions = buildClassOptions(nodes);
      return (
        <div className="property-panel">
          <h3 className="panel-title">注释属性</h3>
          <NoteEditor
            noteNode={selectedNode}
            associatedClassId={associatedClassId}
            classOptions={classOptions}
            onUpdate={(data) => onUpdate(selectedNode.id, data)}
            onSelectClassId={(classId) =>
              handleSelectNoteClassId(selectedNode.id, classId, edges, onUpdateEdges)
            }
          />
        </div>
      );
    }

    // class-namespace：命名空间属性
    if (selectedNode.type === 'class-namespace') {
      const containedClasses = inferContainedClasses(selectedNode.id, nodes);
      return (
        <div className="property-panel">
          <h3 className="panel-title">命名空间属性</h3>
          <NamespaceEditor
            namespaceNode={selectedNode}
            containedClasses={containedClasses}
            onUpdate={(data) => onUpdate(selectedNode.id, data)}
          />
        </div>
      );
    }

    // 理论不可达：classDiagram 节点只有上述三种 type
    return null;
  }
}
```

#### 4.3.2 ClassDiagram 辅助函数（迁移）

```typescript
// packages/editor/src/components/property-panel/strategies/class-diagram-helpers.ts

import type { MermaidNode, MermaidEdge } from '@mermaid2aichat/serializer';

/**
 * 从 note-edge 连线推断关联的 classId
 *
 * 查找 edges 中 type='note-edge' 且 source===noteNodeId 的边，返回其 target（关联 classId）
 * 对齐模块4 onConnect note-edge 规范化方向（class=source/note=target）
 */
export function inferAssociatedClassId(
  noteNodeId: string,
  edges: readonly MermaidEdge[] | undefined,
): string | undefined {
  if (!edges) return undefined;
  const noteEdge = edges.find(
    (e) => e.type === 'note-edge' && e.source === noteNodeId,
  );
  return noteEdge?.target;
}

/**
 * 从 nodes 过滤 class-box 节点构建 classOptions
 */
export function buildClassOptions(
  nodes: readonly MermaidNode[] | undefined,
): readonly { id: string; label: string }[] {
  if (!nodes) return [];
  return nodes
    .filter((n) => n.type === 'class-box')
    .map((n) => ({ id: n.id, label: (n.data.label as string | undefined) ?? n.id }));
}

/**
 * 从 parentId 嵌套推断包含的类（NamespaceEditor 只读展示用）
 */
export function inferContainedClasses(
  namespaceNodeId: string,
  nodes: readonly MermaidNode[] | undefined,
): readonly MermaidNode[] {
  if (!nodes) return [];
  return nodes.filter(
    (n) => n.parentId === namespaceNodeId && n.type === 'class-box',
  );
}

/**
 * 用户在 NoteEditor 选择 classId 时，创建/更新/删除 note-edge
 *
 * 实现逻辑：
 *   - classId === undefined：删除现有 note-edge（如有）
 *   - classId !== undefined && 现有 note-edge 存在：更新 note-edge.target = classId
 *   - classId !== undefined && 无现有 note-edge：创建新 note-edge
 */
export function handleSelectNoteClassId(
  noteNodeId: string,
  classId: string | undefined,
  edges: readonly MermaidEdge[] | undefined,
  onUpdateEdges: ((edges: MermaidEdge[]) => void) | undefined,
): void {
  if (!edges || !onUpdateEdges) return;

  const existingIndex = edges.findIndex(
    (e) => e.type === 'note-edge' && e.source === noteNodeId,
  );
  const hasExisting = existingIndex >= 0;

  if (classId === undefined) {
    if (hasExisting) {
      const newEdges = edges.filter((_, i) => i !== existingIndex);
      onUpdateEdges(newEdges);
    }
    return;
  }

  if (hasExisting) {
    const newEdges = edges.map((e, i) =>
      i === existingIndex ? { ...e, target: classId } : e,
    );
    onUpdateEdges(newEdges);
    return;
  }

  const newNoteEdge: MermaidEdge = {
    id: `note-edge-${Date.now()}`,
    source: noteNodeId,
    target: classId,
    type: 'note-edge',
    data: { edgeStyle: 'dotted' },
  };
  onUpdateEdges([...edges, newNoteEdge]);
}
```

#### 4.3.3 ErDiagram 全局样式策略（未选中状态）

```tsx
// packages/editor/src/components/property-panel/strategies/er-diagram-global-editor.tsx

import type { PropertyEditorStrategy, PropertyEditorContext } from '../types.js';
import { ClassDefEditor } from '../../er/index.js';
import type { ErClassInfo, ErClassApplyInfo } from '@mermaid2aichat/serializer';

/**
 * ErDiagram 全局样式编辑策略
 *
 * 触发条件：diagramType === 'erDiagram' && 未选中任何元素
 * 语义：未选中 = 全局编辑，选中 = 节点/边编辑
 *
 * 对应原 PropertyPanel 主组件中 erDiagram 未选中分支。
 */
export class ErDiagramGlobalEditor implements PropertyEditorStrategy {
  readonly id = 'er-diagram-global';

  canHandle(ctx: PropertyEditorContext): boolean {
    return (
      ctx.diagramType === 'erDiagram' &&
      ctx.selectionKind === 'empty' &&
      ctx.metadata !== undefined &&
      ctx.onUpdateMetadata !== undefined
    );
  }

  render(ctx: PropertyEditorContext): React.ReactNode {
    const { metadata, onUpdateMetadata, onUpdateNode, nodes } = ctx;
    if (!metadata || !onUpdateMetadata) return null;

    const erClasses = metadata.erClasses ?? [];
    const erClassApplyClasses = metadata.erClassApplyClasses ?? [];

    return (
      <div className="property-panel">
        <h3 className="panel-title">全局样式</h3>
        <ClassDefEditor
          classDefs={erClasses}
          classApplies={erClassApplyClasses}
          nodes={nodes}
          onUpdateClassDefs={(newClassDefs: ErClassInfo[]) =>
            onUpdateMetadata({ ...metadata, erClasses: newClassDefs })
          }
          onUpdateClassApplies={(newClassApplies: ErClassApplyInfo[]) =>
            onUpdateMetadata({ ...metadata, erClassApplyClasses: newClassApplies })
          }
          onUpdateNodeStyles={(nodeId: string, styles: string[]) => {
            onUpdateNode(nodeId, { styles });
          }}
        />
      </div>
    );
  }
}
```

#### 4.3.4 通用默认空状态策略（兜底）

```tsx
// packages/editor/src/components/property-panel/shared/default-empty-editor.tsx

import type { PropertyEditorStrategy, PropertyEditorContext } from '../types.js';

/**
 * 默认空状态编辑策略（兜底）
 *
 * 触发条件：未选中任何元素且无其他策略匹配
 * 渲染：默认提示"选中节点或边以编辑属性"
 *
 * 必须最后注册，作为所有未匹配场景的兜底。
 */
export class DefaultEmptyEditor implements PropertyEditorStrategy {
  readonly id = 'default-empty';

  canHandle(ctx: PropertyEditorContext): boolean {
    return ctx.selectionKind === 'empty';
  }

  render(_ctx: PropertyEditorContext): React.ReactNode {
    return (
      <div className="property-panel">
        <h3 className="panel-title">属性面板</h3>
        <p className="panel-hint">选中节点或边以编辑属性</p>
      </div>
    );
  }
}
```

#### 4.3.5 通用节点兜底编辑策略

```tsx
// packages/editor/src/components/property-panel/shared/default-node-editor.tsx

import type { PropertyEditorStrategy, PropertyEditorContext } from '../types.js';
import { ShapeSwitcher } from '../../flowchart/index.js';
import { EntityEditor, AttributeEditor } from '../../er/index.js';
import { NodeStyleEditor } from './node-style-editor.js';

/**
 * 通用节点兜底编辑策略
 *
 * 触发条件：选中节点但无专用策略匹配（如 flowchart 普通节点、erDiagram er-box）
 * 渲染：通用 label 输入 + 形状切换（flowchart）+ 实体编辑（erDiagram）+ 通用样式
 *
 * 必须在所有专用节点策略之后注册。
 */
export class DefaultNodeEditor implements PropertyEditorStrategy {
  readonly id = 'default-node';

  canHandle(ctx: PropertyEditorContext): boolean {
    return ctx.selectionKind === 'node';
  }

  render(ctx: PropertyEditorContext): React.ReactNode {
    const { selectedNode, diagramType, onUpdate } = ctx;
    if (!selectedNode) return null;

    const skipGenericLabel = diagramType === 'erDiagram';

    return (
      <div className="property-panel">
        <h3 className="panel-title">节点属性</h3>
        <div className="panel-content">
          {!skipGenericLabel && (
            <label className="panel-label">
              文本
              <input
                className="panel-input"
                type="text"
                value={selectedNode.data.label}
                onChange={(e) => onUpdate(selectedNode.id, { label: e.target.value })}
              />
            </label>
          )}

          {diagramType === 'flowchart' && (
            <ShapeSwitcher
              currentShape={selectedNode.data.shape ?? 'rect'}
              onChange={(shape) => onUpdate(selectedNode.id, { shape })}
            />
          )}

          {diagramType === 'erDiagram' && (
            <>
              <EntityEditor
                entityNode={selectedNode}
                onUpdate={(data) => onUpdate(selectedNode.id, data)}
              />
              <AttributeEditor
                attributes={selectedNode.data.attributes ?? []}
                onChange={(attributes) => onUpdate(selectedNode.id, { attributes })}
              />
            </>
          )}

          <NodeStyleEditor node={selectedNode} onUpdate={onUpdate} />

          <div className="panel-info">
            <span className="info-label">ID:</span>
            <span className="info-value">{selectedNode.id}</span>
          </div>
          <div className="panel-info">
            <span className="info-label">位置:</span>
            <span className="info-value">
              ({Math.round(selectedNode.position.x)}, {Math.round(selectedNode.position.y)})
            </span>
          </div>
        </div>
      </div>
    );
  }
}
```

### 4.4 重构后的 PropertyPanel 主组件

```tsx
// packages/editor/src/components/property-panel/property-panel.tsx

import { useMemo } from 'react';
import type {
  DiagramType,
  MermaidNode,
  MermaidEdge,
  ArchitectureGroupInfo,
  GraphMetadata,
} from '@mermaid2aichat/serializer';
import type { PropertyEditorContext, SelectionKind } from './types.js';
import { propertyEditorRegistry } from './registry.js';
import { registerAllStrategies } from './strategies/index.js';

// 确保所有策略已注册（模块加载时执行一次）
registerAllStrategies();

/** v4：选中状态联合类型（保持对外 API 兼容） */
export type SelectedId =
  | { type: 'node'; id: string }
  | { type: 'group'; id: string }
  | { type: 'edge'; id: string }
  | null;

/** PropertyPanel Props（保持与原接口完全兼容，调用方无需修改） */
interface PropertyPanelProps {
  readonly diagramType: DiagramType;
  readonly selectedNode: MermaidNode | null;
  readonly selectedEdge: MermaidEdge | null;
  readonly onUpdateNode: (id: string, data: Partial<MermaidNode['data']>) => void;
  readonly onUpdateEdge: (id: string, data: Partial<MermaidEdge['data']>) => void;
  readonly nodes?: MermaidNode[];
  readonly groups?: ArchitectureGroupInfo[];
  readonly edges?: MermaidEdge[];
  readonly onUpdateEdges?: (edges: MermaidEdge[]) => void;
  readonly selectedId?: SelectedId;
  readonly onUpdateNodeFull?: (id: string, updates: Partial<MermaidNode>) => void;
  readonly onUpdateEdgeFull?: (id: string, updates: Partial<MermaidEdge>) => void;
  readonly onDeleteNode?: (id: string, options?: { recursive?: boolean }) => void;
  readonly onDeleteEdge?: (id: string) => void;
  readonly onMoveToGroup?: (nodeId: string, targetGroupId: string | null) => void;
  readonly onMoveToSubgraph?: (nodeId: string, subgraphId: string | null) => void;
  readonly onDeleteSubgraph?: (id: string) => void;
  readonly metadata?: GraphMetadata;
  readonly onUpdateMetadata?: (metadata: GraphMetadata) => void;
}

/**
 * PropertyPanel — 属性面板主组件（重构后：轻量级分发器）
 *
 * 单一职责：构建 PropertyEditorContext，委托给匹配的策略渲染
 *
 * 重构变化：
 *   - 删除 711 行业务逻辑，缩减为 ~80 行纯分发
 *   - 删除 NodePropertyEditor / EdgePropertyEditor 子组件（迁移到策略）
 *   - 删除辅助函数（迁移到 class-diagram-helpers.ts）
 *   - 通过策略注册表查找匹配策略，无硬编码条件分支
 */
export function PropertyPanel(props: PropertyPanelProps) {
  const {
    diagramType,
    selectedNode,
    selectedEdge,
    onUpdateNode,
    onUpdateEdge,
    nodes,
    groups,
    edges,
    onUpdateEdges,
    selectedId,
    onUpdateNodeFull,
    onUpdateEdgeFull,
    onDeleteNode,
    onDeleteEdge,
    onMoveToGroup,
    onMoveToSubgraph,
    onDeleteSubgraph,
    metadata,
    onUpdateMetadata,
  } = props;

  // 派生选中类型
  const selectionKind: SelectionKind = selectedNode
    ? 'node'
    : selectedEdge
      ? 'edge'
      : selectedId?.type === 'group'
        ? 'group'
        : 'empty';

  // 派生 selectedGroup（仅 architecture group 选中时非 null）
  const selectedGroup = useMemo(() => {
    if (selectionKind !== 'group' || !selectedId || selectedId.type !== 'group') return null;
    return groups?.find((g) => g.id === selectedId.id) ?? null;
  }, [selectionKind, selectedId, groups]);

  // 构建策略上下文
  const ctx: PropertyEditorContext = {
    diagramType,
    selectedNode,
    selectedEdge,
    selectedId: selectedId ?? null,
    selectionKind,
    selectedGroup,
    nodes: nodes ?? [],
    groups: groups ?? [],
    edges: edges ?? [],
    metadata,
    onUpdateNode,
    onUpdateEdge,
    onUpdateEdges,
    onUpdateNodeFull,
    onUpdateEdgeFull,
    onDeleteNode,
    onDeleteEdge,
    onMoveToGroup,
    onMoveToSubgraph,
    onDeleteSubgraph,
    onUpdateMetadata,
  };

  // 查找匹配策略
  const strategy = propertyEditorRegistry.findStrategy(ctx);

  if (strategy) {
    return <>{strategy.render(ctx)}</>;
  }

  // 兜底（理论不可达：DefaultEmptyEditor 已覆盖所有空状态）
  return (
    <div className="property-panel">
      <h3 className="panel-title">属性面板</h3>
      <p className="panel-hint">选中节点或边以编辑属性</p>
    </div>
  );
}
```

### 4.5 策略注册入口

```typescript
// packages/editor/src/components/property-panel/strategies/index.ts

import { propertyEditorRegistry } from '../registry.js';
import { FlowchartNodeEditor } from './flowchart-node-editor.js';
import { FlowchartEdgeEditor } from './flowchart-edge-editor.js';
import { FlowchartSubgraphEditor } from './flowchart-subgraph-editor.js';
import { ClassDiagramNodeEditor } from './class-diagram-node-editor.js';
import { ClassDiagramEdgeEditor } from './class-diagram-edge-editor.js';
import { ErDiagramNodeEditor } from './er-diagram-node-editor.js';
import { ErDiagramEdgeEditor } from './er-diagram-edge-editor.js';
import { ErDiagramGlobalEditor } from './er-diagram-global-editor.js';
import { StateDiagramNodeEditor } from './state-diagram-node-editor.js';
import { StateDiagramEdgeEditor } from './state-diagram-edge-editor.js';
import { MindmapNodeEditor } from './mindmap-node-editor.js';
import { ArchitectureNodeEditor } from './architecture-node-editor.js';
import { ArchitectureEdgeEditor } from './architecture-edge-editor.js';
import { ArchitectureGroupEditor } from './architecture-group-editor.js';
import { DefaultEmptyEditor } from '../shared/default-empty-editor.js';
import { DefaultNodeEditor } from '../shared/default-node-editor.js';
import { DefaultEdgeEditor } from '../shared/default-edge-editor.js';

let registered = false;

/**
 * 注册所有内置策略
 *
 * 注册顺序即优先级：更具体的策略先注册，通用兜底策略最后注册。
 *
 * 顺序设计：
 *   1. 专用未选中状态策略（ErDiagramGlobalEditor）
 *   2. 专用 group 策略（ArchitectureGroupEditor）
 *   3. 专用节点策略（按图表类型）
 *   4. 专用边策略（按图表类型）
 *   5. 通用兜底策略（DefaultNodeEditor / DefaultEdgeEditor / DefaultEmptyEditor）
 *
 * 幂等性：多次调用只注册一次（registered 标志位防呆）
 */
export function registerAllStrategies(): void {
  if (registered) return;

  // 1. 专用未选中状态策略
  propertyEditorRegistry.register(new ErDiagramGlobalEditor());

  // 2. 专用 group 策略
  propertyEditorRegistry.register(new ArchitectureGroupEditor());

  // 3. 专用节点策略（具体 → 通用顺序）
  propertyEditorRegistry.register(new StateDiagramNodeEditor());
  propertyEditorRegistry.register(new MindmapNodeEditor());
  propertyEditorRegistry.register(new ClassDiagramNodeEditor());
  propertyEditorRegistry.register(new FlowchartSubgraphEditor());  // subgraph 优先于普通节点
  propertyEditorRegistry.register(new FlowchartNodeEditor());
  propertyEditorRegistry.register(new ErDiagramNodeEditor());      // er-subgraph 优先于 er-box
  propertyEditorRegistry.register(new ArchitectureNodeEditor());

  // 4. 专用边策略
  propertyEditorRegistry.register(new ClassDiagramEdgeEditor());
  propertyEditorRegistry.register(new StateDiagramEdgeEditor());
  propertyEditorRegistry.register(new ArchitectureEdgeEditor());
  propertyEditorRegistry.register(new FlowchartEdgeEditor());
  propertyEditorRegistry.register(new ErDiagramEdgeEditor());

  // 5. 通用兜底策略（必须最后注册）
  propertyEditorRegistry.register(new DefaultNodeEditor());
  propertyEditorRegistry.register(new DefaultEdgeEditor());
  propertyEditorRegistry.register(new DefaultEmptyEditor());

  registered = true;
}
```

### 4.6 统一导出入口（保持对外 API 兼容）

```typescript
// packages/editor/src/components/property-panel/index.ts

export { PropertyPanel } from './property-panel.js';
export type { SelectedId } from './property-panel.js';
export type { PropertyEditorContext, PropertyEditorStrategy, SelectionKind } from './types.js';
export { propertyEditorRegistry, PropertyEditorRegistry } from './registry.js';
```

---

## 5. 实施步骤

### 5.1 第一阶段：基础设施搭建（低风险）

| 步骤 | 操作 | 验证 |
|------|------|------|
| 1.1 | 创建 `property-panel/` 目录结构 | 目录创建成功 |
| 1.2 | 创建 `types.ts`（策略接口、Context 类型） | TypeScript 编译通过 |
| 1.3 | 创建 `registry.ts`（注册表实现） | 单元测试通过 |
| 1.4 | 创建 `index.ts`（导出入口，暂时导出旧 PropertyPanel） | 调用方不受影响 |

### 5.2 第二阶段：策略迁移（中风险，分批进行）

| 步骤 | 操作 | 验证 |
|------|------|------|
| 2.1 | 迁移 `NodeStyleEditor` → `shared/node-style-editor.tsx` | 编译通过 |
| 2.2 | 迁移 classDiagram 辅助函数 → `strategies/class-diagram-helpers.ts` | 编译通过 |
| 2.3 | 实现 `DefaultEmptyEditor`、`DefaultNodeEditor`、`DefaultEdgeEditor` | 单元测试通过 |
| 2.4 | 实现 classDiagram 策略（最先迁移，逻辑最复杂） | 手动测试 classDiagram 编辑 |
| 2.5 | 实现 erDiagram 策略（含 GlobalEditor） | 手动测试 erDiagram 编辑 |
| 2.6 | 实现 stateDiagram、mindmap 策略 | 手动测试 |
| 2.7 | 实现 architecture 策略（group/node/edge 三种） | 手动测试 architecture 编辑 |
| 2.8 | 实现 flowchart 策略 | 手动测试 flowchart 编辑 |

### 5.3 第三阶段：主组件重构（中风险）

| 步骤 | 操作 | 验证 |
|------|------|------|
| 3.1 | 实现新的 `property-panel.tsx`（轻量分发器） | 编译通过 |
| 3.2 | 实现 `strategies/index.ts`（注册入口） | 注册成功，策略数量正确 |
| 3.3 | 切换 `index.ts` 导出到新 PropertyPanel | 调用方 graph-canvas.tsx 无需修改 |
| 3.4 | 删除旧 `property-panel.tsx`（711 行） | 编译通过，无残留引用 |

### 5.4 第四阶段：测试与验证（必须）

| 步骤 | 操作 | 验证 |
|------|------|------|
| 4.1 | 为每个策略编写单元测试 | 覆盖率 ≥ 90% |
| 4.2 | 为注册表编写单元测试（含优先级、重复 id 防呆） | 测试通过 |
| 4.3 | 执行回归测试（见第 6 节） | 所有场景通过 |
| 4.4 | 性能测试（大量节点场景） | 无明显性能退化 |

---

## 6. 回归测试范围

### 6.1 主链路测试

#### 6.1.1 节点属性编辑流程

针对每种图表类型验证：

| 图表类型 | 节点类型 | 验证点 |
|----------|----------|--------|
| flowchart | 普通节点 | label 编辑、shape 切换、样式编辑 |
| flowchart | subgraph | SubgraphEditor 显示、删除、移动到子图 |
| classDiagram | class-box | ClassEditor + MemberEditor |
| classDiagram | class-note | NoteEditor + 关联 class 选择/创建 note-edge |
| classDiagram | class-namespace | NamespaceEditor + 包含类只读展示 |
| erDiagram | er-box | EntityEditor + AttributeEditor + 通用样式 |
| erDiagram | er-subgraph | ErSubgraphEditor（label/dir 编辑） |
| stateDiagram | state 节点 | StatePropertyEditor |
| mindmap | mindmap 节点 | MindmapPropertyEditor |
| architecture | service | ArchitectureServicePanel |
| architecture | junction | ArchitectureJunctionPanel |

#### 6.1.2 边属性编辑流程

| 图表类型 | 验证点 |
|----------|--------|
| flowchart | EdgeStyleEditor |
| classDiagram | RelationEditor |
| erDiagram | RelationshipEditor |
| stateDiagram | StateRelationEditor |
| architecture | ArchitectureEdgePanel |

#### 6.1.3 分组属性编辑流程

| 图表类型 | 验证点 |
|----------|--------|
| architecture | ArchitectureGroupPanel（成员详情、删除、移动） |

### 6.2 边界情况测试

| 场景 | 预期行为 |
|------|----------|
| 未选中任何元素（非 erDiagram） | 显示默认提示"选中节点或边以编辑属性" |
| 未选中任何元素（erDiagram） | 显示 ClassDefEditor 全局样式编辑 |
| 选中元素后删除该元素 | 属性面板切换到默认状态 |
| 图表类型切换 | 属性面板正确更新为新类型的编辑器 |
| selectedId 为 null | selectionKind 派生为 'empty' |
| props 缺失（如 onDeleteSubgraph 未传） | 策略 canHandle 返回 false，降级到兜底 |

### 6.3 策略优先级测试

| 测试场景 | 预期匹配策略 |
|----------|--------------|
| flowchart + 选中 subgraph 节点 | FlowchartSubgraphEditor（优先于 FlowchartNodeEditor） |
| erDiagram + 选中 er-subgraph 节点 | ErDiagramNodeEditor 内部 er-subgraph 分支 |
| erDiagram + 未选中 | ErDiagramGlobalEditor（优先于 DefaultEmptyEditor） |
| 未知图表类型 + 选中节点 | DefaultNodeEditor |

### 6.4 性能测试

| 场景 | 预期 |
|------|------|
| 1000 个节点的 flowchart | 属性编辑响应时间 < 100ms |
| 频繁切换选中状态（100 次/秒） | 无内存泄漏，无明显卡顿 |
| 策略查找（15 个策略） | findStrategy 耗时 < 1ms |

---

## 7. 风险与对策

### 7.1 风险一：API 兼容性破坏

**风险**：重构后 PropertyPanel 的 props 接口变化，导致调用方 [graph-canvas.tsx#L1948](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/editor/src/graph-canvas.tsx#L1948) 需要修改。

**对策**：
- 保持 `PropertyPanelProps` 接口完全不变（17 个字段原样保留）
- 保持 `SelectedId` 类型导出不变
- `index.ts` 导出路径保持 `./components/property-panel.js`（通过目录的 index.ts 重导出）

### 7.2 风险二：策略优先级错误

**风险**：策略注册顺序错误，导致具体策略被通用策略抢先匹配。

**对策**：
- 注册顺序严格遵循"具体 → 通用"原则（见 5.2 节）
- 编写策略优先级单元测试（见 6.3 节）
- `registerAllStrategies` 使用 `registered` 标志位保证幂等

### 7.3 风险三：Context 字段缺失

**风险**：策略渲染时访问 `ctx.onDeleteSubgraph` 等可选回调，但实际未传入。

**对策**：
- `PropertyEditorContext` 中可选回调保持 `optional`（`?`）
- 策略 `canHandle` 中校验所需回调是否存在（如 `FlowchartSubgraphEditor.canHandle` 检查 `ctx.onDeleteSubgraph !== undefined`）
- `render` 中再次校验并提供合理兜底

### 7.4 风险四：迁移过程中功能丢失

**风险**：分批迁移策略时，遗漏某个图表类型的某个子分支。

**对策**：
- 迁移前先用 grep 列出所有 `diagramType ===` 和 `node.type ===` 判断，作为迁移清单
- 每迁移一个策略，立即手动测试对应场景
- 全部迁移完成后，执行完整回归测试（第 6 节）

---

## 附录：重构前后对比总结

| 维度 | 重构前 | 重构后 |
|------|--------|--------|
| 文件数 | 1 个（711 行） | 18 个（每个 50-150 行） |
| 主组件行数 | 711 行 | ~80 行 |
| 圈复杂度 | ~28 | ~5 |
| 条件分支 | 15+ 嵌套 | 0（策略查找） |
| 扩展方式 | 修改 3 处核心代码 | 新增 1 个策略文件 + 注册 |
| 可测试性 | 0% | 90%+ |
| 单一职责 | 违反 | 符合 |
| 开闭原则 | 违反 | 符合 |
| 对外 API | - | 完全兼容 |
