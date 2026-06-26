/**
 * 路径平滑
 *
 * 单一职责：将 A* 输出的栅格路径点简化为平滑的 SVG path
 *
 * 数据流:
 *   GridPoint[] → toPixelPoint() → PixelPoint[]
 *     → simplifyCollinear() → simplified PixelPoint[]
 *     → 贝塞尔圆角 + SVG path 生成
 */

import type { PixelPoint } from './a-star-grid.js';

// ============================================================
// 常量
// ============================================================

const CORNER_RADIUS = 8;

// ============================================================
// 共线简化
// ============================================================

/**
 * 移除冗余共线路径点
 *
 * 遍历路径点，若三个连续点在同一直线上（水平和垂直），
 * 则移除中间点，只保留拐点。
 */
export function simplifyCollinear(points: PixelPoint[]): PixelPoint[] {
  if (points.length <= 2) return points;

  const result: PixelPoint[] = [points[0]];

  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const next = points[i + 1];

    // 三点共线（水平或垂直）

    const horizontal = prev.y === curr.y && curr.y === next.y;
    const vertical = prev.x === curr.x && curr.x === next.x;

    if (horizontal || vertical) {
      // 跳过中间点
      continue;
    }

    result.push(curr);
  }

  result.push(points[points.length - 1]);
  return result;
}

// ============================================================
// SVG Path 生成 + 贝塞尔圆角
// ============================================================

/**
 * 路径平滑：共线简化 + Q 贝塞尔圆角 → SVG path
 *
 * 第一段和最后一段不缩进（保持端点精确连接），
 * 中间转角的直线段两端各缩进 cornerRadius，用转角点作为控制点。
 *
 * @returns svgPath + labelPoint（路径中点，用于标签定位）
 */
export function smoothPath(
  waypoints: PixelPoint[],
): {
  svgPath: string;
  labelPoint: PixelPoint;
} {
  const simplified = simplifyCollinear(waypoints);

  if (simplified.length === 0) {
    return { svgPath: '', labelPoint: { x: 0, y: 0 } };
  }

  if (simplified.length === 1) {
    const p = simplified[0];
    return { svgPath: `M ${p.x} ${p.y}`, labelPoint: p };
  }

  if (simplified.length === 2) {
    const a = simplified[0];
    const b = simplified[1];
    return {
      svgPath: `M ${a.x} ${a.y} L ${b.x} ${b.y}`,
      labelPoint: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    };
  }

  // ≥3 个点：贝塞尔圆角处理
  const commands: string[] = [];
  const first = simplified[0];
  commands.push(`M ${round(first.x)} ${round(first.y)}`);

  // 逐段处理
  for (let i = 1; i < simplified.length; i++) {
    const prev = simplified[i - 1];
    const curr = simplified[i];
    const next = i + 1 < simplified.length ? simplified[i + 1] : null;

    if (next === null) {
      // 最后一段：直线到终点
      commands.push(`L ${round(curr.x)} ${round(curr.y)}`);
    } else {
      // 中间转角：缩进 + Q 贝塞尔圆角
      const radius = Math.min(CORNER_RADIUS, dist(prev, curr) / 2, dist(curr, next) / 2);

      if (radius <= 0) {
        // 相邻段太短，无法产生圆角，直接连线到拐点
        commands.push(`L ${round(curr.x)} ${round(curr.y)}`);
      } else {
        // 进入转角前的缩进点
        const inPoint = {
          x: curr.x - Math.sign(curr.x - prev.x) * radius,
          y: curr.y - Math.sign(curr.y - prev.y) * radius,
        };

        // 转角后的缩进点
        const outPoint = {
          x: curr.x + Math.sign(next.x - curr.x) * radius,
          y: curr.y + Math.sign(next.y - curr.y) * radius,
        };

        commands.push(`L ${round(inPoint.x)} ${round(inPoint.y)}`);
        commands.push(`Q ${round(curr.x)} ${round(curr.y)} ${round(outPoint.x)} ${round(outPoint.y)}`);
      }
    }
  }

  // 标签定位点：路径中点
  const midIdx = Math.floor(simplified.length / 2);
  const labelPoint = simplified[midIdx];

  return {
    svgPath: commands.join(' '),
    labelPoint,
  };
}

// ============================================================
// 辅助函数
// ============================================================

function dist(a: PixelPoint, b: PixelPoint): number {
  return Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);
}

function round(n: number): number {
  return Math.round(n * 10) / 10;
}
