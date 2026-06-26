# 子图拖动卡顿 — 根因分析与修复方案

## 状态
[部分执行] — mermaidCode 序列化优化已实施，A* 路由优化待执行

## 背景

用户拖动子图（subgraph）节点时，画面出现明显卡顿。需要分析拖动期间每一帧的操作链路，找出性能瓶颈并修复。

---

## 每一帧的操作链路（用户拖动 subgraph 节点时）

```
React Flow mousemove
  → onNodesChange(changes)           // [1] React Flow 内部状态更新
    → setNodes(applyChanges)         // [2] nodes state 变更
      → GraphCanvasInner re-render   // [3] 整组件重渲染
        → mermaidCode useMemo 重算   // [4] ★★★ 全量/增量序列化 [已修复]
        → CodeEditor re-render       // [5] CodeMirror 重建 [已修复]
        → PropertyPanel re-render    // [6] 属性面板重渲染
        → 所有 FlowchartEdgeComponent
          → edgeResult useMemo 重算  // [7] ★★★ A* 路由重算（每条边）
        → 所有 FloatingEdgeComponent // [8] 就近连接重算
```

## 已修复项（第一轮）

| 修复 | 方式 | 效果 |
|------|------|------|
| [4] mermaidCode 每帧序列化 | isDragging ref + mermaidCodeCache，拖动期间早返回缓存值 | 拖动期间 O(1) |
| [5] CodeEditor 每帧重渲染 | React.memo 包裹 + mermaidCode 拖动期间返回同引用 | 拖动期间 0 次重渲染 |

---

## A* 路由性能分析

### 当前 A* 路由管线（每条边 × 每帧）

```
buildGrid(obstacles)          // 构建栅格
  → CELL_SIZE=20px
  → GRID_MARGIN=200px
  → 障碍物区域 1000×800px → 栅格 70×60 = 4,200 cells
  → 每个节点膨胀 OBSTACLE_PADDING=5px 后标记 blocked cells

aStarSearch(grid, start, end) // A* 搜索
  → MAX_ITERATIONS=100,000
  → 典型搜索 50~500 iterations
  → 极端情况可达上限

smoothPath(pixelPath)          // 路径平滑
  → 共线简化 + 贝塞尔圆角
  → O(path_length)，很快
```

### 性能量化

| 指标 | 数值 |
|------|------|
| 单条边 A* 耗时 | ~0.5-2ms（典型） |
| 10 条边每帧总耗时 | ~5-20ms |
| 20 条边每帧总耗时 | ~10-40ms |
| 60fps 帧预算 | 16.6ms |
| **结论** | 10+ 条边时，A* 路由本身就会造成帧丢失 |

### 拖动期间 vs 静止时的 A* 需求差异

| 需求 | 静止 | 拖动中 |
|------|------|--------|
| 路径精度 | 高（20px 栅格，精细绕行） | 低（粗略绕行即可，60px 步长用户感知不到） |
| 搜索完整性 | 必须找到路径 | 找不到可回退直连 |
| 栅格边距 | 200px（路径可绕远） | 50px（减少搜索空间） |
| 最大迭代 | 100,000 | 2,000（快速收敛或快速回退） |

---

## 修复方案：拖动期间粗栅格 A*

### 设计原则

1. **降精度不降功能** — 拖动期间仍执行 A* 路由（边仍绕开障碍物），只是用更粗的栅格
2. **视觉连续性** — 拖动期间边始终是正交路由，不会闪烁切换到 Bezier
3. **拖动结束恢复精细路由** — 松手后重算精细 A*

### 核心思路

A* 性能与栅格大小成**平方关系**。将 CELL_SIZE 从 20px 增大到 60px：

- 栅格面积缩小 **9 倍**（60/20 = 3, 3² = 9）
- A* 搜索空间缩小 **9 倍**
- 路径仍然正交、仍然绕开障碍物，只是拐点间距 60px 而非 20px
- 拖动中用户注意力在拖动操作上，不会注意到路径精度的细微差异

| 参数 | 精细路由（静止） | 粗栅格路由（拖动中） | 效果 |
|------|-----------------|-------------------|------|
| CELL_SIZE | 20px | 60px | 栅格面积 ×1/9 |
| GRID_MARGIN | 200px | 50px | 栅格面积再 ×1/4 |
| MAX_ITERATIONS | 100,000 | 2,000 | 最坏情况 50x 更快 |
| **综合加速** | — | — | **约 30-50 倍** |

