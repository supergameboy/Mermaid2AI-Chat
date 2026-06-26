# A* 正交栅格边路由 设计文档

## 状态
[已执行]

## 背景
当前边渲染使用 React Flow 内置的 `getBezierPath` / `getSmoothStepPath` / `getStraightPath`，端点直连，不感知中间节点。同时存在三套手工避让补丁——并行边偏移、双向边翻转、回路边绕行。A* 路径规划天然覆盖这些场景，旧机制成为死代码，必须一并清除。

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/editor/src/edges/routing/a-star-grid.ts` | 新增 | 栅格构建 + A* 搜索核心算法 | editor |
| `packages/editor/src/edges/routing/path-smoother.ts` | 新增 | 路径点简化 + 贝塞尔曲线圆角平滑 | editor |
| `packages/editor/src/edges/routing/index.ts` | 新增 | 统一 `routeEdge()` API，组合栅格搜索 + 平滑 | editor |
| `packages/editor/src/edges/flowchart/flowchart-edge.tsx` | 修改 | 集成 `routeEdge()` + 删除并行边偏移/双向边翻转/回路边连接方向 | editor |
| `packages/editor/src/layouts/dagre-layout.ts` | 修改 | 删除 `calculateBackEdgePositions()` + 回路边标记 + 简化 `recalculateEdgePaths` 为仅 `markSelfLoopEdges` | editor |
| `packages/editor/src/graph-canvas.tsx` | 修改 | 更新 `recalculateEdgePaths` → `markSelfLoopEdges` 的 import 和调用 | editor |

## 调用路径

```
用户移动节点 / 布局变更 / 初始渲染
  → FlowchartEdgeComponent (React Flow 渲染每条边)
    → routeEdge(sourcePos, targetPos, allNodes, sourceId, targetId)
      → buildGrid(obstacleNodes) → Grid (二维布尔数组)
        → 遍历所有非 endpoint 节点
        → 膨胀节点包围盒 (+5px padding)
        → 标记对应栅格 cell 为 blocked
      → aStarSearch(grid, start, end) → GridPoint[]
        → 4 方向移动（上/下/左/右）
        → Manhattan 启发式
        → 二叉堆优先队列
      → 成功？
        → smoothPath(waypoints) → 共线简化 + Q 贝塞尔圆角 → SVG path
        → 渲染正交路由路径
      → 失败 / 自环边 / 不可见线？
        → 回退 getBezierPath() 直接连线
```

## 旧避让机制清除清单

| 旧机制 | 所在文件 | 行号 | A* 如何覆盖 | 操作 |
|--------|---------|------|------------|------|
| 并行边偏移 (PARALLEL_EDGE_SPACING) | `flowchart-edge.tsx` | 219-257 | 不同 target 的边 A* 自然走不同路径；同源同目标的重复边极少见，回退 Bezier | 删除 |
| 双向边翻转 (flipPosition) | `flowchart-edge.tsx` | 177-191 | A* 分别搜索两条边的路径，自然不交叉 | 删除 |
| 回路边连接方向覆盖 (layoutSourcePosition/TargetPosition) | `flowchart-edge.tsx` | 161-175, 196-216 | A* 不依赖预计算连接方向 | 删除，改用 `getBoundaryConnectionPoint` 动态计算 |
| `calculateBackEdgePositions()` | `dagre-layout.ts` | 315-337 | A* 自行路由，不区分正反向边 | 删除函数 |
| 回路边标记 (isBackEdge/sourcePosition/targetPosition) | `dagre-layout.ts` | 250-295 | A* 不需要这些标记 | 删除 |
| `recalculateEdgePaths` 回路边部分 | `dagre-layout.ts` | 563-701 | A* 运行时计算，不需要预标记 | 简化为 `markSelfLoopEdges`，仅保留 `isSelfLoop` |

## 接口签名

### a-star-grid.ts

```typescript
/** 栅格坐标点 */
interface GridPoint { row: number; col: number; }

/** 像素坐标点 */
interface PixelPoint { x: number; y: number; }

/** 节点包围盒（像素坐标系） */
interface NodeBBox { x: number; y: number; width: number; height: number; }

/** 构建障碍物栅格 */
function buildGrid(
  nodes: NodeBBox[],
  cellSize: number,
  padding: number,
): {
  grid: boolean[][];
  origin: PixelPoint;
  rows: number;
  cols: number;
};

