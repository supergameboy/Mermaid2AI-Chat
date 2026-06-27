/**
 * SVG 路径生成器 — 兼容封装层
 *
 * 单一职责：将 ShapeGeometry.generatePath 包装为 ShapeDefinition 形态
 *
 * 真相源：shape-geometry.ts
 * 本文件仅提供向后兼容的 shapeRegistry / getShapeDefinition / isShapeSupported API
 * 所有 path 与 decorations 委托给 shapeGeometryRegistry
 *
 * 数据流:
 *   MermaidShapeType → shapeGeometryRegistry[shape]
 *     → generatePath(width, height) → SVG path d
 *     → generateDecorations(width, height) → ShapeDecoration[]
 */

import type { MermaidShapeType } from '@mermaid2aichat/serializer';
import {
  shapeGeometryRegistry,
  getShapeGeometry,
  isShapeGeometryRegistered,
  type ShapeDecoration,
} from './shape-geometry.js';

// ============================================================
// 类型
// ============================================================

/** 路径生成器函数类型 */
export type PathGenerator = (width: number, height: number) => string;

/** 形状定义 — ShapeGeometry 的视图适配 */
export interface ShapeDefinition {
  /** SVG path 生成器 */
  path: PathGenerator;
  /** 是否使用 fillRule="evenodd"（带孔形状） */
  evenodd?: boolean;
  /** 额外的 SVG 子元素生成器（如 cylinder 的顶部椭圆） */
  decorations?: (width: number, height: number) => ShapeDecoration[];
}

// 重导出 ShapeDecoration 以保持外部导入路径不变
export type { ShapeDecoration } from './shape-geometry.js';

// ============================================================
// 兼容注册表 — 从 shapeGeometryRegistry 派生
// ============================================================

/**
 * 形状注册表 — MermaidShapeType → ShapeDefinition
 *
 * 通过映射 shapeGeometryRegistry 构造，保持外部 API 不变
 */
export const shapeRegistry: Partial<Record<MermaidShapeType, ShapeDefinition>> = buildShapeRegistry();

/**
 * 获取形状定义
 * @param shape - MermaidShapeType
 * @returns ShapeDefinition 或 undefined（未知形状）
 */
export function getShapeDefinition(shape: MermaidShapeType): ShapeDefinition | undefined {
  return shapeRegistry[shape];
}

/**
 * 检查形状是否已注册
 */
export function isShapeSupported(shape: MermaidShapeType): boolean {
  return isShapeGeometryRegistered(shape);
}

// ============================================================
// 内部实现
// ============================================================

/** 从 shapeGeometryRegistry 派生 shapeRegistry */
function buildShapeRegistry(): Partial<Record<MermaidShapeType, ShapeDefinition>> {
  const registry: Partial<Record<MermaidShapeType, ShapeDefinition>> = {};
  for (const shape of Object.keys(shapeGeometryRegistry) as MermaidShapeType[]) {
    const geometry = getShapeGeometry(shape);
    registry[shape] = geometryToDefinition(geometry);
  }
  return registry;
}

/** 将 ShapeGeometry 适配为 ShapeDefinition */
function geometryToDefinition(geometry: ReturnType<typeof getShapeGeometry>): ShapeDefinition {
  const definition: ShapeDefinition = {
    path: (w, h) => geometry.generatePath(w, h),
  };
  if (geometry.generateDecorations) {
    definition.decorations = (w, h) => geometry.generateDecorations!(w, h);
  }
  return definition;
}
