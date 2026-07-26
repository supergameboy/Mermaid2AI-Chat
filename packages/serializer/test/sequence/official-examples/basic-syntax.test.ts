/**
 * 官方基础语法对照测试（B5.3 - 1/5）
 *
 * 数据源：mermaid-develop/packages/mermaid/src/diagrams/sequence/sequenceDiagram.spec.js
 *
 * 验证目标：
 *   - 本项目 parser 对官方基础语法的解析结果与官方 SequenceDB 结构等价
 *   - round-trip 后语义不变（解析→序列化→重解析，关键字段保留）
 *
 * 对照标准：
 *   - participants 数量、id、label、actorType 一致
 *   - messages 数量、from、to、label、messageType 一致
 *   - autonumber/accTitle/accDescr 等元信息一致
 */
import { describe, it, expect } from 'vitest';
import { parseSequence } from '../../../src/parser/sequence/sequence-parser.js';
import { serializeSequence } from '../../../src/serializer/sequence/sequence-serializer.js';

describe('官方基础语法对照', () => {
  // ============================================================
  // 官方示例 1：基础消息（spec.js:99-102）
  //
  // 官方断言：
  //   - messages[0]: from=Alice, to=Bob, message='Hello Bob, how are you?', type=5 (solid-arrow)
  //   - messages[1]: from=Bob, to=Alice, message='I am good thanks!', type=6 (dotted-arrow)
  // ============================================================
  it('应解析基础消息 round-trip（spec.js:99）', () => {
    const original = `sequenceDiagram
    Alice->Bob:Hello Bob, how are you?
    Bob-->Alice: I am good thanks!`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    expect(parsed.canvas.participants).toHaveLength(2);
    expect(parsed.canvas.messages).toHaveLength(2);
    expect(parsed.canvas.messages[0]?.from).toBe('Alice');
    expect(parsed.canvas.messages[0]?.to).toBe('Bob');
    expect(parsed.canvas.messages[0]?.label).toBe('Hello Bob, how are you?');
    expect(parsed.canvas.messages[0]?.messageType).toBe('solid-open');
    expect(parsed.canvas.messages[1]?.from).toBe('Bob');
    expect(parsed.canvas.messages[1]?.to).toBe('Alice');
    expect(parsed.canvas.messages[1]?.label).toBe('I am good thanks!');
    expect(parsed.canvas.messages[1]?.messageType).toBe('dotted-open');

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    expect(reparsed.canvas.messages).toHaveLength(2);
    expect(reparsed.canvas.messages[0]?.messageType).toBe('solid-open');
    expect(reparsed.canvas.messages[1]?.messageType).toBe('dotted-open');
  });

  // ============================================================
  // 官方示例 2：autonumber（spec.js:521-528）
  //
  // 官方断言：diagram.db.getMessages() 返回消息序列，autonumber 启用后序号自增
  // ============================================================
  it('应解析 autonumber 序列 round-trip', () => {
    const original = `sequenceDiagram
    autonumber
    Alice->>Bob: Hello Bob, how are you?
    Bob-->>Alice: I am good thanks!`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    expect(parsed.canvas.autonumber).toBe(true);
    expect(parsed.canvas.messages).toHaveLength(2);

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);
    expect(serialized.mermaid).toContain('autonumber');

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    expect(reparsed.canvas.autonumber).toBe(true);
  });

  // ============================================================
  // 官方示例 3：accTitle + accDescr（spec.js:578-585）
  //
  // 官方断言：accTitle 和 accDescription 被正确设置
  // ============================================================
  it('应解析 accTitle + accDescr round-trip', () => {
    const original = `sequenceDiagram
    accTitle: This is the title
    accDescr: This is the description
    Alice->>Bob: Hello`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    expect(parsed.canvas.accTitle).toBe('This is the title');
    expect(parsed.canvas.accDescription).toBe('This is the description');

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);
    expect(serialized.mermaid).toContain('accTitle: This is the title');
    expect(serialized.mermaid).toContain('accDescr: This is the description');

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    expect(reparsed.canvas.accTitle).toBe('This is the title');
    expect(reparsed.canvas.accDescription).toBe('This is the description');
  });

  // ============================================================
  // 官方示例 4：箭头类型全集（spec.js:729-786）
  //
  // 官方断言：
  //   - solid-cross (xB):    type=7
  //   - dotted-cross (--x):  type=8
  //   - solid-point ()):     type=9
  //   - dotted-point (--)):  type=10
  //   - solid-arrow (->>):   type=5
  // ============================================================
  it('应解析 5 种箭头类型 round-trip（spec.js:729-786）', () => {
    const cases: Array<{ syntax: string; expectedType: string }> = [
      { syntax: 'Alice-xBob: solid cross', expectedType: 'solid-cross' },
      { syntax: 'Alice--xBob: dotted cross', expectedType: 'dotted-cross' },
      { syntax: 'Alice-)Bob: solid point', expectedType: 'solid-point' },
      { syntax: 'Alice--)Bob: dotted point', expectedType: 'dotted-point' },
      { syntax: 'Alice->>Bob: solid arrow', expectedType: 'solid-arrow' },
    ];

    for (const { syntax, expectedType } of cases) {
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
    }
  });

  // ============================================================
  // 官方示例 5：activate/deactivate（spec.js:867-872）
  //
  // 官方断言：activate=true 时参与者激活计数 +1
  // ============================================================
  it('应解析 activate/deactivate round-trip（spec.js:867）', () => {
    const original = `sequenceDiagram
    Alice-->>+Bob:Hello Bob, how are you?
    Bob-->>-Alice: I am good thanks!`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    expect(parsed.canvas.messages).toHaveLength(2);
    expect(parsed.canvas.messages[0]?.activate).toBe(true);
    expect(parsed.canvas.messages[1]?.deactivate).toBe(true);

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);
    expect(serialized.mermaid).toContain('-->>+');
    expect(serialized.mermaid).toContain('-->>-');

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    expect(reparsed.canvas.messages[0]?.activate).toBe(true);
    expect(reparsed.canvas.messages[1]?.deactivate).toBe(true);
  });
});
