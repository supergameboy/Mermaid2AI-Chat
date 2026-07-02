/**
 * svg-coords 坐标转换单元测试
 *
 * 单一职责：验证屏幕坐标 ↔ SVG 坐标互转、zoom-to-cursor 数学公式正确
 *
 * 覆盖范围：
 *   - clampZoom 边界限制
 *   - screenToSvg 坐标转换（考虑 viewport transform）
 *   - computeZoomViewport zoom-to-cursor 公式
 *   - 边界场景：viewport 默认值、极端 zoom、光标在原点等
 */
import { describe, it, expect, beforeEach } from 'vitest';
import {
  clampZoom,
  screenToSvg,
  computeZoomViewport,
  MIN_ZOOM,
  MAX_ZOOM,
} from '@/sequence/svg-coords';
import type { Viewport } from '@mermaid2aichat/serializer';

/**
 * 创建 mock SVGSVGElement（模拟 getBoundingClientRect + viewBox.baseVal）
 *
 * viewBox 尺寸默认与 rect 尺寸一致（scaleFactor=1），用于验证向后兼容：
 *   当 SVG width/height="100%" 且 rect 尺寸 = viewBox 尺寸时，新公式应与旧公式结果一致
 *
 * viewBoxSize 可选参数：注入非 1 的 scaleFactor 测试坐标转换正确性
 */
function createMockSvg(
  rect: { left: number; top: number; width: number; height: number },
  viewBoxSize?: { width: number; height: number },
): SVGSVGElement {
  const vbW = viewBoxSize?.width ?? rect.width;
  const vbH = viewBoxSize?.height ?? rect.height;
  return {
    getBoundingClientRect: () => ({
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
      right: rect.left + rect.width,
      bottom: rect.top + rect.height,
      x: rect.left,
      y: rect.top,
      toJSON: () => ({}),
    }),
    viewBox: {
      baseVal: { x: 0, y: 0, width: vbW, height: vbH },
    },
  } as unknown as SVGSVGElement;
}

const DEFAULT_VIEWPORT: Viewport = { x: 0, y: 0, zoom: 1 };

