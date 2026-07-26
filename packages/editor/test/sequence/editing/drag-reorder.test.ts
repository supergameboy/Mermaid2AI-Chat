/**
 * B5.4 拖拽排序测试
 *
 * 单一职责：验证 B4.4 四个拖拽 hook 的状态机正确性
 *   - useSequenceParticipantReorder：参与者横向排序（idle ↔ reordering）
 *   - useSequenceNoteReorder：Note 纵向排序（idle ↔ reordering）
 *   - useSequenceBlockResize：Block 上下边缘 resize（idle ↔ resizing）
 *   - useSequenceBoxAssign：参与者拖入/拖出 Box（idle ↔ assigning）
 *
 * 设计文档：docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B5-集成验证闭环.md
 * 第三层「拖拽排序」6 用例
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSequenceParticipantReorder } from '@/sequence/use-sequence-participant-reorder';
import { useSequenceNoteReorder } from '@/sequence/use-sequence-note-reorder';
import { useSequenceBlockResize } from '@/sequence/use-sequence-block-resize';
import { useSequenceBoxAssign } from '@/sequence/use-sequence-box-assign';

/** 创建 mock toSvgCoords（直接返回 clientX/Y 作为 SVG 坐标，简化测试） */
function createMockToSvgCoords() {
  return (clientX: number, clientY: number) => ({ x: clientX, y: clientY });
}

describe('B5.4 useSequenceParticipantReorder 参与者横向排序', () => {
  beforeEach(() => vi.restoreAllMocks());
  afterEach(() => vi.clearAllMocks());

  it('初始状态为 idle', () => {
    const onReorder = vi.fn();
    const hitTest = vi.fn().mockReturnValue(0);
    const { result } = renderHook(() =>
      useSequenceParticipantReorder({
        onReorderParticipant: onReorder,
        hitTestParticipantDropIndex: hitTest,
        toSvgCoords: createMockToSvgCoords(),
      }),
    );
    expect(result.current.dragState.type).toBe('idle');
  });

  it('startParticipantReorder → reordering 状态，存储 originalIndex 和 SVG X', () => {
    const onReorder = vi.fn();
    const hitTest = vi.fn().mockReturnValue(2);
    const { result } = renderHook(() =>
      useSequenceParticipantReorder({
        onReorderParticipant: onReorder,
        hitTestParticipantDropIndex: hitTest,
        toSvgCoords: createMockToSvgCoords(),
      }),
    );
    act(() => {
      result.current.startParticipantReorder('P1', 1, 100, 200);
    });
    expect(result.current.dragState.type).toBe('reordering');
    if (result.current.dragState.type === 'reordering') {
      expect(result.current.dragState.participantId).toBe('P1');
      expect(result.current.dragState.originalIndex).toBe(1);
      expect(result.current.dragState.currentX).toBe(100);
      expect(result.current.dragState.dropIndex).toBe(1); // 初始 dropIndex = originalIndex
    }
  });

  it('updateDragPosition 更新 currentX 和 dropIndex', () => {
    const onReorder = vi.fn();
    const hitTest = vi.fn().mockReturnValue(3);
    const { result } = renderHook(() =>
      useSequenceParticipantReorder({
        onReorderParticipant: onReorder,
        hitTestParticipantDropIndex: hitTest,
        toSvgCoords: createMockToSvgCoords(),
      }),
    );
    act(() => result.current.startParticipantReorder('P1', 0, 50, 100));
    act(() => result.current.updateDragPosition(300, 100));
    if (result.current.dragState.type === 'reordering') {
      expect(result.current.dragState.currentX).toBe(300);
      expect(hitTest).toHaveBeenCalledWith(300);
      expect(result.current.dragState.dropIndex).toBe(3);
    }
  });

  it('endDrag 触发 onReorderParticipant 并回到 idle', () => {
    const onReorder = vi.fn();
    const hitTest = vi.fn().mockReturnValue(2);
    const { result } = renderHook(() =>
      useSequenceParticipantReorder({
        onReorderParticipant: onReorder,
        hitTestParticipantDropIndex: hitTest,
        toSvgCoords: createMockToSvgCoords(),
      }),
    );
    act(() => result.current.startParticipantReorder('P1', 0, 50, 100));
    act(() => result.current.updateDragPosition(200, 100));
    act(() => result.current.endDrag());
    expect(onReorder).toHaveBeenCalledWith('P1', 0, 2);
    expect(result.current.dragState.type).toBe('idle');
  });

  it('cancelDrag 回到 idle 不触发回调', () => {
    const onReorder = vi.fn();
    const hitTest = vi.fn().mockReturnValue(2);
    const { result } = renderHook(() =>
      useSequenceParticipantReorder({
        onReorderParticipant: onReorder,
        hitTestParticipantDropIndex: hitTest,
        toSvgCoords: createMockToSvgCoords(),
      }),
    );
    act(() => result.current.startParticipantReorder('P1', 0, 50, 100));
    act(() => result.current.cancelDrag());
    expect(onReorder).not.toHaveBeenCalled();
    expect(result.current.dragState.type).toBe('idle');
  });
});

