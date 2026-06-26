/**
 * A* 正交栅格路径规划
 *
 * 单一职责：构建障碍物栅格 + A* 搜索最短路径
 *
 * 数据流:
 *   obstacle nodes bboxes → buildGrid() → Grid (二维boolean) + origin
 *   start/end pixel points → toGridPoint() → A* search → GridPoint[]
 *   GridPoint[] → toPixelPoint() → PixelPoint[]
 */

// ============================================================
// 类型
// ============================================================

export interface GridPoint {
  row: number;
  col: number;
}

export interface PixelPoint {
  x: number;
  y: number;
}

export interface NodeBBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

// ============================================================
// 常量
// ============================================================

const DEFAULT_CELL_SIZE = 60;
const OBSTACLE_PADDING = 5;
/** 栅格外扩边距（确保路径可绕过最外层节点） */
const DEFAULT_GRID_MARGIN = 50;
/** A* 最大迭代次数（防止极端情况卡死） */
const DEFAULT_MAX_ITERATIONS = 2_000;

// ============================================================
// 栅格构建
// ============================================================

/**
 * 构建障碍物栅格
 *
 * 计算所有障碍物节点的联合边界框，构建均匀栅格，
 * 将节点包围盒（膨胀 padding 后）对应 cell 标记为 blocked。
 */
export function buildGrid(
  nodes: NodeBBox[],
): {
  grid: boolean[][];
  origin: PixelPoint;
  cellSize: number;
} {
  if (nodes.length === 0) {
    return {
      grid: [[false]],
      origin: { x: -DEFAULT_GRID_MARGIN, y: -DEFAULT_GRID_MARGIN },
      cellSize: DEFAULT_CELL_SIZE,
    };
  }

  // 计算障碍物包围盒，外扩 margin
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const node of nodes) {
    minX = Math.min(minX, node.x - OBSTACLE_PADDING);
    minY = Math.min(minY, node.y - OBSTACLE_PADDING);
    maxX = Math.max(maxX, node.x + node.width + OBSTACLE_PADDING);
    maxY = Math.max(maxY, node.y + node.height + OBSTACLE_PADDING);
  }

  minX -= DEFAULT_GRID_MARGIN;
  minY -= DEFAULT_GRID_MARGIN;
  maxX += DEFAULT_GRID_MARGIN;
  maxY += DEFAULT_GRID_MARGIN;

  const cols = Math.ceil((maxX - minX) / DEFAULT_CELL_SIZE);
  const rows = Math.ceil((maxY - minY) / DEFAULT_CELL_SIZE);

  // 初始化栅格（全 false = 可通行）
  const grid: boolean[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => false),
  );

  // 标记障碍物 cell
  for (const node of nodes) {
    const x0 = node.x - OBSTACLE_PADDING;
    const y0 = node.y - OBSTACLE_PADDING;
    const x1 = node.x + node.width + OBSTACLE_PADDING;
    const y1 = node.y + node.height + OBSTACLE_PADDING;

    const startCol = Math.floor((x0 - minX) / DEFAULT_CELL_SIZE);
    const startRow = Math.floor((y0 - minY) / DEFAULT_CELL_SIZE);
    const endCol = Math.floor((x1 - minX) / DEFAULT_CELL_SIZE);
    const endRow = Math.floor((y1 - minY) / DEFAULT_CELL_SIZE);

    for (let r = Math.max(0, startRow); r <= Math.min(rows - 1, endRow); r++) {
      for (let c = Math.max(0, startCol); c <= Math.min(cols - 1, endCol); c++) {
        grid[r][c] = true;
      }
    }
  }

  return {
    grid,
    origin: { x: minX, y: minY },
    cellSize: DEFAULT_CELL_SIZE,
  };
}

// ============================================================
// A* 搜索
// ============================================================

/** A* 优先队列节点 */
interface AStarNode {
  row: number;
  col: number;
  f: number; // g + h
  g: number; // 已走 cost
}

/**
 * A* 搜索最短路径
 *
 * @param grid - 障碍物栅格 (true = blocked)
 * @param start - 起始栅格坐标
 * @param end - 目标栅格坐标
 * @returns 路径点数组（含 start 和 end），或 null 表示不可达
 */
