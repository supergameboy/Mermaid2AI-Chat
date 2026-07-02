/**
 * use-sequence-reorder 排序拖拽 hook 测试
 *
 * 单一职责：验证排序拖拽状态机正确管理 idle/reordering 状态转换
 *
 * 覆盖范围：
 *   - 初始状态为 idle
 *   - startReorderDrag 转换为 reordering，存储 SVG Y 坐标和 originalIndex
 *   - updateDragPosition 更新 currentY 和 dropIndex（通过 hitTestDropIndex）
 *   - endDrag 触发 onReorderMessage（即使 dropIndex === originalIndex 也调用）
 *   - endDrag 后状态回到 idle
 *   - cancelDrag 回到 idle
 *   - idle 状态下 endDrag/updateDragPosition 无操作
 *   - window 事件监听器注册/移除
 *   - ESC 键取消拖拽
 *   - window mousemove/mouseup 自动触发
 *   - toSvgCoords 被调用以转换坐标
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSequenceReorder } from '@/sequence/use-sequence-reorder';

/** 创建 mock toSvgCoords（直接返回 clientX/Y 作为 SVG 坐标，简化测试） */
function createMockToSvgCoords() {
  return (clientX: number, clientY: number) => ({ x: clientX, y: clientY });
}

/** 创建 mock hitTestDropIndex，返回固定 dropIndex */
function createMockHitTestDropIndex(dropIndex: number) {
  return vi.fn().mockReturnValue(dropIndex);
}