describe('B5.4 useSequenceNoteReorder Note 纵向排序', () => {
  beforeEach(() => vi.restoreAllMocks());
  afterEach(() => vi.clearAllMocks());

  it('startNoteReorder → reordering 状态，存储 originalMessageIndex', () => {
    const onReorder = vi.fn();
    const hitTest = vi.fn().mockReturnValue(3);
    const { result } = renderHook(() =>
      useSequenceNoteReorder({
        onReorderNote: onReorder,
        hitTestNoteDropIndex: hitTest,
        toSvgCoords: createMockToSvgCoords(),
      }),
    );
    act(() => result.current.startNoteReorder(0, 1, 100, 200));
    if (result.current.dragState.type === 'reordering') {
      expect(result.current.dragState.noteIndex).toBe(0);
      expect(result.current.dragState.originalMessageIndex).toBe(1);
      expect(result.current.dragState.currentY).toBe(200);
      expect(result.current.dragState.dropMessageIndex).toBe(1); // 初始 = original
    }
  });

  it('updateDragPosition 更新 currentY 和 dropMessageIndex', () => {
    const onReorder = vi.fn();
    const hitTest = vi.fn().mockReturnValue(5);
    const { result } = renderHook(() =>
      useSequenceNoteReorder({
        onReorderNote: onReorder,
        hitTestNoteDropIndex: hitTest,
        toSvgCoords: createMockToSvgCoords(),
      }),
    );
    act(() => result.current.startNoteReorder(0, 1, 100, 200));
    act(() => result.current.updateDragPosition(100, 500));
    if (result.current.dragState.type === 'reordering') {
      expect(result.current.dragState.currentY).toBe(500);
      expect(hitTest).toHaveBeenCalledWith(500);
      expect(result.current.dragState.dropMessageIndex).toBe(5);
    }
  });

  it('endDrag 触发 onReorderNote(fromMessageIndex, toMessageIndex) 并回到 idle', () => {
    const onReorder = vi.fn();
    const hitTest = vi.fn().mockReturnValue(4);
    const { result } = renderHook(() =>
      useSequenceNoteReorder({
        onReorderNote: onReorder,
        hitTestNoteDropIndex: hitTest,
        toSvgCoords: createMockToSvgCoords(),
      }),
    );
    act(() => result.current.startNoteReorder(2, 1, 100, 200));
    act(() => result.current.updateDragPosition(100, 400));
    act(() => result.current.endDrag());
    expect(onReorder).toHaveBeenCalledWith(2, 1, 4);
    expect(result.current.dragState.type).toBe('idle');
  });
});

