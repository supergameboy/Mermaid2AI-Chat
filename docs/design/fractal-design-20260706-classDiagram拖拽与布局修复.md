# classDiagram 拖拽包含 + 布局重叠 + 序列化顺序 修复设计文档

## 状态
[未执行]

## 背景

M3 classDiagram 全量重构已完成模块1-5。用户在试用时报告3个问题：

### 问题1：拖拽 class 节点到 namespace 内未实装
- `NamespaceEditor.tsx` 注释承诺"拖拽 class 节点到 namespace 内以包含"
- 实际 `handleNodeDragStop`（`graph-canvas.tsx:446-451`）只重算 subgraph 和边，**没有检测节点是否被拖入 namespace 范围的逻辑**
- 同样问题影响 flowchart subgraph（`handleMoveToSubgraph` 函数存在但只在 PropertyPanel UI 触发，画布拖拽未触发）

### 问题2：代码初始化后布局出现类重叠
- `dagre-layout.ts:312-325` `getNodeSize` 对非 subgraph 节点统一调用 `computeNodeSize(shape, label)`，仅基于 shape + label 算尺寸
- class-box 节点实际高度依赖 members 数量（动态），但 dagre 收到的高度只基于 label
- 渲染时 class-box 实际高度超出 dagre 算的高度 → 节点重叠

### 问题3：官方示例代码被序列化时关系移到最后
- 原始代码：`Animal <|-- Duck` 在前，class 定义在后（mermaid 语法允许关系在 class 之前）
- 序列化后：先所有 class 定义，再所有关系（dfsSerialize 行 980-992 在 children 遍历之后才产出 relation 边）
- 同时 direction 多余输出：原始无 direction 声明，输出多了 `direction TD`（registry.ts:867 `?? graphCanvas.direction` fallback 读取默认值）

### 子 Agent 审查发现的额外遗漏（必须在设计中解决）
1. **循环依赖**：节点拖入自己的后代 namespace 会形成 parentId 环 → 必须排除"自身+所有后代"
2. **最深容器优先**：嵌套 namespace 场景下需选最深的容器，否则会跨过内层直接挂到外层
3. **namespace 尺寸不重算**：`applyCanvasChange:370` `recalculate.subgraph` 仅对 flowchart 生效，`isSubgraph` 只检查 `node.data.isSubgraph === true`，不包含 `type === 'class-namespace'`
4. **容器判定四套定义**：必须统一为 `isContainerNode` 单一函数（单一数据源）
5. **annotation-group 高度漏算**：stereotype/annotations 渲染高度（20-40px），对 `«interface»` 类影响严重
6. **generics 宽度漏算**：`<T>` 后缀
7. **magic number 双源**：与 class-box.tsx 的 inline style 双源，必须提取共享常量
8. **测试同步更新**：`class-serializer.test.ts:712-723` 显式测试 `?? graphCanvas.direction` fallback 行为，删除 fallback 后必须同步更新

---

## 文件清单

### 新增文件

| 文件路径 | 职责 | 模块 |
|---------|------|------|
| `packages/editor/src/nodes/class/class-box-constants.ts` | class-box 渲染参数共享常量（标题高度/成员行高/字宽等），单一数据源供渲染和布局共用 | packages/editor |
| `packages/editor/src/nodes/class/class-box-size.ts` | class-box 节点尺寸估算（基于 members/stereotype/generics 等数据计算 dagre 用尺寸） | packages/editor |

### 修改文件

| 文件路径 | 操作 | 职责变更 | 模块 |
|---------|------|---------|------|
| `packages/editor/src/graph-canvas-helpers.ts` | 修改 | rename `getSubgraphAbsolutePosition` → `getNodeAbsolutePosition`（语义更准）；新增 `isContainerNode`、`collectDescendantIds`、`findContainerAtPosition`；删除 `isSubgraphNode`（统一到 `isContainerNode`） | packages/editor |
| `packages/editor/src/graph-canvas.tsx` | 修改 | `handleNodeDragStop` 扩展签名 `(event, node)`，新增容器包含检测；`applyCanvasChange:370` 扩展 `recalculate.subgraph` 到 classDiagram；`handleMoveToSubgraph` 内 getAbsolutePosition 改用公共函数；移除 `isSubgraphNode` 引用 | packages/editor |
| `packages/editor/src/layouts/dagre-layout.ts` | 修改 | `getNodeSize` 增加 class-box 分支调用 `computeClassBoxSize`；`isSubgraph` 改为 `isContainerNode`（含 class-namespace）；`recalculateSubgraphSizes` 同步使用 `isContainerNode` | packages/editor |
| `packages/editor/src/nodes/class/class-box.tsx` | 修改 | inline style 改为引用 `class-box-constants.ts` 共享常量（保持渲染效果一致） | packages/editor |
| `packages/editor/src/components/property-panel.tsx` | 修改 | 移除本地 `isSubgraphNode`，引用公共 `isContainerNode` | packages/editor |
| `packages/serializer/src/converter/class/registry.ts` | 修改 | `dfsSerialize` 调整顺序：顶层先产出所有 class-relation 边，再遍历 children；`serialize:867` 删除 `?? graphCanvas.direction` fallback | packages/serializer |
| `packages/serializer/test/class/class-serializer.test.ts` | 修改 | 删除"应从 canvas.direction 序列化 direction"测试（fallback 行为本身是缺陷），改为测试"无 metadata.direction 时不输出 direction block" | packages/serializer |

