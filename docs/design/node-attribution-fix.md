# 节点归属 Bug 修复设计文档

## 状态
[已执行]

## 背景

### 问题描述

用户反馈：当节点 B 在 `subgraph Start` 中带形状定义（`A[获取当前时间] --> B[收集用户初步想法]`），随后在 `subgraph L0` 中作为裸引用出现（`B --> C[识别设计决策点]`）时，B 被错误归属到 L0 而非 Start。

用户进一步指出：即使 B 的形状定义在 L0 中（Start 中只有 `A --> B` 裸引用），Mermaid 官方语义也是把 B 归属到 Start —— 因为 B 首次被提及（addVertex 调用）发生在 Start 的作用域内。

### 证据

调试脚本 `temp/debug-node-attribution.mts` 输出：

```
=== 1. Recognizer 输出 ===
  [subgraph-open] id=Start
  [vertex] nodeId=A, label=获取当前时间, shape=rect
  [vertex] nodeId=B, label=收集用户初步想法, shape=rect    ← Start 作用域，带形状
  [edge] A --> B
  [subgraph-close] id=Start
  [subgraph-open] id=L0
  [vertex] nodeId=B, label=undefined, shape=undefined       ← L0 作用域，裸引用（无形状）
  [vertex] nodeId=C, label=识别设计决策点, shape=rect
  [edge] B --> C
  [subgraph-close] id=L0

=== 3. Converter 输出 ===
  node id=B, parentId=L0, label=收集用户初步想法, shape=rect  ← BUG: parentId 应为 Start

=== 5. Assembler 输出 ===
flowchart TB
subgraph Start[开始]
  A[获取当前时间]
  A --> B
end
subgraph L0[L0 初步想法（概念级）]
  B[收集用户初步想法]    ← BUG: B 应在 Start 中
  C[识别设计决策点]
  B --> C
end
```

### 根因分析

Mermaid 的 `addVertex` 函数对重复 nodeId 采用"首次归属 + 后续更新属性"语义：
- 首次调用 `addVertex(id)` → 创建节点，归属当前 subgraph
- 后续调用 `addVertex(id)` → 节点已存在，仅更新 label/type 等属性，**不改变 subgraph 归属**

我们的 Recognizer 正确镜像了这一行为：`A --> B[收集用户初步想法]` 在 Start 中触发 `addVertex(B, label, 'square')`，`B --> C` 在 L0 中触发 `addVertex(B)`（裸 idString，无形状）。Recognizer 产出两个 VertexBlock 是正确的。

**Bug 在 Converter 的 `mergeNode` 函数**（`registry.ts:180-199`）：

```typescript
function mergeNode(existing: MermaidNode, incoming: MermaidNode): MermaidNode {
  // ...
  for (const key of Object.keys(incomingRecord)) {
    if (key === 'data' || key === 'id') {
      continue;
    }
    const value = incomingRecord[key];
    if (value !== undefined) {
      mergedTop[key] = value;  // ← parentId 被覆盖：Start → L0
    }
  }
  // ...
}
```

`vertex-converter.ts:75-77` 对每个 VertexBlock 都设置 `parentId = context.currentParent()`（包括裸引用 VertexBlock）。当 L0 中的裸引用 VertexBlock(B) 注册时，`mergeNode` 用 incoming 的 `parentId: 'L0'` 覆盖了 existing 的 `parentId: 'Start'`。

label/shape 正确保留的原因：`vertex-converter.ts:59-60` 对 undefined 的 label/shape 不设 key，`mergeNodeData` 不会触及它们。

### Mermaid 官方语义

Mermaid 官方 `addSubGraph` 通过 `list.flat()` 提取 subgraph 内的节点 ID 列表，但节点的 subgraph 归属由 `addVertex` 的首次调用决定。`addVertex` 内部：

```javascript
if (id in vertices) {
  // 已存在 — 仅更新 text/type（如果提供了新值），不改变 subgraph 归属
  if (text !== undefined) { vertices[id].text = text; }
  if (type !== undefined) { vertices[id].type = type; }
} else {
  // 新建 — 归属当前 subgraph
  vertices[id] = { id, text, type, ... };
}
```

**结论**：parentId 必须是"首次定义生效"（first-wins），而非"后定义覆盖"（incoming-wins）。

## 修复方案

### 核心思路

在 `mergeNode` 中，将 `parentId` 从"incoming 非 undefined 覆盖"改为"首次定义生效"（first-wins）—— 一旦节点已注册（无论 parentId 是否存在），后续注册的 parentId 不再覆盖。

这与 Mermaid 官方 `addVertex` 语义一致：首次 addVertex 确定归属，后续 addVertex 仅更新属性。

### 方案对比

