/**
 * SVG 坐标转换工具
 *
 * 单一职责：屏幕坐标 ↔ SVG 坐标互转，考虑 viewport transform（translate + scale）
 * 纯函数，无副作用，无 React 依赖
 *
 * 用途：
 *   - 拖拽连线时将鼠标 clientX/Y 转为 SVG 坐标，用于命中检测和临时连线渲染
 *   - 滚轮缩放时计算 zoom-to-cursor（保持光标位置在屏幕上不变）
 */

import type { Viewport } from '@mermaid2aichat/serializer';

/** 缩放倍数下限 */
export const MIN_ZOOM = 0.1;
/** 缩放倍数上限 */
export const MAX_ZOOM = 4;

/**
 * 限制 zoom 在 [MIN_ZOOM, MAX_ZOOM] 范围内
 *
 * @param zoom - 待限制的 zoom 值
 * @returns 限制后的 zoom 值
 */
export function clampZoom(zoom: number): number {
  if (zoom < MIN_ZOOM) return MIN_ZOOM;
  if (zoom > MAX_ZOOM) return MAX_ZOOM;
  return zoom;
}

/**
 * 屏幕坐标转 SVG 坐标
 *
 * 公式：
 *   rect = svgElement.getBoundingClientRect()
 *   svgX = (clientX - rect.left - viewport.x) / viewport.zoom
 *   svgY = (clientY - rect.top - viewport.y) / viewport.zoom
 *
 * 解释：
 *   - clientX/Y 是相对屏幕的鼠标坐标
 *   - rect.left/top 是 SVG 元素在屏幕上的偏移
 *   - viewport.x/y 是 SVG 内部 <g transform> 的平移量
 *   - viewport.zoom 是 <g transform> 的缩放比例
 *   - 减去平移再除以缩放，得到未应用 transform 的原始 SVG 坐标
 *
 * @param clientX - 鼠标 clientX（相对屏幕）
 * @param clientY - 鼠标 clientY（相对屏幕）
 * @param svgElement - SVG DOM 元素（用于 getBoundingClientRect）
 * @param viewport - 当前 viewport（{ x, y, zoom }）
 * @returns SVG 坐标系下的 { x, y }（即未应用 transform 的原始坐标）
 */
export function screenToSvg(
  clientX: number,
  clientY: number,
  svgElement: SVGElement,
  viewport: Viewport,
): { x: number; y: number } {
  const rect = svgElement.getBoundingClientRect();
  const svgX = (clientX - rect.left - viewport.x) / viewport.zoom;
  const svgY = (clientY - rect.top - viewport.y) / viewport.zoom;
  return { x: svgX, y: svgY };
}

/**
 * 计算滚轮缩放后的新 viewport（zoom-to-cursor）
 *
 * 数学公式（保持光标位置在屏幕上不变）：
 *   newZoom = clampZoom(currentViewport.zoom * zoomDelta)
 *   ratio = newZoom / currentViewport.zoom
 *   newX = cursorClientX - (cursorClientX - currentViewport.x) * ratio
 *   newY = cursorClientY - (cursorClientY - currentViewport.y) * ratio
 *
 * 推导：
 *   光标在 SVG 内部 <g transform> 后的屏幕位置 = viewport.x + svgX * viewport.zoom
 *   要保持光标对应的 svgX 不变：
 *     cursorClientX = newX + svgX * newZoom
 *     svgX = (cursorClientX - newX) / newZoom
 *   与原 svgX = (cursorClientX - oldX) / oldZoom 相等：
 *     (cursorClientX - newX) / newZoom = (cursorClientX - oldX) / oldZoom
 *     newX = cursorClientX - (cursorClientX - oldX) * (newZoom / oldZoom)
 *     newX = cursorClientX - (cursorClientX - oldX) * ratio
 *
 * 注意：此函数不依赖 svgElement，仅用 clientX/Y 计算 viewport 调整
 *
 * @param clientX - 滚轮事件 clientX（相对屏幕）
 * @param clientY - 滚轮事件 clientY（相对屏幕）
 * @param currentViewport - 当前 viewport
 * @param zoomDelta - 缩放因子（>1 放大，<1 缩小）
 * @returns 新 viewport（zoom 已 clamp）
 */
export function computeZoomViewport(
  clientX: number,
  clientY: number,
  currentViewport: Viewport,
  zoomDelta: number,
): Viewport {
  const newZoom = clampZoom(currentViewport.zoom * zoomDelta);
  const ratio = newZoom / currentViewport.zoom;
  const newX = clientX - (clientX - currentViewport.x) * ratio;
  const newY = clientY - (clientY - currentViewport.y) * ratio;
  return { x: newX, y: newY, zoom: newZoom };
}
