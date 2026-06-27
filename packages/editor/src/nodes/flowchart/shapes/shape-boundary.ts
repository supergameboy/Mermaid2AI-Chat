/**
 * 形状边界计算 — 兼容封装层
 *
 * 单一职责：将 ShapeGeometry.getHandleOffsets 包装为 getShapeBoundary API
 *
 * 真相源：shape-geometry.ts
 * 本文件仅提供向后兼容 API，所有 Handle 偏移计算委托给 shapeGeometryRegistry
 *
 * 用途:
 *   React Flow 的 Handle position 属性只接受 Position 枚举（Left/Right/Top/Bottom）
 *   对于非矩形形状（circle/diamond/hexagon 等），Handle 需要通过 style.transform 偏移到形状几何边界
 *
 * 偏移量相对于 Handle 的默认位置:
 *   - Top Handle 默认在 (width/2, 0)
 *   - Bottom Handle 默认在 (width/2, height)
 *   - Left Handle 默认在 (0, height/2)
 *   - Right Handle 默认在 (width, height/2)
 */

import type { MermaidShapeType } from '@mermaid2aichat/serializer';
import {
  getShapeGeometry,
  type HandleOffsets,
} from './shape-geometry.js';

// ============================================================
// 类型
// ============================================================

/** 形状边界信息 */
export interface ShapeBoundary {
  /** Handle 在各方向的偏移量（相对于默认位置，单位 px） */
  handleOffsets: HandleOffsets;
}

// ============================================================
// 公共 API
// ============================================================

/**
 * 根据形状类型和节点尺寸计算 Handle 偏移量
 *
 * 对于矩形类形状（rect/rounded 等），Handle 在节点边缘（偏移量为 0）
 * 对于非矩形形状（circle/diamond/hexagon 等），Handle 偏移到形状几何边界
 *
 * @param shape - 形状类型
 * @param width - 节点宽度
 * @param height - 节点高度
 * @returns 形状边界信息（Handle 偏移量）
 */
export function getShapeBoundary(
  shape: MermaidShapeType,
  width: number,
  height: number,
): ShapeBoundary {
  const offsets = getShapeGeometry(shape).getHandleOffsets(width, height);
  return { handleOffsets: offsets };
}

/**
 * 将 Handle 偏移量转换为 CSS transform 字符串
 *
 * 重要：React Flow Handle 的 CSS class（.react-flow__handle-bottom 等）使用
 * transform 做居中（如 bottom 用 `translate(-50%, 50%)`）。通过 style.transform
 * 设置 transform 会覆盖默认 transform，所以新 transform 必须包含居中 + 偏移。
 *
 * @param position - Handle 方向（'top' | 'bottom' | 'left' | 'right'，与 React Flow Position 枚举值一致）
 * @param offset - Handle 偏移量（相对于默认位置）
 * @returns CSS transform 字符串（如 `translate(calc(-50% + 5px), calc(50% + -10px))`）
 */
export function handleOffsetToTransform(
  position: 'top' | 'bottom' | 'left' | 'right',
  offset: { x: number; y: number },
): string {
  switch (position) {
    case 'bottom':
      // 默认: translate(-50%, 50%)（left:50%, bottom:0，Handle 中心在底边）
      return `translate(calc(-50% + ${offset.x}px), calc(50% + ${offset.y}px))`;
    case 'top':
      // 默认: translate(-50%, -50%)（left:50%, top:0，Handle 中心在顶边）
      return `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`;
    case 'left':
      // 默认: translate(-50%, -50%)（top:50%, left:0，Handle 中心在左边）
      return `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`;
    case 'right':
      // 默认: translate(50%, -50%)（top:50%, right:0，Handle 中心在右边）
      return `translate(calc(50% + ${offset.x}px), calc(-50% + ${offset.y}px))`;
  }
}
