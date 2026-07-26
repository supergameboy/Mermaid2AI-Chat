/**
 * 官方 Note 语法对照测试（B5.3 - 2/5）
 *
 * 数据源：mermaid-develop/packages/mermaid/src/diagrams/sequence/sequenceDiagram.spec.js
 *
 * 验证目标：
 *   - Note left of / right of / over 解析正确
 *   - Note 多参与者（over A,B）解析正确
 *   - Note 内特殊字符解析
 *
 * 对照标准：
 *   - notes 数量、position、participantIds、label 一致
 *   - round-trip 后 Note 语义保留
 */
import { describe, it, expect } from 'vitest';
import { parseSequence } from '../../../src/parser/sequence/sequence-parser.js';
import { serializeSequence } from '../../../src/serializer/sequence/sequence-serializer.js';

describe('官方 Note 语法对照', () => {
  // ============================================================
  // 官方示例 1：Note right of（spec.js:978-980）
  //
  // 官方断言：Note 被解析为 addNote signal，placement=RIGHT
  // ============================================================
  it('应解析 Note right of round-trip', () => {
    const original = `sequenceDiagram
    Alice->Bob: Hello Bob, how are you?
    Note right of Bob: Bob thinks
    Bob-->Alice: I am good thanks!`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    expect(parsed.canvas.notes).toHaveLength(1);
    expect(parsed.canvas.notes[0]?.position).toBe('right');
    expect(parsed.canvas.notes[0]?.participantIds).toEqual(['Bob']);
    expect(parsed.canvas.notes[0]?.label).toBe('Bob thinks');

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);
    expect(serialized.mermaid).toContain('Note right of Bob');

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    expect(reparsed.canvas.notes).toHaveLength(1);
    expect(reparsed.canvas.notes[0]?.position).toBe('right');
    expect(reparsed.canvas.notes[0]?.participantIds).toEqual(['Bob']);
  });

  // ============================================================
  // 官方示例 2：Note left of（spec.js:1162-1166）
  //
  // 官方断言：Note 被解析为 addNote signal，placement=LEFT
  // ============================================================
  it('应解析 Note left of round-trip', () => {
    const original = `sequenceDiagram
    Alice->Bob: Hello Bob, how are you?
    Note left of Alice: Alice thinks`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    expect(parsed.canvas.notes).toHaveLength(1);
    expect(parsed.canvas.notes[0]?.position).toBe('left');
    expect(parsed.canvas.notes[0]?.participantIds).toEqual(['Alice']);
    expect(parsed.canvas.notes[0]?.label).toBe('Alice thinks');

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);
    expect(serialized.mermaid).toContain('Note left of Alice');

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    expect(reparsed.canvas.notes).toHaveLength(1);
    expect(reparsed.canvas.notes[0]?.position).toBe('left');
  });

  // ============================================================
  // 官方示例 3：Note over 多参与者（spec.js:1457-1465）
  //
  // 官方断言：Note 被解析为 addNote signal，placement=OVER，actor=[from, to]
  // ============================================================
  it('应解析 Note over A,B round-trip', () => {
    const original = `sequenceDiagram
    Alice->Bob: Hello Bob, how are you?
    Note over Alice,Bob: This is a note over both`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    expect(parsed.canvas.notes).toHaveLength(1);
    expect(parsed.canvas.notes[0]?.position).toBe('over');
    expect(parsed.canvas.notes[0]?.participantIds).toEqual(['Alice', 'Bob']);
    expect(parsed.canvas.notes[0]?.label).toBe('This is a note over both');

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);
    expect(serialized.mermaid).toContain('Note over Alice,Bob');

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    expect(reparsed.canvas.notes).toHaveLength(1);
    expect(reparsed.canvas.notes[0]?.position).toBe('over');
    expect(reparsed.canvas.notes[0]?.participantIds).toEqual(['Alice', 'Bob']);
  });
});