describe('B5.4 useSequenceBlockResize Block 边缘 resize', () => {
  beforeEach(() => vi.restoreAllMocks());
  afterEach(() => vi.clearAllMocks());

  it('startBlockResize(top) → resizing 状态，存储 originalStart/End', () => {
    const onResize = vi.fn();
    const hitTest = vi.fn().mockReturnValue(2);
    const { result } = renderHook(() =>
      useSequenceBlockResize({
        onResizeBlock: onResize,
        hitTestMessageIndex: hitTest,
        toSvgCoords: createMockToSvgCoords(),
      }),
    );
    act(() =>
      result.current.startBlockResize(0, 'top', 1, 5, 100, 200),
    );
    if (result.current.dragState.type === 'resizing') {
      expect(result.current.dragState.blockIndex).toBe(0);
      expect(result.current.dragState.edge).toBe('top');
      expect(result.current.dragState.originalStart).toBe(1);
      expect(result.current.dragState.originalEnd).toBe(5);
      expect(result.current.dragState.newIndex).toBe(1); // top edge 初始 = originalStart
    }
  });

  it('startBlockResize(bottom) → 初始 newIndex = originalEnd', () => {
    const onResize = vi.fn();
    const hitTest = vi.fn().mockReturnValue(3);
    const { result } = renderHook(() =>
      useSequenceBlockResize({
        onResizeBlock: onResize,
        hitTestMessageIndex: hitTest,
        toSvgCoords: createMockToSvgCoords(),
      }),
    );
    act(() =>
      result.current.startBlockResize(0, 'bottom', 1, 5, 100, 200),
    );
    if (result.current.dragState.type === 'resizing') {
      expect(result.current.dragState.edge).toBe('bottom');
      expect(result.current.dragState.newIndex).toBe(5); // bottom edge 初始 = originalEnd
    }
  });

  it('updateDragPosition 更新 currentY 和 newIndex', () => {
    const onResize = vi.fn();
    const hitTest = vi.fn().mockReturnValue(4);
    const { result } = renderHook(() =>
      useSequenceBlockResize({
        onResizeBlock: onResize,
        hitTestMessageIndex: hitTest,
        toSvgCoords: createMockToSvgCoords(),
      }),
    );
    act(() =>
      result.current.startBlockResize(0, 'bottom', 1, 5, 100, 200),
    );
    act(() => result.current.updateDragPosition(100, 600));
    if (result.current.dragState.type === 'resizing') {
      expect(result.current.dragState.currentY).toBe(600);
      expect(hitTest).toHaveBeenCalledWith(600);
      expect(result.current.dragState.newIndex).toBe(4);
    }
  });

  it('endDrag 触发 onResizeBlock(blockIndex, edge, originalStart, originalEnd, newIndex) 并回到 idle', () => {
    const onResize = vi.fn();
    const hitTest = vi.fn().mockReturnValue(7);
    const { result } = renderHook(() =>
      useSequenceBlockResize({
        onResizeBlock: onResize,
        hitTestMessageIndex: hitTest,
        toSvgCoords: createMockToSvgCoords(),
      }),
    );
    act(() =>
      result.current.startBlockResize(2, 'bottom', 1, 5, 100, 200),
    );
    act(() => result.current.updateDragPosition(100, 700));
    act(() => result.current.endDrag());
    expect(onResize).toHaveBeenCalledWith(2, 'bottom', 1, 5, 7);
    expect(result.current.dragState.type).toBe('idle');
  });

  it('cancelDrag 回到 idle 不触发回调', () => {
    const onResize = vi.fn();
    const hitTest = vi.fn().mockReturnValue(7);
    const { result } = renderHook(() =>
      useSequenceBlockResize({
        onResizeBlock: onResize,
        hitTestMessageIndex: hitTest,
        toSvgCoords: createMockToSvgCoords(),
      }),
    );
    act(() =>
      result.current.startBlockResize(0, 'top', 1, 5, 100, 200),
    );
    act(() => result.current.cancelDrag());
    expect(onResize).not.toHaveBeenCalled();
    expect(result.current.dragState.type).toBe('idle');
  });
});

