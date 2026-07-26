/**
 * 边界场景 round-trip 测试（B5.2）
 *
 * 验证目标：异常输入与边界场景的解析/序列化鲁棒性
 *   - 空图、单参与者无消息
 *   - 超长 label、深层嵌套块、循环消息
 *   - central-connection 自环
 *   - Note over 全部参与者
 *   - Box 空参与者、Block 空范围
 *
 * 等价标准：
 *   - 解析不抛异常（boundary 输入兜底）
 *   - round-trip 后关键字段保留
 *   - 不产生序列化错误
 */
import { describe, it, expect } from 'vitest';
import { parseSequence } from '../../../src/parser/sequence/sequence-parser.js';
import { serializeSequence } from '../../../src/serializer/sequence/sequence-serializer.js';

describe('边界场景 round-trip 等价', () => {
  // ============================================================
  // 边界场景 1：空图
  //
  // 输入只有 `sequenceDiagram` 关键字，无任何参与者/消息/Note/Block/Box
  // 期望：解析成功，CanvasState 字段全空，序列化 round-trip 等价
  // ============================================================
  it('应 round-trip 空图（仅 sequenceDiagram 关键字）', () => {
    const original = `sequenceDiagram`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    expect(parsed.canvas.participants).toHaveLength(0);
    expect(parsed.canvas.messages).toHaveLength(0);
    expect(parsed.canvas.notes).toHaveLength(0);
    expect(parsed.canvas.blocks).toHaveLength(0);
    expect(parsed.canvas.boxes).toHaveLength(0);

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    expect(reparsed.canvas.participants).toHaveLength(0);
    expect(reparsed.canvas.messages).toHaveLength(0);
  });

  // ============================================================
  // 边界场景 2：单参与者无消息
  //
  // 输入只声明一个 participant，无任何消息
  // 期望：解析成功，参与者正确登记，序列化保留 participant 声明
  // ============================================================
  it('应 round-trip 单参与者无消息', () => {
    const original = `sequenceDiagram
    participant Alice`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    expect(parsed.canvas.participants).toHaveLength(1);
    expect(parsed.canvas.participants[0]?.id).toBe('Alice');
    expect(parsed.canvas.participants[0]?.explicitlyDeclared).toBe(true);

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);
    expect(serialized.mermaid).toContain('participant Alice');

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    expect(reparsed.canvas.participants).toHaveLength(1);
    expect(reparsed.canvas.participants[0]?.id).toBe('Alice');
  });

  // ============================================================
  // 边界场景 3：超长 label
  //
  // 输入包含 200+ 字符的 label，验证序列化器不截断、round-trip 完整
  // ============================================================
  it('应 round-trip 超长 label（200+ 字符）', () => {
    const longLabel = 'A'.repeat(200);
    const original = `sequenceDiagram
    participant Alice as ${longLabel}
    Alice->>Bob: ${longLabel}`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    const aliceParticipant = parsed.canvas.participants.find((p) => p.id === 'Alice');
    expect(aliceParticipant?.label).toBe(longLabel);
    expect(parsed.canvas.messages[0]?.label).toBe(longLabel);

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);
    expect(serialized.mermaid).toContain(longLabel);

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    const reparsedAlice = reparsed.canvas.participants.find((p) => p.id === 'Alice');
    expect(reparsedAlice?.label).toBe(longLabel);
    expect(reparsed.canvas.messages[0]?.label).toBe(longLabel);
  });

  // ============================================================
  // 边界场景 4：深层嵌套块（5 层 alt/loop/opt/par/critical）
  //
  // 输入 5 层嵌套块结构，验证 buildBlockTree 正确构建嵌套树
  // ============================================================
  it('应 round-trip 5 层嵌套块', () => {
    const original = `sequenceDiagram
    Alice->>Bob: Hello
    alt L1
      loop L2
        opt L3
          par L4
            critical L5
              Bob->>Alice: Hi
            end
          end
        end
      end
    end`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    expect(parsed.canvas.blocks).toHaveLength(5);
    expect(parsed.canvas.blocks.some((b) => b.type === 'alt')).toBe(true);
    expect(parsed.canvas.blocks.some((b) => b.type === 'loop')).toBe(true);
    expect(parsed.canvas.blocks.some((b) => b.type === 'opt')).toBe(true);
    expect(parsed.canvas.blocks.some((b) => b.type === 'par')).toBe(true);
    expect(parsed.canvas.blocks.some((b) => b.type === 'critical')).toBe(true);

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    expect(reparsed.canvas.blocks).toHaveLength(5);
    expect(reparsed.canvas.blocks.some((b) => b.type === 'alt')).toBe(true);
    expect(reparsed.canvas.blocks.some((b) => b.type === 'loop')).toBe(true);
    expect(reparsed.canvas.blocks.some((b) => b.type === 'opt')).toBe(true);
    expect(reparsed.canvas.blocks.some((b) => b.type === 'par')).toBe(true);
    expect(reparsed.canvas.blocks.some((b) => b.type === 'critical')).toBe(true);
  });

  // ============================================================
  // 边界场景 5：循环消息（A→B→A→B→A，5 次）
  //
  // 验证消息序号自增、autonumber 启用后 round-trip
  // ============================================================
  it('应 round-trip 循环消息（A↔B 5 次）', () => {
    const original = `sequenceDiagram
    autonumber
    A->>B: 1
    B->>A: 2
    A->>B: 3
    B->>A: 4
    A->>B: 5`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    expect(parsed.canvas.autonumber).toBe(true);
    expect(parsed.canvas.messages).toHaveLength(5);
    expect(parsed.canvas.messages[0]?.from).toBe('A');
    expect(parsed.canvas.messages[0]?.to).toBe('B');
    expect(parsed.canvas.messages[4]?.from).toBe('A');
    expect(parsed.canvas.messages[4]?.to).toBe('B');

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);
    expect(serialized.mermaid).toContain('autonumber');

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    expect(reparsed.canvas.autonumber).toBe(true);
    expect(reparsed.canvas.messages).toHaveLength(5);
  });

  // ============================================================
  // 边界场景 6：central-connection 自环
  //
  // 输入 `A -->() A`（source === target）
  // 期望：解析成功（messageType='central-connection'），序列化 round-trip 等价
  // ============================================================
  it('应 round-trip central-connection 自环（A -->() A）', () => {
    const original = `sequenceDiagram
    A -->() A: Self loop`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    expect(parsed.canvas.messages).toHaveLength(1);
    expect(parsed.canvas.messages[0]?.messageType).toBe('central-connection');
    expect(parsed.canvas.messages[0]?.from).toBe('A');
    expect(parsed.canvas.messages[0]?.to).toBe('A');

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    expect(reparsed.canvas.messages[0]?.messageType).toBe('central-connection');
    expect(reparsed.canvas.messages[0]?.from).toBe('A');
    expect(reparsed.canvas.messages[0]?.to).toBe('A');
  });

  // ============================================================
  // 边界场景 7：Note over 多参与者
  //
  // Mermaid 语法约束（jison actor_pair 规则）：`Note over A,B` 最多支持 2 个参与者
  //   - actor_pair : actor ',' actor | actor
  //   - 不支持 `Note over A,B,C`（3+ 参与者会触发 Parse error）
  // 此场景验证 2 参与者 Note over 的 round-trip
  // ============================================================
  it('应 round-trip Note over 多参与者（A,B）', () => {
    const original = `sequenceDiagram
    participant A
    participant B
    participant C
    A->>B: Hello
    Note over A,B: Span`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    expect(parsed.canvas.notes).toHaveLength(1);
    expect(parsed.canvas.notes[0]?.position).toBe('over');
    expect(parsed.canvas.notes[0]?.participantIds).toEqual(['A', 'B']);

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);
    expect(serialized.mermaid).toContain('Note over A,B');

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    expect(reparsed.canvas.notes[0]?.position).toBe('over');
    expect(reparsed.canvas.notes[0]?.participantIds).toEqual(['A', 'B']);
  });

  // ============================================================
  // 边界场景 8：Box 空参与者
  //
  // 输入 `box rgb(255,0,0) Empty\nend`（无 participant）
  // 期望：解析成功，Box 存在但 actorKeys 为空
  // ============================================================
  it('应 round-trip Box 空参与者', () => {
    const original = `sequenceDiagram
    box rgb(255,0,0) Empty
    end
    A->>B: Hello`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    expect(parsed.canvas.boxes).toHaveLength(1);
    expect(parsed.canvas.boxes[0]?.name).toBe('Empty');
    expect(parsed.canvas.boxes[0]?.actorKeys).toHaveLength(0);

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);
    expect(serialized.mermaid).toContain('box rgb(255,0,0) Empty');

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    expect(reparsed.canvas.boxes).toHaveLength(1);
    expect(reparsed.canvas.boxes[0]?.name).toBe('Empty');
    expect(reparsed.canvas.boxes[0]?.actorKeys).toHaveLength(0);
  });

  // ============================================================
  // 边界场景 9：Block 空范围（无消息的 alt）
  //
  // 输入 `alt A\nend`（块内无消息），验证 buildBlockTree 不崩溃
  // ============================================================
  it('应 round-trip Block 空范围（alt 无消息）', () => {
    const original = `sequenceDiagram
    Alice->>Bob: Hello
    alt Empty
    end
    Bob->>Alice: Hi`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    const altBlock = parsed.canvas.blocks.find((b) => b.type === 'alt');
    expect(altBlock).toBeDefined();

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    expect(reparsed.canvas.blocks.some((b) => b.type === 'alt')).toBe(true);
    expect(reparsed.canvas.messages).toHaveLength(2);
  });

  // ============================================================
  // 边界场景 10：仅有 Note 无消息
  //
  // 输入 `Note right of A: text`，验证无消息场景下 Note round-trip
  // ============================================================
  it('应 round-trip 仅有 Note 无消息', () => {
    const original = `sequenceDiagram
    participant A
    Note right of A: Standalone note`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    expect(parsed.canvas.notes).toHaveLength(1);
    expect(parsed.canvas.notes[0]?.position).toBe('right');
    expect(parsed.canvas.messages).toHaveLength(0);

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);
    expect(serialized.mermaid).toContain('Note right of A');

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    expect(reparsed.canvas.notes).toHaveLength(1);
    expect(reparsed.canvas.notes[0]?.position).toBe('right');
  });

  // ============================================================
  // 边界场景 11：destroy 后无后续消息
  //
  // Mermaid 语法约束：destroy 后通常跟涉及被销毁参与者的消息
  // 此场景验证 destroy 紧跟 create 的边界（create + destroy 同一参与者）
  // ============================================================
  it('应 round-trip create + destroy 同一参与者边界', () => {
    const original = `sequenceDiagram
    Alice->>Bob: Hello
    create participant Carol
    Bob->>Carol: Hi
    destroy Carol
    Bob->>Carol: Bye`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    const createMsg = parsed.canvas.messages.find((m) => m.label === 'Hi');
    expect(createMsg?.create).toBe(true);
    const destroyMsg = parsed.canvas.messages.find((m) => m.label === 'Bye');
    expect(destroyMsg?.destroy).toBe(true);

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    const reparsedCreate = reparsed.canvas.messages.find((m) => m.label === 'Hi');
    expect(reparsedCreate?.create).toBe(true);
    const reparsedDestroy = reparsed.canvas.messages.find((m) => m.label === 'Bye');
    expect(reparsedDestroy?.destroy).toBe(true);
  });

  // ============================================================
  // 边界场景 12：多 Box 同名参与者归属性
  //
  // 验证参与者只能在唯一 Box 中（Mermaid 语法约束）
  // ============================================================
  it('应 round-trip 多 Box 分组边界', () => {
    const original = `sequenceDiagram
    box rgba(255,0,0,0.2) Group1
    participant A
    participant B
    end
    box rgba(0,0,255,0.2) Group2
    participant C
    participant D
    end
    A->>C: Cross`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    expect(parsed.canvas.boxes).toHaveLength(2);
    expect(parsed.canvas.boxes[0]?.actorKeys).toEqual(expect.arrayContaining(['A', 'B']));
    expect(parsed.canvas.boxes[1]?.actorKeys).toEqual(expect.arrayContaining(['C', 'D']));
    // 验证参与者不在多个 Box 中
    const allBoxActorKeys = parsed.canvas.boxes.flatMap((b) => b.actorKeys);
    const uniqueActorKeys = new Set(allBoxActorKeys);
    expect(allBoxActorKeys.length).toBe(uniqueActorKeys.size);

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    expect(reparsed.canvas.boxes).toHaveLength(2);
    expect(reparsed.canvas.boxes[0]?.actorKeys).toEqual(expect.arrayContaining(['A', 'B']));
    expect(reparsed.canvas.boxes[1]?.actorKeys).toEqual(expect.arrayContaining(['C', 'D']));
  });
});