### 模块边界验证（参照 code-standards.md §7）
- `packages/editor`：所有渲染/布局/拖拽相关文件 → ✅
- `packages/serializer`：仅 registry.ts 顺序调整 + 测试更新 → ✅（不引用 React/DOM）
- 无跨模块边界违反

---

## 调用路径

### 路径1：拖拽节点进入容器（namespace/subgraph）

```
用户拖拽节点 → React Flow 触发 onNodeDragStop(event, node)
  → handleNodeDragStop(event, node)
    → collectDescendantIds(node.id, nodesRef.current)  // 排除自身+后代，防循环
    → getNodeAbsolutePosition(node, nodesRef.current)   // 被拖拽节点绝对坐标
    → findContainerAtPosition(nodes, absCenter, excludeIds)  // 找最深容器
      → 候选容器 = nodes.filter(n => isContainerNode(n) && !excludeIds.has(n.id))
      → 候选容器.sort(by getNestingDepth desc)  // 最深优先
      → 遍历候选：计算容器绝对 boundingBox，返回第一个包含 absCenter 的容器
    → 若 targetContainer.id !== node.parentId:
        → handleMoveToSubgraph(node.id, targetContainer?.id ?? null)  // 复用现有函数
    → 否则：
        → applyCanvasChange({ nodes, recalculate: { subgraph: true, edges: true } })
```

### 路径2：class-box 节点尺寸估算

```
applyCanvasChange(layout: true)
  → layoutFn (layoutWithDagre)
    → getNodeSize(node)
      → if node.type === 'class-box':
          → computeClassBoxSize(node)  // 新分支
            → 读取 node.data.members/stereotype/generics/annotations
            → 高度 = LABEL_HEIGHT + LABEL_PADDING_Y
                     + (stereotype/annotations ? ANNOTATION_GROUP_HEIGHT : 0)
                     + (fields.length > 0 ? fields.length × MEMBER_LINE_HEIGHT + MEMBER_GROUP_PADDING_Y : 0)
                     + (fields.length > 0 && methods.length > 0 ? DIVIDER_HEIGHT : 0)
                     + (methods.length > 0 ? methods.length × MEMBER_LINE_HEIGHT + MEMBER_GROUP_PADDING_Y : 0)
                     + (empty ? EMPTY_CLASS_HINT_HEIGHT : 0)
            → 宽度 = max(MIN_WIDTH,
                         label.length + (generics ? generics.length + 2 : 0)) × LABEL_FONT_WIDTH + LABEL_HORIZONTAL_PADDING,
                         longestMemberText.length × MEMBER_FONT_WIDTH + MEMBER_HORIZONTAL_PADDING)
      → else if isContainerNode(node):
          → 默认 SUBGRAPH_DEFAULT_WIDTH/HEIGHT（dagre 自动扩展）
      → else:
          → computeNodeSize(shape, label)（原有路径）
```

### 路径3：namespace 尺寸重算（applyCanvasChange 扩展到 classDiagram）

```
applyCanvasChange(recalculate.subgraph = true)
  → if diagramType === 'flowchart' || diagramType === 'classDiagram':  // 修改前仅 flowchart
      → recalculateSubgraphSizes(newNodes)
        → isContainerNode(node)  // 修改前 isSubgraph，不包含 class-namespace
          → 计算直接子节点包围盒 → 更新 subgraph/namespace position/width/height
```

### 路径4：dfsSerialize 顺序调整

```
serialize(canvas, diagramType)
  → blocks = []
  → 顶层 DirectionBlock（仅 metadata.direction 存在时，删除 fallback）  // 修订
  → AccTitle / AccDescription
  → dfsSerialize(undefined, 0, nodesByParent, ctx, blocks):
      → [顶层] 先产出所有 class-relation 边（移到 children 之前）  // 修订
      → 遍历 children 产出 class/note/namespace blocks
      → [删除] 原"最后产出 relation"逻辑
  → Note from metadata.classNotes (fallback)
  → ClassDef / ClassApply / Style / Click
```

