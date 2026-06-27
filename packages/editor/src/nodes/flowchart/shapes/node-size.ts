/**
 * 节点尺寸计算 — 兼容封装层
 *
 * 单一职责：将 ShapeGeometry.computeSize 包装为 computeNodeDimensions / computeNodeSize API
 *
 * 真相源：shape-geometry.ts
 * 本文件仅提供向后兼容 API，所有尺寸计算委托给 shapeGeometryRegistry
 *
 * 数据流:
 *   MermaidShapeType + label
 *     → estimateTextBBox(label) → TextBBox
 *     → shapeGeometryRegistry[shape].computeSize(bbox) → NodeSizeResult
 */

import type { MermaidShapeType } from '@mermaid2aichat/serializer';
import {
  getShapeGeometry,
  estimateTextBBox,
  type NodeSizeResult,
} from './shape-geometry.js';

// 重导出类型以保持外部导入路径不变
export type { NodeSizeResult } from './shape-geometry.js';

// ============================================================
// 公共 API
// ============================================================

/**
 * 根据形状类型和标签文本计算节点完整尺寸（含 path 尺寸和 pad）
 *
 * @param shape - 形状类型
 * @param label - 标签文本（可能包含 <br>、\n、FontAwesome 图标语法）
 * @returns 节点完整尺寸信息
 */
export function computeNodeDimensions(
  shape: MermaidShapeType,
  label: string,
): NodeSizeResult {
  const bbox = estimateTextBBox(label);
  return getShapeGeometry(shape).computeSize(bbox);
}

/**
 * 根据形状类型和标签文本计算节点渲染尺寸
 *
 * @param shape - 形状类型
 * @param label - 标签文本（可能包含 <br>、\n、FontAwesome 图标语法）
 * @returns 节点宽度和高度
 */
export function computeNodeSize(
  shape: MermaidShapeType,
  label: string,
): { width: number; height: number } {
  const { width, height } = computeNodeDimensions(shape, label);
  return { width, height };
}
