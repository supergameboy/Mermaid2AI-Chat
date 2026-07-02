/**
 * use-sequence-viewport 画布平移缩放 hook 测试
 *
 * 单一职责：验证 viewport 状态管理、平移交互、滚轮缩放、远端同步防循环机制
 *
 * 覆盖范围：
 *   - 初始状态 viewport = DEFAULT_VIEWPORT, isPanning = false
 *   - startPan/updatePan/endPan 平移交互
 *   - resetViewport 重置
 *   - syncViewport 远端同步（null 跳过、相同值跳过、防循环守卫）
 *   - wheel 滚轮缩放（zoom-to-cursor、preventDefault、onViewportChange）
 *   - 防循环守卫：isApplyingRemoteViewport 期间 onViewportChange 被拦截
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { RefObject } from 'react';
import { useSequenceViewport, DEFAULT_VIEWPORT } from '@/sequence/use-sequence-viewport';
import type { Viewport } from '@mermaid2aichat/serializer';

/**
 * 创建 mock SVG 元素 ref，捕获 addEventListener 注册的 handler
 *
 * 提供 getBoundingClientRect + viewBox.baseVal，使 wheel handler 内的
 * screenToViewBox 调用能正确工作（scaleFactor=1 时退化为原 clientX/Y 直传）
 *
 * 默认 rect = {left:0, top:0, width:800, height:600}，viewBox 与 rect 同尺寸
 * → scaleFactor=1 → vbX=clientX, vbY=clientY，保持现有 wheel 测试期望值不变
 */
function createMockSvgRef(
  rect: { left: number; top: number; width: number; height: number } = {
    left: 0,
    top: 0,
    width: 800,
    height: 600,
  },
  viewBoxSize: { width: number; height: number } = { width: rect.width, height: rect.height },
) {
  const handlers: Record<string, EventListener> = {};
  const svg = {
    addEventListener: vi.fn((type: string, handler: EventListener) => {
      handlers[type] = handler;
    }),
    removeEventListener: vi.fn(),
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
      baseVal: { x: 0, y: 0, width: viewBoxSize.width, height: viewBoxSize.height },
    },
  } as unknown as SVGSVGElement;
  const ref = { current: svg } as RefObject<SVGSVGElement | null>;
  return { ref, handlers };
}

/**
 * 触发 mock SVG 上注册的 wheel handler
 *
 * 注：happy-dom 的 WheelEvent 构造函数不支持 clientX/clientY 参数（返回 NaN），
 * 因此用 mock object 直接构造事件，确保 clientX/clientY 正确传递
 */
function triggerWheel(
  handlers: Record<string, EventListener>,
  options: { deltaY: number; clientX: number; clientY: number },
): { preventDefaultSpy: ReturnType<typeof vi.fn> } {
  const preventDefault = vi.fn();
  const event = {
    deltaY: options.deltaY,
    clientX: options.clientX,
    clientY: options.clientY,
    preventDefault,
  } as unknown as WheelEvent;
  const handler = handlers.wheel;
  if (handler) {
    handler(event);
  }
  return { preventDefaultSpy: preventDefault };
}

