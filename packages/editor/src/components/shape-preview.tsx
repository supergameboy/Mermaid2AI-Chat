/**
 * ShapePreview — SVG 形状预览组件
 *
 * 单一职责：根据 MermaidShapeType 渲染小的 SVG 形状预览（用于节点库图标）
 *
 * 复用 ShapeGeometry 统一模型，确保预览与画布渲染一致：
 *   - 预览使用固定尺寸（不基于 label 计算）
 *   - path 充满容器（pad=0），所有形状统一处理
 *   - 装饰元素（如 subroutine 竖线、cylinder 顶部椭圆）正确渲染 stroke/fill
 *
 * 数据流:
 *   MermaidShapeType → getShapeGeometry → ShapeGeometry
 *     → generatePath(size, size) → SVG <path d="...">
 *     → generateDecorations(size, size) → 装饰元素
 */

import type { ReactElement } from 'react';
import type { MermaidShapeType } from '@mermaid2aichat/serializer';
import { getShapeGeometry } from '../nodes/flowchart/shapes/shape-geometry.js';

// ============================================================
// 类型
// ============================================================

export interface ShapePreviewProps {
  /** 形状类型 */
  shape: MermaidShapeType;
  /** 预览尺寸（宽=高，默认 32） */
  size?: number;
  /** 边框颜色（默认 #333） */
  color?: string;
  /** 填充颜色（默认 #fff） */
  fill?: string;
}

// ============================================================
// 常量
// ============================================================

const DEFAULT_SIZE = 32;
const DEFAULT_COLOR = '#333';
const DEFAULT_FILL = 'none';
const DEFAULT_STROKE_WIDTH = 1.5;

// ============================================================
// 组件实现
// ============================================================

/**
 * SVG 形状预览组件
 *
 * 使用 ShapeGeometry 统一模型的 generatePath + generateDecorations，
 * 在指定尺寸的 SVG 中渲染形状。预览尺寸固定（非节点实际尺寸），用于节点库图标显示。
 */
export function ShapePreview({
  shape,
  size = DEFAULT_SIZE,
  color = DEFAULT_COLOR,
  fill = DEFAULT_FILL,
}: ShapePreviewProps): ReactElement {
  // text 形状特殊处理（无边框，仅文本）
  if (shape === 'text') {
    return (
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <text
          x={size / 2}
          y={size / 2}
          textAnchor="middle"
          dominantBaseline="central"
          fill={color}
          fontSize={size * 0.6}
          fontFamily="serif"
          fontStyle="italic"
        >
          T
        </text>
      </svg>
    );
  }

  const geometry = getShapeGeometry(shape);
  const pathD = geometry.generatePath(size, size);
  const decorations = geometry.generateDecorations?.(size, size) ?? [];

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      style={{ overflow: 'visible' }}
    >
      {pathD && (
        <path
          d={pathD}
          fill={fill}
          stroke={color}
          strokeWidth={DEFAULT_STROKE_WIDTH}
          fillRule="nonzero"
        />
      )}
      {decorations.map((deco, i) => {
        const key = `deco-${i}`;
        const Tag = deco.tag;
        // 装饰元素继承主形状的 stroke/fill（line 不填充，其他形状填充）
        const commonAttrs = {
          stroke: color,
          strokeWidth: DEFAULT_STROKE_WIDTH,
          fill: deco.tag === 'line' ? 'none' : fill,
        };
        return <Tag key={key} {...commonAttrs} {...deco.attrs} />;
      })}
    </svg>
  );
}
