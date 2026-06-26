# Bug Hunt — 节点连线方向错误（Handle 位置不随 direction 变化）

> **排查时间**: 2026-06-20 09:06 ~ 2026-06-20 09:20
> **问题等级**: P1（连线方向错误影响图表可读性）
> **状态**: 待用户确认修复方案

---

## L0 现象描述

| 维度 | 内容 |
|------|------|
| **现象** | 不同 flowchart 方向下，节点连线连接点位置错误 |
| **复现条件** | 1) 创建 A → B 的两个节点 2) 切换方向为 BT/RL/LR 3) 观察连线连接点 |
| **频率** | 100% 必现 |
| **预期行为** | 连线应从 source 节点的正确方向出发，到 target 节点的正确方向接入 |

### 各方向现象对比

| 方向 | 预期连接 | 实际连接 | 状态 |
|------|---------|---------|------|
| **TD/TB** | 下节点上方 ← 上节点下方 | 下节点上方 ← 上节点下方 | ✅ 正确 |
| **BT** | 上节点下方 ← 下节点上方 | 上节点上方 ← 下节点下方 | ❌ 错误（反向） |
| **LR** | 右节点左方 ← 左节点右方 | 右节点上方 ← 左节点下方 | ❌ 错误（用了垂直 handle） |
| **RL** | 左节点右方 ← 右节点左方 | 左节点上方 ← 右节点下方 | ❌ 错误（用了垂直 handle） |

---

## L1 领域判断

| 领域 | 排查结果 |
|------|---------|
| **前端（React Flow）** | ✅ **问题领域** — 节点 Handle 位置固定，不随 direction 变化 |
| 序列化器 | ❌ 排除 — dagre 布局正确计算了节点位置（rankdir 正确映射） |
| 服务端 | ❌ 排除 — 与本问题无关 |
| 持久化 | ❌ 排除 — 与本问题无关 |
| 网络 | ❌ 排除 — 与本问题无关 |

---

## L2 模块定位

| 模块 | 排查结果 |
|------|---------|
| **mermaid-nodes.tsx** | ✅ **问题模块** — Handle 位置硬编码为 target:Top/Left, source:Bottom/Right，不随 direction 变化 |
| layout.ts | ❌ 排除 — dagre rankdir 映射正确（TB/BT/LR/RL） |
| canvas.tsx | ❌ 排除 — direction 正确传递到布局算法，但未传递到节点组件 |
| mermaid-edge.tsx | ❌ 排除 — 边渲染逻辑正常，问题在 Handle 位置 |

---

## L3 文件定位

| 文件 | 问题 |
|------|------|
| `packages/editor/src/nodes/mermaid-nodes.tsx` | L25-29: Handle 位置硬编码，不随 direction 变化 |

---

## L4 代码定位

### 问题代码：Handle 位置固定

**mermaid-nodes.tsx L25-29:**
```typescript
<Handle type="target" position={Position.Top} style={handleStyle} />
<Handle type="target" position={Position.Left} style={handleStyle} />
<ShapeRenderer ... />
<Handle type="source" position={Position.Bottom} style={handleStyle} />
<Handle type="source" position={Position.Right} style={handleStyle} />
```

**问题分析**：

1. **每个节点有 4 个 Handle，都没有设置 id**：
   - target:Top（id=null）
   - target:Left（id=null）
   - source:Bottom（id=null）
   - source:Right（id=null）

2. **边数据不指定 sourceHandle/targetHandle**（已通过 Grep 确认：serializer 和 editor 中均无 sourceHandle/targetHandle）

3. **React Flow 的 Handle 选择逻辑**：
   - 当边不指定 sourceHandle/targetHandle 时（值为 null）
   - React Flow 匹配 id 为 null 的 Handle
   - 多个同类型 Handle 都没有 id 时，**React Flow 使用第一个匹配的 Handle**
   - JSX 渲染顺序：target:Top 是第一个 target，source:Bottom 是第一个 source

4. **结果**：无论 direction 如何变化，React Flow 总是使用：
   - source:Bottom（节点的下方）
   - target:Top（节点的上方）

### 各方向错误原因

**TD 方向**（A 在上，B 在下）：
- 边 A→B：A.source:Bottom（A 下方）→ B.target:Top（B 上方）
- ✅ 正确（碰巧第一个 handle 就是正确位置）

**BT 方向**（A 在下，B 在上）：
- 边 A→B：A.source:Bottom（A 下方）→ B.target:Top（B 上方）
- A 在下方，source:Bottom 在 A 的更下方；B 在上方，target:Top 在 B 的更上方
- ❌ 连线从下节点的下方出发，绕到上节点的上方
- **应该**：A.source:Top（A 上方）→ B.target:Bottom（B 下方）