describe('svg-coords 坐标转换', () => {
  describe('clampZoom', () => {
    it('应返回范围内的值', () => {
      expect(clampZoom(1)).toBe(1);
      expect(clampZoom(2)).toBe(2);
      expect(clampZoom(0.5)).toBe(0.5);
    });

    it('应限制最小值', () => {
      expect(clampZoom(0)).toBe(MIN_ZOOM);
      expect(clampZoom(-1)).toBe(MIN_ZOOM);
      expect(clampZoom(0.05)).toBe(MIN_ZOOM);
    });

    it('应限制最大值', () => {
      expect(clampZoom(5)).toBe(MAX_ZOOM);
      expect(clampZoom(10)).toBe(MAX_ZOOM);
      expect(clampZoom(100)).toBe(MAX_ZOOM);
    });

    it('边界值应包含端点', () => {
      expect(clampZoom(MIN_ZOOM)).toBe(MIN_ZOOM);
      expect(clampZoom(MAX_ZOOM)).toBe(MAX_ZOOM);
    });
  });

  describe('screenToSvg', () => {
    const svg = createMockSvg({ left: 100, top: 50, width: 800, height: 600 });

    it('默认 viewport（无平移无缩放）应直接减去 svg 偏移', () => {
      const result = screenToSvg(150, 100, svg, DEFAULT_VIEWPORT);
      // svgX = (150 - 100 - 0) / 1 = 50
      // svgY = (100 - 50 - 0) / 1 = 50
      expect(result.x).toBe(50);
      expect(result.y).toBe(50);
    });

    it('应考虑 viewport 平移（x=10, y=20）', () => {
      const viewport: Viewport = { x: 10, y: 20, zoom: 1 };
      const result = screenToSvg(150, 100, svg, viewport);
      // svgX = (150 - 100 - 10) / 1 = 40
      // svgY = (100 - 50 - 20) / 1 = 30
      expect(result.x).toBe(40);
      expect(result.y).toBe(30);
    });

    it('应考虑 viewport 缩放（zoom=2）', () => {
      const viewport: Viewport = { x: 0, y: 0, zoom: 2 };
      const result = screenToSvg(200, 150, svg, viewport);
      // svgX = (200 - 100 - 0) / 2 = 50
      // svgY = (150 - 50 - 0) / 2 = 50
      expect(result.x).toBe(50);
      expect(result.y).toBe(50);
    });

    it('应同时考虑平移和缩放', () => {
      const viewport: Viewport = { x: 20, y: 30, zoom: 2 };
      const result = screenToSvg(220, 180, svg, viewport);
      // svgX = (220 - 100 - 20) / 2 = 50
      // svgY = (180 - 50 - 30) / 2 = 50
      expect(result.x).toBe(50);
      expect(result.y).toBe(50);
    });

    it('光标在 SVG 左上角时应返回 (0, 0)', () => {
      const result = screenToSvg(100, 50, svg, DEFAULT_VIEWPORT);
      expect(result.x).toBe(0);
      expect(result.y).toBe(0);
    });

    it('光标在 SVG 左上角且 viewport 平移时应返回负值（平移后原点偏移）', () => {
      const viewport: Viewport = { x: 50, y: 30, zoom: 1 };
      const result = screenToSvg(100, 50, svg, viewport);
      // svgX = (100 - 100 - 50) / 1 = -50
      // svgY = (50 - 50 - 30) / 1 = -30
      expect(result.x).toBe(-50);
      expect(result.y).toBe(-30);
    });

    // ============================================================
    // SVG width/height="100%" + preserveAspectRatio="xMinYMin meet" 场景
    // scaleFactor = min(rect.width / vb.width, rect.height / vb.height)
    // xMinYMin meet：左上对齐，offset=0；屏幕坐标先除 scaleFactor 转为 viewBox 坐标
    // ============================================================

    it('viewBox 缩小一半（scaleFactor=2）应将屏幕坐标放大为 viewBox 坐标', () => {
      // rect = 800x600，viewBox = 400x300 → scaleFactor = min(2, 2) = 2
      // 客户端 (150, 100) → viewBox 坐标 (25, 25) → svg 坐标 (25, 25)
      const svgScaled = createMockSvg(
        { left: 100, top: 50, width: 800, height: 600 },
        { width: 400, height: 300 },
      );
      const result = screenToSvg(150, 100, svgScaled, DEFAULT_VIEWPORT);
      // vbX = (150 - 100) / 2 = 25
      // vbY = (100 - 50) / 2 = 25
      expect(result.x).toBe(25);
      expect(result.y).toBe(25);
    });

    it('viewBox 放大一倍（scaleFactor=0.5）应将屏幕坐标缩小为 viewBox 坐标', () => {
      // rect = 800x600，viewBox = 1600x1200 → scaleFactor = min(0.5, 0.5) = 0.5
      // 客户端 (200, 150) → viewBox 坐标 (200, 200) → svg 坐标 (200, 200)
      const svgScaled = createMockSvg(
        { left: 100, top: 50, width: 800, height: 600 },
        { width: 1600, height: 1200 },
      );
      const result = screenToSvg(200, 150, svgScaled, DEFAULT_VIEWPORT);
      // vbX = (200 - 100) / 0.5 = 200
      // vbY = (150 - 50) / 0.5 = 200
      expect(result.x).toBe(200);
      expect(result.y).toBe(200);
    });

    it('meet 模式非等比应取较小 scaleFactor（高度方向填满）', () => {
      // rect = 800x600，viewBox = 800x300 → scaleFactor = min(1, 2) = 1
      // 客户端 (200, 150) → viewBox 坐标 (100, 100) → svg 坐标 (100, 100)
      const svgScaled = createMockSvg(
        { left: 100, top: 50, width: 800, height: 600 },
        { width: 800, height: 300 },
      );
      const result = screenToSvg(200, 150, svgScaled, DEFAULT_VIEWPORT);
      // vbX = (200 - 100) / 1 = 100
      // vbY = (150 - 50) / 1 = 100
      expect(result.x).toBe(100);
      expect(result.y).toBe(100);
    });

    it('viewBox 缺失时应退化为 scaleFactor=1（向后兼容）', () => {
      // 不传 viewBoxSize → viewBox.baseVal.width/height 默认等于 rect 尺寸
      // 等价于 scaleFactor=1
      const svgNoVb: SVGSVGElement = {
        getBoundingClientRect: () => ({
          left: 100, top: 50, width: 800, height: 600,
          right: 900, bottom: 650, x: 100, y: 50, toJSON: () => ({}),
        }),
        // viewBox: undefined（模拟 SVG 未声明 viewBox）
      } as unknown as SVGSVGElement;
      const result = screenToSvg(150, 100, svgNoVb, DEFAULT_VIEWPORT);
      // scaleFactor=1 → vbX = (150 - 100) = 50, vbY = (100 - 50) = 50
      expect(result.x).toBe(50);
      expect(result.y).toBe(50);
    });
  });

  describe('computeZoomViewport', () => {
    const currentViewport: Viewport = { x: 100, y: 50, zoom: 1 };

    it('放大时应增加 zoom', () => {
      const result = computeZoomViewport(300, 200, currentViewport, 1.5);
      expect(result.zoom).toBe(1.5);
    });

    it('缩小应减少 zoom', () => {
      const result = computeZoomViewport(300, 200, currentViewport, 0.5);
      expect(result.zoom).toBe(0.5);
    });

    it('应保持光标位置在屏幕上不变（zoom-to-cursor）', () => {
      // 光标 viewBox 坐标 (300, 200)，当前 viewport {x:100, y:50, zoom:1}
      // 放大到 zoom=2：
      //   ratio = 2 / 1 = 2
      //   newX = 300 - (300 - 100) * 2 = 300 - 400 = -100
      //   newY = 200 - (200 - 50) * 2 = 200 - 300 = -100
      // 验证：放大后光标在 SVG 坐标的位置应保持不变
      //   原始 svgX = (vbX - viewport.x) / zoom = (300 - 100) / 1 = 200
      //   放大后 svgX = (vbX - newX) / newZoom = (300 - (-100)) / 2 = 200 ✓
      // 注：传入的 clientX/Y 必须是 viewBox 坐标（由调用方 screenToViewBox 转换）
      const result = computeZoomViewport(300, 200, currentViewport, 2);
      expect(result.zoom).toBe(2);
      expect(result.x).toBe(-100);
      expect(result.y).toBe(-100);
    });

    it('zoom 应被 clamp 到 MAX_ZOOM', () => {
      const result = computeZoomViewport(300, 200, { x: 0, y: 0, zoom: 3 }, 2);
      // 3 * 2 = 6 → clamp 到 4
      expect(result.zoom).toBe(MAX_ZOOM);
    });

    it('zoom 应被 clamp 到 MIN_ZOOM', () => {
      const result = computeZoomViewport(300, 200, { x: 0, y: 0, zoom: 0.2 }, 0.1);
      // 0.2 * 0.1 = 0.02 → clamp 到 0.1
      expect(result.zoom).toBe(MIN_ZOOM);
    });

    it('光标在 viewport 原点（clientX = viewport.x）时 x 应保持不变', () => {
      // 光标在 (100, 50) = viewport 原点
      //   ratio = 2 / 1 = 2
      //   newX = 100 - (100 - 100) * 2 = 100 - 0 = 100
      //   newY = 50 - (50 - 50) * 2 = 50 - 0 = 50
      const result = computeZoomViewport(100, 50, currentViewport, 2);
      expect(result.x).toBe(100);
      expect(result.y).toBe(50);
    });

    it('zoomDelta=1 应保持 viewport 不变', () => {
      const result = computeZoomViewport(300, 200, currentViewport, 1);
      expect(result.zoom).toBe(1);
      expect(result.x).toBe(100);
      expect(result.y).toBe(50);
    });
  });
});
