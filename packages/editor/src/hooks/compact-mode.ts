/**
 * 响应式紧凑模式 — 容器宽度不足时隐藏编辑器左右侧面板
 *
 * 判定模型：
 * - 手动覆盖（持久化）优先：compact=强制紧凑，expanded=强制展开
 * - auto：跟随容器实测宽度，小于 COMPACT_WIDTH 时紧凑
 *
 * 只负责布局判定，不修改面板内部状态，也不影响面板折叠状态。
 */
import { useCallback, useEffect, useState, type RefObject } from 'react';

/** 紧凑模式阈值（px）：容器宽度低于该值时自动隐藏左右面板 */
export const COMPACT_WIDTH = 600;

/** 手动覆盖状态 */
export type CompactOverride = 'auto' | 'compact' | 'expanded';

const STORAGE_KEY = 'mermaid-editor-compact-override';

/**
 * 纯判定：手动覆盖优先，否则按宽度
 * 宽度未知（<=0）时 auto 判定为不紧凑，避免首帧闪隐藏
 */
export function resolveCompactMode(override: CompactOverride, width: number): boolean {
  if (override === 'compact') return true;
  if (override === 'expanded') return false;
  return width > 0 && width < COMPACT_WIDTH;
}

function readOverride(): CompactOverride {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === 'compact' || stored === 'expanded' ? stored : 'auto';
  } catch {
    return 'auto';
  }
}

function writeOverride(override: CompactOverride): void {
  try {
    if (override === 'auto') {
      localStorage.removeItem(STORAGE_KEY);
    } else {
      localStorage.setItem(STORAGE_KEY, override);
    }
  } catch {
    // 存储不可用（隐私模式/配额）时只保留内存状态
  }
}

export interface CompactModeState {
  /** 当前是否紧凑：手动覆盖优先，否则跟随容器宽度 */
  compact: boolean;
  /** 切换手动覆盖：当前紧凑 → expanded；否则 → compact */
  toggleCompact: () => void;
}

/** 监听容器宽度并返回紧凑状态；手动覆盖持久化到 localStorage */
export function useCompactMode(ref: RefObject<HTMLElement | null>): CompactModeState {
  const [override, setOverride] = useState<CompactOverride>(readOverride);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const element = ref.current;
    if (element === null) return;

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) setWidth(entry.contentRect.width);
    });
    observer.observe(element);
    setWidth(element.getBoundingClientRect().width);

    return () => {
      observer.disconnect();
    };
  }, [ref]);

  const compact = resolveCompactMode(override, width);

  const toggleCompact = useCallback(() => {
    setOverride((current) => {
      const next: CompactOverride = resolveCompactMode(current, width) ? 'expanded' : 'compact';
      writeOverride(next);
      return next;
    });
  }, [width]);

  return { compact, toggleCompact };
}