**LR 方向**（A 在左，B 在右）：
- 边 A→B：A.source:Bottom（A 下方）→ B.target:Top（B 上方）
- A 在左侧，B 在右侧，但连线用了垂直 handle
- ❌ 连线从左节点的下方出发，到右节点的上方
- **应该**：A.source:Right（A 右方）→ B.target:Left（B 左方）

**RL 方向**（A 在右，B 在左）：
- 边 A→B：A.source:Bottom（A 下方）→ B.target:Top（B 上方）
- ❌ 连线从右节点的下方出发，到左节点的上方
- **应该**：A.source:Left（A 左方）→ B.target:Right（B 右方）

---

## L5 根因分析

### 五问法

| 层级 | 问题 | 答案 |
|------|------|------|
| 1 | 为什么连线方向错误？ | React Flow 总是使用节点的第一个 Handle（target:Top, source:Bottom），不随 direction 变化 |
| 2 | 为什么总是用第一个 Handle？ | 节点有 4 个无 id 的 Handle，边不指定 sourceHandle/targetHandle（null），React Flow 匹配 id=null 的第一个 Handle |
| 3 | 为什么 Handle 位置不随 direction 变化？ | 节点组件 `MermaidNodeComponent` 硬编码了 Handle 位置，没有接收 direction 参数 |
| 4 | 为什么不接收 direction？ | 节点组件通过 `nodeTypes` 静态注册，React Flow 的 NodeProps 不包含画布级 direction 信息 |
| 5 | 如何系统性解决？ | 通过 React Context 将 direction 注入节点组件，根据 direction 动态设置 Handle 位置 |

### 根因总结

**单一根因**：节点组件 Handle 位置硬编码，不随 flowchart direction 变化。

节点组件有 4 个无 id 的 Handle（target:Top/Left, source:Bottom/Right），React Flow 总是使用第一个（target:Top, source:Bottom）。在 TD 方向下碰巧正确，但在 BT/LR/RL 方向下连线连接点错误。

### 触发条件

- flowchart 方向为 BT/LR/RL 时

### 影响范围

- BT/LR/RL 方向下连线连接点错误，影响图表可读性
- TD 方向不受影响（碰巧正确）

---

## 修复方案

### 修复思路：通过 React Context 将 direction 注入节点组件，动态设置 Handle 位置

**原则**：
- 每个 direction 只保留 1 个 target Handle 和 1 个 source Handle（避免 React Flow 选择歧义）
- Handle 不设置 id（保持与现有边数据兼容，边不指定 handle）
- 通过 React Context 传递 direction（不改变 nodeTypes 注册方式，不修改数据结构）

### 方向与 Handle 位置映射

| direction | source Handle（发出） | target Handle（接收） | 说明 |
|-----------|----------------------|----------------------|------|
| TD/TB | Bottom | Top | 上→下 |
| BT | Top | Bottom | 下→上 |
| LR | Right | Left | 左→右 |
| RL | Left | Right | 右→左 |

### 修改文件

| 文件 | 修改内容 |
|------|----------|
| `packages/editor/src/nodes/mermaid-nodes.tsx` | 消费 DirectionContext，根据 direction 动态设置 Handle 位置 |
| `packages/editor/src/canvas.tsx` | 提供 DirectionContext.Provider 包裹 ReactFlow |
| `packages/editor/src/types.ts` | 新增 DirectionContext 定义（或直接在 mermaid-nodes.tsx 中定义） |

### 修改内容

#### 1. mermaid-nodes.tsx — 消费 Context，动态设置 Handle 位置

**新增导入和 Context 定义**：
```typescript
import { createContext, useContext, memo } from 'react';
import { Handle, Position, type NodeProps, type Node } from '@xyflow/react';
import type { FlowchartDirection, MermaidShapeType, MermaidNodeData } from '@mermaid-editor/serializer';

/** 画布方向 Context — 由 Canvas 提供，节点组件消费 */
export const DirectionContext = createContext<FlowchartDirection>('TD');

/** 根据 direction 计算 source/target Handle 位置 */
function getHandlePositions(direction: FlowchartDirection): {
  source: Position;
  target: Position;
} {
  switch (direction) {
    case 'TB':
    case 'TD':
      return { source: Position.Bottom, target: Position.Top };
    case 'BT':
      return { source: Position.Top, target: Position.Bottom };
    case 'LR':
      return { source: Position.Right, target: Position.Left };
    case 'RL':
      return { source: Position.Left, target: Position.Right };
  }
}
```