---

## 接口签名

### `packages/editor/src/nodes/class/class-box-constants.ts`（新增）

```typescript
/** class-box 渲染参数共享常量（单一数据源供渲染和布局共用） */
export const CLASS_BOXConstants = {
  /** 标题高度（padding 4+4 + font 13 + 行高 1.2 ≈ 16） */
  readonly LABEL_HEIGHT: 28;
  /** 标题区垂直 padding */
  readonly LABEL_PADDING_Y: 8;
  /** 成员行高（padding 1+1 + font 13 + line-height 5） */
  readonly MEMBER_LINE_HEIGHT: 20;
  /** 成员组垂直 padding */
  readonly MEMBER_GROUP_PADDING_Y: 8;
  /** divider 高度 */
  readonly DIVIDER_HEIGHT: 1;
  /** annotation 区垂直 padding（4+2） */
  readonly ANNOTATION_PADDING_Y: 6;
  /** annotation 行高（font 11 + line-height 1.2 ≈ 14） */
  readonly ANNOTATION_LINE_HEIGHT: 14;
  /** 空类提示高度 */
  readonly EMPTY_CLASS_HINT_HEIGHT: 30;
  /** 最小宽度 */
  readonly MIN_WIDTH: 180;
  /** 标题水平 padding（12+12） */
  readonly LABEL_HORIZONTAL_PADDING: 24;
  /** 成员水平 padding（8+8） */
  readonly MEMBER_HORIZONTAL_PADDING: 16;
  /** 标题字体宽度（proportional 字体估算，对齐 shape-geometry CHAR_WIDTH=8） */
  readonly LABEL_FONT_WIDTH: 8;
  /** 成员字体宽度（monospace 字体估算，等宽精确） */
  readonly MEMBER_FONT_WIDTH: 7;
} as const;
```

**职责说明**：作为 class-box 渲染参数的单一数据源，`class-box.tsx` 渲染和 `class-box-size.ts` 计算共用，避免 magic number 双源。

### `packages/editor/src/nodes/class/class-box-size.ts`（新增）

```typescript
import type { MermaidNode } from '@mermaid2aichat/serializer';

/**
 * 估算 class-box 节点的 dagre 布局尺寸
 *
 * 算法基于 class-box.tsx 实际渲染参数（class-box-constants.ts 共享），
 * 计算 height = 标题 + annotation + members + methods + divider，
 * width = max(minWidth, labelFullWidth, longestMemberWidth)
 *
 * @param node - type='class-box' 的 MermaidNode
 * @returns 节点宽高（用于 dagre 布局输入）
 */
export function computeClassBoxSize(node: MermaidNode): { width: number; height: number };
```

### `packages/editor/src/graph-canvas-helpers.ts`（修改）

```typescript
/**
 * 计算节点的绝对坐标（累加所有祖先的 position）
 *
 * Rename 自 getSubgraphAbsolutePosition，原函数已支持任意节点，仅改名以反映语义
 */
export function getNodeAbsolutePosition(
  node: MermaidNode,
  allNodes: MermaidNode[],
): { x: number; y: number };

/**
 * 判断节点是否为容器型节点（统一判定，单一数据源）
 *
 * 容器型节点 = flowchart subgraph 或 classDiagram namespace
 * 替代原 isSubgraphNode（仅检查 data.isSubgraph）和 property-panel 内本地 isSubgraphNode
 */
export function isContainerNode(node: MermaidNode): boolean;

/**
 * 收集节点自身 + 所有后代 ID（递归遍历 parentId）
 *
 * 用于拖拽时排除自身和后代，防止形成 parentId 环
 *
 * @param nodeId - 起始节点 ID
 * @param allNodes - 画布所有节点
 * @returns 包含 nodeId 和所有后代的 Set
 */
export function collectDescendantIds(
  nodeId: string,
  allNodes: MermaidNode[],
): Set<string>;

/**
 * 在画布上找到包含指定位置的容器型节点（最深优先）
 *
 * 算法：
 *   1. 候选容器 = nodes.filter(n => isContainerNode(n) && !excludeIds.has(n.id))
 *   2. 按 getNestingDepth 降序排序（嵌套最深的优先）
 *   3. 遍历候选：计算容器绝对 boundingBox（绝对 position + width/height）
 *   4. 返回第一个包含 position 的容器
 *
 * @param nodes - 画布所有节点
 * @param position - 待检测位置（绝对坐标）
 * @param excludeIds - 排除的节点 ID 集合（拖拽节点自身+后代）
 * @returns 包含 position 的最深容器，无则 undefined
 */
export function findContainerAtPosition(
  nodes: MermaidNode[],
  position: { x: number; y: number },
  excludeIds: Set<string>,
): MermaidNode | undefined;
```

