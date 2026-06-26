/**
 * 边路由模块
 *
 * 单一职责：组合栅格构建 + A* 搜索 + 路径平滑，对外提供 routeEdge() API
 *
 * 数据流:
 *   source/target pixel points + obstacle nodes → buildGrid → aStarSearch → smoothPath → SVG path
 */

import {
  buildGrid,
  aStarSearch,
  toGridPoint,
  toPixelPoint,
  type PixelPoint,
  type NodeBBox,
} from './a-star-grid.js';
import { smoothPath, simplifyCollinear } from './path-smoother.js';

// ============================================================
// 类型
// ============================================================

export interface RouteResult {
  /** 平滑后的 SVG path data */
  svgPath: string;
  /** 标签定位点 X */
  labelX: number;
  /** 标签定位点 Y */
  labelY: number;
}

export type { PixelPoint, NodeBBox } from './a-star-grid.js';

// ============================================================
// Public API
// ============================================================

/**
 * 正交栅格 A* 边路由
 *
 * @param sourcePoint - 源节点出射点（绝对像素坐标）
 * @param targetPoint - 目标节点入射点（绝对像素坐标）
 * @param obstacleNodes - 障碍物节点包围盒（不含 source/target 节点）
 * @returns RouteResult 或 null（路径规划失败，调用方应回退直连）
 */
export function routeEdge(
  sourcePoint: PixelPoint,
  targetPoint: PixelPoint,
  obstacleNodes: NodeBBox[],
): RouteResult | null {
  // 无障碍物时跳过路径规划，让调用方用更高效的直连
  if (obstacleNodes.length === 0) return null;

  // 构建栅格
  const { grid, origin, cellSize } = buildGrid(obstacleNodes);

  // 坐标转换
  const start = toGridPoint(sourcePoint, origin, cellSize);
  const end = toGridPoint(targetPoint, origin, cellSize);

  // 起点/终点在同一 cell：路径过短，无法产生有圆角的正交路由，回退 Bezier
  if (start.row === end.row && start.col === end.col) return null;

  // A* 搜索
  const gridPath = aStarSearch(grid, start, end);
  if (!gridPath) return null;

  // 转回像素坐标
  const pixelPath = gridPath.map((gp) => toPixelPoint(gp, origin, cellSize));

  // 替换起终点为实际连接点（A* 路径端点是栅格中心，与节点边界连接点有偏移）
  pixelPath[0] = sourcePoint;
  pixelPath[pixelPath.length - 1] = targetPoint;

  // 简化后只有 2 个点（直线）：无法产生圆角，回退 Bezier
  const simplified = simplifyCollinear(pixelPath);
  if (simplified.length <= 2) return null;

  // 平滑 + SVG 生成
  const { svgPath, labelPoint } = smoothPath(pixelPath);

  return {
    svgPath,
    labelX: labelPoint.x,
    labelY: labelPoint.y,
  };
}
