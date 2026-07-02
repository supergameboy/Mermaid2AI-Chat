/**
 * sequence round-trip 等价测试
 *
 * 验证 代码 → 解析 → CanvasState → 序列化 → 代码 的语义等价
 * 重点验证 P0 缺陷修复：
 *   - blocks 不丢失
 *   - notes 不丢失
 *   - activate 不丢失
 *   - autonumber 不丢失
 *   - box 不丢失
 */
import { describe, it, expect } from 'vitest';
import { parseSequence } from '../../../src/parser/sequence/sequence-parser.js';
import { serializeSequence } from '../../../src/serializer/sequence/sequence-serializer.js';

describe('Sequence Round-trip 等价', () => {
  describe('基础 round-trip', () => {
    it('应 round-trip 基本消息', () => {
      const original = `sequenceDiagram
    Alice->>Bob: Hello`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);

      // 重新解析序列化后的代码，验证语义等价
      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.success).toBe(true);
      expect(reparsed.canvas.nodes.length).toBe(parsed.canvas.nodes.length);
      expect(reparsed.canvas.edges.length).toBe(parsed.canvas.edges.length);
    });

    it('应 round-trip 多消息', () => {
      const original = `sequenceDiagram
    Alice->>Bob: Hello
    Bob->>Carol: Hi
    Carol-->>Alice: Hey`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);

      const serialized = serializeSequence(parsed.canvas);
      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.success).toBe(true);
      expect(reparsed.canvas.edges).toHaveLength(3);
    });
  });

  describe('P0 缺陷修复验证', () => {
    it('blocks 应正确 round-trip（alt）', () => {
      const original = `sequenceDiagram
    Alice->>Bob: Hello
    alt Yes
      Bob->>Alice: Hi
    else No
      Bob--xAlice: Bye
    end`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);

      const blocksBefore = parsed.canvas.metadata?.blocks ?? [];
      expect(blocksBefore.length).toBeGreaterThan(0);
      expect(blocksBefore.some((b) => b.type === 'alt')).toBe(true);

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);
      expect(serialized.mermaid).toContain('alt');
      expect(serialized.mermaid).toContain('end');

      // 重新解析，验证 blocks 不丢失
      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.success).toBe(true);
      const blocksAfter = reparsed.canvas.metadata?.blocks ?? [];
      expect(blocksAfter.length).toBeGreaterThan(0);
      expect(blocksAfter.some((b) => b.type === 'alt')).toBe(true);
    });

    it('blocks 应正确 round-trip（loop）', () => {
      const original = `sequenceDiagram
    Alice->>Bob: Hello
    loop 3 times
      Bob->>Alice: Hi
    end`;

      const parsed = parseSequence(original);
      const serialized = serializeSequence(parsed.canvas);
      const reparsed = parseSequence(serialized.mermaid);

      expect(reparsed.success).toBe(true);
      const blocksAfter = reparsed.canvas.metadata?.blocks ?? [];
      expect(blocksAfter.some((b) => b.type === 'loop')).toBe(true);
    });

    it('notes 应正确 round-trip', () => {
      const original = `sequenceDiagram
    Alice->>Bob: Hello
    Note left of Bob: Bob's note`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);

      const notesBefore = parsed.canvas.metadata?.notes ?? [];
      expect(notesBefore.length).toBeGreaterThan(0);

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.mermaid).toContain('Note left of Bob');

      const reparsed = parseSequence(serialized.mermaid);
      const notesAfter = reparsed.canvas.metadata?.notes ?? [];
      expect(notesAfter.length).toBeGreaterThan(0);
      expect(notesAfter[0]?.position).toBe('left');
      expect(notesAfter[0]?.participantId).toBe('Bob');
    });

    it('activate 应正确 round-trip', () => {
      const original = `sequenceDiagram
    Alice->>+Bob: Hello
    Bob-->>-Alice: Hi`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.mermaid).toContain('->>+');
      expect(serialized.mermaid).toContain('-->>-');

      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.success).toBe(true);
      // 验证 activate 状态保留
      const hasActivate = reparsed.canvas.edges.some((e) => e.data.activate === true);
      expect(hasActivate).toBe(true);
    });

    it('autonumber 应正确 round-trip', () => {
      const original = `sequenceDiagram
    autonumber
    Alice->>Bob: Hello
    Bob-->>Alice: Hi`;

      const parsed = parseSequence(original);
      expect(parsed.canvas.metadata?.autonumber).toBe(true);

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.mermaid).toContain('autonumber');

      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.canvas.metadata?.autonumber).toBe(true);
    });

    it('box 应正确 round-trip', () => {
      const original = `sequenceDiagram
    box rgba(0,255,0,0.5) Group1
    participant Alice
    participant Bob
    end
    Alice->>Bob: Hello`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);

      const boxesBefore = (parsed.canvas.metadata as Record<string, unknown> | undefined)?.sequenceBoxes as Array<{ name: string }> | undefined;
      expect(boxesBefore).toBeDefined();
      expect(boxesBefore?.length).toBe(1);

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.mermaid).toContain('box');
      expect(serialized.mermaid).toContain('Group1');

      const reparsed = parseSequence(serialized.mermaid);
      const boxesAfter = (reparsed.canvas.metadata as Record<string, unknown> | undefined)?.sequenceBoxes as Array<{ name: string }> | undefined;
      expect(boxesAfter).toBeDefined();
      expect(boxesAfter?.length).toBe(1);
    });
  });

  describe('箭头类型 round-trip', () => {
    it.each([
      ['solid-arrow', 'A->>B: msg'],
      ['dotted-arrow', 'A-->>B: msg'],
      ['solid-open', 'A->B: msg'],
      ['dotted-open', 'A-->B: msg'],
      ['solid-cross', 'A-xB: msg'],
      ['dotted-cross', 'A--xB: msg'],
      ['solid-point', 'A-)B: msg'],
      ['dotted-point', 'A--)B: msg'],
    ])('应 round-trip %s 箭头', (expectedType, syntax) => {
      const original = `sequenceDiagram
    ${syntax}`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);
      expect(parsed.canvas.edges[0]?.data.messageType).toBe(expectedType);

      const serialized = serializeSequence(parsed.canvas);
      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.success).toBe(true);
      expect(reparsed.canvas.edges[0]?.data.messageType).toBe(expectedType);
    });
  });

  // ============================================================
  // central-connection 三种类型 round-trip（B2 步骤4 + v5 修复验证）
  //
  // 双重验证点：
  //   1. v5 修复1（parser）：解析 central-connection 语法后 messageType 正确派生为
  //      'central-connection' / 'central-connection-reverse' / 'central-connection-dual'
  //      （原缺陷：parser 忽略 msg.centralConnection，messageType 错误派生为 'dotted-open'）
  //
  //   2. v5 修复2（serializer）：ARROW_SYNTAX 使用正向 `-->`（DOTTED_OPEN_ARROW）
  //      round-trip 时序列化输出可被 jison 重新解析
  //      （原缺陷：reverse/dual 使用 `()<--` / `()<-->()`，jison 无 `<-` token，Parse error）
  //
  // 语法格式约束（来自 sequence.jison central-connection 规则）：
  //   - central-connection:         `actor signaltype '()' actor`  → `A -->() B: msg`（含空格）
  //   - central-connection-reverse: `actor '()' signaltype actor`  → `A ()--> B: msg`（含空格）
  //   - central-connection-dual:     `actor '()' signaltype '()' actor` → `A ()-->() B: msg`（含空格）
  //
  // "reverse" 语义澄清：指 `()` 标记位置反转（在箭头前 vs 箭头后），不是箭头方向反转
  // ============================================================
  describe('central-connection 三种类型 round-trip（v5 修复验证）', () => {
    it.each([
      ['central-connection', 'Alice -->() Bob: Hello'],
      ['central-connection-reverse', 'Alice ()--> Bob: Hello'],
      ['central-connection-dual', 'Alice ()-->() Bob: Hello'],
    ])(
      '应 round-trip %s（解析→序列化→重解析，messageType 完整还原）',
      (expectedType, syntax) => {
        const original = `sequenceDiagram
    ${syntax}`;

        // 1. 首次解析：验证 v5 修复1（parser 正确派生 messageType）
        const parsed = parseSequence(original);
        expect(parsed.success).toBe(true);
        // v5 修复1 验证：messageType 应为 central-connection 类型，而非错误派生为 'dotted-open'
        expect(parsed.canvas.edges[0]?.data.messageType).toBe(expectedType);

        // 2. 序列化：验证 v5 修复2（ARROW_SYNTAX 使用正向 `-->`）
        const serialized = serializeSequence(parsed.canvas);
        expect(serialized.errors).toHaveLength(0);

        // 3. 重新解析：验证 v5 修复2（序列化输出可被 jison 重新解析）
        const reparsed = parseSequence(serialized.mermaid);
        expect(reparsed.success).toBe(true);
        // 重解析后 messageType 应完整还原
        expect(reparsed.canvas.edges[0]?.data.messageType).toBe(expectedType);
      },
    );
  });

  // ============================================================
  // 显式声明跟踪 round-trip（Issue #1 修复验证）
  //
  // 双重验证点：
  //   1. 显式声明的判别信号：addActor 第 4 参数 type（= jison obj.draw）
  //      - 定义（'participant'/'actor'/...）→ 显式声明 → sequenceExplicitlyDeclared: true
  //      - undefined → 消息派生 → sequenceExplicitlyDeclared: false
  //
  //   2. 序列化输出控制：serializeParticipants 跳过 sequenceExplicitlyDeclared === false 的节点
  //      （undefined 默认视为显式，UI 创建兼容）
  //
  // 核心断言：
  //   - 纯消息（无 participant 语句）→ 序列化输出不含 `participant` 关键字
  //   - 显式 participant + 派生 actor → 序列化输出含显式 participant 但不含派生 participant
  //
  // 用户报告场景：
  //   输入 `Alice->>+John: Hello` 被序列化成 `participant Alice\nparticipant John\nAlice->>+John: Hello`
  //   修复后应为 `Alice->>+John: Hello`（无 participant 声明）
  // ============================================================
  describe('显式声明跟踪 round-trip（Issue #1 修复验证）', () => {
    it('纯消息 round-trip：消息派生的 actor 不应输出 participant 声明', () => {
      // 用户报告场景：输入无 participant 语句
      const original = `sequenceDiagram
    Alice->>+John: Hello John, how are you?
    Alice->>+John: John, can you hear me?
    John-->>-Alice: Hi Alice, I can hear you!
    John-->>-Alice: I feel great!`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);

      // 验证派生 actor 的 sequenceExplicitlyDeclared === false
      const aliceNode = parsed.canvas.nodes.find((n) => n.id === 'Alice');
      const johnNode = parsed.canvas.nodes.find((n) => n.id === 'John');
      expect(aliceNode?.data.sequenceExplicitlyDeclared).toBe(false);
      expect(johnNode?.data.sequenceExplicitlyDeclared).toBe(false);

      // 序列化输出不应包含 participant 声明
      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);
      expect(serialized.mermaid).not.toContain('participant Alice');
      expect(serialized.mermaid).not.toContain('participant John');
      expect(serialized.mermaid).not.toMatch(/^participant\s/m);
      expect(serialized.mermaid).not.toMatch(/^actor\s/m);

      // 重新解析后语义等价（nodes/edges 数量一致）
      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.success).toBe(true);
      expect(reparsed.canvas.nodes.length).toBe(parsed.canvas.nodes.length);
      expect(reparsed.canvas.edges.length).toBe(parsed.canvas.edges.length);
    });

    it('显式 participant + 派生 actor：只输出显式声明的 participant', () => {
      // Alice 显式声明，John 从消息派生
      const original = `sequenceDiagram
    participant Alice
    Alice->>+John: Hello`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);

      // 验证显式声明跟踪
      const aliceNode = parsed.canvas.nodes.find((n) => n.id === 'Alice');
      const johnNode = parsed.canvas.nodes.find((n) => n.id === 'John');
      expect(aliceNode?.data.sequenceExplicitlyDeclared).toBe(true);
      expect(johnNode?.data.sequenceExplicitlyDeclared).toBe(false);

      // 序列化输出应含 `participant Alice` 但不含 `participant John`
      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);
      expect(serialized.mermaid).toContain('participant Alice');
      expect(serialized.mermaid).not.toContain('participant John');

      // 重新解析后语义等价
      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.success).toBe(true);
      expect(reparsed.canvas.nodes.length).toBe(parsed.canvas.nodes.length);
      expect(reparsed.canvas.edges.length).toBe(parsed.canvas.edges.length);

      // round-trip 稳定：再次序列化后输出不变
      const reserialized = serializeSequence(reparsed.canvas);
      expect(reserialized.mermaid).toBe(serialized.mermaid);
    });

    it('显式 actor 声明：actor 关键字也算显式声明', () => {
      const original = `sequenceDiagram
    actor Boss
    Boss->>Worker: Do work`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);

      const bossNode = parsed.canvas.nodes.find((n) => n.id === 'Boss');
      const workerNode = parsed.canvas.nodes.find((n) => n.id === 'Worker');
      expect(bossNode?.data.sequenceExplicitlyDeclared).toBe(true);
      expect(workerNode?.data.sequenceExplicitlyDeclared).toBe(false);

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);
      expect(serialized.mermaid).toContain('actor Boss');
      expect(serialized.mermaid).not.toContain('participant Worker');
      expect(serialized.mermaid).not.toContain('actor Worker');
    });

    it('box 内显式 participant + 派生 actor：box 内正常输出，box 外派生不输出', () => {
      const original = `sequenceDiagram
    box LightBlue Group
    participant Alice
    participant Bob
    end
    Alice->>Bob: Hello
    Bob->>Carol: Hi`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);

      const aliceNode = parsed.canvas.nodes.find((n) => n.id === 'Alice');
      const bobNode = parsed.canvas.nodes.find((n) => n.id === 'Bob');
      const carolNode = parsed.canvas.nodes.find((n) => n.id === 'Carol');
      expect(aliceNode?.data.sequenceExplicitlyDeclared).toBe(true);
      expect(bobNode?.data.sequenceExplicitlyDeclared).toBe(true);
      expect(carolNode?.data.sequenceExplicitlyDeclared).toBe(false);

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);
      expect(serialized.mermaid).toContain('participant Alice');
      expect(serialized.mermaid).toContain('participant Bob');
      expect(serialized.mermaid).not.toContain('participant Carol');
    });

    it('OR 语义：同一 actor 先派生后显式声明，最终标记为显式', () => {
      // Alice 第一次在消息中作为派生 actor，第二次显式声明
      // OR 语义（old?.explicitlyDeclared === true || isExplicit）确保不降级
      const original = `sequenceDiagram
    Alice->>Bob: Hi
    participant Alice
    Alice->>Bob: Again`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);

      const aliceNode = parsed.canvas.nodes.find((n) => n.id === 'Alice');
      // Alice 被显式声明 → sequenceExplicitlyDeclared === true
      expect(aliceNode?.data.sequenceExplicitlyDeclared).toBe(true);

      const bobNode = parsed.canvas.nodes.find((n) => n.id === 'Bob');
      // Bob 始终派生 → false
      expect(bobNode?.data.sequenceExplicitlyDeclared).toBe(false);

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);
      expect(serialized.mermaid).toContain('participant Alice');
      expect(serialized.mermaid).not.toContain('participant Bob');
    });
  });
});
