/**
 * B5.4 删除元素 + 副作用测试
 *
 * 单一职责：验证 B4.5 删除副作用处理纯函数的正确性
 *   - adjustIndexAfterDeletion：删除消息后索引调整
 *   - isNestedBlock：嵌套块判定（用于连带删除）
 *   - reassignParticipantBox：Box 重分配（用于属性编辑/拖拽）
 *
 * 设计文档：docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B5-集成验证闭环.md
 * 第三层「删除元素」8 用例：participant/message/note/block/box 各类删除副作用
 */
import { describe, it, expect } from 'vitest';
import {
  adjustIndexAfterDeletion,
  isNestedBlock,
  reassignParticipantBox,
} from '@/sequence/sequence-edit-utils';
import type {
  SequenceBlockInfo,
  SequenceBlockType,
  SequenceBoxInfo,
} from '@mermaid2aichat/serializer';

describe('B5.4 adjustIndexAfterDeletion 删除消息后索引调整', () => {
  it('被删索引之前的 original 不变', () => {
    const removed = new Set([5]);
    expect(adjustIndexAfterDeletion(2, removed)).toBe(2);
    expect(adjustIndexAfterDeletion(0, removed)).toBe(0);
  });

  it('被删索引之后的 original 减去 adjustment（单个被删）', () => {
    const removed = new Set([2]);
    expect(adjustIndexAfterDeletion(5, removed)).toBe(4);
    expect(adjustIndexAfterDeletion(3, removed)).toBe(2);
  });

  it('被删索引之后的 original 减去 adjustment（多个被删）', () => {
    const removed = new Set([1, 3, 5]);
    expect(adjustIndexAfterDeletion(6, removed)).toBe(3); // 6 - 3
    expect(adjustIndexAfterDeletion(4, removed)).toBe(2); // 4 - 2（位置1、3被删）
  });

  it('startMessage/messageIndex 等于被删索引 → 返回 -1（外层 filter 清理孤儿）', () => {
    const removed = new Set([3]);
    expect(adjustIndexAfterDeletion(3, removed)).toBe(-1);
    expect(adjustIndexAfterDeletion(3, removed, false)).toBe(-1);
  });

  it('endMessage 等于被删索引 → 保持 adjustment 不变（变为排他终点）', () => {
    const removed = new Set([3]);
    // endMessage 等于被删索引：isEnd=true，不返回 -1，而是 original - adjustment = 3 - 0 = 3
    expect(adjustIndexAfterDeletion(3, removed, true)).toBe(3);
  });

  it('endMessage 等于被删索引且有前序被删 → original - adjustment', () => {
    const removed = new Set([1, 4]);
    // endMessage=4，被删索引 1 在前（adjustment=1），被删索引 4 等于 original
    // isEnd=true：不返回 -1，return 4 - 1 = 3
    expect(adjustIndexAfterDeletion(4, removed, true)).toBe(3);
  });

  it('空 removed 集合 → original 不变', () => {
    const removed = new Set<number>();
    expect(adjustIndexAfterDeletion(5, removed)).toBe(5);
    expect(adjustIndexAfterDeletion(0, removed, true)).toBe(0);
  });

  it('复杂场景：多个被删索引 + startMessage/endMessage 混合', () => {
    // 模拟删除 sequence 1、3 后，原 block [2..4] 调整
    const removed = new Set([1, 3]);
    // 原 startMessage=2，被删索引 1 在前（adjustment=1），2 不在 removed 中
    // → 2 - 1 = 1
    expect(adjustIndexAfterDeletion(2, removed)).toBe(1);
    // 原 endMessage=4，被删索引 1、3 在前（adjustment=2），4 不在 removed 中
    // → 4 - 2 = 2
    expect(adjustIndexAfterDeletion(4, removed, true)).toBe(2);
  });
});