| 方案 | 可行性 | 优点 | 缺点 |
|------|--------|------|------|
| **A. Recognizer 不产出裸引用 VertexBlock** | ✗ | 减少 block 数量 | 破坏 Mermaid 语义镜像。用户场景2（Start 中 `A --> B` 裸引用，L0 中 `B[label]` 带形状）会失败：B 在 Start 中不注册 → 首次注册在 L0 → B 归属 L0（错误） |
| **B. vertex-converter 不为裸引用设置 parentId** | ✗ | 简单 | 同方案A问题：裸引用不带 parentId → 首次注册无 parentId（top-level）→ 后续带形状注册覆盖 parentId → 归属错误 |
| **C. mergeNode 中 parentId 首次定义生效**（推荐） | ✓ | 对齐 Mermaid 官方语义，最小改动，覆盖所有场景 | 无 |

**方案 A/B 的致命缺陷**：它们无法处理用户的第二个场景（裸引用在先，带形状定义在后）。只有方案 C（first-wins）能同时正确处理：
- 场景1：带形状定义在先（Start），裸引用在后（L0）→ first-wins: Start ✓
- 场景2：裸引用在先（Start），带形状定义在后（L0）→ first-wins: Start ✓，label/shape 从 L0 更新 ✓

### 边界场景验证

| 场景 | 首次注册 | 后续注册 | first-wins 结果 | Mermaid 官方 | 一致？ |
|------|---------|---------|----------------|-------------|--------|
| 带形状在 subgraph A，裸引用在 subgraph B | parentId=A | parentId=B | A | A | ✓ |
| 裸引用在 subgraph A，带形状在 subgraph B | parentId=A | parentId=B | A | A | ✓ |
| 顶层定义，subgraph 内引用 | 无 parentId | parentId=B | 顶层 | 顶层 | ✓ |
| subgraph 内定义，顶层引用 | parentId=A | 无 parentId | A | A | ✓ |
| 两个 subgraph 都带形状定义 | parentId=A | parentId=B | A | A | ✓ |

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/src/converter/registry.ts` | 修改 | `mergeNode` 排除 parentId 覆盖（first-wins） | serializer/converter |
| `packages/serializer/test/flowchart/node-attribution.test.ts` | 新增 | 回归测试：跨 subgraph 节点归属 | serializer/test |

## 调用路径

### 修复前的 parentId 数据流（BUG）

```
Recognizer:
  Start 作用域: addVertex(B, label, shape) → VertexBlock(B, label, shape)
  L0 作用域:   addVertex(B)               → VertexBlock(B, undefined, undefined)

Converter:
  SubgraphOpen(Start) → pushParent('Start')
  VertexBlock(B, label, shape) → registerNode(B, parentId='Start')
    → B 不存在 → 创建: {id:'B', parentId:'Start', data:{label, shape}}
  SubgraphClose(Start) → popParent()
  SubgraphOpen(L0) → pushParent('L0')
  VertexBlock(B, undefined, undefined) → registerNode(B, parentId='L0')
    → B 已存在 → mergeNode(existing, incoming)
    → parentId: 'Start' → 'L0'  ← BUG: 被覆盖
    → data.label: 保留 '收集用户初步想法'  ← 正确: incoming 无 label key
    → data.shape: 保留 'rect'  ← 正确: incoming 无 shape key
```

### 修复后的 parentId 数据流

```
Converter:
  SubgraphOpen(Start) → pushParent('Start')
  VertexBlock(B, label, shape) → registerNode(B, parentId='Start')
    → B 不存在 → 创建: {id:'B', parentId:'Start', data:{label, shape}}
  SubgraphClose(Start) → popParent()
  SubgraphOpen(L0) → pushParent('L0')
  VertexBlock(B, undefined, undefined) → registerNode(B, parentId='L0')
    → B 已存在 → mergeNode(existing, incoming)
    → parentId: 'Start'（保留，first-wins）  ← 修复: 不覆盖
    → data.label: 保留 '收集用户初步想法'  ← 正确
    → data.shape: 保留 'rect'  ← 正确
```

## 接口签名

### `registry.ts` — `mergeNode` 行为变更（签名不变）

```typescript
/**
 * 决策17：合并两个 MermaidNode
 *
 * id 是主键，永不变化。
 * data 字段通过 mergeNodeData 深层合并（incoming 非 undefined 字段覆盖 existing）。
 * parentId 首次定义生效（first-wins），对齐 Mermaid 官方 addVertex 语义 ——
 *   节点的 subgraph 归属由首次 addVertex 调用决定，后续 addVertex 仅更新属性不改变归属。
 * 其他顶层可选字段（extent/selected 等）按 incoming 非 undefined 覆盖。
 */