### 修复项 1：buildGrid / aStarSearch 支持参数覆盖

**文件**: `packages/editor/src/edges/routing/a-star-grid.ts`

`buildGrid` 增加可选配置参数：

```typescript
export interface GridOptions {
  /** 栅格单元大小（默认 20） */
  cellSize?: number;
  /** 栅格外扩边距（默认 200） */
  margin?: number;
}

export function buildGrid(
  nodes: NodeBBox[],
  options?: GridOptions,
): {
  grid: boolean[][];
  origin: PixelPoint;
  cellSize: number;
}
```

`aStarSearch` 增加可选配置参数：

```typescript
export interface SearchOptions {
  /** 最大迭代次数（默认 100,000） */
  maxIterations?: number;
}

export function aStarSearch(
  grid: boolean[][],
  start: GridPoint,
  end: GridPoint,
  options?: SearchOptions,
): GridPoint[] | null
```

### 修复项 2：routeEdge 支持 mode 参数

**文件**: `packages/editor/src/edges/routing/index.ts`

```typescript
export type RouteMode = 'full' | 'fast';

/** 粗栅格路由配置 */
const FAST_GRID_OPTIONS: GridOptions = { cellSize: 60, margin: 50 };
const FAST_SEARCH_OPTIONS: SearchOptions = { maxIterations: 2_000 };

export function routeEdge(
  sourcePoint: PixelPoint,
  targetPoint: PixelPoint,
  obstacleNodes: NodeBBox[],
  mode?: RouteMode,
): RouteResult | null {
  if (obstacleNodes.length === 0) return null;

  const isFast = mode === 'fast';
  const gridOptions = isFast ? FAST_GRID_OPTIONS : undefined;
  const searchOptions = isFast ? FAST_SEARCH_OPTIONS : undefined;

  const { grid, origin, cellSize } = buildGrid(obstacleNodes, gridOptions);
  const start = toGridPoint(sourcePoint, origin, cellSize);
  const end = toGridPoint(targetPoint, origin, cellSize);
  const gridPath = aStarSearch(grid, start, end, searchOptions);
  if (!gridPath) return null;
  const pixelPath = gridPath.map((gp) => toPixelPoint(gp, origin, cellSize));
  const { svgPath, labelPoint } = smoothPath(pixelPath);

  return { svgPath, labelX: labelPoint.x, labelY: labelPoint.y };
}
```

### 修复项 3：DragContext + FlowchartEdgeComponent 消费

**文件**: `packages/editor/src/nodes/index.ts`

```typescript
/** 拖动状态 Context — 边组件拖动期间使用粗栅格 A* */
export const DragContext = createContext(false);
```

**文件**: `packages/editor/src/graph-canvas.tsx`

```typescript
import { DragContext } from './nodes/index.js';

// isDragging 已有 ref，改为 state 以触发 Context 更新
const [isDragging, setIsDragging] = useState(false);

const handleNodeDragStart = useCallback(() => {
  setIsDragging(true);
}, []);

const handleNodeDragStop = useCallback(
  (_event: MouseEvent | TouchEvent, node: Node) => {
    setIsDragging(false);
    // mermaidCode 缓存机制也要感知 isDragging...
    // 但我们已经用 ref 实现了 mermaidCode 跳过，需要同步
    isDraggingRef.current = false;
    ...
  },
  [...]
);

// ReactFlow 包裹 DragContext.Provider
<DragContext.Provider value={isDragging}>
  <ReactFlow ... />
</DragContext.Provider>
```

**注意**：isDragging 需要同时是 **state**（驱动 DragContext 重渲染边组件）和 **ref**（mermaidCode useMemo 内部读取不触发额外重渲染）。解决方案：维护一个 state + 一个 ref，state 驱动 Context，ref 驱动 useMemo 早返回。

```typescript
const [isDraggingState, setIsDraggingState] = useState(false);
const isDraggingRef = useRef(false);

const handleNodeDragStart = useCallback(() => {
  isDraggingRef.current = true;
  setIsDraggingState(true);
}, []);

const handleNodeDragStop = useCallback(
  (_event: MouseEvent | TouchEvent, node: Node) => {
    isDraggingRef.current = false;
    setIsDraggingState(false);
    ...
  },
  [...]
);

// mermaidCode useMemo 中用 isDraggingRef.current
// DragContext.Provider 中用 isDraggingState
```

**文件**: `packages/editor/src/edges/flowchart/flowchart-edge.tsx`

