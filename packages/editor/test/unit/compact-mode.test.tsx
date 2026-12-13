/**
 * 响应式紧凑模式测试
 *
 * 覆盖：
 * - resolveCompactMode 真值表（auto / compact / expanded × 宽/窄/未知宽度）
 * - useCompactMode：宽度跨阈值自动切换、手动切换、持久化
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { useRef } from 'react';
import {
  COMPACT_WIDTH,
  resolveCompactMode,
  useCompactMode,
} from '@/hooks/compact-mode';

/** 可手动驱动的 ResizeObserver 桩 */
class FakeResizeObserver {
  static instance: FakeResizeObserver | null = null;
  private callback: ResizeObserverCallback;
  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
    FakeResizeObserver.instance = this;
  }
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {
    if (FakeResizeObserver.instance === this) FakeResizeObserver.instance = null;
  }
  emit(width: number): void {
    this.callback([{ contentRect: { width } } as ResizeObserverEntry], this as unknown as ResizeObserver);
  }
}

describe('resolveCompactMode', () => {
  it('auto 下窄于阈值时紧凑，达到阈值时展开', () => {
    expect(resolveCompactMode('auto', COMPACT_WIDTH - 1)).toBe(true);
    expect(resolveCompactMode('auto', COMPACT_WIDTH)).toBe(false);
    expect(resolveCompactMode('auto', COMPACT_WIDTH + 200)).toBe(false);
  });

  it('auto 下宽度未知（0）时不紧凑，避免首帧闪隐藏', () => {
    expect(resolveCompactMode('auto', 0)).toBe(false);
  });

  it('手动输入优先于宽度', () => {
    expect(resolveCompactMode('compact', COMPACT_WIDTH + 500)).toBe(true);
    expect(resolveCompactMode('expanded', 200)).toBe(false);
  });
});

function Probe() {
  const ref = useRef<HTMLDivElement>(null);
  const { compact, toggleCompact } = useCompactMode(ref);
  return (
    <div>
      <div ref={ref} data-testid="scope" data-compact={compact || undefined} />
      <button type="button" onClick={toggleCompact}>
        切换
      </button>
    </div>
  );
}

describe('useCompactMode', () => {
  const originalResizeObserver = globalThis.ResizeObserver;

  beforeEach(() => {
    localStorage.clear();
    FakeResizeObserver.instance = null;
    globalThis.ResizeObserver = FakeResizeObserver as unknown as typeof ResizeObserver;
  });

  afterEach(() => {
    globalThis.ResizeObserver = originalResizeObserver;
    vi.restoreAllMocks();
  });

  it('宽度跨过阈值时自动切换 data-compact', () => {
    render(<Probe />);
    const scope = screen.getByTestId('scope');
    const observer = FakeResizeObserver.instance;
    expect(observer).not.toBeNull();

    act(() => {
      observer!.emit(COMPACT_WIDTH - 100);
    });
    expect(scope).toHaveAttribute('data-compact');

    act(() => {
      observer!.emit(COMPACT_WIDTH + 100);
    });
    expect(scope).not.toHaveAttribute('data-compact');
  });

  it('手动切换会把覆盖状态写入 localStorage', () => {
    render(<Probe />);
    const scope = screen.getByTestId('scope');
    const observer = FakeResizeObserver.instance;

    act(() => {
      observer!.emit(COMPACT_WIDTH + 300);
    });
    expect(scope).not.toHaveAttribute('data-compact');

    act(() => {
      screen.getByRole('button', { name: '切换' }).click();
    });
    expect(scope).toHaveAttribute('data-compact');
    expect(localStorage.getItem('mermaid-editor-compact-override')).toBe('compact');
  });

  it('窄视口下强制展开后不再自动紧凑，且持久化', () => {
    render(<Probe />);
    const scope = screen.getByTestId('scope');
    const observer = FakeResizeObserver.instance;

    act(() => {
      observer!.emit(200);
    });
    expect(scope).toHaveAttribute('data-compact');

    act(() => {
      screen.getByRole('button', { name: '切换' }).click();
    });
    expect(scope).not.toHaveAttribute('data-compact');
    expect(localStorage.getItem('mermaid-editor-compact-override')).toBe('expanded');
  });
});
