/**
 * ER 关系边 curveBasis 路径生成 — 对齐官方 erRenderer.js 的 line().curve(curveBasis)
 *
 * 单一职责：基于 source/target 边界连接点生成 curveBasis 曲线路径
 *
 * 模块4 L2-4（决策2方案A：D3 line().curve(curveBasis)）：
 *   - d3-shape 已在 packages/editor 依赖中（^3.2.0，含 @types/d3-shape）
 *   - 路径精度 100% 对齐官方 erRenderer.js（同款 curveBasis 算法）
 *   - 实现最简单（line().curve(curveBasis)(points) 一行代码）
 *
 * curveBasis 算法特性：
 *   - D3 的 Basis spline，需要至少 2 个点
 *   - 2 个点时退化为直线（basis spline 退化）
 *   - 3+ 个点时生成平滑 B-spline 曲线
 *   - 官方 erRenderer.js 也是用 2 个点（source + target）的 line().curve(curveBasis)，
 *     所以视觉一致（退化直线，与官方相同）
 *
 * 模块边界：仅依赖 d3-shape + @xyflow/react 类型，不引用 React/DOM
 *
 * 设计文档：docs/design/fractal-design-20260707-erDiagram重构/...-模块4-L2细化.md
 */

import { line, curveBasis } from 'd3-shape';
import type { Position } from '@xyflow/react';

/**
 * 生成 ER 关系边的 curveBasis 路径（对齐官方 line().curve(curveBasis)）
 *
 * @param params - source/target 边界连接点坐标和方向
 *   - sourceX/sourceY: source 边界连接点坐标
 *   - sourcePosition: source 方向（curveBasis 不使用，保留与 React Flow 签名一致）
 *   - targetX/targetY: target 边界连接点坐标
 *   - targetPosition: target 方向（同上，不使用）
 * @returns [path, labelX, labelY] — SVG path d 属性 + 中点坐标（用于角色标签）
 */
export function getErCurvePath(params: {
  sourceX: number;
  sourceY: number;
  sourcePosition: Position;
  targetX: number;
  targetY: number;
  targetPosition: Position;
}): [string, number, number] {
  const { sourceX, sourceY, targetX, targetY } = params;

  // d3-shape line().curve(curveBasis) 生成路径
  // 输入：点数组 [[x1,y1], [x2,y2]]，输出：SVG path d 字符串（或 null）
  const pathGenerator = line().curve(curveBasis);
  const path = pathGenerator([
    [sourceX, sourceY],
    [targetX, targetY],
  ]);

  // path 为 null 时（空输入），返回空字符串（理论不会到达，source/target 始终有值）
  const pathString = path ?? '';

  // 中点坐标（用于角色标签 relationshipLabelBox 定位）
  const labelX = (sourceX + targetX) / 2;
  const labelY = (sourceY + targetY) / 2;

  return [pathString, labelX, labelY];
}