```typescript
import { DragContext } from '../../nodes/index.js';

export const FlowchartEdgeComponent = memo(function FlowchartEdgeComponent({...}) {
  const isDragging = useContext(DragContext);
  ...

  const edgeResult = useMemo(() => {
    if (source === target) return null;
    if (!sourceNode || !targetNode) return null;

    const sourceCenter = getNodeCenter(sourceNode);
    const targetCenter = getNodeCenter(targetNode);
    const sourceConn = getBoundaryConnectionPoint(sourceNode, targetCenter);
    const targetConn = getBoundaryConnectionPoint(targetNode, sourceCenter);

    const allNodes = getNodes();
    const obstacles = allNodes
      .filter((n) => n.id !== source && n.id !== target)
      .map((n) => ({
        x: n.position.x,
        y: n.position.y,
        width: n.measured?.width ?? n.width ?? 0,
        height: n.measured?.height ?? n.height ?? 0,
      }));

    // 拖动期间使用粗栅格 A*，静止时使用精细 A*
    const route = routeEdge(
      { x: sourceConn.x, y: sourceConn.y },
      { x: targetConn.x, y: targetConn.y },
      obstacles,
      isDragging ? 'fast' : undefined,
    );

    if (route) {
      return { type: 'routed' as const, ...route };
    }

    return { type: 'bezier' as const, ... };
  }, [isDragging, getNodes, source, target, sourceNode, targetNode]);
});
```

---

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/editor/src/edges/routing/a-star-grid.ts` | 修改 | buildGrid/aStarSearch 支持可选参数覆盖 | editor |
| `packages/editor/src/edges/routing/index.ts` | 修改 | routeEdge 支持 mode 参数，fast 模式使用粗栅格 | editor |
| `packages/editor/src/nodes/index.ts` | 修改 | 新增并导出 DragContext | editor |
| `packages/editor/src/graph-canvas.tsx` | 修改 | isDragging state+ref 双写 + DragContext.Provider | editor |
| `packages/editor/src/edges/flowchart/flowchart-edge.tsx` | 修改 | 消费 DragContext，拖动时传 mode='fast' | editor |

## 调用路径

### 拖动期间（优化后）

```
React Flow mousedown
  → onNodeDragStart → isDraggingRef=true + setIsDraggingState(true)
React Flow mousemove (每帧)
  → onNodesChange → setNodes (位置更新)
    → GraphCanvasInner re-render
      → mermaidCode useMemo → isDraggingRef.current === true → 返回缓存值 ✅
      → CodeEditor → code 引用不变 → memo 跳过重渲染 ✅
      → FlowchartEdgeComponent → isDragging=true → routeEdge(..., 'fast') ✅
        → buildGrid(cellSize=60, margin=50) → 栅格面积 ×1/9~1/36 ✅
        → aStarSearch(maxIterations=2000) → 快速收敛或快速回退 ✅
        → smoothPath → 仍为正交路由+贝塞尔圆角 ✅
```

### 拖动结束后（优化后）

```
React Flow mouseup
  → onNodeDragStop → isDraggingRef=false + setIsDraggingState(false)
    → applyCanvasChange (重算子图/边)
      → setNodes + setEdges
        → mermaidCode useMemo → isDraggingRef=false → 正常序列化 ✅
        → FlowchartEdgeComponent → isDragging=false → routeEdge(..., 'full') ✅
          → buildGrid(cellSize=20, margin=200) → 精细栅格 ✅
          → aStarSearch(maxIterations=100000) → 完整搜索 ✅
```

## 接口签名

### 新增

```typescript
// a-star-grid.ts
export interface GridOptions {
  cellSize?: number;   // 默认 20
  margin?: number;     // 默认 200
}

export interface SearchOptions {
  maxIterations?: number;  // 默认 100,000
}

// routing/index.ts
export type RouteMode = 'full' | 'fast';

// nodes/index.ts
export const DragContext: React.Context<boolean>;
```

### 修改

```typescript
// a-star-grid.ts
export function buildGrid(nodes: NodeBBox[], options?: GridOptions): { grid, origin, cellSize }
export function aStarSearch(grid: boolean[][], start: GridPoint, end: GridPoint, options?: SearchOptions): GridPoint[] | null

// routing/index.ts
export function routeEdge(sourcePoint, targetPoint, obstacleNodes, mode?: RouteMode): RouteResult | null

// flowchart-edge.tsx
// edgeResult useMemo 增加 isDragging 依赖，调用 routeEdge 时传入 mode
```

## 评审记录

- 待用户确认