describe('B5.4 isNestedBlock 嵌套块判定', () => {
  const makeBlock = (
    start: number,
    end: number,
    type: SequenceBlockType = 'alt',
  ): SequenceBlockInfo => ({
    type,
    label: type,
    startMessage: start,
    endMessage: end,
    midBranches: [],
  });

  it('child 完全包含在 parent 内 → true', () => {
    const parent = makeBlock(0, 10);
    const child = makeBlock(2, 8);
    expect(isNestedBlock(child, parent)).toBe(true);
  });

  it('child 边界等于 parent → true（包含等号）', () => {
    const parent = makeBlock(0, 10);
    const child = makeBlock(0, 10);
    // 注意：相同边界但 child !== parent（不同对象），仍判定为嵌套
    expect(isNestedBlock(child, parent)).toBe(true);
  });

  it('child 超出 parent 范围 → false', () => {
    const parent = makeBlock(2, 8);
    const child = makeBlock(0, 10); // child 比 parent 大
    expect(isNestedBlock(child, parent)).toBe(false);
  });

  it('child 部分重叠 → false', () => {
    const parent = makeBlock(0, 5);
    const child = makeBlock(3, 8); // child.start ≥ parent.start，但 child.end > parent.end
    expect(isNestedBlock(child, parent)).toBe(false);
  });

  it('child 在 parent 之前 → false', () => {
    const parent = makeBlock(5, 10);
    const child = makeBlock(0, 4);
    expect(isNestedBlock(child, parent)).toBe(false);
  });

  it('child === parent（同一对象） → false', () => {
    const parent = makeBlock(0, 10);
    expect(isNestedBlock(parent, parent)).toBe(false);
  });

  it('5 层嵌套场景验证', () => {
    const b1 = makeBlock(0, 20, 'alt');
    const b2 = makeBlock(1, 19, 'loop');
    const b3 = makeBlock(2, 18, 'opt');
    const b4 = makeBlock(3, 17, 'par');
    const b5 = makeBlock(4, 16, 'critical');
    expect(isNestedBlock(b2, b1)).toBe(true);
    expect(isNestedBlock(b3, b1)).toBe(true);
    expect(isNestedBlock(b3, b2)).toBe(true);
    expect(isNestedBlock(b4, b3)).toBe(true);
    expect(isNestedBlock(b5, b4)).toBe(true);
    expect(isNestedBlock(b5, b1)).toBe(true);
    // 反向非嵌套
    expect(isNestedBlock(b1, b2)).toBe(false);
    expect(isNestedBlock(b4, b2)).toBe(true); // b4 也在 b2 内
  });
});

describe('B5.4 reassignParticipantBox Box 重分配', () => {
  const makeBox = (
    id: string,
    name: string,
    actorKeys: string[],
  ): SequenceBoxInfo => ({
    id,
    name,
    color: 'rgba(100,150,200,0.2)',
    actorKeys,
    wrap: false,
  });

  it('从所有 box 中移除参与者（targetBoxId=null）', () => {
    const boxes = [
      makeBox('B1', 'Box1', ['P1', 'P2']),
      makeBox('B2', 'Box2', ['P1', 'P3']),
    ];
    const result = reassignParticipantBox(boxes, 'P1', null);
    expect(result[0]?.actorKeys).toEqual(['P2']);
    expect(result[1]?.actorKeys).toEqual(['P3']);
  });

  it('分配到目标 box（从其他 box 移除）', () => {
    const boxes = [
      makeBox('B1', 'Box1', ['P1', 'P2']),
      makeBox('B2', 'Box2', ['P3']),
    ];
    const result = reassignParticipantBox(boxes, 'P1', 'B2');
    expect(result[0]?.actorKeys).toEqual(['P2']); // 从 B1 移除
    expect(result[1]?.actorKeys).toEqual(['P3', 'P1']); // 加入 B2
  });

  it('同一 box 内重分配（参与者已在目标 box）→ actorKeys 不变', () => {
    const boxes = [makeBox('B1', 'Box1', ['P1', 'P2'])];
    const result = reassignParticipantBox(boxes, 'P1', 'B1');
    expect(result[0]?.actorKeys).toEqual(['P2', 'P1']); // P1 从开头移到末尾
  });

  it('参与者不存在于任何 box → 直接加入目标 box', () => {
    const boxes = [makeBox('B1', 'Box1', ['P2'])];
    const result = reassignParticipantBox(boxes, 'P3', 'B1');
    expect(result[0]?.actorKeys).toEqual(['P2', 'P3']);
  });

  it('空 boxes 数组 + targetBoxId=null → 返回空数组', () => {
    const result = reassignParticipantBox([], 'P1', null);
    expect(result).toEqual([]);
  });

  it('空 boxes 数组 + targetBoxId 非空 → 返回空数组（目标 box 不存在）', () => {
    const result = reassignParticipantBox([], 'P1', 'B1');
    expect(result).toEqual([]);
  });

  it('多个 box 同时含有参与者 → 全部移除', () => {
    const boxes = [
      makeBox('B1', 'Box1', ['P1']),
      makeBox('B2', 'Box2', ['P1']),
      makeBox('B3', 'Box3', ['P1', 'P4']),
    ];
    const result = reassignParticipantBox(boxes, 'P1', null);
    expect(result[0]?.actorKeys).toEqual([]);
    expect(result[1]?.actorKeys).toEqual([]);
    expect(result[2]?.actorKeys).toEqual(['P4']);
  });

  it('无变化的 box 保留原引用（避免不必要重渲染）', () => {
    const boxes = [
      makeBox('B1', 'Box1', ['P1']),
      makeBox('B2', 'Box2', ['P2']), // B2 不含 P1，targetBoxId=null 时不变
    ];
    const result = reassignParticipantBox(boxes, 'P1', null);
    expect(result[1]).toBe(boxes[1]); // 同一引用
  });
});
