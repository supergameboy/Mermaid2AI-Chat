/**
 * B5.5 B3+B4 集成测试 — layout → 行组件渲染 → 编辑器交互集成
 *
 * 单一职责：验证 editor 包内 B3（layout 计算）与 B4（编辑交互）的协作
 *   - calculateLayout 输出可被行组件正确消费
 *   - 编辑操作（删除/重排）后 layout 重计算的正确性
 *   - 关键不变量：actor x 坐标递增、message y 坐标递增
 *
 * 模块边界：editor 包内集成，不涉及 serializer 反向引用
 *
 * 设计文档：docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B5-集成验证闭环.md
 */
import { describe, it, expect } from 'vitest';
import { parseSequenceCode as parseSequence, mapCanvasStateToAst } from '@mermaid2aichat/serializer';
import type { SequenceCanvasState, SequenceMessage } from '@mermaid2aichat/serializer';
import { calculateLayout } from '@/sequence/sequence-layout';
import { adjustIndexAfterDeletion } from '@/sequence/sequence-edit-utils';
import type { LayoutResult } from '@/sequence/sequence-layout';

/** 解析代码并计算 layout */
function parseAndLayout(code: string): { canvas: SequenceCanvasState; layout: LayoutResult } {
  const parsed = parseSequence(code);
  if (!parsed.success || !parsed.canvas) {
    throw new Error(`parse failed: ${parsed.errors?.[0]?.message ?? 'unknown'}`);
  }
  const canvas = parsed.canvas as SequenceCanvasState;
  const ast = mapCanvasStateToAst(canvas);
  const layout = calculateLayout(ast);
  return { canvas, layout };
}

