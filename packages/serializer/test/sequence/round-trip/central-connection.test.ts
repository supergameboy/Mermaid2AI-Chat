/**
 * central-connection 三种类型 round-trip 等价测试（B5.1）
 *
 * 验证目标：central-connection 三种类型在各种场景下的 round-trip 等价性
 *   - central-connection: `A -->() B` （actor signaltype '()' actor）
 *   - central-connection-reverse: `A ()--> B`（actor '()' signaltype actor）
 *   - central-connection-dual: `A ()-->() B`（actor '()' signaltype '()' actor）
 *
 * 注：基础 round-trip（三种类型单独 round-trip）已在 basic.test.ts 中验证，
 * 本文件覆盖 central-connection 与其他特性的组合场景
 *
 * 关联设计：
 *   - B2 v5 修复1（parser）：解析后 messageType 正确派生为 central-connection 类型
 *   - B2 v5 修复2（serializer）：ARROW_SYNTAX 使用正向 `-->`（jison 无 `<-` token）
 *   - B4.1：central-connection 通过 messageType 直接表达，不新增 centralConnection 字段
 */
import { describe, it, expect } from 'vitest';
import { parseSequence } from '../../../src/parser/sequence/sequence-parser.js';
import { serializeSequence } from '../../../src/serializer/sequence/sequence-serializer.js';

