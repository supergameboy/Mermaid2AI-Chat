# 子图渲染修复（subgraph-render-fix）

## 状态
[已执行]

## 背景

Fix 1（之前会话实施的子图样式应用）在 [subgraph-node.tsx](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/editor/src/nodes/flowchart/subgraph-node.tsx) 中给 subgraph 容器 div 添加了不透明 `backgroundColor: bgColor`（第 108 行）。结合 [styles.css](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/editor/src/styles.css) 第 472-479 行的容器 z-index 设置，导致两个问题：

### 问题1：subgraph 内部边视觉不可见
- 用户设置 `style X fill:#e1f5fe` 后，subgraph 容器 div 有不透明背景色
- `.react-flow__edges { z-index: 0 }` 和 `.react-flow__nodes { z-index: 1 }` 各自创建独立 stacking context
- subgraph 的不透明背景（在 nodes 层）遮盖了 edges 层的边
- 现有 `pointer-events: none` 让点击穿透到 edges（点击能定位、编辑面板正确显示"边属性"），但视觉仍被遮盖

### 问题2：多层嵌套的子图样式没渲染
- **不是**外层 subgraph 遮盖内层 subgraph：React Flow 12 的 `calculateChildXYZ` 源码确保子节点 z-index > 父节点（`z: parentZ >= childZ ? parentZ + 1 : childZ`），内层 subgraph 始终在外层之上
- **真实根因与问题1相同**：容器 z-index 破坏了 React Flow 12 的 EdgeWrapper 自动提升子图内边 z-index 的机制
- React Flow 12 官方行为：*"edges connected to a node with a parent are rendered above nodes"*（EdgeWrapper 给连接有 parent 节点的边设置高 inline z-index）
- 项目的容器 z-index 把整个 edges 容器锁在 nodes 容器之下，EdgeWrapper 设置的 inline z-index 在 `.react-flow__edges` 的 stacking context 内部失效，无法穿越容器边界
- 多层嵌套场景下，所有 subgraph 的不透明背景共同遮盖了 edges 层的所有边

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/editor/src/styles.css` | 修改 | 移除 `.react-flow__edges` 和 `.react-flow__nodes` 的 z-index 规则（第 472-479 行），恢复 React Flow 12 默认层叠机制 | packages/editor |

**不修改** `subgraph-node.tsx`：Fix 1 的不透明背景在移除容器 z-index 后可保留，因为 React Flow 12 的 EdgeWrapper 会自动提升子图内边的 z-index 到节点之上。

## 调用路径

### 数据流（不变）
```
MermaidNode.data.style
  → SubgraphNodeComponent 读取 data.style.fill
  → 应用到容器 div backgroundColor（Fix 1 保留）
```

### 视觉层叠（修复前 — 问题根因）
```
viewport
├── .react-flow__edges { z-index: 0 }  ← 创建独立 stacking context (SC-Edges)
│   └── 所有边（含子图内边）被锁在 SC-Edges 内，inline z-index 无法穿越
└── .react-flow__nodes { z-index: 1 }  ← 创建独立 stacking context (SC-Nodes)
    └── subgraph 不透明背景遮盖 SC-Edges 内的所有边
```

### 视觉层叠（修复后 — React Flow 12 默认机制）
```
viewport（单一 stacking context，无容器 z-index 干扰）
├── .react-flow__edges（无 z-index，不创建 stacking context）
│   ├── 普通边（z-index: 0，在节点之下，合理）
│   └── 子图内边（EdgeWrapper 提升 inline z-index，在节点之上，可见）✓
└── .react-flow__nodes（无 z-index，不创建 stacking context）
    ├── .react-flow__node-subgraph（calculateChildXYZ 计算 z-index，DOM 顺序在 edges 之后）
    │   └── .mermaid-subgraph（backgroundColor 保留，但不遮盖已提升的子图内边）
    └── .react-flow__node-default（z-index 高于 subgraph，DOM 顺序在 subgraph 之后）
```

### 层叠顺序（修复后）
```
普通边 (z-index: 0)
  < subgraph 节点 (z-index: 0, DOM 顺序在 edges 之后)
  < 子图内边 (EdgeWrapper 提升 z-index)
  < 普通节点 (z-index: 1, calculateChildXYZ 确保子节点 > 父节点)
```

## 接口签名

无新增/修改公共 API，仅删除 2 条 CSS 规则。

### 具体修改
```css
/* 删除以下两行（styles.css 第 472-479 行）*/
.react-flow__edges {
  z-index: 0;
}
.react-flow__nodes {
  z-index: 1;
}
```

## 评审检查点

- [x] 设计符合「做最对的，不做最简单的」：移除冗余的自定义 z-index，恢复 React Flow 12 内置的层叠机制，而非用 z-index: -1 背景层等 hack 绕行
- [x] 设计不引入 fallback 掩盖缺陷：直接删除问题代码，不增加新逻辑
- [x] 设计不破坏单一数据源：styles.css 仍是样式单一数据源
- [x] 设计不保留过渡期代码：直接到位
- [x] 设计与现有架构无冲突：恢复 React Flow 12 默认行为，符合框架设计意图

## 子 Agent 验证结论

子 Agent 通过查阅 React Flow 12 源码（`packages/system/src/utils/store.ts`）和官方文档确认：

1. **`calculateChildXYZ` 机制**：`z: parentZ >= childZ ? parentZ + 1 : childZ`，确保子节点 z-index > 父节点，内层 subgraph 不会被外层遮盖
2. **EdgeWrapper 自动提升机制**：连接有 parent 节点的边会被设置高 inline z-index，提升到节点之上
3. **项目使用的 zIndexMode**：未设置，使用默认 'basic' 模式（`ROOT_PARENT_Z_INCREMENT` 不生效）
4. **方案 b（z-index: -1 背景层）无效**：`.react-flow__node` 由 NodeWrapper 设置 `position: absolute` + inline `z-index: 0`，创建独立 stacking context，z-index: -1 无法穿透
5. **推荐方案**：仅移除容器 z-index，恢复 React Flow 12 默认机制

## 验证计划

1. 类型检查：`pnpm --filter @mermaid2aichat/editor typecheck`
2. 单元测试：`pnpm --filter @mermaid2aichat/editor exec vitest run`
3. 手动验证（用户）：
   - 测试问题1：设置 `style X fill:#e1f5fe`，确认 subgraph 内部边可见
   - 测试问题2：多层嵌套 subgraph，确认内层 subgraph 样式正确渲染
   - 回归：普通边、跨 subgraph 边、选中状态、拖拽交互

## 评审记录

- 评审时间：2026-07-02
- 评审结论：用户确认通过
- 子 Agent 验证：已完成（React Flow 12 源码 + 官方文档分析）

## 实施结果（2026-07-02 20:35）

- 修改文件：`packages/editor/src/styles.css`（删除第 472-479 行的两条 z-index 规则，替换为说明注释）
- 不修改：`packages/editor/src/nodes/flowchart/subgraph-node.tsx`（Fix 1 的不透明背景保留）
- 验证结果：
  - typecheck ✓ 通过
  - 单元测试 ✓ 443/443 通过（17 test files）
- 待用户手动验证：问题1（subgraph 内部边可见）、问题2（多层嵌套 subgraph 样式渲染）