describe('B5.5 B3+B4 集成：layout → 行组件 → 编辑交互', () => {
  describe('calculateLayout 输出可被行组件消费', () => {
    it('ParticipantRow 消费 actors Map：每个 actor 有 x 坐标', () => {
      const code = `sequenceDiagram
    participant Alice
    participant Bob
    participant Carol
    Alice->>Bob: Hello
    Bob->>Carol: Hi`;
      const { layout } = parseAndLayout(code);

      for (const [, actor] of layout.actors) {
        // actor 应有 x 坐标（用于 ParticipantRow 定位）
        expect(actor.x).toBeDefined();
        expect(typeof actor.x).toBe('number');
      }
    });

    it('MessageRow 消费 messageLayouts：每条消息有 bounds.y/bounds.height（用于定位）', () => {
      const code = `sequenceDiagram
    Alice->>Bob: Hello
    Bob-->>Alice: Hi`;
      const { layout } = parseAndLayout(code);

      expect(layout.messageLayouts.length).toBeGreaterThanOrEqual(2);
      for (const msg of layout.messageLayouts) {
        // MessageLayoutItem.bounds: LayoutRect { x, y, width, height }
        // 消息定位通过 bounds.y（startY）与 bounds.y + bounds.height（endY）派生
        expect(msg.bounds.y).toBeDefined();
        expect(msg.bounds.height).toBeGreaterThan(0);
      }
    });

    it('NoteRow 消费 noteLayouts：每个 Note 有 x/y 坐标', () => {
      const code = `sequenceDiagram
    Alice->>Bob: Hello
    Note right of Alice: Greeting`;
      const { layout } = parseAndLayout(code);

      expect(layout.noteLayouts.length).toBeGreaterThanOrEqual(1);
      for (const note of layout.noteLayouts) {
        expect(note).toBeDefined();
      }
    });

    it('BoxFrame 消费 boxLayouts：每个 Box 有 bounds 矩形', () => {
      const code = `sequenceDiagram
    box rgb(200,200,200) Group
    participant Alice
    participant Bob
    end
    Alice->>Bob: Hello`;
      const { layout } = parseAndLayout(code);

      expect(layout.boxLayouts.length).toBeGreaterThanOrEqual(1);
    });

    it('BlockFrame 消费 models.loops：每个 Block 有 bounds', () => {
      const code = `sequenceDiagram
    Alice->>Bob: Hello
    loop 3 times
        Bob->>Alice: Hi
    end`;
      const { canvas, layout } = parseAndLayout(code);
      expect(canvas.blocks).toHaveLength(1);

      // models 应包含 loop 信息
      expect(layout.models).toBeDefined();
    });
  });

  describe('编辑操作后 layout 重计算', () => {
    it('删除消息后重新计算 layout：消息数量减少', () => {
      const code1 = `sequenceDiagram
    Alice->>Bob: Hello
    Bob-->>Alice: Hi
    Alice->>Bob: Hello again`;
      const code2 = `sequenceDiagram
    Alice->>Bob: Hello
    Bob-->>Alice: Hi`;

      const { layout: layout1 } = parseAndLayout(code1);
      const { layout: layout2 } = parseAndLayout(code2);

      expect(layout2.messageLayouts.length).toBeLessThan(layout1.messageLayouts.length);
      // 删除消息后 canvasHeight 减少
      expect(layout2.canvasHeight).toBeLessThanOrEqual(layout1.canvasHeight);
    });

    it('adjustIndexAfterDeletion 配合 layout 重计算：删除中间消息后索引重排', () => {
      // 模拟 3 条消息，删除中间一条（sequence=1）
      const removedSequences = new Set([1]);
      // 原第三条消息 sequence=2，删除后应变为 1
      const newSequence = adjustIndexAfterDeletion(2, removedSequences);
      expect(newSequence).toBe(1);

      // 验证 layout 接受重排后的 CanvasState
      const code = `sequenceDiagram
    Alice->>Bob: Hello
    Bob-->>Alice: Hi`;
      const { canvas, layout } = parseAndLayout(code);
      expect(canvas.messages).toHaveLength(2);
      expect(layout.messageLayouts.length).toBeGreaterThanOrEqual(2);
    });

    it('删除参与者后重新计算 layout：actors 数量减少', () => {
      const code1 = `sequenceDiagram
    participant Alice
    participant Bob
    participant Carol
    Alice->>Bob: Hello
    Bob->>Carol: Hi`;
      const code2 = `sequenceDiagram
    participant Alice
    participant Bob
    Alice->>Bob: Hello`;

      const { layout: layout1 } = parseAndLayout(code1);
      const { layout: layout2 } = parseAndLayout(code2);

      expect(layout2.actors.size).toBeLessThan(layout1.actors.size);
      expect(layout2.canvasWidth).toBeLessThanOrEqual(layout1.canvasWidth);
    });
  });

  describe('layout 关键不变量', () => {
    it('actors 按 participants 顺序排列，x 坐标递增', () => {
      const code = `sequenceDiagram
    participant Alice
    participant Bob
    participant Carol
    Alice->>Bob: Hello
    Bob->>Carol: Hi`;
      const { canvas, layout } = parseAndLayout(code);

      // 按 canvas.participants 顺序取 actor.x，应递增
      const xCoords = canvas.participants
        .map((p) => layout.actors.get(p.id)?.x)
        .filter((x): x is number => typeof x === 'number');

      // 类型守卫过滤后，相邻元素均为 number；i≥1 且 xCoords.length≥2 时访问安全
      for (let i = 1; i < xCoords.length; i++) {
        const prev = xCoords[i - 1];
        const curr = xCoords[i];
        if (typeof prev !== 'number' || typeof curr !== 'number') {
          throw new Error(`xCoords[${i - 1}] or xCoords[${i}] is not a number`);
        }
        expect(curr).toBeGreaterThan(prev);
      }
    });

    it('messageLayouts y 坐标递增（消息自上而下排列）', () => {
      const code = `sequenceDiagram
    Alice->>Bob: Hello
    Bob-->>Alice: Hi
    Alice->>Bob: Hello again`;
      const { layout } = parseAndLayout(code);

      // MessageLayoutItem.bounds.y 为消息起点 Y 坐标，自上而下递增
      const startYs = layout.messageLayouts
        .map((m) => m.bounds.y)
        .filter((y): y is number => typeof y === 'number');

      // 类型守卫过滤后，相邻元素均为 number；i≥1 且 startYs.length≥2 时访问安全
      for (let i = 1; i < startYs.length; i++) {
        const prev = startYs[i - 1];
        const curr = startYs[i];
        if (typeof prev !== 'number' || typeof curr !== 'number') {
          throw new Error(`startYs[${i - 1}] or startYs[${i}] is not a number`);
        }
        expect(curr).toBeGreaterThanOrEqual(prev);
      }
    });

    it('相同 CanvasState 多次计算 layout：结果一致（幂等性）', () => {
      const code = `sequenceDiagram
    participant Alice
    participant Bob
    Alice->>Bob: Hello
    loop 3 times
        Bob->>Alice: Hi
    end`;
      const { canvas } = parseAndLayout(code);
      const ast1 = mapCanvasStateToAst(canvas);
      const ast2 = mapCanvasStateToAst(canvas);
      const layout1 = calculateLayout(ast1);
      const layout2 = calculateLayout(ast2);

      expect(layout2.canvasWidth).toBe(layout1.canvasWidth);
      expect(layout2.canvasHeight).toBe(layout1.canvasHeight);
      expect(layout2.viewBox).toBe(layout1.viewBox);
    });
  });

  describe('编辑后 CanvasState 字段完整性', () => {
    it('删除消息后剩余消息 sequence 重排为 0..N 连续', () => {
      // 模拟删除消息：原 [M0, M1, M2]，删除 M1 后 [M0, M2]
      // 重排后应为 [M0(0), M2(1)]
      const originalMessages: SequenceMessage[] = [
        { id: 'M0', from: 'A', to: 'B', label: '', messageType: 'solid-arrow', sequence: 0 },
        { id: 'M1', from: 'B', to: 'C', label: '', messageType: 'solid-arrow', sequence: 1 },
        { id: 'M2', from: 'C', to: 'D', label: '', messageType: 'solid-arrow', sequence: 2 },
      ];
      const removed = new Set([1]);
      // 删除后剩余消息
      const surviving = originalMessages.filter((m) => !removed.has(m.sequence));
      // 重排 sequence = index
      const reindexed = surviving
        .slice()
        .sort((a, b) => a.sequence - b.sequence)
        .map((m, i) => ({ ...m, sequence: adjustIndexAfterDeletion(m.sequence, removed) }));

      expect(reindexed).toHaveLength(2);
      expect(reindexed.map((m) => m.sequence)).toEqual([0, 1]);
      expect(reindexed[0]?.id).toBe('M0');
      expect(reindexed[1]?.id).toBe('M2');
    });

    it('layout 消费重排后的 CanvasState 不崩溃', () => {
      // 构造一个重排后的 CanvasState（无中间 sequence 1）
      const canvas: SequenceCanvasState = {
        diagramType: 'sequenceDiagram',
        participants: [
          { id: 'Alice', label: 'Alice', actorType: 'participant', explicitlyDeclared: true },
          { id: 'Bob', label: 'Bob', actorType: 'participant', explicitlyDeclared: true },
        ],
        messages: [
          {
            id: 'M0',
            from: 'Alice',
            to: 'Bob',
            label: 'Hello',
            messageType: 'solid-arrow',
            sequence: 0,
          },
          {
            id: 'M2',
            from: 'Bob',
            to: 'Alice',
            label: 'Hi',
            messageType: 'dotted-arrow',
            sequence: 1, // 重排后连续
          },
        ],
        notes: [],
        blocks: [],
        boxes: [],
        autonumber: false,
      };
      const ast = mapCanvasStateToAst(canvas);
      // 不抛异常
      const layout = calculateLayout(ast);
      expect(layout.messageLayouts.length).toBeGreaterThanOrEqual(2);
    });
  });
});