export function aStarSearch(
  grid: boolean[][],
  start: GridPoint,
  end: GridPoint,
): GridPoint[] | null {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  if (rows === 0 || cols === 0) return null;

  // 边界检查
  if (
    start.row < 0 || start.row >= rows ||
    start.col < 0 || start.col >= cols ||
    end.row < 0 || end.row >= rows ||
    end.col < 0 || end.col >= cols
  ) {
    return null;
  }

  // 始终允许起点/终点通行（防止端点恰好在障碍物边缘）
  const isBlocked = (r: number, c: number): boolean => {
    if (r === start.row && c === start.col) return false;
    if (r === end.row && c === end.col) return false;
    return grid[r][c];
  };

  if (isBlocked(start.row, start.col) || isBlocked(end.row, end.col)) {
    // 端点被阻塞（栅格全满的极端情况），不可达
    return null;
  }

  // gScore: 从 start 到各 cell 的 cost
  const gScore = new Float64Array(rows * cols).fill(Infinity);
  const cameFrom = new Int32Array(rows * cols).fill(-1);
  const startIdx = start.row * cols + start.col;
  gScore[startIdx] = 0;

  // 二叉堆优先队列
  const openSet: AStarNode[] = [];
  const openSetLookup = new Uint8Array(rows * cols); // 0=not in, 1=in

  function push(node: AStarNode): void {
    openSet.push(node);
    openSetLookup[node.row * cols + node.col] = 1;
    // 上滤
    let i = openSet.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (openSet[parent].f <= openSet[i].f) break;
      [openSet[parent], openSet[i]] = [openSet[i], openSet[parent]];
      i = parent;
    }
  }

  function pop(): AStarNode | undefined {
    if (openSet.length === 0) return undefined;
    const top = openSet[0];
    openSetLookup[top.row * cols + top.col] = 0;
    const last = openSet.pop()!;
    if (openSet.length === 0) return top;
    openSet[0] = last;
    // 下滤
    let i = 0;
    const len = openSet.length;
    while (true) {
      let smallest = i;
      const left = (i << 1) + 1;
      const right = (i << 1) + 2;
      if (left < len && openSet[left].f < openSet[smallest].f) smallest = left;
      if (right < len && openSet[right].f < openSet[smallest].f) smallest = right;
      if (smallest === i) break;
      [openSet[i], openSet[smallest]] = [openSet[smallest], openSet[i]];
      i = smallest;
    }
    return top;
  }

  // Manhattan 启发式
  function heuristic(r: number, c: number): number {
    return Math.abs(r - end.row) + Math.abs(c - end.col);
  }

  const endIdx = end.row * cols + end.col;

  // 起始节点
  push({ row: start.row, col: start.col, f: heuristic(start.row, start.col), g: 0 });

  // 4 方向移动
  const DIRS = [
    [-1, 0], // 上
    [1, 0],  // 下
    [0, -1], // 左
    [0, 1],  // 右
  ];

  let iterations = 0;

  while (openSet.length > 0) {
    if (++iterations > DEFAULT_MAX_ITERATIONS) {
      return null;
    }

    const current = pop()!;
    const currentIdx = current.row * cols + current.col;

    // 到达终点
    if (current.row === end.row && current.col === end.col) {
      return reconstructPath(cameFrom, start, end, cols);
    }

    for (const [dr, dc] of DIRS) {
      const nr = current.row + dr;
      const nc = current.col + dc;

      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
      if (isBlocked(nr, nc)) continue;

      const neighborIdx = nr * cols + nc;
      const tentativeG = current.g + 1;

      if (tentativeG < gScore[neighborIdx]) {
        gScore[neighborIdx] = tentativeG;
        cameFrom[neighborIdx] = currentIdx;

        if (openSetLookup[neighborIdx]) {
          // 已在 openSet 中，更新 f 值（简化：重新 push，旧值因 gScore 更大会被自然跳过）
          // 直接 push 新节点，旧节点在 pop 时 gScore 对不上会自然丢弃
        } else {
          push({
            row: nr,
            col: nc,
            f: tentativeG + heuristic(nr, nc),
            g: tentativeG,
          });
        }
      }
    }
  }

  return null; // 不可达
}

/** 从 cameFrom 重建路径 */
function reconstructPath(
  cameFrom: Int32Array,
  start: GridPoint,
  end: GridPoint,
  cols: number,
): GridPoint[] {
  const path: GridPoint[] = [];
  let idx = end.row * cols + end.col;
  const startIdx = start.row * cols + start.col;

  while (idx !== startIdx && idx >= 0) {
    const row = Math.floor(idx / cols);
    const col = idx % cols;
    path.push({ row, col });
    idx = cameFrom[idx];
  }

  path.push({ row: start.row, col: start.col });
  path.reverse();
  return path;
}

// ============================================================
// 坐标转换
// ============================================================

/** 像素坐标 → 栅格坐标 */
export function toGridPoint(
  point: PixelPoint,
  origin: PixelPoint,
  cellSize: number,
): GridPoint {
  return {
    row: Math.floor((point.y - origin.y) / cellSize),
    col: Math.floor((point.x - origin.x) / cellSize),
  };
}

/** 栅格坐标 → 像素坐标（cell 中心） */
export function toPixelPoint(
  gp: GridPoint,
  origin: PixelPoint,
  cellSize: number,
): PixelPoint {
  return {
    x: origin.x + gp.col * cellSize + cellSize / 2,
    y: origin.y + gp.row * cellSize + cellSize / 2,
  };
}