describe('B5.4 useSequenceBoxAssign 参与者拖入/拖出 Box', () => {
  beforeEach(() => vi.restoreAllMocks());
  afterEach(() => vi.clearAllMocks());

  it('初始状态为 idle', () => {
    const onAssign = vi.fn();
    const hitTest = vi.fn().mockReturnValue(null);
    const { result } = renderHook(() =>
      useSequenceBoxAssign({
        onAssignBox: onAssign,
        hitTestBox: hitTest,
        toSvgCoords: createMockToSvgCoords(),
      }),
    );
    expect(result.current.dragState.type).toBe('idle');
  });

  it('startBoxAssign → assigning 状态，存储 participantId 和初始 hoverBoxId', () => {
    const onAssign = vi.fn();
    const hitTest = vi.fn().mockReturnValue('B1');
    const { result } = renderHook(() =>
      useSequenceBoxAssign({
        onAssignBox: onAssign,
        hitTestBox: hitTest,
        toSvgCoords: createMockToSvgCoords(),
      }),
    );
    act(() => result.current.startBoxAssign('P1', 100, 200));
    if (result.current.dragState.type === 'assigning') {
      expect(result.current.dragState.participantId).toBe('P1');
      expect(result.current.dragState.currentX).toBe(100);
      expect(result.current.dragState.currentY).toBe(200);
      expect(result.current.dragState.hoverBoxId).toBe('B1');
    }
  });

  it('updateDragPosition 更新 currentX/Y 和 hoverBoxId（hitTestBox 命中）', () => {
    const onAssign = vi.fn();
    const hitTest = vi.fn().mockReturnValue('B2');
    const { result } = renderHook(() =>
      useSequenceBoxAssign({
        onAssignBox: onAssign,
        hitTestBox: hitTest,
        toSvgCoords: createMockToSvgCoords(),
      }),
    );
    act(() => result.current.startBoxAssign('P1', 100, 200));
    act(() => result.current.updateDragPosition(300, 400));
    if (result.current.dragState.type === 'assigning') {
      expect(result.current.dragState.currentX).toBe(300);
      expect(result.current.dragState.currentY).toBe(400);
      expect(hitTest).toHaveBeenCalledWith(300, 400);
      expect(result.current.dragState.hoverBoxId).toBe('B2');
    }
  });

  it('endDrag 触发 onAssignBox(participantId, hoverBoxId) 并回到 idle', () => {
    const onAssign = vi.fn();
    const hitTest = vi.fn().mockReturnValue('B2');
    const { result } = renderHook(() =>
      useSequenceBoxAssign({
        onAssignBox: onAssign,
        hitTestBox: hitTest,
        toSvgCoords: createMockToSvgCoords(),
      }),
    );
    act(() => result.current.startBoxAssign('P1', 100, 200));
    act(() => result.current.updateDragPosition(300, 400));
    act(() => result.current.endDrag());
    expect(onAssign).toHaveBeenCalledWith('P1', 'B2');
    expect(result.current.dragState.type).toBe('idle');
  });

  it('endDrag 拖出所有 box（hoverBoxId=null）→ onAssignBox(participantId, null)', () => {
    const onAssign = vi.fn();
    const hitTest = vi.fn().mockReturnValue(null);
    const { result } = renderHook(() =>
      useSequenceBoxAssign({
        onAssignBox: onAssign,
        hitTestBox: hitTest,
        toSvgCoords: createMockToSvgCoords(),
      }),
    );
    act(() => result.current.startBoxAssign('P1', 100, 200));
    act(() => result.current.updateDragPosition(999, 999)); // 不在任何 box 内
    act(() => result.current.endDrag());
    expect(onAssign).toHaveBeenCalledWith('P1', null);
  });

  it('cancelDrag 回到 idle 不触发回调', () => {
    const onAssign = vi.fn();
    const hitTest = vi.fn().mockReturnValue('B1');
    const { result } = renderHook(() =>
      useSequenceBoxAssign({
        onAssignBox: onAssign,
        hitTestBox: hitTest,
        toSvgCoords: createMockToSvgCoords(),
      }),
    );
    act(() => result.current.startBoxAssign('P1', 100, 200));
    act(() => result.current.cancelDrag());
    expect(onAssign).not.toHaveBeenCalled();
    expect(result.current.dragState.type).toBe('idle');
  });
});
