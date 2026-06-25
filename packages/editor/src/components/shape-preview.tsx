/**
 * ShapePreview — SVG 形状预览组件
 *
 * 单一职责：根据 MermaidShapeType 渲染小的 SVG 形状预览（用于节点库图标）
 *
 * 复用现有 path-generators.ts 的路径生成逻辑，确保预览与实际渲染一致
 *
 * 数据流:
 *   MermaidShapeType → getShapeDefinition → PathGenerator + Decorations
 *     → SVG <path d="..."> + 装饰元素（小尺寸预览）
 *
 * 修正：
 *   - 圆形/双圆等形状在 viewBox 内居中，四周保留内边距
 *   - text 形状渲染居中 "T" 文本占位
 *   - subroutine 等带装饰线的形状按比例缩放
 */

import type { ReactElement } from 'react';
import type { MermaidShapeType } from '@mermaid2aichat/serializer';
import { getShapeDefinition } from '../nodes/flowchart/shapes/path-generators.js';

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
const DEFAULT_COLOR = '';
const DEFAULT_FILL = '';

/** 小尺寸预览的内边距（避免 stroke 被裁切） */
const PREVIEW_PAD = 2;

/** 需要在 viewBox 内居中偏移的形状（圆形/菱形等非矩形形状） */
const CENTERED_SHAPES: ReadonlySet<string> = new Set([
  'circle',
  'doublecircle',
  'diamond',
  'hexagon',
  'stadium',
  'ellipse',
  'subroutine',
  'trapezoid',
  'trapezoid-reverse',
  'lean-right',
  'lean-left',
  'odd',
  'triangle',
  'hourglass',
  'lightning-bolt',
  'bang',
  'cloud',
  'small-circle',
  'framed-circle',
  'filled-circle',
  'crossed-circle',
  'flipped-triangle',
]);

/** 无边框形状（path 返回空字符串），需要特殊占位渲染 */
const BORDERLESS_SHAPES: ReadonlySet<string> = new Set([
  'text',
]);

// ============================================================
// 组件实现
// ============================================================

/**
 * SVG 形状预览组件
 *
 * 使用 path-generators.ts 的路径生成器，在指定尺寸的 SVG 中渲染形状
 * 预览尺寸固定（非节点实际尺寸），用于节点库图标显示
 */
export function ShapePreview({
  shape,
  size = DEFAULT_SIZE,
  color = DEFAULT_COLOR,
  fill = DEFAULT_FILL,
}: ShapePreviewProps): ReactElement {
  const shapeDef = getShapeDefinition(shape);

  // 未知形状：渲染占位矩形
  if (!shapeDef) {
    return (
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <rect
          x={PREVIEW_PAD}
          y={PREVIEW_PAD}
          width={size - PREVIEW_PAD * 2}
          height={size - PREVIEW_PAD * 2}
          {...(fill ? { fill } : {})}
          {...(color ? { stroke: color } : {})}
          strokeWidth="1.5"
        />
      </svg>
    );
  }

  // 无边框形状（如 text）：渲染文本占位
  if (BORDERLESS_SHAPES.has(shape)) {
    return (
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <text
          x={size / 2}
          y={size / 2}
          textAnchor="middle"
          dominantBaseline="central"
          {...(color ? { fill: color } : {})}
          fontSize={size * 0.6}
          fontFamily="serif"
          fontStyle="italic"
        >
          T
        </text>
      </svg>
    );
  }

  // 需要居中偏移的形状：在 viewBox 内留出内边距，形状居中绘制
  if (CENTERED_SHAPES.has(shape)) {
    const innerSize = size - PREVIEW_PAD * 2;
    const pathD = shapeDef.path(innerSize, innerSize);
    const decorations = shapeDef.decorations?.(innerSize, innerSize) ?? [];

    return (
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <g transform={`translate(${PREVIEW_PAD}, ${PREVIEW_PAD})`}>
          <path
            d={pathD}
            {...(fill ? { fill } : {})}
            {...(color ? { stroke: color } : {})}
            strokeWidth="1.5"
            fillRule={shapeDef.evenodd ? 'evenodd' : 'nonzero'}
          />
          {decorations.map((deco, i) => {
            const key = `deco-${i}`;
            const Tag = deco.tag;
            return <Tag key={key} {...deco.attrs} />;
          })}
        </g>
      </svg>
    );
  }

  // 矩形类形状：直接使用 size 生成路径（与之前行为一致）
  const pathD = shapeDef.path(size, size);
  const decorations = shapeDef.decorations?.(size, size) ?? [];

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <path
        d={pathD}
        {...(fill ? { fill } : {})}
        {...(color ? { stroke: color } : {})}
        strokeWidth="1.5"
        fillRule={shapeDef.evenodd ? 'evenodd' : 'nonzero'}
      />
      {decorations.map((deco, i) => {
        const key = `deco-${i}`;
        const Tag = deco.tag;
        return <Tag key={key} {...deco.attrs} />;
      })}
    </svg>
  );
}
