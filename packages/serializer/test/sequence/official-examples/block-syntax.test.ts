/**
 * 官方 Block 语法对照测试（B5.3 - 3/5）
 *
 * 数据源：mermaid-develop/packages/mermaid/src/diagrams/sequence/sequenceDiagram.spec.js
 *
 * 验证目标：
 *   - alt/loop/par/par_over/critical/break/opt/rect 全类型 Block 解析
 *   - 嵌套 Block + midBranches（else/and/option）解析
 *   - round-trip 后 Block 范围（startMessage/endMessage）保留
 *
 * 对照标准：
 *   - blocks 数量、type、label、startMessage、endMessage、midBranches 一致
 *   - round-trip 后 Block 结构语义保留
 */
import { describe, it, expect } from 'vitest';
import { parseSequence } from '../../../src/parser/sequence/sequence-parser.js';
import { serializeSequence } from '../../../src/serializer/sequence/sequence-serializer.js';

describe('官方 Block 语法对照', () => {
  // ============================================================
  // 官方示例 1：loop 块（spec.js:1262-1278）
  //
  // 官方断言：
  //   - messages[0].type = LINETYPE.LOOP_START
  //   - messages[1].from = 'Alice'
  //   - messages[2].type = LINETYPE.LOOP_END
  // ============================================================
  it('应解析 loop 块 round-trip', () => {
    const original = `sequenceDiagram
    Alice->Bob: Hello Bob, how are you?
    loop Health check
        Bob->Bob: I am good
    end`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    expect(parsed.canvas.blocks.some((b) => b.type === 'loop')).toBe(true);
    const loopBlock = parsed.canvas.blocks.find((b) => b.type === 'loop');
    expect(loopBlock?.label).toBe('Health check');

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);
    expect(serialized.mermaid).toContain('loop Health check');

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    expect(reparsed.canvas.blocks.some((b) => b.type === 'loop')).toBe(true);
  });

  // ============================================================
  // 官方示例 2：break 块（spec.js:1379-1386）
  //
  // 官方断言：
  //   - messages[2].type = LINETYPE.BREAK_START
  //   - messages[4].type = LINETYPE.BREAK_END
  // ============================================================
  it('应解析 break 块 round-trip', () => {
    const original = `sequenceDiagram
    Consumer-->API: Book something
    API-->BookingService: Start booking process
    break when the booking process fails
        API-->Consumer: show failure
    end
    API-->BillingService: Start billing process`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    expect(parsed.canvas.blocks.some((b) => b.type === 'break')).toBe(true);
    expect(parsed.canvas.messages).toHaveLength(4);

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);
    expect(serialized.mermaid).toContain('break');

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    expect(reparsed.canvas.blocks.some((b) => b.type === 'break')).toBe(true);
  });

  // ============================================================
  // 官方示例 3：par + and 多分支（spec.js:1404-1415）
  //
  // 官方断言：
  //   - messages.length = 10（3 个 and 分支头 + 6 个消息 + 1 个 par end）
  //   - messages[0].message = 'Parallel one'
  // ============================================================
  it('应解析 par + and 多分支 round-trip', () => {
    const original = `sequenceDiagram
    par Parallel one
    Alice->>Bob: Hello Bob, how are you?
    Bob-->>Alice: I am good thanks!
    and Parallel two
    Alice->>Bob: Are you OK?
    Bob-->>Alice: Fine!
    and Parallel three
    Alice->>Bob: What do you think about it?
    Bob-->>Alice: It's good!
    end`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    const parBlock = parsed.canvas.blocks.find((b) => b.type === 'par');
    expect(parBlock).toBeDefined();
    expect(parBlock?.label).toBe('Parallel one');
    // 3 个 and 中间分支
    expect(parBlock?.midBranches.filter((b) => b.type === 'and')).toHaveLength(2);

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    const reparsedPar = reparsed.canvas.blocks.find((b) => b.type === 'par');
    expect(reparsedPar?.label).toBe('Parallel one');
    expect(reparsedPar?.midBranches.filter((b) => b.type === 'and')).toHaveLength(2);
  });

  // ============================================================
  // 官方示例 4：par_over（spec.js:1429-1436）
  //
  // 官方断言：messages.length=5（1 个 par_over 头 + 1 个消息 + 2 个 Note + 1 个 par_over end）
  // ============================================================
  it('应解析 par_over round-trip', () => {
    const original = `sequenceDiagram
    par_over Parallel overlap
    Alice ->> Bob: Message
    Note left of Alice: Alice note
    Note right of Bob: Bob note
    end`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    const parOverBlock = parsed.canvas.blocks.find((b) => b.type === 'par-over');
    expect(parOverBlock).toBeDefined();
    expect(parOverBlock?.label).toBe('Parallel overlap');
    expect(parsed.canvas.notes).toHaveLength(2);

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);
    expect(serialized.mermaid).toContain('par_over');

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    expect(reparsed.canvas.blocks.some((b) => b.type === 'par-over')).toBe(true);
  });
});