describe('use-sequence-reorder', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('初始状态应为 idle', () => {
    const onReorderMessage = vi.fn();
    const hitTestDropIndex = createMockHitTestDropIndex(0);
    const toSvgCoords = createMockToSvgCoords();

    const { result } = renderHook(() =>
      useSequenceReorder({ onReorderMessage, hitTestDropIndex, toSvgCoords }),
    );

    expect(result.current.dragState.type).toBe('idle');
  });

  it('startReorderDrag 应转换为 reordering 状态并存储 SVG Y 坐标和 originalIndex', () => {
    const onReorderMessage = vi.fn();
    const hitTestDropIndex = createMockHitTestDropIndex(0);
    const toSvgCoords = createMockToSvgCoords();

    const { result } = renderHook(() =>
      useSequenceReorder({ onReorderMessage, hitTestDropIndex, toSvgCoords }),
    );

    act(() => {
      result.current.startReorderDrag('M1', 2, 100, 200);
    });

    expect(result.current.dragState.type).toBe('reordering');
    if (result.current.dragState.type === 'reordering') {
      expect(result.current.dragState.messageId).toBe('M1');
      expect(result.current.dragState.originalIndex).toBe(2);
      expect(result.current.dragState.currentY).toBe(200);
      // 初始 dropIndex === originalIndex（startReorderDrag 不调用 hitTestDropIndex）
      expect(result.current.dragState.dropIndex).toBe(2);
    }
  });

  it('updateDragPosition 应更新 currentY 和 dropIndex', () => {
    const onReorderMessage = vi.fn();
    const hitTestDropIndex = createMockHitTestDropIndex(3);
    const toSvgCoords = createMockToSvgCoords();

    const { result } = renderHook(() =>
      useSequenceReorder({ onReorderMessage, hitTestDropIndex, toSvgCoords }),
    );

    act(() => {
      result.current.startReorderDrag('M1', 0, 100, 200);
    });

    act(() => {
      result.current.updateDragPosition(100, 350);
    });

    if (result.current.dragState.type === 'reordering') {
      expect(result.current.dragState.currentY).toBe(350);
      expect(hitTestDropIndex).toHaveBeenCalledWith(350);
      expect(result.current.dragState.dropIndex).toBe(3);
    }
  });

  it('endDrag 应触发 onReorderMessage 并回到 idle', () => {
    const onReorderMessage = vi.fn();
    const hitTestDropIndex = createMockHitTestDropIndex(2);
    const toSvgCoords = createMockToSvgCoords();

    const { result } = renderHook(() =>
      useSequenceReorder({ onReorderMessage, hitTestDropIndex, toSvgCoords }),
    );

    act(() => {
      result.current.startReorderDrag('M1', 0, 100, 200);
    });

    act(() => {
      result.current.updateDragPosition(100, 300);
    });

    act(() => {
      result.current.endDrag();
    });

    expect(onReorderMessage).toHaveBeenCalledWith('M1', 0, 2);
    expect(result.current.dragState.type).toBe('idle');
  });

  it('endDrag 即使 dropIndex === originalIndex 也应调用 onReorderMessage（边界 #4）', () => {
    const onReorderMessage = vi.fn();
    const hitTestDropIndex = createMockHitTestDropIndex(0);
    const toSvgCoords = createMockToSvgCoords();

    const { result } = renderHook(() =>
      useSequenceReorder({ onReorderMessage, hitTestDropIndex, toSvgCoords }),
    );

    act(() => {
      result.current.startReorderDrag('M1', 0, 100, 200);
    });

    // 不调用 updateDragPosition，dropIndex 仍 === originalIndex === 0
    act(() => {
      result.current.endDrag();
    });

    // 边界 #4：仍调用 onReorderMessage（splice 后无变化由调用方处理）
    expect(onReorderMessage).toHaveBeenCalledWith('M1', 0, 0);
    expect(result.current.dragState.type).toBe('idle');
  });

  it('cancelDrag 应回到 idle 且不调用 onReorderMessage', () => {
    const onReorderMessage = vi.fn();
    const hitTestDropIndex = createMockHitTestDropIndex(2);
    const toSvgCoords = createMockToSvgCoords();

    const { result } = renderHook(() =>
      useSequenceReorder({ onReorderMessage, hitTestDropIndex, toSvgCoords }),
    );

    act(() => {
      result.current.startReorderDrag('M1', 0, 100, 200);
    });

    act(() => {
      result.current.cancelDrag();
    });

    expect(result.current.dragState.type).toBe('idle');
    expect(onReorderMessage).not.toHaveBeenCalled();
  });

  it('idle 状态下 endDrag 应无操作（不调用 onReorderMessage）', () => {
    const onReorderMessage = vi.fn();
    const hitTestDropIndex = createMockHitTestDropIndex(0);
    const toSvgCoords = createMockToSvgCoords();

    const { result } = renderHook(() =>
      useSequenceReorder({ onReorderMessage, hitTestDropIndex, toSvgCoords }),
    );

    act(() => {
      result.current.endDrag();
    });

    expect(onReorderMessage).not.toHaveBeenCalled();
    expect(result.current.dragState.type).toBe('idle');
  });

  it('idle 状态下 updateDragPosition 应无操作', () => {
    const onReorderMessage = vi.fn();
    const hitTestDropIndex = createMockHitTestDropIndex(2);
    const toSvgCoords = createMockToSvgCoords();

    const { result } = renderHook(() =>
      useSequenceReorder({ onReorderMessage, hitTestDropIndex, toSvgCoords }),
    );

    act(() => {
      result.current.updateDragPosition(100, 300);
    });

    expect(hitTestDropIndex).not.toHaveBeenCalled();
    expect(result.current.dragState.type).toBe('idle');
  });

  it('startReorderDrag 后应注册 window mousemove/mouseup/keydown 监听器', () => {
    const onReorderMessage = vi.fn();
    const hitTestDropIndex = createMockHitTestDropIndex(0);
    const toSvgCoords = createMockToSvgCoords();
    const spy = vi.spyOn(window, 'addEventListener');

    const { result } = renderHook(() =>
      useSequenceReorder({ onReorderMessage, hitTestDropIndex, toSvgCoords }),
    );

    act(() => {
      result.current.startReorderDrag('M1', 0, 100, 200);
    });

    expect(spy).toHaveBeenCalledWith('mousemove', expect.any(Function));
    expect(spy).toHaveBeenCalledWith('mouseup', expect.any(Function));
    expect(spy).toHaveBeenCalledWith('keydown', expect.any(Function));

    spy.mockRestore();
  });

  it('endDrag 后应移除 window 事件监听器', () => {
    const onReorderMessage = vi.fn();
    const hitTestDropIndex = createMockHitTestDropIndex(0);
    const toSvgCoords = createMockToSvgCoords();
    const spy = vi.spyOn(window, 'removeEventListener');

    const { result } = renderHook(() =>
      useSequenceReorder({ onReorderMessage, hitTestDropIndex, toSvgCoords }),
    );

    act(() => {
      result.current.startReorderDrag('M1', 0, 100, 200);
    });

    act(() => {
      result.current.endDrag();
    });

    expect(spy).toHaveBeenCalledWith('mousemove', expect.any(Function));
    expect(spy).toHaveBeenCalledWith('mouseup', expect.any(Function));
    expect(spy).toHaveBeenCalledWith('keydown', expect.any(Function));

    spy.mockRestore();
  });

  it('ESC 键应取消拖拽', () => {
    const onReorderMessage = vi.fn();
    const hitTestDropIndex = createMockHitTestDropIndex(2);
    const toSvgCoords = createMockToSvgCoords();

    const { result } = renderHook(() =>
      useSequenceReorder({ onReorderMessage, hitTestDropIndex, toSvgCoords }),
    );

    act(() => {
      result.current.startReorderDrag('M1', 0, 100, 200);
    });

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });

    expect(result.current.dragState.type).toBe('idle');
    expect(onReorderMessage).not.toHaveBeenCalled();
  });

  it('reordering 状态下 window mousemove 应自动更新 currentY 和 dropIndex', () => {
    const onReorderMessage = vi.fn();
    const hitTestDropIndex = createMockHitTestDropIndex(3);
    const toSvgCoords = createMockToSvgCoords();

    const { result } = renderHook(() =>
      useSequenceReorder({ onReorderMessage, hitTestDropIndex, toSvgCoords }),
    );

    act(() => {
      result.current.startReorderDrag('M1', 0, 100, 200);
    });

    act(() => {
      window.dispatchEvent(new MouseEvent('mousemove', { clientX: 100, clientY: 400 }));
    });

    if (result.current.dragState.type === 'reordering') {
      expect(result.current.dragState.currentY).toBe(400);
      expect(result.current.dragState.dropIndex).toBe(3);
    }
  });

  it('reordering 状态下 window mouseup 应触发 endDrag', () => {
    const onReorderMessage = vi.fn();
    const hitTestDropIndex = createMockHitTestDropIndex(2);
    const toSvgCoords = createMockToSvgCoords();

    const { result } = renderHook(() =>
      useSequenceReorder({ onReorderMessage, hitTestDropIndex, toSvgCoords }),
    );

    act(() => {
      result.current.startReorderDrag('M1', 0, 100, 200);
    });

    act(() => {
      result.current.updateDragPosition(100, 300);
    });

    act(() => {
      window.dispatchEvent(new MouseEvent('mouseup'));
    });

    expect(onReorderMessage).toHaveBeenCalledWith('M1', 0, 2);
    expect(result.current.dragState.type).toBe('idle');
  });

  it('toSvgCoords 应被调用以转换坐标', () => {
    const onReorderMessage = vi.fn();
    const hitTestDropIndex = createMockHitTestDropIndex(0);
    const toSvgCoords = vi.fn().mockReturnValue({ x: 50, y: 60 });

    const { result } = renderHook(() =>
      useSequenceReorder({ onReorderMessage, hitTestDropIndex, toSvgCoords }),
    );

    act(() => {
      result.current.startReorderDrag('M1', 0, 100, 200);
    });

    expect(toSvgCoords).toHaveBeenCalledWith(100, 200);
    if (result.current.dragState.type === 'reordering') {
      // 存储 SVG Y 坐标（60），而非屏幕 Y（200）
      expect(result.current.dragState.currentY).toBe(60);
    }
  });
});
