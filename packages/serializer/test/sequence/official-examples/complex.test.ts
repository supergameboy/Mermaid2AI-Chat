/**
 * 官方复杂场景对照测试（B5.3 - 5/5）
 *
 * 数据源：mermaid-develop/packages/mermaid/src/diagrams/sequence/sequenceDiagram.spec.js
 *        及 mermaid 官方文档代表性综合示例
 *
 * 验证目标：
 *   - 多特性组合的官方综合示例 round-trip 等价
 *   - 嵌套 Block + Note + Box + activate 组合
 *   - critical + option 块
 *   - rect 块（含 color）
 *
 * 对照标准：
 *   - 解析结果结构等价（participants/messages/notes/blocks/boxes 数量与字段）
 *   - round-trip 后复合语义保留
 */
import { describe, it, expect } from 'vitest';
import { parseSequence } from '../../../src/parser/sequence/sequence-parser.js';
import { serializeSequence } from '../../../src/serializer/sequence/sequence-serializer.js';

describe('官方复杂场景对照', () => {
  // ============================================================
  // 官方示例 1：critical + option（spec.js:1333-1340）
  //
  // 官方断言：critical 块 + option 中间分支解析正确
  // ============================================================
  it('应解析 critical + option round-trip', () => {
    const original = `sequenceDiagram
    critical Establish a connection to the DB
        Service ->> DB: Connect
    option Network unreachable
        Service ->> Logger: Log error
    option Credentials rejected
        Service ->> Logger: Log different error
    end`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    const criticalBlock = parsed.canvas.blocks.find((b) => b.type === 'critical');
    expect(criticalBlock).toBeDefined();
    expect(criticalBlock?.label).toBe('Establish a connection to the DB');
    expect(criticalBlock?.midBranches.filter((b) => b.type === 'option')).toHaveLength(2);

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    const reparsedCritical = reparsed.canvas.blocks.find((b) => b.type === 'critical');
    expect(reparsedCritical?.midBranches.filter((b) => b.type === 'option')).toHaveLength(2);
  });

  // ============================================================
  // 官方示例 2：rect 块 + color
  //
  // 官方文档示例：rect rgb(200,220,255) 用于高亮显示一段消息
  // ============================================================
  it('应解析 rect + color round-trip', () => {
    const original = `sequenceDiagram
    Alice->>Bob: Hello
    rect rgb(200,220,255)
        Bob->>Alice: Hi
        Bob->>Alice: Hi again
    end
    Alice->>Bob: Bye`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    const rectBlock = parsed.canvas.blocks.find((b) => b.type === 'rect');
    expect(rectBlock).toBeDefined();
    expect(rectBlock?.color).toBe('rgb(200,220,255)');

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);
    expect(serialized.mermaid).toContain('rect rgb(200,220,255)');

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    const reparsedRect = reparsed.canvas.blocks.find((b) => b.type === 'rect');
    expect(reparsedRect?.color).toBe('rgb(200,220,255)');
  });

  // ============================================================
  // 官方示例 3：嵌套 Block + Note + activate 综合场景
  //
  // 官方综合示例：alt 内嵌 loop，含 Note 和 activate
  // ============================================================
  it('应解析 嵌套 Block + Note + activate 综合场景 round-trip', () => {
    const original = `sequenceDiagram
    Alice->>+Bob: Hello
    alt Yes
        loop 3 times
            Bob->>Alice: Hi
            Note right of Alice: Loop note
        end
    else No
        Bob-->>-Alice: Bye
    end`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    expect(parsed.canvas.blocks.some((b) => b.type === 'alt')).toBe(true);
    expect(parsed.canvas.blocks.some((b) => b.type === 'loop')).toBe(true);
    expect(parsed.canvas.notes.some((n) => n.position === 'right')).toBe(true);
    expect(parsed.canvas.messages.some((m) => m.activate === true)).toBe(true);
    expect(parsed.canvas.messages.some((m) => m.deactivate === true)).toBe(true);

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    expect(reparsed.canvas.blocks.some((b) => b.type === 'alt')).toBe(true);
    expect(reparsed.canvas.blocks.some((b) => b.type === 'loop')).toBe(true);
    expect(reparsed.canvas.notes.some((n) => n.position === 'right')).toBe(true);
    expect(reparsed.canvas.messages.some((m) => m.activate === true)).toBe(true);
  });

  // ============================================================
  // 官方示例 4：Box + Block + Note + autonumber 全特性综合
  //
  // 综合 Mermaid 全部主要特性的复杂场景
  // ============================================================
  it('应解析 Box + Block + Note + autonumber 全特性 round-trip', () => {
    const original = `sequenceDiagram
    autonumber
    box rgba(0,255,0,0.2) Group1
    participant Alice
    participant Bob
    end
    Alice->>Bob: Hello
    alt Yes
        Alice->>Bob: Hi
        Note over Alice,Bob: Span note
    else No
        Bob--xAlice: Error
    end`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    expect(parsed.canvas.autonumber).toBe(true);
    expect(parsed.canvas.boxes).toHaveLength(1);
    expect(parsed.canvas.boxes[0]?.actorKeys).toEqual(expect.arrayContaining(['Alice', 'Bob']));
    expect(parsed.canvas.blocks.some((b) => b.type === 'alt')).toBe(true);
    expect(parsed.canvas.notes.some((n) => n.position === 'over')).toBe(true);

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);
    expect(serialized.mermaid).toContain('autonumber');

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    expect(reparsed.canvas.autonumber).toBe(true);
    expect(reparsed.canvas.boxes).toHaveLength(1);
    expect(reparsed.canvas.blocks.some((b) => b.type === 'alt')).toBe(true);
    expect(reparsed.canvas.notes.some((n) => n.position === 'over')).toBe(true);
  });
});