**删除**：`isSubgraphNode` 函数（统一到 `isContainerNode`，所有调用点更新）

### `packages/editor/src/graph-canvas.tsx`（修改）

```typescript
// 修改前
const handleNodeDragStop = useCallback(() => { ... }, [applyCanvasChange]);

// 修改后
const handleNodeDragStop = useCallback(
  (event: React.MouseEvent | React.TouchEvent, node: Node<MermaidNode>) => {
    // 1. 收集被拖拽节点 + 后代 ID（防循环）
    const excludeIds = collectDescendantIds(node.id, nodesRef.current);
    // 2. 计算被拖拽节点绝对中心点
    const absPos = getNodeAbsolutePosition(node.data, nodesRef.current);
    const nodeSize = node.data.type === 'class-box' 
      ? computeClassBoxSize(node.data) 
      : { width: node.width ?? 0, height: node.height ?? 0 };
    const center = { x: absPos.x + nodeSize.width / 2, y: absPos.y + nodeSize.height / 2 };
    // 3. 找目标容器
    const targetContainer = findContainerAtPosition(nodesRef.current, center, excludeIds);
    const targetParentId = targetContainer?.id ?? null;
    // 4. 与原 parentId 比较
    if (targetParentId !== (node.data.parentId ?? null)) {
      handleMoveToSubgraph(node.id, targetParentId);
    } else {
      applyCanvasChange({ nodes: nodesRef.current, recalculate: { subgraph: true, edges: true } });
    }
  },
  [applyCanvasChange, handleMoveToSubgraph]
);
```

**修改 applyCanvasChange**：
```typescript
// 修改前（行 370）
if (rec.subgraph && diagramType === 'flowchart') {

// 修改后
if (rec.subgraph && (diagramType === 'flowchart' || diagramType === 'classDiagram')) {
```

### `packages/editor/src/layouts/dagre-layout.ts`（修改）

```typescript
// getNodeSize 新增 class-box 分支
function getNodeSize(node: MermaidNode): { width: number; height: number } {
  if (isContainerNode(node)) {  // 修改前 isSubgraph，仅检查 data.isSubgraph
    return { width: SUBGRAPH_DEFAULT_WIDTH, height: SUBGRAPH_DEFAULT_HEIGHT };
  }
  if (node.type === 'class-box') {
    return computeClassBoxSize(node);  // 新增分支
  }
  return computeNodeSize(node.data.shape ?? 'rect', node.data.label ?? node.id);
}

// isSubgraph 函数替换为 isContainerNode
// recalculateSubgraphSizes 内 isSubgraph 调用全部替换为 isContainerNode
```

### `packages/serializer/src/converter/class/registry.ts`（修改）

```typescript
// dfsSerialize 调整顺序（行 933-993）
private dfsSerialize(
  parentId: string | undefined,
  depth: number,
  nodesByParent: Map<string | undefined, MermaidNode[]>,
  ctx: ClassConverterContext,
  blocks: ClassRecognizedBlock[],
): void {
  const indent = depth * 2;
  
  // [修订] 顶层入口先产出所有 class-relation 边（对齐官方示例：关系骨架在前）
  if (parentId === undefined) {
    const relationConverter = this.requireConverter('relation');
    for (const edge of ctx.getEdges()) {
      if (edge.type !== 'class-relation') continue;
      const relationBlock = relationConverter.serializeBlock(edge, ctx);
      if (relationBlock !== null) {
        blocks.push({ ...relationBlock, indent });
      }
    }
  }
  
  // 然后遍历当前层级的子节点产出 class/note/namespace blocks
  const children = nodesByParent.get(parentId) ?? [];
  for (const node of children) {
    // ... 原逻辑（namespace 递归 / class-box / class-note）
  }
  
  // [删除] 原"最后产出 relation 边"逻辑（行 980-992）
}

// serialize direction 修订（行 867）
// 修改前
const direction = metadata.direction ?? graphCanvas.direction;
// 修改后
const direction = metadata.direction;
```

### `packages/serializer/test/class/class-serializer.test.ts`（修改）

