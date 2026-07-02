/**
 * use-sequence-connect 连线拖拽 hook 测试
 *
 * 单一职责：验证连线拖拽状态机正确管理 idle/connecting 状态转换
 *
 * 覆盖范围：
 *   - 初始状态为 idle
 *   - startConnectionDrag 转换为 connecting，存储 SVG 坐标
 *   - updateDragPosition 更新 currentX/Y
 *   - endDrag 命中参与者 → onCreateMessage
 *   - endDrag 未命中 → 回到 idle
 *   - cancelDrag → 回到 idle
 *   - ESC 键取消拖拽
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSequenceConnect } from '@/sequence/use-sequence-connect';

/** 创建 mock toSvgCoords（直接返回 clientX/Y 作为 SVG 坐标，简化测试） */
function createMockToSvgCoords() {
  return (clientX: number, clientY: number) => ({ x: clientX, y: clientY });
}

/** 创建 mock hitTestParticipant，命中指定 id 或返回 null */
function createMockHitTest(hitId: string | null) {
  return vi.fn().mockReturnValue(hitId);
}

describe('use-sequence-connect', () => {
  beforeEach(() => {
    // 重置所有 mock
    vi.restoreAllMocks();
  });

  afterEach(() => {
    // 清理 window 事件监听器
    vi.clearAllMocks();
  });

  it('初始状态应为 idle', () => {
    const onCreateMessage = vi.fn();
    const hitTestParticipant = createMockHitTest(null);
    const toSvgCoords = createMockToSvgCoords();

    const { result } = renderHook(() =>
      useSequenceConnect({ onCreateMessage, hitTestParticipant, toSvgCoords }),
    );

    expect(result.current.dragState.type).toBe('idle');
  });

  it('startConnectionDrag 应转换为 connecting 状态并存储 SVG 坐标', () => {
    const onCreateMessage = vi.fn();
    const hitTestParticipant = createMockHitTest(null);
    const toSvgCoords = createMockToSvgCoords();

    const { result } = renderHook(() =>
      useSequenceConnect({ onCreateMessage, hitTestParticipant, toSvgCoords }),
    );

    act(() => {
      result.current.startConnectionDrag('Alice', 100, 200);
    });

    expect(result.current.dragState.type).toBe('connecting');
    if (result.current.dragState.type === 'connecting') {
      expect(result.current.dragState.sourceId).toBe('Alice');
      expect(result.current.dragState.sourceX).toBe(100);
      expect(result.current.dragState.sourceY).toBe(200);
      expect(result.current.dragState.currentX).toBe(100);
      expect(result.current.dragState.currentY).toBe(200);
    }
  });

  it('updateDragPosition 应更新 currentX/Y', () => {
    const onCreateMessage = vi.fn();
    const hitTestParticipant = createMockHitTest(null);
    const toSvgCoords = createMockToSvgCoords();

    const { result } = renderHook(() =>
      useSequenceConnect({ onCreateMessage, hitTestParticipant, toSvgCoords }),
    );

    act(() => {
      result.current.startConnectionDrag('Alice', 100, 200);
    });

    act(() => {
      result.current.updateDragPosition(150, 250);
    });

    if (result.current.dragState.type === 'connecting') {
      expect(result.current.dragState.currentX).toBe(150);
      expect(result.current.dragState.currentY).toBe(250);
      // sourceX/Y 不应改变
      expect(result.current.dragState.sourceX).toBe(100);
      expect(result.current.dragState.sourceY).toBe(200);
    }
  });

  it('endDrag 命中参与者应调用 onCreateMessage 并回到 idle', () => {
    const onCreateMessage = vi.fn();
    const hitTestParticipant = createMockHitTest('Bob');
    const toSvgCoords = createMockToSvgCoords();

    const { result } = renderHook(() =>
      useSequenceConnect({ onCreateMessage, hitTestParticipant, toSvgCoords }),
    );

    act(() => {
      result.current.startConnectionDrag('Alice', 100, 200);
    });

    act(() => {
      result.current.endDrag(200, 300);
    });

    expect(hitTestParticipant).toHaveBeenCalledWith(200, 300);
    expect(onCreateMessage).toHaveBeenCalledWith('Alice', 'Bob');
    expect(result.current.dragState.type).toBe('idle');
  });

  it('endDrag 未命中应回到 idle 且不调用 onCreateMessage', () => {
    const onCreateMessage = vi.fn();
    const hitTestParticipant = createMockHitTest(null);
    const toSvgCoords = createMockToSvgCoords();

    const { result } = renderHook(() =>
      useSequenceConnect({ onCreateMessage, hitTestParticipant, toSvgCoords }),
    );

    act(() => {
      result.current.startConnectionDrag('Alice', 100, 200);
    });

    act(() => {
      result.current.endDrag(500, 500);
    });

    expect(hitTestParticipant).toHaveBeenCalledWith(500, 500);
    expect(onCreateMessage).not.toHaveBeenCalled();
    expect(result.current.dragState.type).toBe('idle');
  });

  it('cancelDrag 应回到 idle', () => {
    const onCreateMessage = vi.fn();
    const hitTestParticipant = createMockHitTest(null);
    const toSvgCoords = createMockToSvgCoords();

    const { result } = renderHook(() =>
      useSequenceConnect({ onCreateMessage, hitTestParticipant, toSvgCoords }),
    );

    act(() => {
      result.current.startConnectionDrag('Alice', 100, 200);
    });

    act(() => {
      result.current.cancelDrag();
    });

    expect(result.current.dragState.type).toBe('idle');
  });

  it('idle 状态下 endDrag 应无操作（不调用 hitTest 不调用 onCreateMessage）', () => {
    const onCreateMessage = vi.fn();
    const hitTestParticipant = createMockHitTest('Bob');
    const toSvgCoords = createMockToSvgCoords();

    const { result } = renderHook(() =>
      useSequenceConnect({ onCreateMessage, hitTestParticipant, toSvgCoords }),
    );

    act(() => {
      result.current.endDrag(100, 200);
    });

    expect(hitTestParticipant).not.toHaveBeenCalled();
    expect(onCreateMessage).not.toHaveBeenCalled();
    expect(result.current.dragState.type).toBe('idle');
  });

  it('idle 状态下 updateDragPosition 应无操作', () => {
    const onCreateMessage = vi.fn();
    const hitTestParticipant = createMockHitTest(null);
    const toSvgCoords = createMockToSvgCoords();

    const { result } = renderHook(() =>
      useSequenceConnect({ onCreateMessage, hitTestParticipant, toSvgCoords }),
    );

    act(() => {
      result.current.updateDragPosition(100, 200);
    });

    expect(result.current.dragState.type).toBe('idle');
  });

  it('startConnectionDrag 后应注册 window mousemove 监听器', () => {
    const onCreateMessage = vi.fn();
    const hitTestParticipant = createMockHitTest(null);
    const toSvgCoords = createMockToSvgCoords();
    const spy = vi.spyOn(window, 'addEventListener');

    const { result } = renderHook(() =>
      useSequenceConnect({ onCreateMessage, hitTestParticipant, toSvgCoords }),
    );

    act(() => {
      result.current.startConnectionDrag('Alice', 100, 200);
    });

    expect(spy).toHaveBeenCalledWith('mousemove', expect.any(Function));
    expect(spy).toHaveBeenCalledWith('mouseup', expect.any(Function));
    expect(spy).toHaveBeenCalledWith('keydown', expect.any(Function));

    spy.mockRestore();
  });

  it('endDrag 后应移除 window 事件监听器', () => {
    const onCreateMessage = vi.fn();
    const hitTestParticipant = createMockHitTest(null);
    const toSvgCoords = createMockToSvgCoords();
    const spy = vi.spyOn(window, 'removeEventListener');

    const { result } = renderHook(() =>
      useSequenceConnect({ onCreateMessage, hitTestParticipant, toSvgCoords }),
    );

    act(() => {
      result.current.startConnectionDrag('Alice', 100, 200);
    });

    act(() => {
      result.current.endDrag(100, 200);
    });

    expect(spy).toHaveBeenCalledWith('mousemove', expect.any(Function));
    expect(spy).toHaveBeenCalledWith('mouseup', expect.any(Function));
    expect(spy).toHaveBeenCalledWith('keydown', expect.any(Function));

    spy.mockRestore();
  });

  it('ESC 键应取消拖拽', () => {
    const onCreateMessage = vi.fn();
    const hitTestParticipant = createMockHitTest(null);
    const toSvgCoords = createMockToSvgCoords();

    const { result } = renderHook(() =>
      useSequenceConnect({ onCreateMessage, hitTestParticipant, toSvgCoords }),
    );

    act(() => {
      result.current.startConnectionDrag('Alice', 100, 200);
    });

    // 模拟 ESC 键按下
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });

    expect(result.current.dragState.type).toBe('idle');
    expect(onCreateMessage).not.toHaveBeenCalled();
  });

  it('connecting 状态下 window mousemove 应自动更新 currentX/Y', () => {
    const onCreateMessage = vi.fn();
    const hitTestParticipant = createMockHitTest(null);
    const toSvgCoords = createMockToSvgCoords();

    const { result } = renderHook(() =>
      useSequenceConnect({ onCreateMessage, hitTestParticipant, toSvgCoords }),
    );

    act(() => {
      result.current.startConnectionDrag('Alice', 100, 200);
    });

    // 模拟 window mousemove 事件
    act(() => {
      window.dispatchEvent(new MouseEvent('mousemove', { clientX: 300, clientY: 400 }));
    });

    if (result.current.dragState.type === 'connecting') {
      expect(result.current.dragState.currentX).toBe(300);
      expect(result.current.dragState.currentY).toBe(400);
    }
  });

  it('connecting 状态下 window mouseup 应触发 endDrag', () => {
    const onCreateMessage = vi.fn();
    const hitTestParticipant = createMockHitTest('Bob');
    const toSvgCoords = createMockToSvgCoords();

    const { result } = renderHook(() =>
      useSequenceConnect({ onCreateMessage, hitTestParticipant, toSvgCoords }),
    );

    act(() => {
      result.current.startConnectionDrag('Alice', 100, 200);
    });

    // 模拟 window mouseup 事件
    act(() => {
      window.dispatchEvent(new MouseEvent('mouseup', { clientX: 200, clientY: 300 }));
    });

    expect(hitTestParticipant).toHaveBeenCalledWith(200, 300);
    expect(onCreateMessage).toHaveBeenCalledWith('Alice', 'Bob');
    expect(result.current.dragState.type).toBe('idle');
  });

  it('toSvgCoords 应被调用以转换坐标', () => {
    const onCreateMessage = vi.fn();
    const hitTestParticipant = createMockHitTest(null);
    const toSvgCoords = vi.fn().mockReturnValue({ x: 50, y: 60 });

    const { result } = renderHook(() =>
      useSequenceConnect({ onCreateMessage, hitTestParticipant, toSvgCoords }),
    );

    act(() => {
      result.current.startConnectionDrag('Alice', 100, 200);
    });

    expect(toSvgCoords).toHaveBeenCalledWith(100, 200);
    if (result.current.dragState.type === 'connecting') {
      // 存储 SVG 坐标（50, 60），而非屏幕坐标（100, 200）
      expect(result.current.dragState.sourceX).toBe(50);
      expect(result.current.dragState.sourceY).toBe(60);
    }
  });
});