describe('central-connection 组合场景 round-trip', () => {
  // ============================================================
  // central-connection 三种类型基础 round-trip（与 basic.test.ts 互验证）
  // ============================================================
  describe('三种类型基础 round-trip', () => {
    it.each([
      ['central-connection', 'Alice -->() Bob: Hello'],
      ['central-connection-reverse', 'Alice ()--> Bob: Hello'],
      ['central-connection-dual', 'Alice ()-->() Bob: Hello'],
    ])('应 round-trip %s（messageType 完整还原）', (expectedType, syntax) => {
      const original = `sequenceDiagram
    ${syntax}`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);
      expect(parsed.canvas.messages[0]?.messageType).toBe(expectedType);

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);

      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.success).toBe(true);
      expect(reparsed.canvas.messages[0]?.messageType).toBe(expectedType);
    });
  });

  // ============================================================
  // central-connection 带 label round-trip
  // ============================================================
  describe('central-connection 带 label', () => {
    it.each([
      ['central-connection', 'Alice -->() Bob: Send message'],
      ['central-connection-reverse', 'Alice ()--> Bob: Send message'],
      ['central-connection-dual', 'Alice ()-->() Bob: Send message'],
    ])('应 round-trip %s 带 label', (expectedType, syntax) => {
      const original = `sequenceDiagram
    ${syntax}`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);
      expect(parsed.canvas.messages[0]?.label).toBe('Send message');

      const serialized = serializeSequence(parsed.canvas);
      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.success).toBe(true);
      expect(reparsed.canvas.messages[0]?.messageType).toBe(expectedType);
      expect(reparsed.canvas.messages[0]?.label).toBe('Send message');
    });
  });

  // ============================================================
  // central-connection 与普通消息混合 round-trip
  // ============================================================
  describe('central-connection 与普通消息混合', () => {
    it('应 round-trip central-connection 与普通消息交替', () => {
      const original = `sequenceDiagram
    Alice->>Bob: Normal message
    Alice -->() Bob: Central connection
    Bob-->>Alice: Reply
    Alice ()-->() Bob: Dual connection`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);
      expect(parsed.canvas.messages).toHaveLength(4);
      expect(parsed.canvas.messages[0]?.messageType).toBe('solid-arrow');
      expect(parsed.canvas.messages[1]?.messageType).toBe('central-connection');
      expect(parsed.canvas.messages[2]?.messageType).toBe('dotted-arrow');
      expect(parsed.canvas.messages[3]?.messageType).toBe('central-connection-dual');

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);

      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.success).toBe(true);
      expect(reparsed.canvas.messages).toHaveLength(4);
      expect(reparsed.canvas.messages[0]?.messageType).toBe('solid-arrow');
      expect(reparsed.canvas.messages[1]?.messageType).toBe('central-connection');
      expect(reparsed.canvas.messages[2]?.messageType).toBe('dotted-arrow');
      expect(reparsed.canvas.messages[3]?.messageType).toBe('central-connection-dual');
    });
  });

  // ============================================================
  // central-connection 在 Block 内 round-trip
  // ============================================================
  describe('central-connection 在 Block 内', () => {
    it('应 round-trip central-connection 在 alt 块内', () => {
      const original = `sequenceDiagram
    Alice->>Bob: Hello
    alt Yes
      Alice -->() Bob: Central in alt
    else No
      Alice ()--> Bob: Reverse in alt
    end`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);
      expect(parsed.canvas.blocks.some((b) => b.type === 'alt')).toBe(true);
      expect(parsed.canvas.messages.some((m) => m.messageType === 'central-connection')).toBe(true);
      expect(parsed.canvas.messages.some((m) => m.messageType === 'central-connection-reverse')).toBe(true);

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);

      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.success).toBe(true);
      expect(reparsed.canvas.blocks.some((b) => b.type === 'alt')).toBe(true);
      expect(reparsed.canvas.messages.some((m) => m.messageType === 'central-connection')).toBe(true);
      expect(reparsed.canvas.messages.some((m) => m.messageType === 'central-connection-reverse')).toBe(true);
    });

    it('应 round-trip central-connection 在 loop 块内', () => {
      const original = `sequenceDiagram
    Alice->>Bob: Hello
    loop 3 times
      Alice ()-->() Bob: Dual in loop
    end`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);
      expect(parsed.canvas.blocks.some((b) => b.type === 'loop')).toBe(true);
      expect(parsed.canvas.messages.some((m) => m.messageType === 'central-connection-dual')).toBe(true);

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);

      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.success).toBe(true);
      expect(reparsed.canvas.blocks.some((b) => b.type === 'loop')).toBe(true);
      expect(reparsed.canvas.messages.some((m) => m.messageType === 'central-connection-dual')).toBe(true);
    });
  });

  // ============================================================
  // central-connection 在 Box 内 round-trip
  // ============================================================
  describe('central-connection 在 Box 内', () => {
    it('应 round-trip central-connection 在 Box 内', () => {
      const original = `sequenceDiagram
    box rgba(0,255,0,0.2) Group
    participant Alice
    participant Bob
    end
    Alice -->() Bob: Central in box
    Alice ()--> Bob: Reverse in box`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);
      expect(parsed.canvas.boxes).toHaveLength(1);
      expect(parsed.canvas.boxes[0]?.actorKeys).toEqual(expect.arrayContaining(['Alice', 'Bob']));
      expect(parsed.canvas.messages).toHaveLength(2);
      expect(parsed.canvas.messages[0]?.messageType).toBe('central-connection');
      expect(parsed.canvas.messages[1]?.messageType).toBe('central-connection-reverse');

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);

      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.success).toBe(true);
      expect(reparsed.canvas.boxes).toHaveLength(1);
      expect(reparsed.canvas.boxes[0]?.actorKeys).toEqual(expect.arrayContaining(['Alice', 'Bob']));
      expect(reparsed.canvas.messages[0]?.messageType).toBe('central-connection');
      expect(reparsed.canvas.messages[1]?.messageType).toBe('central-connection-reverse');
    });
  });

  // ============================================================
  // central-connection 带 Note round-trip
  // ============================================================
  describe('central-connection 带 Note', () => {
    it('应 round-trip central-connection 后跟 Note', () => {
      const original = `sequenceDiagram
    Alice -->() Bob: Central message
    Note right of Bob: Note after central`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);
      expect(parsed.canvas.messages[0]?.messageType).toBe('central-connection');
      expect(parsed.canvas.notes).toHaveLength(1);
      expect(parsed.canvas.notes[0]?.position).toBe('right');
      expect(parsed.canvas.notes[0]?.participantIds).toEqual(['Bob']);

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);

      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.success).toBe(true);
      expect(reparsed.canvas.messages[0]?.messageType).toBe('central-connection');
      expect(reparsed.canvas.notes).toHaveLength(1);
      expect(reparsed.canvas.notes[0]?.position).toBe('right');
      expect(reparsed.canvas.notes[0]?.participantIds).toEqual(['Bob']);
    });
  });

  // ============================================================
  // central-connection 自环边界场景 round-trip
  // ============================================================
  describe('central-connection 自环 round-trip', () => {
    it('应 round-trip central-connection 自环（A -->() A）', () => {
      // 自环：source === target
      const original = `sequenceDiagram
    Alice -->() Alice: Self central`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);
      expect(parsed.canvas.messages[0]?.messageType).toBe('central-connection');
      expect(parsed.canvas.messages[0]?.from).toBe('Alice');
      expect(parsed.canvas.messages[0]?.to).toBe('Alice');

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);

      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.success).toBe(true);
      expect(reparsed.canvas.messages[0]?.messageType).toBe('central-connection');
      expect(reparsed.canvas.messages[0]?.from).toBe('Alice');
      expect(reparsed.canvas.messages[0]?.to).toBe('Alice');
    });

    it('应 round-trip central-connection-dual 自环（A ()-->() A）', () => {
      const original = `sequenceDiagram
    Alice ()-->() Alice: Self dual`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);
      expect(parsed.canvas.messages[0]?.messageType).toBe('central-connection-dual');
      expect(parsed.canvas.messages[0]?.from).toBe('Alice');
      expect(parsed.canvas.messages[0]?.to).toBe('Alice');

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);

      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.success).toBe(true);
      expect(reparsed.canvas.messages[0]?.messageType).toBe('central-connection-dual');
    });
  });

  // ============================================================
  // central-connection 与 create/destroy 组合 round-trip
  // ============================================================
  describe('central-connection 与 create/destroy 组合', () => {
    it('应 round-trip central-connection 带 create', () => {
      const original = `sequenceDiagram
    Alice->>Bob: Hello
    create participant Carol
    Bob -->() Carol: Create with central`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);
      const carolMsg = parsed.canvas.messages.find((m) => m.to === 'Carol');
      expect(carolMsg?.create).toBe(true);
      expect(carolMsg?.messageType).toBe('central-connection');

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);
      expect(serialized.mermaid).toContain('create participant Carol');

      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.success).toBe(true);
      const reparsedCarolMsg = reparsed.canvas.messages.find((m) => m.to === 'Carol');
      expect(reparsedCarolMsg?.create).toBe(true);
      expect(reparsedCarolMsg?.messageType).toBe('central-connection');
    });
  });
});