```typescript
// 修改前（行 712-723）
it('应从 canvas.direction 序列化 direction', () => {
  const canvas = createClassCanvas([createClassNode('A')], [], {}, 'TB');
  const result = serializeMermaid(canvas);
  expect(result.errors).toHaveLength(0);
  expect(result.mermaid).toContain('direction TB');
});

// 修改后：fallback 行为是缺陷，测试改为验证"无 direction 时不输出"
it('无 metadata.direction 时不输出 direction block', () => {
  const canvas = createClassCanvas([createClassNode('A')], [], {}, 'TB');
  const result = serializeMermaid(canvas);
  expect(result.errors).toHaveLength(0);
  expect(result.mermaid).not.toContain('direction');
});
```

---

## 评审检查点（参照 design-first.md §3.2）

- [x] 设计是否符合"做最对的，不做最简单的"——是，统一容器判定、提取共享常量、扩展 namespace 重算到 classDiagram 都是架构提升
- [x] 设计是否引入 fallback 掩盖缺陷——否，删除 `?? graphCanvas.direction` fallback
- [x] 设计是否破坏单一数据源——否，统一 isContainerNode，提取 class-box-constants
- [x] 设计是否保留过渡期代码——否，删除 isSubgraphNode 直接替换为 isContainerNode
- [x] 设计是否与现有架构冲突——否，复用现有 handleMoveToSubgraph、getNodeAbsolutePosition（rename）

## 架构提升点（总结）

1. **统一容器判定**：4 套定义（isSubgraphNode × 2、isSubgraph、方案新增）→ 1 套 `isContainerNode`
2. **共享渲染常量**：class-box.tsx inline style 与 class-box-size.ts magic number 双源 → `class-box-constants.ts` 单一数据源
3. **统一节点绝对坐标计算**：handleMoveToSubgraph 局部函数 + getSubgraphAbsolutePosition → `getNodeAbsolutePosition` 公共函数（rename）
4. **namespace 尺寸重算扩展**：仅 flowchart → flowchart + classDiagram
5. **删除 direction fallback**：`?? graphCanvas.direction` 掩盖编辑器强制默认值缺陷 → 仅 metadata.direction 权威源

## 验证方案

### 单元测试
```bash
pnpm --filter @mermaid2aichat/serializer test
# 验证：class-serializer.test.ts 修改后通过，无其他测试破坏
```

### 类型检查与构建
```bash
pnpm --filter @mermaid2aichat/editor typecheck && pnpm --filter @mermaid2aichat/editor build
pnpm --filter @mermaid2aichat/web-editor typecheck
pnpm --filter @mermaid2aichat/vscode-extension typecheck && pnpm --filter @mermaid2aichat/vscode-extension build
pnpm --filter @mermaid2aichat/serializer build
```

### 端到端手动验证

1. **问题1验证**：
   - 拖拽 class-box 到 namespace 范围内 → parentId 自动设置，namespace 边框扩展包含新节点
   - 拖拽 class-box 出 namespace → parentId 清除，namespace 边框收缩
   - 拖拽 namespace 节点（容器自身）→ 不应能拖入自己的后代 namespace（防循环）
   - 拖拽 flowchart 节点到 subgraph → 同样自动设置 parentId

2. **问题2验证**：
   - 粘贴用户官方示例代码 → 4 个 class-box 节点（含 members）布局后不重叠
   - 测试 `«interface»` stereotype 类 → annotation-group 高度计入，不重叠
   - 测试含 generics 类（如 `List<Item>`）→ 宽度估算正确

3. **问题3验证**：
   - 粘贴用户官方示例代码 → 序列化后输出顺序为：先关系（`Animal <|-- Duck` 等）后 class 定义
   - 原始无 direction 代码 → 序列化后无 `direction TD` 输出
   - 原始含 `direction LR` 代码 → 序列化后保留 `direction LR`

### 子 Agent 独立验证（参照 institution.md §1.14）
- 实现完成后由子 Agent 验证 10 个验证点（数据流完整性、单一数据源、无 fallback、类型一致性等）

---

## 评审记录

- **评审时间**：2026-07-06
- **评审方式**：子 Agent 独立审查（Plan agent）
- **评审结论**：发现 8 个遗漏点（循环检测、最深优先、namespace 重算、容器判定统一、annotation-group 高度、generics 宽度、magic number 双源、测试同步更新），全部已纳入设计修订
- **修订历史**：
  - 初版：3 个方案基本方向正确
  - 修订版：纳入 Plan agent 审查发现的 8 个遗漏点，新增 `class-box-constants.ts`、`collectDescendantIds`、`findContainerAtPosition`，明确删除 `isSubgraphNode`，扩展 `recalculate.subgraph` 到 classDiagram