**修改 MermaidNodeComponent**：
```typescript
export const MermaidNodeComponent = memo(({ data, selected }: NodeProps<MermaidFlowNode>) => {
  const shape = data.shape;
  const style = data.style;
  const stroke = style?.stroke ?? '#333';
  const fill = style?.fill ?? '#fff';
  const color = style?.color ?? '#333';

  // 从 Context 获取 direction，动态设置 Handle 位置
  const direction = useContext(DirectionContext);
  const { source: sourcePos, target: targetPos } = getHandlePositions(direction);

  return (
    <div className="mermaid-node" style={{ position: 'relative', display: 'inline-block' }}>
      <Handle type="target" position={targetPos} style={handleStyle} />
      <ShapeRenderer shape={shape} label={data.label} stroke={stroke} fill={fill} color={color} selected={selected} />
      <Handle type="source" position={sourcePos} style={handleStyle} />
    </div>
  );
});
```

**关键变化**：
- 从 4 个 Handle（target:Top/Left, source:Bottom/Right）→ 2 个 Handle（1 target + 1 source）
- Handle 位置根据 direction 动态计算
- 消除 React Flow 选择歧义（每个类型只有 1 个 Handle）

#### 2. canvas.tsx — 提供 DirectionContext

**新增导入**：
```typescript
import { DirectionContext } from './nodes/mermaid-nodes.js';
```

**包裹 ReactFlow**：
```typescript
<DirectionContext.Provider value={syncDirection}>
  <ReactFlow
    nodes={nodes}
    edges={edges}
    ...
  >
    <Background />
    <Controls />
    <MiniMap />
  </ReactFlow>
</DirectionContext.Provider>
```

---

## 修改文件清单

| 文件 | 修改内容 | 优先级 |
|------|----------|--------|
| `packages/editor/src/nodes/mermaid-nodes.tsx` | 消费 DirectionContext，动态设置 Handle 位置（4→2 个 Handle） | P0 |
| `packages/editor/src/canvas.tsx` | 用 DirectionContext.Provider 包裹 ReactFlow | P0 |

---

## 验证步骤

1. 应用修复
2. 运行 `pnpm typecheck` 确认无类型错误
3. 运行 `pnpm test` 确认测试通过
4. 构建 editor 包：`pnpm --filter @mermaid-editor/editor build`
5. 构建 webview 和 extension：
   - `pnpm --filter @mermaid-editor/vscode-extension build:webview`
   - `pnpm --filter @mermaid-editor/vscode-extension build:extension`
6. 手动验证各方向连线：
   - TD 方向：上节点下方 → 下节点上方 ✅
   - BT 方向：下节点上方 → 上节点下方 ✅
   - LR 方向：左节点右方 → 右节点左方 ✅
   - RL 方向：右节点左方 → 左节点右方 ✅
7. 验证手动拖拽创建边：从 source Handle 拉线到 target Handle 正常连接

---

## 四重验证

### 正向验证（排查→文档）
- L0 现象（BT/LR/RL 方向连线错误）→ L1 领域（前端 React Flow）→ L2 模块（mermaid-nodes.tsx）→ L3 文件（mermaid-nodes.tsx L25-29）→ L4 代码（Handle 硬编码，React Flow 用第一个）→ L5 根因（Handle 位置不随 direction 变化）

### 反向验证（文档→排查）
- 根因（Handle 位置不随 direction 变化）→ 代码（4 个无 id Handle，React Flow 用第一个 target:Top + source:Bottom）→ 文件（mermaid-nodes.tsx）→ 模块（节点组件）→ 领域（前端）→ 现象（BT/LR/RL 方向连线错误）

### 正确性验证
- 代码确认 mermaid-nodes.tsx L25-29 有 4 个无 id Handle
- Grep 确认边数据不指定 sourceHandle/targetHandle
- React Flow 文档确认：边不指定 handle 时匹配 id=null 的第一个 Handle
- dagre rankdir 映射正确（layout.ts L24-30），节点位置计算正确
- TD 方向碰巧正确（第一个 handle 就是正确位置），验证了根因分析

### 一致性验证
- 修复方案与根因一致：Handle 位置不随 direction 变化 → 通过 Context 动态设置
- 修复方案与项目原则一致：做最对的（每个方向只有正确的 Handle），不做最简单的
- 修复方案与现有架构一致：不改变数据结构，不改变 nodeTypes 注册方式，只通过 Context 注入 direction
- 修复方案向后兼容：边不指定 handle（null），Handle 不设置 id（null），匹配关系不变
