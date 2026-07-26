/**
 * 复合场景 round-trip 等价测试（B5.1）
 *
 * 验证目标：多种特性组合后的 round-trip 等价性
 *   - Box + Block + Note + central-connection 组合
 *   - create/destroy + activate/deactivate 组合
 *   - 嵌套块 + Note + activate 组合
 *   - accTitle/accDescr + autonumber + Box + Block 全特性组合
 *   - yaml metadata + 显式声明 + Box 组合
 *   - 等 12+ 复合场景
 *
 * 等价标准：
 *   - 解析 → 序列化 → 重解析，关键字段 100% 保留
 *   - participants/messages/notes/blocks/boxes 数量一致
 *   - 关键属性（actorType/messageType/position/blockType/color/wrap/actorKeys）完整还原
 */
import { describe, it, expect } from 'vitest';
import { parseSequence } from '../../../src/parser/sequence/sequence-parser.js';
import { serializeSequence } from '../../../src/serializer/sequence/sequence-serializer.js';

describe('复合场景 round-trip 等价', () => {
  // ============================================================
  // 复合场景 1：Box + Block + Note + central-connection 全特性组合
  // ============================================================
  it('应 round-trip Box + Block + Note + central-connection 全特性组合', () => {
    const original = `sequenceDiagram
    box rgba(0,255,0,0.2) Group1
    participant Alice
    participant Bob
    end
    Alice->>Bob: Hello
    alt Yes
      Alice -->() Bob: Central in alt
      Note over Alice,Bob: Span note
    else No
      Bob--xAlice: Error
    end`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    expect(parsed.canvas.boxes).toHaveLength(1);
    expect(parsed.canvas.blocks.some((b) => b.type === 'alt')).toBe(true);
    expect(parsed.canvas.messages.some((m) => m.messageType === 'central-connection')).toBe(true);
    expect(parsed.canvas.notes.some((n) => n.position === 'over')).toBe(true);

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    expect(reparsed.canvas.boxes).toHaveLength(1);
    expect(reparsed.canvas.boxes[0]?.actorKeys).toEqual(expect.arrayContaining(['Alice', 'Bob']));
    expect(reparsed.canvas.blocks.some((b) => b.type === 'alt')).toBe(true);
    expect(reparsed.canvas.messages.some((m) => m.messageType === 'central-connection')).toBe(true);
    expect(reparsed.canvas.notes.some((n) => n.position === 'over')).toBe(true);
  });

  // ============================================================
  // 复合场景 2：create + activate + deactivate 组合
  //
  // Mermaid 语法约束：destroy 后必须跟一条涉及被销毁参与者的消息
  //   - `destroy Carl` 后必须跟 `X->>Carl: msg` 或 `Carl->>X: msg`
  //   - 对齐官方 sequenceDb.addMessage 中的 lastDestroyed 校验
  // ============================================================
  it('应 round-trip create + activate + deactivate 组合', () => {
    const original = `sequenceDiagram
    Alice->>+Bob: Hello
    create participant Carol
    Bob->>+Carol: Hi
    Carol-->>-Bob: Reply
    destroy Carol
    Bob-->>-Carol: Bye`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    const carolCreateMsg = parsed.canvas.messages.find((m) => m.to === 'Carol' && m.label === 'Hi');
    expect(carolCreateMsg?.create).toBe(true);
    expect(carolCreateMsg?.activate).toBe(true);
    const carolDestroyMsg = parsed.canvas.messages.find((m) => m.label === 'Bye');
    expect(carolDestroyMsg?.destroy).toBe(true);
    expect(carolDestroyMsg?.deactivate).toBe(true);

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    const reparsedCarolCreate = reparsed.canvas.messages.find((m) => m.to === 'Carol' && m.label === 'Hi');
    expect(reparsedCarolCreate?.create).toBe(true);
    expect(reparsedCarolCreate?.activate).toBe(true);
    const reparsedDestroy = reparsed.canvas.messages.find((m) => m.label === 'Bye');
    expect(reparsedDestroy?.destroy).toBe(true);
    expect(reparsedDestroy?.deactivate).toBe(true);
  });

  // ============================================================
  // 复合场景 3：嵌套块 + Note + activate 组合
  // ============================================================
  it('应 round-trip 嵌套块 + Note + activate 组合', () => {
    const original = `sequenceDiagram
    Alice->>+Bob: Hello
    alt Condition
      loop 3 times
        Bob->>Alice: Hi
        Note right of Alice: Loop note
      end
    else Other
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
    expect(reparsed.canvas.messages.some((m) => m.deactivate === true)).toBe(true);
  });

  // ============================================================
  // 复合场景 4：多 Box + 嵌套块 + central-connection 组合
  // ============================================================
  it('应 round-trip 多 Box + 嵌套块 + central-connection 组合', () => {
    const original = `sequenceDiagram
    box rgba(255,0,0,0.2) Group1
    participant Alice
    end
    box rgba(0,0,255,0.2) Group2
    participant Bob
    participant Carol
    end
    Alice->>Bob: Cross box message
    par Parallel branch
      Alice -->() Bob: Central 1
    and Parallel branch 2
      Bob ()-->() Carol: Dual central
    end`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    expect(parsed.canvas.boxes).toHaveLength(2);
    expect(parsed.canvas.blocks.some((b) => b.type === 'par')).toBe(true);
    expect(parsed.canvas.messages.some((m) => m.messageType === 'central-connection')).toBe(true);
    expect(parsed.canvas.messages.some((m) => m.messageType === 'central-connection-dual')).toBe(true);

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    expect(reparsed.canvas.boxes).toHaveLength(2);
    expect(reparsed.canvas.boxes[0]?.actorKeys).toEqual(['Alice']);
    expect(reparsed.canvas.boxes[1]?.actorKeys).toEqual(expect.arrayContaining(['Bob', 'Carol']));
    expect(reparsed.canvas.blocks.some((b) => b.type === 'par')).toBe(true);
    expect(reparsed.canvas.messages.some((m) => m.messageType === 'central-connection')).toBe(true);
    expect(reparsed.canvas.messages.some((m) => m.messageType === 'central-connection-dual')).toBe(true);
  });

  // ============================================================
  // 复合场景 5：accTitle + accDescr + autonumber + Box + Block 全特性
  // ============================================================
  it('应 round-trip accTitle + accDescr + autonumber + Box + Block 全特性', () => {
    const original = `sequenceDiagram
    accTitle: Full Feature Diagram
    accDescr: A diagram with all features combined
    autonumber
    box rgba(0,255,0,0.2) Group
    participant Alice
    participant Bob
    end
    Alice->>Bob: Hello
    loop 3 times
      Bob->>Alice: Hi
    end`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    expect(parsed.canvas.accTitle).toBe('Full Feature Diagram');
    expect(parsed.canvas.accDescription).toBe('A diagram with all features combined');
    expect(parsed.canvas.autonumber).toBe(true);
    expect(parsed.canvas.boxes).toHaveLength(1);
    expect(parsed.canvas.blocks.some((b) => b.type === 'loop')).toBe(true);

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);
    expect(serialized.mermaid).toContain('accTitle: Full Feature Diagram');
    expect(serialized.mermaid).toContain('accDescr: A diagram with all features combined');
    expect(serialized.mermaid).toContain('autonumber');

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    expect(reparsed.canvas.accTitle).toBe('Full Feature Diagram');
    expect(reparsed.canvas.accDescription).toBe('A diagram with all features combined');
    expect(reparsed.canvas.autonumber).toBe(true);
    expect(reparsed.canvas.boxes).toHaveLength(1);
    expect(reparsed.canvas.blocks.some((b) => b.type === 'loop')).toBe(true);
  });

  // ============================================================
  // 复合场景 6：yaml metadata + 显式声明 + Box 组合
  // ============================================================
  it('应 round-trip yaml metadata + 显式声明 + Box 组合', () => {
    const original = `sequenceDiagram
    box rgba(0,255,0,0.2) Group
    participant A@{type: 'queue'}
    participant B@{type: 'database'}
    end
    A->>B: Query`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    expect(parsed.canvas.boxes).toHaveLength(1);
    expect(parsed.canvas.boxes[0]?.actorKeys).toEqual(expect.arrayContaining(['A', 'B']));
    const participantA = parsed.canvas.participants.find((p) => p.id === 'A');
    const participantB = parsed.canvas.participants.find((p) => p.id === 'B');
    expect(participantA?.actorType).toBe('queue');
    expect(participantB?.actorType).toBe('database');
    expect(participantA?.explicitlyDeclared).toBe(true);
    expect(participantB?.explicitlyDeclared).toBe(true);

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    expect(reparsed.canvas.boxes).toHaveLength(1);
    expect(reparsed.canvas.boxes[0]?.actorKeys).toEqual(expect.arrayContaining(['A', 'B']));
    const reparsedA = reparsed.canvas.participants.find((p) => p.id === 'A');
    const reparsedB = reparsed.canvas.participants.find((p) => p.id === 'B');
    expect(reparsedA?.actorType).toBe('queue');
    expect(reparsedB?.actorType).toBe('database');
  });

  // ============================================================
  // 复合场景 7：rect 块 + Note + 多种箭头组合
  // ============================================================
  it('应 round-trip rect 块 + Note + 多种箭头组合', () => {
    const original = `sequenceDiagram
    Alice->>Bob: Hello
    rect rgb(200,220,255)
      Bob-->>Alice: Reply
      Note over Alice,Bob: In rect
      Bob->>Alice: Hi
    end`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    const rectBlock = parsed.canvas.blocks.find((b) => b.type === 'rect');
    expect(rectBlock).toBeDefined();
    expect(rectBlock?.color).toBe('rgb(200,220,255)');
    expect(parsed.canvas.notes.some((n) => n.position === 'over')).toBe(true);
    expect(parsed.canvas.messages).toHaveLength(3);

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);
    expect(serialized.mermaid).toContain('rect rgb(200,220,255)');

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    const reparsedRect = reparsed.canvas.blocks.find((b) => b.type === 'rect');
    expect(reparsedRect?.color).toBe('rgb(200,220,255)');
    expect(reparsed.canvas.notes.some((n) => n.position === 'over')).toBe(true);
    expect(reparsed.canvas.messages).toHaveLength(3);
  });

  // ============================================================
  // 复合场景 8：critical + option + Note + Box 组合
  // ============================================================
  it('应 round-trip critical + option + Note + Box 组合', () => {
    const original = `sequenceDiagram
    box rgba(255,255,0,0.2) Critical Group
    participant Alice
    participant Bob
    end
    Alice->>Bob: Hello
    critical Critical section
      Bob->>Alice: Hi
      Note right of Alice: Critical note
    option Recovery
      Alice->>Bob: Recover
    end`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    expect(parsed.canvas.boxes).toHaveLength(1);
    const criticalBlock = parsed.canvas.blocks.find((b) => b.type === 'critical');
    expect(criticalBlock).toBeDefined();
    expect(criticalBlock?.midBranches.some((b) => b.type === 'option')).toBe(true);
    expect(parsed.canvas.notes.some((n) => n.position === 'right')).toBe(true);

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    expect(reparsed.canvas.boxes).toHaveLength(1);
    const reparsedCritical = reparsed.canvas.blocks.find((b) => b.type === 'critical');
    expect(reparsedCritical?.midBranches.some((b) => b.type === 'option')).toBe(true);
    expect(reparsed.canvas.notes.some((n) => n.position === 'right')).toBe(true);
  });

  // ============================================================
  // 复合场景 9：par_over + and + 嵌套 opt 组合
  // ============================================================
  it('应 round-trip par_over + and + 嵌套 opt 组合', () => {
    const original = `sequenceDiagram
    Alice->>Bob: Hello
    par_over over something
      Bob->>Alice: Branch 1
    and Branch 2
      opt Optional
        Alice->>Bob: Nested opt
      end
    end`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    expect(parsed.canvas.blocks.some((b) => b.type === 'par-over')).toBe(true);
    expect(parsed.canvas.blocks.some((b) => b.type === 'opt')).toBe(true);
    const parOverBlock = parsed.canvas.blocks.find((b) => b.type === 'par-over');
    expect(parOverBlock?.midBranches.some((b) => b.type === 'and')).toBe(true);

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    expect(reparsed.canvas.blocks.some((b) => b.type === 'par-over')).toBe(true);
    expect(reparsed.canvas.blocks.some((b) => b.type === 'opt')).toBe(true);
    const reparsedParOver = reparsed.canvas.blocks.find((b) => b.type === 'par-over');
    expect(reparsedParOver?.midBranches.some((b) => b.type === 'and')).toBe(true);
  });

  // ============================================================
  // 复合场景 10：break + activate + 多 Note 组合
  // ============================================================
  it('应 round-trip break + activate + 多 Note 组合', () => {
    const original = `sequenceDiagram
    Alice->>+Bob: Hello
    Note left of Alice: Before break
    break Error case
      Bob--xAlice: Error
      Note over Alice,Bob: Error note
    end
    Bob-->>-Alice: After break`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    expect(parsed.canvas.blocks.some((b) => b.type === 'break')).toBe(true);
    expect(parsed.canvas.notes).toHaveLength(2);
    expect(parsed.canvas.messages.some((m) => m.activate === true)).toBe(true);
    expect(parsed.canvas.messages.some((m) => m.deactivate === true)).toBe(true);

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    expect(reparsed.canvas.blocks.some((b) => b.type === 'break')).toBe(true);
    expect(reparsed.canvas.notes).toHaveLength(2);
    expect(reparsed.canvas.messages.some((m) => m.activate === true)).toBe(true);
    expect(reparsed.canvas.messages.some((m) => m.deactivate === true)).toBe(true);
  });

  // ============================================================
  // 复合场景 11：Box wrap + 多参与者 + central-connection 组合
  // ============================================================
  it('应 round-trip Box wrap + 多参与者 + central-connection 组合', () => {
    const original = `sequenceDiagram
    box rgba(0,255,0,0.5) :wrap: Wrapped Group
    participant Alice
    participant Bob
    participant Carol
    end
    Alice -->() Bob: Central
    Bob ()-->() Carol: Dual
    Carol ()--> Alice: Reverse`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    expect(parsed.canvas.boxes).toHaveLength(1);
    expect(parsed.canvas.boxes[0]?.wrap).toBe(true);
    expect(parsed.canvas.boxes[0]?.actorKeys).toEqual(expect.arrayContaining(['Alice', 'Bob', 'Carol']));
    expect(parsed.canvas.messages.filter((m) => m.messageType === 'central-connection')).toHaveLength(1);
    expect(parsed.canvas.messages.filter((m) => m.messageType === 'central-connection-dual')).toHaveLength(1);
    expect(parsed.canvas.messages.filter((m) => m.messageType === 'central-connection-reverse')).toHaveLength(1);

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);
    expect(serialized.mermaid).toContain(':wrap:');

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    expect(reparsed.canvas.boxes[0]?.wrap).toBe(true);
    expect(reparsed.canvas.boxes[0]?.actorKeys).toEqual(expect.arrayContaining(['Alice', 'Bob', 'Carol']));
    expect(reparsed.canvas.messages.filter((m) => m.messageType === 'central-connection')).toHaveLength(1);
    expect(reparsed.canvas.messages.filter((m) => m.messageType === 'central-connection-dual')).toHaveLength(1);
    expect(reparsed.canvas.messages.filter((m) => m.messageType === 'central-connection-reverse')).toHaveLength(1);
  });

  // ============================================================
  // 复合场景 12：8 种参与者类型 + 多 Box + 全块类型组合
  // ============================================================
  it('应 round-trip 多参与者类型 + 多 Box + 多块类型组合', () => {
    const original = `sequenceDiagram
    box rgba(255,0,0,0.2) Box1
    actor Actor1
    participant Participant1
    end
    box rgba(0,0,255,0.2) Box2
    participant Boundary1@{type: 'boundary'}
    participant Collections1@{type: 'collections'}
    end
    box rgba(0,255,0,0.2) Box3
    participant Control1@{type: 'control'}
    participant Database1@{type: 'database'}
    participant Entity1@{type: 'entity'}
    participant Queue1@{type: 'queue'}
    end
    Actor1->>Participant1: Hello
    opt Optional
      Boundary1->>Collections1: Hi
    end
    loop Loop
      Control1->>Database1: Query
    end`;

    const parsed = parseSequence(original);
    expect(parsed.success).toBe(true);
    expect(parsed.canvas.boxes).toHaveLength(3);
    expect(parsed.canvas.participants).toHaveLength(8);

    const actor1 = parsed.canvas.participants.find((p) => p.id === 'Actor1');
    const participant1 = parsed.canvas.participants.find((p) => p.id === 'Participant1');
    const boundary1 = parsed.canvas.participants.find((p) => p.id === 'Boundary1');
    const collections1 = parsed.canvas.participants.find((p) => p.id === 'Collections1');
    const control1 = parsed.canvas.participants.find((p) => p.id === 'Control1');
    const database1 = parsed.canvas.participants.find((p) => p.id === 'Database1');
    const entity1 = parsed.canvas.participants.find((p) => p.id === 'Entity1');
    const queue1 = parsed.canvas.participants.find((p) => p.id === 'Queue1');
    expect(actor1?.actorType).toBe('actor');
    expect(participant1?.actorType).toBe('participant');
    expect(boundary1?.actorType).toBe('boundary');
    expect(collections1?.actorType).toBe('collections');
    expect(control1?.actorType).toBe('control');
    expect(database1?.actorType).toBe('database');
    expect(entity1?.actorType).toBe('entity');
    expect(queue1?.actorType).toBe('queue');

    expect(parsed.canvas.blocks.some((b) => b.type === 'opt')).toBe(true);
    expect(parsed.canvas.blocks.some((b) => b.type === 'loop')).toBe(true);

    const serialized = serializeSequence(parsed.canvas);
    expect(serialized.errors).toHaveLength(0);

    const reparsed = parseSequence(serialized.mermaid);
    expect(reparsed.success).toBe(true);
    expect(reparsed.canvas.boxes).toHaveLength(3);
    expect(reparsed.canvas.participants).toHaveLength(8);
    expect(reparsed.canvas.participants.find((p) => p.id === 'Actor1')?.actorType).toBe('actor');
    expect(reparsed.canvas.participants.find((p) => p.id === 'Queue1')?.actorType).toBe('queue');
    expect(reparsed.canvas.blocks.some((b) => b.type === 'opt')).toBe(true);
    expect(reparsed.canvas.blocks.some((b) => b.type === 'loop')).toBe(true);
  });
});