/** A* 搜索最短路径 */
function aStarSearch(
  grid: boolean[][],
  start: GridPoint,
  end: GridPoint,
): GridPoint[] | null;

/** 像素 → 栅格 */
function toGridPoint(point: PixelPoint, origin: PixelPoint, cellSize: number): GridPoint;

/** 栅格 → 像素（cell 中心） */
function toPixelPoint(gp: GridPoint, origin: PixelPoint, cellSize: number): PixelPoint;
```

### path-smoother.ts

```typescript
/** 移除冗余共线路径点 */
function simplifyCollinear(points: PixelPoint[]): PixelPoint[];

/** 路径平滑：共线简化 + Q 贝塞尔圆角 → SVG path */
function smoothPath(
  waypoints: PixelPoint[],
  cornerRadius: number,
): {
  svgPath: string;
  labelPoint: PixelPoint;
};
```

### index.ts

```typescript
interface RouteResult {
  svgPath: string;
  labelX: number;
  labelY: number;
}

function routeEdge(
  sourcePoint: PixelPoint,
  targetPoint: PixelPoint,
  obstacleNodes: NodeBBox[],
): RouteResult | null;
```

### dagre-layout.ts 修改

```typescript
// 删除: calculateBackEdgePositions()
// 删除: layoutWithDagre 中回路边标记逻辑 (lines 250-295)
// 重命名: recalculateEdgePaths → markSelfLoopEdges
//   仅保留 isSelfLoop 标记，删除所有 isBackEdge/sourcePosition/targetPosition 逻辑

function markSelfLoopEdges(edges: MermaidEdge[]): MermaidEdge[];
```

### graph-canvas.tsx 修改

```typescript
// import 更新:
//   recalculateEdgePaths → markSelfLoopEdges
// 调用处更新:
//   recalculateEdgePaths(newNodes, currentEdges, directionRef.current)
//   → markSelfLoopEdges(currentEdges)
//   不再需要传 nodes 和 direction 参数
```

### flowchart-edge.tsx 修改

```typescript
// 删除:
//   - PARALLEL_EDGE_SPACING 并行边偏移 (lines 219-257)
//   - flipPosition 双向边翻转 (lines 177-191)
//   - 回路边 layoutPosition 覆盖 (lines 161-175, 196-216)
//   - adjustedSourceX/Y, finalSourcePosition 等中间变量
// 保留:
//   - getBoundaryConnectionPoint（动态计算连接边界）
//   - getBoundaryPointByPosition（布局指定方向时使用）

// 新增:
//   - routeEdge() 调用 → 成功用正交路径，失败回退 Bezier
//   - 源/目标点直接从 getBoundaryConnectionPoint 获取
```

## 核心算法细节

### 栅格参数
| 参数 | 值 | 说明 |
|------|-----|------|
| `CELL_SIZE` | 20px | 栅格单元格大小 |
| `OBSTACLE_PADDING` | 5px | 节点障碍物膨胀边距 |
| `CORNER_RADIUS` | 8px | 贝塞尔圆角半径 |

### A* 算法
- **状态空间**: 栅格上所有非 blocked cell
- **移动**: 4 方向（上/下/左/右），每步 cost = 1
- **启发式**: Manhattan 距离 `|dr| + |dc|`
- **优先队列**: 二叉堆（最小 f = g + h）
- **终止**: 到达目标 cell 或队列空（不可达）

### 路径平滑
1. **共线简化**: 移除三连续点中直线可穿过的中间点
2. **贝塞尔圆角**: 每个转角处用二次贝塞尔 `Q` 替换直角
   - 转角前后各缩进 `cornerRadius` 距离
   - 转角点作为贝塞尔控制点

## 约束与边界条件

1. **仅 flowchart 启用**: 其他图类型不启用路径规划
2. **自环边不路由**: source === target → React Flow 内置自环渲染
3. **不可见线不路由**: invisible 样式边直接 return null
4. **回退策略**: 路径规划失败 → 回退 `getBezierPath()` 直连
5. **不修改数据模型**: 路由结果仅用于渲染，不持久化到 CanvasState
6. **旧避让机制全量清除**: 不留过渡期代码，不留 dead code

## 评审记录
- 评审时间：待评审
- 评审结论：待确认
- 修订历史：
  - 初版
  - v2: 增加旧避让机制清除清单（并行边偏移/双向边翻转/回路边绕行）
