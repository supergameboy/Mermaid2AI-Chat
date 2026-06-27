/**
 * 形状注册表入口
 *
 * 统一数据源：shape-geometry.ts 是形状几何的单一真相源
 * path-generators / node-size / shape-boundary 均委托给 shape-geometry
 *
 * 导出层级：
 *   - 一级 API：ShapeGeometry 模型（推荐使用）
 *   - 二级 API：兼容 API（shapeRegistry / computeNodeSize / getShapeBoundary 等）
 */

// === 一级 API：统一形状几何模型 ===
export {
  shapeGeometryRegistry,
  getShapeGeometry,
  isShapeGeometryRegistered,
  estimateTextBBox,
} from './shape-geometry.js';
export type {
  ShapeGeometry,
  ShapeCategory,
  TextBBox,
  NodeSizeResult,
  HandleOffsets,
  ShapeDecoration,
} from './shape-geometry.js';

// === 二级 API：兼容封装（委托 shape-geometry）===
export { ShapeRenderer, handleStyle } from './shape-component.js';
export type { ShapeComponentProps } from './shape-component.js';
export {
  shapeRegistry,
  getShapeDefinition,
  isShapeSupported,
} from './path-generators.js';
export type { PathGenerator, ShapeDefinition } from './path-generators.js';
export { computeNodeDimensions, computeNodeSize } from './node-size.js';
export {
  getShapeBoundary,
  handleOffsetToTransform,
} from './shape-boundary.js';
export type { ShapeBoundary } from './shape-boundary.js';