describe('use-sequence-viewport', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  // ============================================================
  // 基础平移测试
  // ============================================================

  it('初始状态 viewport 应为 DEFAULT_VIEWPORT，isPanning 为 false', () => {
    const onViewportChange = vi.fn();
    const { ref } = createMockSvgRef();

    const { result } = renderHook(() =>
      useSequenceViewport({ syncViewport: null, onViewportChange, svgRef: ref }),
    );

    expect(result.current.viewport).toEqual(DEFAULT_VIEWPORT);
    expect(result.current.isPanning).toBe(false);
  });

  it('startPan 应设置 isPanning 为 true', () => {
    const onViewportChange = vi.fn();
    const { ref } = createMockSvgRef();

    const { result } = renderHook(() =>
      useSequenceViewport({ syncViewport: null, onViewportChange, svgRef: ref }),
    );

    act(() => {
      result.current.startPan(100, 200);
    });

    expect(result.current.isPanning).toBe(true);
  });

  it('updatePan 在 panning 时应更新 viewport 并调用 onViewportChange', () => {
    const onViewportChange = vi.fn();
    const { ref } = createMockSvgRef();

    const { result } = renderHook(() =>
      useSequenceViewport({ syncViewport: null, onViewportChange, svgRef: ref }),
    );

    act(() => {
      result.current.startPan(100, 200);
    });

    act(() => {
      result.current.updatePan(150, 250);
    });

    // delta = (50, 50)，初始 viewport = {x:0, y:0, zoom:1}
    expect(result.current.viewport).toEqual({ x: 50, y: 50, zoom: 1 });
    expect(onViewportChange).toHaveBeenCalledWith({ x: 50, y: 50, zoom: 1 });
  });

  it('updatePan 在 idle 时应无操作', () => {
    const onViewportChange = vi.fn();
    const { ref } = createMockSvgRef();

    const { result } = renderHook(() =>
      useSequenceViewport({ syncViewport: null, onViewportChange, svgRef: ref }),
    );

    act(() => {
      result.current.updatePan(150, 250);
    });

    expect(result.current.viewport).toEqual(DEFAULT_VIEWPORT);
    expect(onViewportChange).not.toHaveBeenCalled();
  });

  // ============================================================
  // SVG width/height="100%" + scaleFactor≠1 平移场景
  // 平移 delta 必须基于 viewBox 坐标计算，否则屏幕像素 delta 在
  // scaleFactor≠1 时会导致平移距离错误（过头或迟钝）
  // ============================================================

  it('updatePan 在 scaleFactor=2 时应基于 viewBox delta 计算平移（避免过头）', () => {
    const onViewportChange = vi.fn();
    // rect = 800x600，viewBox = 400x300 → scaleFactor = min(2, 2) = 2
    const { ref } = createMockSvgRef(
      { left: 0, top: 0, width: 800, height: 600 },
      { width: 400, height: 300 },
    );

    const { result } = renderHook(() =>
      useSequenceViewport({ syncViewport: null, onViewportChange, svgRef: ref }),
    );

    act(() => {
      result.current.startPan(100, 200);
    });

    act(() => {
      // 屏幕移动 (100, 100) → viewBox 移动 (50, 50)（除 scaleFactor=2）
      result.current.updatePan(200, 300);
    });

    // 起点 viewBox 坐标 = (100/2, 200/2) = (50, 100)
    // 当前 viewBox 坐标 = (200/2, 300/2) = (100, 150)
    // delta = (50, 50)，加到起点 viewport {0, 0} = (50, 50)
    expect(result.current.viewport).toEqual({ x: 50, y: 50, zoom: 1 });
    expect(onViewportChange).toHaveBeenCalledWith({ x: 50, y: 50, zoom: 1 });
  });

  it('updatePan 在 scaleFactor=0.5 时应基于 viewBox delta 计算平移（避免迟钝）', () => {
    const onViewportChange = vi.fn();
    // rect = 800x600，viewBox = 1600x1200 → scaleFactor = min(0.5, 0.5) = 0.5
    const { ref } = createMockSvgRef(
      { left: 0, top: 0, width: 800, height: 600 },
      { width: 1600, height: 1200 },
    );

    const { result } = renderHook(() =>
      useSequenceViewport({ syncViewport: null, onViewportChange, svgRef: ref }),
    );

    act(() => {
      result.current.startPan(100, 100);
    });

    act(() => {
      // 屏幕移动 (100, 100) → viewBox 移动 (200, 200)（除 scaleFactor=0.5）
      result.current.updatePan(200, 200);
    });

    // 起点 viewBox 坐标 = (100/0.5, 100/0.5) = (200, 200)
    // 当前 viewBox 坐标 = (200/0.5, 200/0.5) = (400, 400)
    // delta = (200, 200)，加到起点 viewport {0, 0} = (200, 200)
    expect(result.current.viewport).toEqual({ x: 200, y: 200, zoom: 1 });
    expect(onViewportChange).toHaveBeenCalledWith({ x: 200, y: 200, zoom: 1 });
  });

  it('updatePan 在容器有偏移（rect.left≠0）时应正确计算 viewBox delta', () => {
    const onViewportChange = vi.fn();
    // rect = {left:100, top:50, 800x600}, viewBox = 400x300 → scaleFactor = 2
    const { ref } = createMockSvgRef(
      { left: 100, top: 50, width: 800, height: 600 },
      { width: 400, height: 300 },
    );

    const { result } = renderHook(() =>
      useSequenceViewport({ syncViewport: null, onViewportChange, svgRef: ref }),
    );

    act(() => {
      // 屏幕 (200, 150) → viewBox ((200-100)/2, (150-50)/2) = (50, 50)
      result.current.startPan(200, 150);
    });

    act(() => {
      // 屏幕 (300, 250) → viewBox ((300-100)/2, (250-50)/2) = (100, 100)
      result.current.updatePan(300, 250);
    });

    // delta = (50, 50)
    expect(result.current.viewport).toEqual({ x: 50, y: 50, zoom: 1 });
    expect(onViewportChange).toHaveBeenCalledWith({ x: 50, y: 50, zoom: 1 });
  });

  it('endPan 应设置 isPanning 为 false', () => {
    const onViewportChange = vi.fn();
    const { ref } = createMockSvgRef();

    const { result } = renderHook(() =>
      useSequenceViewport({ syncViewport: null, onViewportChange, svgRef: ref }),
    );

    act(() => {
      result.current.startPan(100, 200);
    });

    act(() => {
      result.current.endPan();
    });

    expect(result.current.isPanning).toBe(false);
  });

  it('resetViewport 应重置到 DEFAULT_VIEWPORT 并调用 onViewportChange', () => {
    const onViewportChange = vi.fn();
    const { ref } = createMockSvgRef();

    const { result } = renderHook(() =>
      useSequenceViewport({ syncViewport: null, onViewportChange, svgRef: ref }),
    );

    // 先平移改变 viewport
    act(() => {
      result.current.startPan(100, 200);
    });
    act(() => {
      result.current.updatePan(150, 250);
    });

    onViewportChange.mockClear();

    act(() => {
      result.current.resetViewport();
    });

    expect(result.current.viewport).toEqual(DEFAULT_VIEWPORT);
    expect(onViewportChange).toHaveBeenCalledWith(DEFAULT_VIEWPORT);
  });

  // ============================================================
  // syncViewport 远端同步测试
  // ============================================================

  it('syncViewport 非 null 时应更新本地 viewport', () => {
    const onViewportChange = vi.fn();
    const { ref } = createMockSvgRef();
    const remoteViewport: Viewport = { x: 10, y: 20, zoom: 1.5 };

    const { result, rerender } = renderHook(
      (props) => useSequenceViewport(props),
      { initialProps: { syncViewport: null as Viewport | null, onViewportChange, svgRef: ref } },
    );

    rerender({ syncViewport: remoteViewport, onViewportChange, svgRef: ref });

    expect(result.current.viewport).toEqual(remoteViewport);
  });

  it('syncViewport 为 null 时应无操作', () => {
    const onViewportChange = vi.fn();
    const { ref } = createMockSvgRef();

    const { result, rerender } = renderHook(
      (props) => useSequenceViewport(props),
      { initialProps: { syncViewport: null as Viewport | null, onViewportChange, svgRef: ref } },
    );

    rerender({ syncViewport: null, onViewportChange, svgRef: ref });

    expect(result.current.viewport).toEqual(DEFAULT_VIEWPORT);
  });

  it('syncViewport 与上次相同时应跳过 setViewport（防循环）', () => {
    const onViewportChange = vi.fn();
    const { ref, handlers } = createMockSvgRef();
    const remoteViewport: Viewport = { x: 10, y: 20, zoom: 1 };

    const { result, rerender } = renderHook(
      (props) => useSequenceViewport(props),
      { initialProps: { syncViewport: null as Viewport | null, onViewportChange, svgRef: ref } },
    );

    // 第一次 syncViewport 更新
    rerender({ syncViewport: remoteViewport, onViewportChange, svgRef: ref });
    expect(result.current.viewport).toEqual(remoteViewport);

    // 本地 wheel 改变 viewport
    act(() => {
      triggerWheel(handlers, { deltaY: 100, clientX: 400, clientY: 300 });
    });
    // viewport 已变化（不再是 remoteViewport）

    // 第二次 rerender 相同 syncViewport，应跳过（不覆盖本地 viewport）
    rerender({ syncViewport: remoteViewport, onViewportChange, svgRef: ref });

    // viewport 应保持 wheel 后的值，未被 syncViewport 覆盖
    expect(result.current.viewport).not.toEqual(remoteViewport);
    expect(result.current.viewport.zoom).toBeCloseTo(0.9, 5);
  });

  it('syncViewport 更新后守卫期间 wheel 不应调用 onViewportChange（防循环守卫）', () => {
    vi.useFakeTimers();
    const onViewportChange = vi.fn();
    const { ref, handlers } = createMockSvgRef();
    const remoteViewport: Viewport = { x: 10, y: 20, zoom: 1 };

    const { result, rerender } = renderHook(
      (props) => useSequenceViewport(props),
      { initialProps: { syncViewport: null as Viewport | null, onViewportChange, svgRef: ref } },
    );

    // 初始 wheel（守卫 false）→ onViewportChange 被调用
    act(() => {
      triggerWheel(handlers, { deltaY: 100, clientX: 400, clientY: 300 });
    });
    expect(onViewportChange).toHaveBeenCalledTimes(1);

    // syncViewport 更新 → 守卫开启，setTimeout(0) 调度
    act(() => {
      rerender({ syncViewport: remoteViewport, onViewportChange, svgRef: ref });
    });

    // 守卫期间 wheel → onViewportChange 不应被调用
    act(() => {
      triggerWheel(handlers, { deltaY: 100, clientX: 400, clientY: 300 });
    });
    expect(onViewportChange).toHaveBeenCalledTimes(1); // 仍是 1 次

    // 推进 setTimeout(0) → 守卫关闭
    act(() => {
      vi.advanceTimersByTime(0);
    });

    // 守卫关闭后 wheel → onViewportChange 被调用
    act(() => {
      triggerWheel(handlers, { deltaY: 100, clientX: 400, clientY: 300 });
    });
    expect(onViewportChange).toHaveBeenCalledTimes(2);

    // result 仅用于避免未使用变量 lint
    expect(result.current.viewport).toBeDefined();
  });

  // ============================================================
  // wheel 滚轮缩放测试
  // ============================================================

  it('wheel 向下滚动应缩小 zoom（zoom-to-cursor）', () => {
    const onViewportChange = vi.fn();
    const { ref, handlers } = createMockSvgRef();

    const { result } = renderHook(() =>
      useSequenceViewport({ syncViewport: null, onViewportChange, svgRef: ref }),
    );

    act(() => {
      triggerWheel(handlers, { deltaY: 100, clientX: 400, clientY: 300 });
    });

    // zoomDelta = 0.9 (deltaY > 0)
    // newZoom = clampZoom(1 * 0.9) = 0.9
    // ratio = 0.9 / 1 = 0.9
    // newX = 400 - (400 - 0) * 0.9 = 40
    // newY = 300 - (300 - 0) * 0.9 = 30
    expect(result.current.viewport.zoom).toBeCloseTo(0.9, 5);
    expect(result.current.viewport.x).toBeCloseTo(40, 5);
    expect(result.current.viewport.y).toBeCloseTo(30, 5);
  });

  it('wheel 向上滚动应放大 zoom（zoom-to-cursor）', () => {
    const onViewportChange = vi.fn();
    const { ref, handlers } = createMockSvgRef();

    const { result } = renderHook(() =>
      useSequenceViewport({ syncViewport: null, onViewportChange, svgRef: ref }),
    );

    act(() => {
      triggerWheel(handlers, { deltaY: -100, clientX: 400, clientY: 300 });
    });

    // zoomDelta = 1.1 (deltaY < 0)
    // newZoom = clampZoom(1 * 1.1) = 1.1
    // ratio = 1.1 / 1 = 1.1
    // newX = 400 - (400 - 0) * 1.1 = -40
    // newY = 300 - (300 - 0) * 1.1 = -30
    expect(result.current.viewport.zoom).toBeCloseTo(1.1, 5);
    expect(result.current.viewport.x).toBeCloseTo(-40, 5);
    expect(result.current.viewport.y).toBeCloseTo(-30, 5);
  });

  it('wheel 应调用 preventDefault 阻止页面滚动', () => {
    const onViewportChange = vi.fn();
    const { ref, handlers } = createMockSvgRef();

    renderHook(() =>
      useSequenceViewport({ syncViewport: null, onViewportChange, svgRef: ref }),
    );

    let preventDefaultSpy: ReturnType<typeof vi.fn> | null = null;
    act(() => {
      const result = triggerWheel(handlers, { deltaY: 100, clientX: 400, clientY: 300 });
      preventDefaultSpy = result.preventDefaultSpy;
    });

    expect(preventDefaultSpy).toHaveBeenCalled();
  });

  it('wheel 应调用 onViewportChange 通知外部（守卫 false 时）', () => {
    const onViewportChange = vi.fn();
    const { ref, handlers } = createMockSvgRef();

    renderHook(() =>
      useSequenceViewport({ syncViewport: null, onViewportChange, svgRef: ref }),
    );

    act(() => {
      triggerWheel(handlers, { deltaY: 100, clientX: 400, clientY: 300 });
    });

    expect(onViewportChange).toHaveBeenCalledTimes(1);
    // 验证传入的 viewport 符合 zoom-to-cursor 计算
    expect(onViewportChange).toHaveBeenCalledWith(
      expect.objectContaining({ zoom: 0.9, x: 40, y: 30 }),
    );
  });

  // ============================================================
  // SVG width/height="100%" + scaleFactor≠1 场景
  // wheel handler 必须先 screenToViewBox 转换坐标，再传给 computeZoomViewport
  // 否则 zoom-to-cursor 会因 scaleFactor 错位
  // ============================================================

  it('wheel 在 scaleFactor=2 时应正确计算 zoom-to-cursor（viewBox 缩小一半）', () => {
    const onViewportChange = vi.fn();
    // rect = 800x600，viewBox = 400x300 → scaleFactor = min(2, 2) = 2
    const { ref, handlers } = createMockSvgRef(
      { left: 0, top: 0, width: 800, height: 600 },
      { width: 400, height: 300 },
    );

    const { result } = renderHook(() =>
      useSequenceViewport({ syncViewport: null, onViewportChange, svgRef: ref }),
    );

    act(() => {
      triggerWheel(handlers, { deltaY: 100, clientX: 400, clientY: 300 });
    });

    // 屏幕坐标 (400, 300) → viewBox 坐标 (200, 150)（除以 scaleFactor=2）
    // zoomDelta = 0.9, newZoom = 0.9, ratio = 0.9
    // newX = 200 - (200 - 0) * 0.9 = 20
    // newY = 150 - (150 - 0) * 0.9 = 15
    expect(result.current.viewport.zoom).toBeCloseTo(0.9, 5);
    expect(result.current.viewport.x).toBeCloseTo(20, 5);
    expect(result.current.viewport.y).toBeCloseTo(15, 5);
  });

  it('wheel 在 scaleFactor=0.5 时应正确计算 zoom-to-cursor（viewBox 放大一倍）', () => {
    const onViewportChange = vi.fn();
    // rect = 800x600，viewBox = 1600x1200 → scaleFactor = min(0.5, 0.5) = 0.5
    const { ref, handlers } = createMockSvgRef(
      { left: 0, top: 0, width: 800, height: 600 },
      { width: 1600, height: 1200 },
    );

    const { result } = renderHook(() =>
      useSequenceViewport({ syncViewport: null, onViewportChange, svgRef: ref }),
    );

    act(() => {
      triggerWheel(handlers, { deltaY: -100, clientX: 400, clientY: 300 });
    });

    // 屏幕坐标 (400, 300) → viewBox 坐标 (800, 600)（除以 scaleFactor=0.5）
    // zoomDelta = 1.1, newZoom = 1.1, ratio = 1.1
    // newX = 800 - (800 - 0) * 1.1 = -80
    // newY = 600 - (600 - 0) * 1.1 = -60
    expect(result.current.viewport.zoom).toBeCloseTo(1.1, 5);
    expect(result.current.viewport.x).toBeCloseTo(-80, 5);
    expect(result.current.viewport.y).toBeCloseTo(-60, 5);
  });
});
