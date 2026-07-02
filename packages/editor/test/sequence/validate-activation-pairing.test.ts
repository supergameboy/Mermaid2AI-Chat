/**
 * validateActivationPairing 单元测试
 *
 * 单一职责：验证激活/停用配对校验算法正确性
 *
 * 校验规则（对齐 sequence-bounds.ts newActivation/endActivation 栈语义）：
 *   - `+`（activate=true）激活 TARGET（message.to），入栈
 *   - `-`（deactivate=true）停用 SOURCE（message.from），从栈顶向下查找最近的匹配并移除
 *   - `-` 时栈中无匹配 → 非法（dangling-deactivate）
 *   - 遍历结束栈非空 → 合法（dangling-activate，由 sequence-layout.ts 阶段4.5 过滤不渲染激活条）
 *
 * 数据流：SequenceMessage[] → validateActivationPairing → ActivationValidationResult
 */
import { describe, it, expect } from 'vitest';
import { validateActivationPairing } from '@/sequence/validate-activation-pairing';
import type { SequenceMessage } from '@mermaid2aichat/serializer';

/** 构造 mock SequenceMessage（仅校验必要字段：from/to/activate/deactivate/sequence） */
function makeMessage(
  id: string,
  from: string,
  to: string,
  sequence: number,
  extra: { activate?: boolean; deactivate?: boolean } = {},
): SequenceMessage {
  return {
    id,
    from,
    to,
    label: '',
    messageType: 'solid-arrow',
    sequence,
    ...extra,
  };
}

