/**
 * ShapePreview — SVG 形状预览组件
 *
 * 单一职责：根据 MermaidShapeType 渲染小的 SVG 形状预览（用于节点库图标）
 *
 * 复用 ShapeGeometry 统一模型，确保预览与画布渲染一致：
 *   - 通过 computeSize 用模拟 bbox 计算形状实际尺寸（与画布相同流程）
 *   - SVG viewBox 适配形状真实比例，preserveAspectRatio 居中缩放
 *   - 装饰元素（如 subroutine 竖线、cylinder 顶部椭圆）正确渲染 stroke/fill
 *
 * 数据流:
 *   MermaidShapeType → getShapeGeometry → ShapeGeometry
 *     → computeSize(mockBbox) → 真实尺寸 (width, height)
 *     → generatePath(width, height) → SVG <path d="...">
 *     → generateDecorations(width, height) → 装饰元素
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

/** 模拟文本 bbox（宽度 > 高度，模拟典型双字标签的比例） */
const MOCK_BBOX = { width: 48, height: 20 };

// ============================================================
// 组件实现
// ============================================================

/**
 * SVG 形状预览组件
 *
 * 使用 ShapeGeometry 统一模型的 computeSize + generatePath + generateDecorations，
 * 通过模拟 bbox 计算形状真实尺寸，确保缩略图比例与画布渲染完全一致。
 * SVG viewBox 适配形状真实尺寸，通过 preserveAspectRatio="xMidYMid meet" 居中缩放到指定 size。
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
  // 用模拟 bbox 走 computeSize，确保缩略图比例与画布渲染一致
  const { width, height } = geometry.computeSize(MOCK_BBOX);
  const pathD = geometry.generatePath(width, height);
  const decorations = geometry.generateDecorations?.(width, height) ?? [];

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="xMidYMid meet"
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
