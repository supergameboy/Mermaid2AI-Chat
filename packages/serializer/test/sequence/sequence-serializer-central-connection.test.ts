/**
 * central-connection 序列化行为验证测试
 *
 * 验证 TC-B2-002/003/004/005/006：
 *   - central-connection 三种类型序列化（含 `()` 标记和空格分隔）
 *   - messageType 缺失抛错（P2-6 修复：移除 fallback，程序错误不可包容）
 *   - messageType 非法值抛错（P2-4 修复：移除 `?? '->>'` fallback）
 *
 * 输出格式约束：
 *   - central-connection 三种类型输出含空格分隔（`${source} ${arrow} ${target}`），
 *     对齐 jison 语法 `actor signaltype '()' actor` 的 token 切分
 *   - 其他箭头类型保持无空格分隔（`A->>B`），不破坏现有测试
 *
 * v5 修正：
 *   - central-connection-reverse 输出 `A ()--> B`（正向 `-->`，非 `<--`）
 *   - central-connection-dual 输出 `A ()-->() B`（正向 `-->`，非 `<-->`）
 *   - "reverse" 指 `()` 位置反转（在箭头前 vs 后），不是箭头方向反转
 *   - jison lexer 无 `<-` / `<--` token，`()<--` 无法 round-trip
 */
import { describe, it, expect } from 'vitest';
import { serializeMessage } from '../../src/serializer/sequence/message-serializer.js';
import type { MermaidEdge, SequenceArrowType } from '../../src/types.js';

/** 创建消息边（central-connection 测试专用） */
function createCentralConnectionEdge(
  messageType: SequenceArrowType,
  message = 'message',
): MermaidEdge {
  return {
    id: 'e1',
    source: 'A',
    target: 'B',
    type: 'sequence-message',
    data: {
      edgeStyle: 'arrow',
      label: message,
      messageType,
      sequence: 0,
    },
  };
}

describe('central-connection 序列化行为验证', () => {
  describe('TC-B2-002: CENTRAL_CONNECTION (forward)', () => {
    it('应序列化为 `A -->() B: message`（含空格分隔和 () 标记）', () => {
      const edge = createCentralConnectionEdge('central-connection');
      const lines = serializeMessage(edge);

      expect(lines).toHaveLength(1);
      // P2-2 修复：输出含 `()` 标记，ARROW_SYNTAX='-->()'，含空格分隔对齐 jison token 切分
      expect(lines[0]).toBe('A -->() B: message');
    });
  });

  describe('TC-B2-003: CENTRAL_CONNECTION_REVERSE', () => {
    it('应序列化为 `A ()--> B: message`（正向 --> 和空格分隔）', () => {
      const edge = createCentralConnectionEdge('central-connection-reverse');
      const lines = serializeMessage(edge);

      expect(lines).toHaveLength(1);
      // v5 修正：ARROW_SYNTAX='()-->'（正向 -->），原 `()<--` 不是合法 jison token
      // "reverse" 指 `()` 位置反转（在箭头前），不是箭头方向反转
      expect(lines[0]).toBe('A ()--> B: message');
    });
  });

  describe('TC-B2-004: CENTRAL_CONNECTION_DUAL', () => {
    it('应序列化为 `A ()-->() B: message`（正向 --> 和空格分隔）', () => {
      const edge = createCentralConnectionEdge('central-connection-dual');
      const lines = serializeMessage(edge);

      expect(lines).toHaveLength(1);
      // v5 修正：ARROW_SYNTAX='()-->()'（正向 -->），原 `()<-->()` 不是合法 jison token
      expect(lines[0]).toBe('A ()-->() B: message');
    });
  });

  describe('TC-B2-005/006: messageType 缺失/非法抛错（P2-4/P2-6 修复）', () => {
    it('TC-B2-005: messageType 为 undefined 时应抛错（移除 fallback）', () => {
      const edge: MermaidEdge = {
        id: 'e1',
        source: 'A',
        target: 'B',
        type: 'sequence-message',
        data: {
          edgeStyle: 'arrow',
          label: 'message',
          // messageType 缺失（undefined）
          sequence: 0,
        },
      };

      // P2-6 修复：移除 `?? '->>'` fallback 后，程序错误不可包容
      // 非 fallback（不输出 `A ->> B`），而是抛错
      expect(() => serializeMessage(edge)).toThrowError(
        /serializeMessage: unknown messageType/,
      );
    });

    it('TC-B2-006: messageType 非法值时应抛错', () => {
      const edge: MermaidEdge = {
        id: 'e1',
        source: 'A',
        target: 'B',
        type: 'sequence-message',
        data: {
          edgeStyle: 'arrow',
          label: 'message',
          messageType: 'invalid-type' as SequenceArrowType,
          sequence: 0,
        },
      };

      // P2-4 修复：messageType 不在 ARROW_SYNTAX 中时抛错
      // 错误消息含具体 messageType 值便于调试
      expect(() => serializeMessage(edge)).toThrowError(
        /serializeMessage: unknown messageType "invalid-type"/,
      );
    });
  });

  describe('回归验证：普通箭头类型不受 central-connection 修复影响', () => {
    it('solid-arrow 应保持无空格分隔输出 `A->>B: message`', () => {
      const edge = createCentralConnectionEdge('solid-arrow', 'message');
      const lines = serializeMessage(edge);

      expect(lines).toHaveLength(1);
      // 普通箭头类型保持无空格分隔（不破坏现有测试）
      expect(lines[0]).toBe('A->>B: message');
    });

    it('dotted-arrow 应保持无空格分隔输出 `A-->>B: message`', () => {
      const edge = createCentralConnectionEdge('dotted-arrow', 'message');
      const lines = serializeMessage(edge);

      expect(lines).toHaveLength(1);
      expect(lines[0]).toBe('A-->>B: message');
    });
  });
});