function mergeNode(existing: MermaidNode, incoming: MermaidNode): MermaidNode {
  const incomingRecord = incoming as unknown as Record<string, unknown>;
  const existingRecord = existing as unknown as Record<string, unknown>;
  const mergedTop: Record<string, unknown> = { ...existingRecord };

  for (const key of Object.keys(incomingRecord)) {
    if (key === 'data' || key === 'id' || key === 'parentId') {
      continue; // data 单独处理，id 保持 existing，parentId 首次定义生效
    }
    const value = incomingRecord[key];
    if (value !== undefined) {
      mergedTop[key] = value;
    }
  }

  const result = mergedTop as unknown as MermaidNode;
  result.id = existing.id;
  result.data = mergeNodeData(existing.data, incoming.data);
  return result;
}
```

**变更点**：第 186 行 `if (key === 'data' || key === 'id')` → `if (key === 'data' || key === 'id' || key === 'parentId')`

## 评审检查点

- [x] 设计符合「做最对的，不做最简单的」— 对齐 Mermaid 官方 addVertex 语义，而非简单跳过裸引用
- [x] 设计不引入 fallback 掩盖缺陷 — 直接修复 mergeNode 的 parentId 覆盖逻辑
- [x] 设计不破坏单一数据源 — parentId 仍由 Converter 的 parentStack 唯一确定，mergeNode 仅控制是否覆盖
- [x] 设计不保留过渡期代码 — 直接到位
- [x] 设计与现有架构无冲突 — 仅修改 mergeNode 的字段过滤逻辑，不影响其他字段合并
- [x] 覆盖用户两个场景 — 带形状在先 / 裸引用在先，first-wins 均正确
- [x] 已通过调试脚本验证根因 — `temp/debug-node-attribution.mts` 确认 B 的 parentId 被覆盖

## 风险与验证

### 风险
1. **现有测试回归**：如果有测试依赖"后定义覆盖 parentId"的行为，会失败。需运行全量测试确认。
2. **subgraph 节点合并**：subgraph 节点也通过 registerNode 注册，mergeNode 同样适用。但 subgraph 节点的 id 唯一（不会重复注册），不受影响。

### 验证计划
1. 新增 `node-attribution.test.ts`：
   - 场景1：带形状定义在 Start，裸引用在 L0 → B 归属 Start
   - 场景2：裸引用在 Start，带形状定义在 L0 → B 归属 Start
   - 场景3：顶层定义，subgraph 内引用 → 节点保持顶层
   - 场景4：多重嵌套 + 跨 subgraph 引用
2. 运行全量 `pnpm --filter @mermaid2aichat/serializer test`：无回归
3. 用 `temp/原代码.md` 做 round-trip 验证：B 在 Start 中，结构正确
4. 多重嵌套 + 编辑功能验证（对齐用户要求）

## 实施记录

### 实施结果
- [x] `registry.ts:189` — `mergeNode` 字段过滤条件加入 `parentId`（first-wins）
- [x] `registry.ts:173-181` — 更新注释，说明 parentId 首次定义生效语义
- [x] `test/flowchart/node-attribution.test.ts` — 新增 21 个测试用例
- [x] 全量 947 测试通过（原 926 + 新增 21），无回归
- [x] 全项目 typecheck 通过（serializer/editor/server/vscode-extension/web-editor）
- [x] 原代码 round-trip 验证：B[收集用户初步想法] 正确归属 Start
- [x] 用户场景2 验证：裸引用在 Start，带形状在 L0 → B 归属 Start ✓
- [x] 编辑操作 round-trip 稳定性验证：添加/删除/修改节点/子图/连接，全部通过

### 测试覆盖详情（21 用例）

**节点归属场景（7 用例）**：
1. 场景1：带形状定义在 Start，裸引用在 L0 → B 归属 Start ✓
2. 场景2：裸引用在 Start，带形状定义在 L0 → B 归属 Start ✓
3. 场景3：顶层定义，subgraph 内引用 → 节点保持顶层 ✓
4. 场景4：subgraph 内定义，顶层引用 → 节点保持 subgraph 归属 ✓
5. 场景5：多重嵌套 + 跨 subgraph 引用 ✓
6. 场景6：同一节点在三个 subgraph 中引用 → 归属第一个 ✓
7. round-trip 后节点归属保持正确 ✓

**编辑操作 round-trip 稳定性（12 用例）**：
8. 添加节点 ✓
9. 添加子图 ✓
10. 添加连接 ✓
11. 删除节点（含相关边）✓
12. 删除子图（含内部节点和边）✓
13. 删除连接 ✓
14. 修改节点 label ✓
15. 修改节点 shape（rect → diamond）✓
16. 修改子图 label ✓
17. 更改连接（B --> C 改为 B --> A）✓
18. 综合操作（添加节点 + 添加连接 + 修改标签）✓
19. 多重嵌套编辑（3层嵌套 + 跨层引用）✓

**原代码完整验证（2 用例）**：
20. B[收集用户初步想法] 应归属 Start subgraph（含 ModuleA/ModuleB 嵌套）✓
21. 原代码全量 round-trip：5个平级顶层 subgraph + 2个嵌套 ✓
