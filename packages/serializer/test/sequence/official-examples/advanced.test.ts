/**
 * 官方高级特性对照测试（B5.3 - 4/5）
 *
 * 数据源：mermaid-develop/packages/mermaid/src/diagrams/sequence/sequenceDiagram.spec.js
 *
 * 验证目标：
 *   - central-connection 三种类型（spec.js 中 v5 修复后）
 *   - actor 关键字（vs participant）
 *   - Box 分组（含 color / wrap）
 *   - create / destroy 参与者
 *
 * 对照标准：
 *   - 解析结果与官方 SequenceDB 输出结构等价
 *   - round-trip 后高级特性语义保留
 */
import { describe, it, expect } from 'vitest';
import { parseSequence } from '../../../src/parser/sequence/sequence-parser.js';
import { serializeSequence } from '../../../src/serializer/sequence/sequence-serializer.js';

describe('官方高级特性对照', () => {
  // ============================================================
  // 官方示例 1：actor 关键字（spec.js:685-687）
  //
  // 官方断言：actor 关键字声明的参与者 actorType='actor'
  // ============================================================
  it('应解析 actor 关键字 round-trip', () => {
    const original = `sequenceDiagram
    actor Alice as Alice2
    Alice->>Bob: Hello`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    const aliceParticipant = parsed.canvas.participants.find((p) => p.id === 'Alice');
    expect(aliceParticipant?.actorType).toBe('actor');
    expect(aliceParticipant?.label).toBe('Alice2');

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);
    expect(serialized.mermaid).toContain('actor Alice as Alice2');

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    const reparsedAlice = reparsed.canvas.participants.find((p) => p.id === 'Alice');
    expect(reparsedAlice?.actorType).toBe('actor');
    expect(reparsedAlice?.label).toBe('Alice2');
  });

  // ============================================================
  // 官方示例 2：Box + color（spec.js:1617-1620）
  //
  // 官方断言：Box 被解析为 addBox signal，name/color/actorKeys 正确
  // ============================================================
  it('应解析 Box + color round-trip', () => {
    const original = `sequenceDiagram
    box green Group 1
    participant a as Alice
    participant b
    end
    a->>b: Hello`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    expect(parsed.canvas.boxes).toHaveLength(1);
    expect(parsed.canvas.boxes[0]?.name).toBe('Group 1');
    expect(parsed.canvas.boxes[0]?.color).toBe('green');
    expect(parsed.canvas.boxes[0]?.actorKeys).toEqual(expect.arrayContaining(['a', 'b']));

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    expect(reparsed.canvas.boxes).toHaveLength(1);
    expect(reparsed.canvas.boxes[0]?.name).toBe('Group 1');
    expect(reparsed.canvas.boxes[0]?.color).toBe('green');
  });

  // ============================================================
  // 官方示例 3：Box 无 color（spec.js:1639-1642）
  //
  // 官方断言：Box 仅 name 无 color，color 字段为空
  // ============================================================
  it('应解析 Box 无 color round-trip', () => {
    const original = `sequenceDiagram
    box Group 1
    participant a as Alice
    participant b
    end
    a->>b: Hello`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    expect(parsed.canvas.boxes).toHaveLength(1);
    expect(parsed.canvas.boxes[0]?.name).toBe('Group 1');

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    expect(reparsed.canvas.boxes).toHaveLength(1);
  });

  // ============================================================
  // 官方示例 4：central-connection 三种类型
  //
  // 验证 v5 修复：central-connection 三种语法解析+序列化 round-trip
  // ============================================================
  it('应解析 central-connection 三种类型 round-trip', () => {
    const cases: Array<{ syntax: string; expectedType: string }> = [
      { syntax: 'Alice -->() Bob: Central', expectedType: 'central-connection' },
      { syntax: 'Alice ()--> Bob: Reverse', expectedType: 'central-connection-reverse' },
      { syntax: 'Alice ()-->() Bob: Dual', expectedType: 'central-connection-dual' },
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
});