describe('validateActivationPairing', () => {
  // ============================================================
  // 合法场景（valid=true）
  // ============================================================
  describe('合法场景', () => {
    it('空 edges 应合法', () => {
      const result = validateActivationPairing([]);
      expect(result.valid).toBe(true);
      expect(result.issues).toEqual([]);
    });

    it('无 activate/deactivate 的普通消息应合法', () => {
      const edges = [
        makeMessage('e1', 'A', 'B', 0),
        makeMessage('e2', 'B', 'A', 1),
      ];
      const result = validateActivationPairing(edges);
      expect(result.valid).toBe(true);
      expect(result.issues).toEqual([]);
    });

    it('`+` 后跟 `-` 配对完整应合法', () => {
      // A->>B(+激活B) → B->>A(-停用A)... 等等，语义是：
      //   `+` 激活 TARGET（edge.target）
      //   `-` 停用 SOURCE（edge.source）
      // 所以配对应是：A->>B(+) 激活 B，然后 B->>A(-) 停用 B
      const edges = [
        makeMessage('e1', 'A', 'B', 0, { activate: true }),  // 激活 B
        makeMessage('e2', 'B', 'A', 1, { deactivate: true }), // 停用 B（source=B）
      ];
      const result = validateActivationPairing(edges);
      expect(result.valid).toBe(true);
      expect(result.issues).toEqual([]);
    });

    it('嵌套 `+`/`-` 配对应合法（A激活→B激活→B停用→A停用）', () => {
      // e1: A->>B(+) 激活 B
      // e2: B->>A(+) 激活 A
      // e3: A->>B(-) 停用 A（source=A）
      // e4: B->>A(-) 停用 B（source=B）
      const edges = [
        makeMessage('e1', 'A', 'B', 0, { activate: true }),
        makeMessage('e2', 'B', 'A', 1, { activate: true }),
        makeMessage('e3', 'A', 'B', 2, { deactivate: true }), // 停用 A
        makeMessage('e4', 'B', 'A', 3, { deactivate: true }), // 停用 B
      ];
      const result = validateActivationPairing(edges);
      expect(result.valid).toBe(true);
      expect(result.issues).toEqual([]);
    });

    it('`+` 无配对 `-` 应合法（dangling-activate，mermaid 语法允许）', () => {
      // e1: A->>B(+) 激活 B，无后续停用
      const edges = [
        makeMessage('e1', 'A', 'B', 0, { activate: true }),
        makeMessage('e2', 'B', 'A', 1),
      ];
      const result = validateActivationPairing(edges);
      expect(result.valid).toBe(true);
      expect(result.issues).toEqual([]);
    });

    it('同一 actor 多次激活应合法（A 激活→A 激活→A 停用→A 停用）', () => {
      // e1: A->>B(+) 激活 B
      // e2: A->>B(+) 激活 B（嵌套）
      // e3: B->>A(-) 停用 B
      // e4: B->>A(-) 停用 B
      const edges = [
        makeMessage('e1', 'A', 'B', 0, { activate: true }),
        makeMessage('e2', 'A', 'B', 1, { activate: true }),
        makeMessage('e3', 'B', 'A', 2, { deactivate: true }),
        makeMessage('e4', 'B', 'A', 3, { deactivate: true }),
      ];
      const result = validateActivationPairing(edges);
      expect(result.valid).toBe(true);
      expect(result.issues).toEqual([]);
    });

    it('同一条 edge 同时 activate 和 deactivate 应合法（边界场景）', () => {
      // e1: A->>B(+/-) 激活 B 同时停用 A
      // 需要 A 之前有激活，但这里 A 没有激活，所以 deactivate A 会 dangling
      // 等等，让我重新设计：先激活 A，再同条 edge 激活 B 停用 A
      const edges = [
        makeMessage('e1', 'B', 'A', 0, { activate: true }),  // 激活 A
        makeMessage('e2', 'A', 'B', 1, { activate: true, deactivate: true }), // 激活 B + 停用 A
        makeMessage('e3', 'B', 'A', 2, { deactivate: true }), // 停用 B
      ];
      const result = validateActivationPairing(edges);
      expect(result.valid).toBe(true);
      expect(result.issues).toEqual([]);
    });

    it('edges 乱序时应按 sequence 排序后校验', () => {
      // 故意乱序：sequence 1 在前，sequence 0 在后
      const edges = [
        makeMessage('e2', 'B', 'A', 1, { deactivate: true }),
        makeMessage('e1', 'A', 'B', 0, { activate: true }),
      ];
      const result = validateActivationPairing(edges);
      expect(result.valid).toBe(true);
      expect(result.issues).toEqual([]);
    });
  });

  // ============================================================
  // 非法场景（valid=false，dangling-deactivate）
  // ============================================================
  describe('非法场景', () => {
    it('`-` 在 `+` 之前应非法（dangling-deactivate）', () => {
      // e1: B->>A(-) 停用 A，但 A 之前没激活
      // e2: A->>B(+) 激活 B
      const edges = [
        makeMessage('e1', 'B', 'A', 0, { deactivate: true }), // 停用 A（source=B? 不对）
        // 等等，`-` 停用 SOURCE（edge.source）。e1.source = 'B'，所以停用 B。
        // B 之前没激活，所以 dangling-deactivate
      ];
      // 修正：e1.source = 'B'，停用 B。B 之前没激活。
      const fixedEdges = [
        makeMessage('e1', 'B', 'A', 0, { deactivate: true }), // 停用 B（source=B）
      ];
      const result = validateActivationPairing(fixedEdges);
      expect(result.valid).toBe(false);
      expect(result.issues).toHaveLength(1);
      expect(result.issues[0].type).toBe('dangling-deactivate');
      expect(result.issues[0].messageId).toBe('e1');
      expect(result.issues[0].actor).toBe('B');
    });

    it('独立 `-` 无匹配 `+` 应非法', () => {
      const edges = [
        makeMessage('e1', 'A', 'B', 0, { deactivate: true }), // 停用 A（source=A）
        makeMessage('e2', 'B', 'A', 1),
      ];
      const result = validateActivationPairing(edges);
      expect(result.valid).toBe(false);
      expect(result.issues).toHaveLength(1);
      expect(result.issues[0].type).toBe('dangling-deactivate');
      expect(result.issues[0].actor).toBe('A');
    });

    it('拖拽重排导致 `-` 在 `+` 之前应非法（用户报告的场景）', () => {
      // 原始顺序：
      //   e1: A->>B(+) 激活 B
      //   e2: B->>A(-) 停用 B
      // 拖拽后：
      //   e1: B->>A(-) 停用 B（sequence=0）
      //   e2: A->>B(+) 激活 B（sequence=1）
      const edges = [
        makeMessage('e1', 'B', 'A', 0, { deactivate: true }), // 停用 B
        makeMessage('e2', 'A', 'B', 1, { activate: true }),   // 激活 B
      ];
      const result = validateActivationPairing(edges);
      expect(result.valid).toBe(false);
      expect(result.issues).toHaveLength(1);
      expect(result.issues[0].type).toBe('dangling-deactivate');
      expect(result.issues[0].actor).toBe('B');
    });

    it('嵌套中 `-` 顺序错误应非法（A激活→B激活→A停用→B停用→A停用）', () => {
      // e1: A->>B(+) 激活 B
      // e2: B->>A(+) 激活 A
      // e3: A->>B(-) 停用 A
      // e4: B->>A(-) 停用 B
      // e5: A->>B(-) 停用 A（dangling，A 已经在 e3 停用了）
      const edges = [
        makeMessage('e1', 'A', 'B', 0, { activate: true }),
        makeMessage('e2', 'B', 'A', 1, { activate: true }),
        makeMessage('e3', 'A', 'B', 2, { deactivate: true }), // 停用 A
        makeMessage('e4', 'B', 'A', 3, { deactivate: true }), // 停用 B
        makeMessage('e5', 'A', 'B', 4, { deactivate: true }), // 停用 A（dangling）
      ];
      const result = validateActivationPairing(edges);
      expect(result.valid).toBe(false);
      expect(result.issues).toHaveLength(1);
      expect(result.issues[0].type).toBe('dangling-deactivate');
      expect(result.issues[0].actor).toBe('A');
      expect(result.issues[0].messageId).toBe('e5');
    });

    it('多个 dangling-deactivate 应全部报告', () => {
      // e1: A->>B(-) 停用 A（dangling）
      // e2: B->>A(-) 停用 B（dangling）
      const edges = [
        makeMessage('e1', 'A', 'B', 0, { deactivate: true }),
        makeMessage('e2', 'B', 'A', 1, { deactivate: true }),
      ];
      const result = validateActivationPairing(edges);
      expect(result.valid).toBe(false);
      expect(result.issues).toHaveLength(2);
      expect(result.issues[0].actor).toBe('A');
      expect(result.issues[1].actor).toBe('B');
    });

    it('issue.message 应包含用户可读的描述', () => {
      const edges = [
        makeMessage('e1', 'A', 'B', 0, { deactivate: true }),
      ];
      const result = validateActivationPairing(edges);
      expect(result.valid).toBe(false);
      expect(result.issues[0].message).toContain('A');
      expect(result.issues[0].message.length).toBeGreaterThan(10);
    });
  });

  // ============================================================
  // 边界场景
  // ============================================================
  describe('边界场景', () => {
    // 注：原 "sequence 未设置时按 0 处理" 测试已移除
    // 原因：SequenceMessage.sequence 是必填 number 字段，类型层面保证非 undefined，
    // 该边界场景不再可能发生，无需测试（禁止过渡期代码 + 不测不可能场景）

    it('不修改输入 messages 数组（纯函数）', () => {
      const messages = [
        makeMessage('e1', 'A', 'B', 0, { activate: true }),
        makeMessage('e2', 'B', 'A', 1, { deactivate: true }),
      ];
      const originalLength = messages.length;
      const originalSequence = messages[0].sequence;
      validateActivationPairing(messages);
      // 验证输入未被修改
      expect(messages.length).toBe(originalLength);
      expect(messages[0].sequence).toBe(originalSequence);
    });
  });
});
