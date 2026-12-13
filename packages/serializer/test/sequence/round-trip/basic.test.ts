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
      expect(reparsed.canvas.participants.length).toBe(parsed.canvas.participants.length);
      expect(reparsed.canvas.messages.length).toBe(parsed.canvas.messages.length);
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
      expect(reparsed.canvas.messages).toHaveLength(3);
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

      const blocksBefore = parsed.canvas.blocks;
      expect(blocksBefore.length).toBeGreaterThan(0);
      expect(blocksBefore.some((b) => b.type === 'alt')).toBe(true);

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);
      expect(serialized.mermaid).toContain('alt');
      expect(serialized.mermaid).toContain('end');

      // 重新解析，验证 blocks 不丢失
      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.success).toBe(true);
      const blocksAfter = reparsed.canvas.blocks;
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
      const blocksAfter = reparsed.canvas.blocks;
      expect(blocksAfter.some((b) => b.type === 'loop')).toBe(true);
    });

    it('notes 应正确 round-trip', () => {
      const original = `sequenceDiagram
    Alice->>Bob: Hello
    Note left of Bob: Bob's note`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);

      const notesBefore = parsed.canvas.notes;
      expect(notesBefore.length).toBeGreaterThan(0);

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.mermaid).toContain('Note left of Bob');

      const reparsed = parseSequence(serialized.mermaid);
      const notesAfter = reparsed.canvas.notes;
      expect(notesAfter.length).toBeGreaterThan(0);
      expect(notesAfter[0]?.position).toBe('left');
      expect(notesAfter[0]?.participantIds[0]).toBe('Bob');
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
      const hasActivate = reparsed.canvas.messages.some((m) => m.activate === true);
      expect(hasActivate).toBe(true);
    });

    it('独立 activate/deactivate 语句应正确 round-trip', () => {
      const original = `sequenceDiagram
    autonumber
    actor Customer
    participant Shop as Web Shop
    participant Pay as Payment Service
    participant Bank

    Customer->>Shop: Place order
    activate Shop
    Shop->>Pay: Create payment request
    activate Pay
    Pay->>Bank: Authorize card
    Bank-->>Pay: Authorization result
    alt Payment approved
        Pay-->>Shop: Payment confirmed
        Shop-->>Customer: Show receipt
    else Payment declined
        Pay-->>Shop: Payment failed
        Shop-->>Customer: Ask for another card
    end
    deactivate Pay
    deactivate Shop`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);

      // 验证独立 activate/deactivate 附加到正确的消息上
      // 修复后（jison `-` 简写对称标记 deactivate:true）：
      //   deactivate Pay / deactivate Shop 都是独立语句，加入 deactivateActors
      //   不再通过 actor === lastMsg.from 误判 deactivate Shop 为 `-` 简写
      const lastMsg = parsed.canvas.messages[parsed.canvas.messages.length - 1];
      expect(lastMsg.deactivate).toBeUndefined();
      expect(lastMsg.deactivateActors).toEqual(['Pay', 'Shop']);

      // 验证 activate 附加到对应消息
      const placeOrderMsg = parsed.canvas.messages.find((m) => m.label === 'Place order');
      expect(placeOrderMsg?.activateActors).toEqual(['Shop']);
      const createPaymentMsg = parsed.canvas.messages.find((m) => m.label === 'Create payment request');
      expect(createPaymentMsg?.activateActors).toEqual(['Pay']);

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);
      // 验证独立语句被序列化
      expect(serialized.mermaid).toContain('activate Shop');
      expect(serialized.mermaid).toContain('activate Pay');
      expect(serialized.mermaid).toContain('deactivate Pay');
      expect(serialized.mermaid).toContain('deactivate Shop');

      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.success).toBe(true);
      // round-trip 后独立 activate/deactivate 仍保留
      const reLastMsg = reparsed.canvas.messages[reparsed.canvas.messages.length - 1];
      expect(reLastMsg.deactivate).toBeUndefined();
      expect(reLastMsg.deactivateActors).toEqual(['Pay', 'Shop']);
    });


    it('autonumber 应正确 round-trip', () => {
      const original = `sequenceDiagram
    autonumber
    Alice->>Bob: Hello
    Bob-->>Alice: Hi`;

      const parsed = parseSequence(original);
      expect(parsed.canvas.autonumber).toBe(true);

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.mermaid).toContain('autonumber');

      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.canvas.autonumber).toBe(true);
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

      const boxesBefore = parsed.canvas.boxes;
      expect(boxesBefore).toBeDefined();
      expect(boxesBefore?.length).toBe(1);

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.mermaid).toContain('box');
      expect(serialized.mermaid).toContain('Group1');

      const reparsed = parseSequence(serialized.mermaid);
      const boxesAfter = reparsed.canvas.boxes;
      expect(boxesAfter).toBeDefined();
      expect(boxesAfter?.length).toBe(1);
    });

    it('box :wrap: 应正确 round-trip（B4.1-G2 修复）', () => {
      const original = `sequenceDiagram
    box rgba(0,255,0,0.5) :wrap: Group1
    participant Alice
    participant Bob
    end
    Alice->>Bob: Hello`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);

      const boxesBefore = parsed.canvas.boxes;
      expect(boxesBefore?.[0]?.wrap).toBe(true);

      const serialized = serializeSequence(parsed.canvas);
      // 验证 :wrap: 标记被序列化输出
      expect(serialized.mermaid).toContain(':wrap:');

      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.success).toBe(true);
      expect(reparsed.canvas.boxes?.[0]?.wrap).toBe(true);
    });

    it('box 无 wrap 标记 round-trip 应保持 wrap=false', () => {
      const original = `sequenceDiagram
    box rgba(0,255,0,0.5) Group1
    participant Alice
    end
    Alice->>Bob: Hello`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);
      expect(parsed.canvas.boxes?.[0]?.wrap).toBe(false);

      const serialized = serializeSequence(parsed.canvas);
      // 验证 wrap=false 时不输出 :wrap: 标记
      expect(serialized.mermaid).not.toContain(':wrap:');

      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.canvas.boxes?.[0]?.wrap).toBe(false);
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
      expect(parsed.canvas.messages[0]?.messageType).toBe(expectedType);

      const serialized = serializeSequence(parsed.canvas);
      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.success).toBe(true);
      expect(reparsed.canvas.messages[0]?.messageType).toBe(expectedType);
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
        expect(parsed.canvas.messages[0]?.messageType).toBe(expectedType);

        // 2. 序列化：验证 v5 修复2（ARROW_SYNTAX 使用正向 `-->`）
        const serialized = serializeSequence(parsed.canvas);
        expect(serialized.errors).toHaveLength(0);

        // 3. 重新解析：验证 v5 修复2（序列化输出可被 jison 重新解析）
        const reparsed = parseSequence(serialized.mermaid);
        expect(reparsed.success).toBe(true);
        // 重解析后 messageType 应完整还原
        expect(reparsed.canvas.messages[0]?.messageType).toBe(expectedType);
      },
    );
  });

  // ============================================================
  // 显式声明跟踪 round-trip（Issue #1 修复验证）
  //
  // 双重验证点：
  //   1. 显式声明的判别信号：addActor 第 4 参数 type（= jison obj.draw）
  //      - 定义（'participant'/'actor'/...）→ 显式声明 → explicitlyDeclared: true
  //      - undefined → 消息派生 → explicitlyDeclared: false
  //
  //   2. 序列化输出控制：serializeParticipants 跳过 explicitlyDeclared === false 的节点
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

      // 验证派生 actor 的 explicitlyDeclared === false
      const aliceParticipant = parsed.canvas.participants.find((p) => p.id === 'Alice');
      const johnParticipant = parsed.canvas.participants.find((p) => p.id === 'John');
      expect(aliceParticipant?.explicitlyDeclared).toBe(false);
      expect(johnParticipant?.explicitlyDeclared).toBe(false);

      // 序列化输出不应包含 participant 声明
      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);
      expect(serialized.mermaid).not.toContain('participant Alice');
      expect(serialized.mermaid).not.toContain('participant John');
      expect(serialized.mermaid).not.toMatch(/^participant\s/m);
      expect(serialized.mermaid).not.toMatch(/^actor\s/m);

      // 重新解析后语义等价（participants/messages 数量一致）
      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.success).toBe(true);
      expect(reparsed.canvas.participants.length).toBe(parsed.canvas.participants.length);
      expect(reparsed.canvas.messages.length).toBe(parsed.canvas.messages.length);
    });

    it('显式 participant + 派生 actor：只输出显式声明的 participant', () => {
      // Alice 显式声明，John 从消息派生
      const original = `sequenceDiagram
    participant Alice
    Alice->>+John: Hello`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);

      // 验证显式声明跟踪
      const aliceParticipant = parsed.canvas.participants.find((p) => p.id === 'Alice');
      const johnParticipant = parsed.canvas.participants.find((p) => p.id === 'John');
      expect(aliceParticipant?.explicitlyDeclared).toBe(true);
      expect(johnParticipant?.explicitlyDeclared).toBe(false);

      // 序列化输出应含 `participant Alice` 但不含 `participant John`
      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);
      expect(serialized.mermaid).toContain('participant Alice');
      expect(serialized.mermaid).not.toContain('participant John');

      // 重新解析后语义等价
      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.success).toBe(true);
      expect(reparsed.canvas.participants.length).toBe(parsed.canvas.participants.length);
      expect(reparsed.canvas.messages.length).toBe(parsed.canvas.messages.length);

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

      const bossParticipant = parsed.canvas.participants.find((p) => p.id === 'Boss');
      const workerParticipant = parsed.canvas.participants.find((p) => p.id === 'Worker');
      expect(bossParticipant?.explicitlyDeclared).toBe(true);
      expect(workerParticipant?.explicitlyDeclared).toBe(false);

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

      const aliceParticipant = parsed.canvas.participants.find((p) => p.id === 'Alice');
      const bobParticipant = parsed.canvas.participants.find((p) => p.id === 'Bob');
      const carolParticipant = parsed.canvas.participants.find((p) => p.id === 'Carol');
      expect(aliceParticipant?.explicitlyDeclared).toBe(true);
      expect(bobParticipant?.explicitlyDeclared).toBe(true);
      expect(carolParticipant?.explicitlyDeclared).toBe(false);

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

      const aliceParticipant = parsed.canvas.participants.find((p) => p.id === 'Alice');
      // Alice 被显式声明 → explicitlyDeclared === true
      expect(aliceParticipant?.explicitlyDeclared).toBe(true);

      const bobParticipant = parsed.canvas.participants.find((p) => p.id === 'Bob');
      // Bob 始终派生 → false
      expect(bobParticipant?.explicitlyDeclared).toBe(false);

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);
      expect(serialized.mermaid).toContain('participant Alice');
      expect(serialized.mermaid).not.toContain('participant Bob');
    });
  });

  // ============================================================
  // B5.1 扩展：8 种参与者类型 round-trip（对齐 SequenceActorType）
  //
  // Mermaid 语法约束（对齐官方 sequenceDiagram.jison）:
  //   - 仅 participant/actor 是有效的声明关键字
  //   - boundary/collections/control/database/entity/queue 必须通过 YAML 元数据声明：
  //     `participant X@{type: 'boundary'}`
  // ============================================================
  describe('8 种参与者类型 round-trip', () => {
    it.each([
      ['participant', 'participant A'],
      ['actor', 'actor A'],
      ['boundary', "participant A@{type: 'boundary'}"],
      ['collections', "participant A@{type: 'collections'}"],
      ['control', "participant A@{type: 'control'}"],
      ['database', "participant A@{type: 'database'}"],
      ['entity', "participant A@{type: 'entity'}"],
      ['queue', "participant A@{type: 'queue'}"],
    ])('应 round-trip %s 类型参与者', (expectedType, syntax) => {
      const original = `sequenceDiagram
    ${syntax}
    A->>B: Hello`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);
      const aliceParticipant = parsed.canvas.participants.find((p) => p.id === 'A');
      expect(aliceParticipant?.actorType).toBe(expectedType);

      const serialized = serializeSequence(parsed.canvas);
      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.success).toBe(true);
      const reparsedA = reparsed.canvas.participants.find((p) => p.id === 'A');
      expect(reparsedA?.actorType).toBe(expectedType);
    });
  });

  // ============================================================
  // B5.1 扩展：create/destroy round-trip（B4.1 create/destroy prefix 输出）
  // ============================================================
  describe('create/destroy round-trip', () => {
    it('应 round-trip create participant（B4.1 prefix 输出）', () => {
      const original = `sequenceDiagram
    Alice->>Bob: Hello
    create participant Carol
    Bob->>Carol: Hi`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);
      const carolMsg = parsed.canvas.messages.find((m) => m.to === 'Carol');
      expect(carolMsg?.create).toBe(true);

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);
      // B4.1: create 作为消息前置独立语句输出
      expect(serialized.mermaid).toContain('create participant Carol');

      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.success).toBe(true);
      const reparsedCarolMsg = reparsed.canvas.messages.find((m) => m.to === 'Carol');
      expect(reparsedCarolMsg?.create).toBe(true);
    });

    it('应 round-trip destroy（B4.1 prefix 输出）', () => {
      const original = `sequenceDiagram
    Alice->>Bob: Hello
    destroy Bob
    Alice->>Bob: Bye`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);
      // destroy 后 Bob 仍可被消息引用，但 destroy 标记应保留
      const destroyedMsg = parsed.canvas.messages.find(
        (m) => m.from === 'Alice' && m.to === 'Bob' && m.label === 'Bye',
      );
      expect(destroyedMsg?.destroy).toBe(true);

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);
      expect(serialized.mermaid).toContain('destroy Bob');

      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.success).toBe(true);
      const reparsedDestroyedMsg = reparsed.canvas.messages.find(
        (m) => m.from === 'Alice' && m.to === 'Bob' && m.label === 'Bye',
      );
      expect(reparsedDestroyedMsg?.destroy).toBe(true);
    });

    it('应 round-trip create actor（非 participant 关键字）', () => {
      const original = `sequenceDiagram
    Alice->>Bob: Hello
    create actor Carol
    Bob->>Carol: Hi`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);
      const carolMsg = parsed.canvas.messages.find((m) => m.to === 'Carol');
      expect(carolMsg?.create).toBe(true);

      const carolParticipant = parsed.canvas.participants.find((p) => p.id === 'Carol');
      expect(carolParticipant?.actorType).toBe('actor');

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);
      expect(serialized.mermaid).toContain('create actor Carol');

      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.success).toBe(true);
      const reparsedCarol = reparsed.canvas.participants.find((p) => p.id === 'Carol');
      expect(reparsedCarol?.actorType).toBe('actor');
    });
  });

  // ============================================================
  // B5.1 扩展：accTitle / accDescription round-trip
  // ============================================================
  describe('accTitle / accDescription round-trip', () => {
    it('应 round-trip accTitle', () => {
      const original = `sequenceDiagram
    accTitle: My Sequence Title
    Alice->>Bob: Hello`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);
      expect(parsed.canvas.accTitle).toBe('My Sequence Title');

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);
      expect(serialized.mermaid).toContain('accTitle: My Sequence Title');

      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.canvas.accTitle).toBe('My Sequence Title');
    });

    it('应 round-trip accDescr', () => {
      const original = `sequenceDiagram
    accDescr: A sequence diagram description
    Alice->>Bob: Hello`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);
      expect(parsed.canvas.accDescription).toBe('A sequence diagram description');

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);
      expect(serialized.mermaid).toContain('accDescr: A sequence diagram description');

      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.canvas.accDescription).toBe('A sequence diagram description');
    });

    it('应 round-trip accTitle + accDescr 同时存在', () => {
      const original = `sequenceDiagram
    accTitle: Combined Title
    accDescr: Combined Description
    Alice->>Bob: Hello`;

      const parsed = parseSequence(original);
      expect(parsed.canvas.accTitle).toBe('Combined Title');
      expect(parsed.canvas.accDescription).toBe('Combined Description');

      const serialized = serializeSequence(parsed.canvas);
      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.canvas.accTitle).toBe('Combined Title');
      expect(reparsed.canvas.accDescription).toBe('Combined Description');
    });
  });

  // ============================================================
  // B5.1 扩展：yaml metadata round-trip（links/properties）
  //
  // Mermaid 语法约束（对齐官方 sequenceDiagram.jison）:
  //   - jison CONFIG 规则 `[^\}]+` 不支持嵌套 {}，metadata 内不能有内层 }
  //   - links/properties 也可通过独立语句设置（links X: {...} / properties X: {...}）
  //   - 多行 yaml 需要 , 分隔符（YAML flow mapping 语法）
  // ============================================================
  describe('yaml metadata round-trip', () => {
    it('应 round-trip participant links（独立语句）', () => {
      const original = `sequenceDiagram
    participant A
    links A: {"Example": "https://example.com"}
    A->>B: Hello`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);
      const aliceParticipant = parsed.canvas.participants.find((p) => p.id === 'A');
      expect(aliceParticipant?.links).toBeDefined();

      const serialized = serializeSequence(parsed.canvas);
      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.success).toBe(true);
      const reparsedA = reparsed.canvas.participants.find((p) => p.id === 'A');
      expect(reparsedA?.links).toBeDefined();
    });

    it('应 round-trip participant properties（独立语句）', () => {
      const original = `sequenceDiagram
    participant A
    properties A: {"age": 30}
    A->>B: Hello`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);
      const aliceParticipant = parsed.canvas.participants.find((p) => p.id === 'A');
      expect(aliceParticipant?.properties).toBeDefined();

      const serialized = serializeSequence(parsed.canvas);
      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.success).toBe(true);
      const reparsedA = reparsed.canvas.participants.find((p) => p.id === 'A');
      expect(reparsedA?.properties).toBeDefined();
    });

    it('应 round-trip participant type + alias（单行 yaml）', () => {
      const original = `sequenceDiagram
    participant A@{type: 'queue', alias: 'My Queue'}
    A->>B: Hello`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);
      const aliceParticipant = parsed.canvas.participants.find((p) => p.id === 'A');
      expect(aliceParticipant?.actorType).toBe('queue');

      const serialized = serializeSequence(parsed.canvas);
      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.success).toBe(true);
      const reparsedA = reparsed.canvas.participants.find((p) => p.id === 'A');
      expect(reparsedA?.actorType).toBe('queue');
    });
  });

  // ============================================================
  // B5.1 扩展：Note over 多参与者 round-trip
  // ============================================================
  describe('Note over 多参与者 round-trip', () => {
    it('应 round-trip Note over A,B 多参与者', () => {
      const original = `sequenceDiagram
    Alice->>Bob: Hello
    Bob->>Carol: Hi
    Note over Alice,Carol: Span all`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);
      const note = parsed.canvas.notes[0];
      expect(note).toBeDefined();
      expect(note?.participantIds).toEqual(['Alice', 'Carol']);
      expect(note?.position).toBe('over');

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);
      // 多参与者用逗号连接
      expect(serialized.mermaid).toContain('Note over Alice,Carol: Span all');

      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.success).toBe(true);
      const reparsedNote = reparsed.canvas.notes[0];
      expect(reparsedNote?.participantIds).toEqual(['Alice', 'Carol']);
      expect(reparsedNote?.position).toBe('over');
    });

    it('应 round-trip Note right of 单参与者', () => {
      const original = `sequenceDiagram
    Alice->>Bob: Hello
    Note right of Bob: Bob note`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);
      const note = parsed.canvas.notes[0];
      expect(note?.position).toBe('right');
      expect(note?.participantIds).toEqual(['Bob']);

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.mermaid).toContain('Note right of Bob: Bob note');

      const reparsed = parseSequence(serialized.mermaid);
      const reparsedNote = reparsed.canvas.notes[0];
      expect(reparsedNote?.position).toBe('right');
      expect(reparsedNote?.participantIds).toEqual(['Bob']);
    });
  });

  // ============================================================
  // B5.1 扩展：Block 全类型 round-trip（8 种）
  // ============================================================
  describe('Block 全类型 round-trip', () => {
    it.each([
      ['opt', 'opt', 'Optional'],
      ['loop', 'loop', '3 times'],
      ['par', 'par', 'Parallel'],
      ['critical', 'critical', 'Critical section'],
      ['break', 'break', 'Break case'],
    ])('应 round-trip %s 块（无中间分支）', (expectedType, keyword, label) => {
      const original = `sequenceDiagram
    Alice->>Bob: Hello
    ${keyword} ${label}
      Bob->>Alice: Hi
    end`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);
      expect(parsed.canvas.blocks.some((b) => b.type === expectedType)).toBe(true);

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);
      expect(serialized.mermaid).toContain(`${keyword} ${label}`);

      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.success).toBe(true);
      expect(reparsed.canvas.blocks.some((b) => b.type === expectedType)).toBe(true);
    });

    it('应 round-trip par_over 块（par-over 类型）', () => {
      const original = `sequenceDiagram
    Alice->>Bob: Hello
    par_over over something
      Bob->>Alice: Hi
    end`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);
      expect(parsed.canvas.blocks.some((b) => b.type === 'par-over')).toBe(true);

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);
      expect(serialized.mermaid).toContain('par_over over something');

      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.canvas.blocks.some((b) => b.type === 'par-over')).toBe(true);
    });

    it('应 round-trip rect 块带颜色（color 字段独立）', () => {
      const original = `sequenceDiagram
    Alice->>Bob: Hello
    rect rgb(255,0,0)
      Bob->>Alice: Hi
    end`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);
      const rectBlock = parsed.canvas.blocks.find((b) => b.type === 'rect');
      expect(rectBlock).toBeDefined();
      expect(rectBlock?.color).toBe('rgb(255,0,0)');

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);
      expect(serialized.mermaid).toContain('rect rgb(255,0,0)');

      const reparsed = parseSequence(serialized.mermaid);
      const reparsedRect = reparsed.canvas.blocks.find((b) => b.type === 'rect');
      expect(reparsedRect?.color).toBe('rgb(255,0,0)');
    });

    it('应 round-trip alt 块带 else 中间分支', () => {
      const original = `sequenceDiagram
    Alice->>Bob: Hello
    alt Yes
      Bob->>Alice: Hi
    else No
      Bob--xAlice: Bye
    end`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);
      const altBlock = parsed.canvas.blocks.find((b) => b.type === 'alt');
      expect(altBlock).toBeDefined();
      expect(altBlock?.midBranches.length).toBeGreaterThan(0);
      expect(altBlock?.midBranches.some((b) => b.type === 'else')).toBe(true);

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);
      expect(serialized.mermaid).toContain('alt Yes');
      expect(serialized.mermaid).toContain('else No');

      const reparsed = parseSequence(serialized.mermaid);
      const reparsedAlt = reparsed.canvas.blocks.find((b) => b.type === 'alt');
      expect(reparsedAlt?.midBranches.some((b) => b.type === 'else')).toBe(true);
    });

    it('应 round-trip par 块带 and 中间分支', () => {
      const original = `sequenceDiagram
    Alice->>Bob: Hello
    par Branch 1
      Bob->>Alice: Hi
    and Branch 2
      Alice->>Bob: Hey
    end`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);
      const parBlock = parsed.canvas.blocks.find((b) => b.type === 'par');
      expect(parBlock?.midBranches.some((b) => b.type === 'and')).toBe(true);

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.mermaid).toContain('par Branch 1');
      expect(serialized.mermaid).toContain('and Branch 2');

      const reparsed = parseSequence(serialized.mermaid);
      const reparsedPar = reparsed.canvas.blocks.find((b) => b.type === 'par');
      expect(reparsedPar?.midBranches.some((b) => b.type === 'and')).toBe(true);
    });

    it('应 round-trip critical 块带 option 中间分支', () => {
      const original = `sequenceDiagram
    Alice->>Bob: Hello
    critical Critical section
      Bob->>Alice: Hi
    option Recovery
      Alice->>Bob: Recover
    end`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);
      const criticalBlock = parsed.canvas.blocks.find((b) => b.type === 'critical');
      expect(criticalBlock?.midBranches.some((b) => b.type === 'option')).toBe(true);

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.mermaid).toContain('critical Critical section');
      expect(serialized.mermaid).toContain('option Recovery');

      const reparsed = parseSequence(serialized.mermaid);
      const reparsedCritical = reparsed.canvas.blocks.find((b) => b.type === 'critical');
      expect(reparsedCritical?.midBranches.some((b) => b.type === 'option')).toBe(true);
    });

    it('应 round-trip 嵌套块（alt 内嵌 loop）', () => {
      const original = `sequenceDiagram
    Alice->>Bob: Hello
    alt Yes
      loop 3 times
        Bob->>Alice: Hi
      end
    end`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);
      // 嵌套块：alt + loop
      expect(parsed.canvas.blocks.some((b) => b.type === 'alt')).toBe(true);
      expect(parsed.canvas.blocks.some((b) => b.type === 'loop')).toBe(true);

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);
      expect(serialized.mermaid).toContain('alt Yes');
      expect(serialized.mermaid).toContain('loop 3 times');
      expect(serialized.mermaid).toContain('end');

      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.canvas.blocks.some((b) => b.type === 'alt')).toBe(true);
      expect(reparsed.canvas.blocks.some((b) => b.type === 'loop')).toBe(true);
    });
  });

  // ============================================================
  // B5.1 扩展：Box 多场景 round-trip
  // ============================================================
  describe('Box 多场景 round-trip', () => {
    it('应 round-trip 多 Box 同时存在', () => {
      const original = `sequenceDiagram
    box rgba(255,0,0,0.2) Group1
    participant Alice
    participant Bob
    end
    box rgba(0,0,255,0.2) Group2
    participant Carol
    end
    Alice->>Bob: Hello
    Bob->>Carol: Hi`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);
      expect(parsed.canvas.boxes).toHaveLength(2);

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);
      expect(serialized.mermaid).toContain('box rgba(255,0,0,0.2) Group1');
      expect(serialized.mermaid).toContain('box rgba(0,0,255,0.2) Group2');

      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.canvas.boxes).toHaveLength(2);
      // 验证 actorKeys 单一数据源
      const group1 = reparsed.canvas.boxes.find((b) => b.name === 'Group1');
      expect(group1?.actorKeys).toEqual(expect.arrayContaining(['Alice', 'Bob']));
      const group2 = reparsed.canvas.boxes.find((b) => b.name === 'Group2');
      expect(group2?.actorKeys).toEqual(['Carol']);
    });

    it('应 round-trip Box 颜色为 rgba 格式', () => {
      const original = `sequenceDiagram
    box rgba(0,255,0,0.5) Green Group
    participant Alice
    end
    Alice->>Bob: Hello`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);
      expect(parsed.canvas.boxes[0]?.color).toBe('rgba(0,255,0,0.5)');

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.mermaid).toContain('box rgba(0,255,0,0.5)');

      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.canvas.boxes[0]?.color).toBe('rgba(0,255,0,0.5)');
    });
  });

  // ============================================================
  // B5.1 扩展：双向箭头 + 异步箭头 round-trip（覆盖剩余 21 种箭头类型）
  // ============================================================
  describe('双向箭头 + 异步箭头 round-trip', () => {
    it.each([
      ['bidirectional-solid', 'A<<->>B: msg'],
      ['bidirectional-dotted', 'A<<-->>B: msg'],
    ])('应 round-trip %s 双向箭头', (expectedType, syntax) => {
      const original = `sequenceDiagram
    ${syntax}`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);
      expect(parsed.canvas.messages[0]?.messageType).toBe(expectedType);

      const serialized = serializeSequence(parsed.canvas);
      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.success).toBe(true);
      expect(reparsed.canvas.messages[0]?.messageType).toBe(expectedType);
    });

    it.each([
      ['solid-top', 'A-|\\B: msg'],
      ['solid-bottom', 'A-|/B: msg'],
      ['stick-top', 'A-\\\\B: msg'],
      ['stick-bottom', 'A-//B: msg'],
      ['solid-top-dotted', 'A--|\\B: msg'],
      ['solid-bottom-dotted', 'A--|/B: msg'],
      ['stick-top-dotted', 'A--\\\\B: msg'],
      ['stick-bottom-dotted', 'A--//B: msg'],
    ])('应 round-trip %s 异步箭头', (expectedType, syntax) => {
      const original = `sequenceDiagram
    ${syntax}`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);
      expect(parsed.canvas.messages[0]?.messageType).toBe(expectedType);

      const serialized = serializeSequence(parsed.canvas);
      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.success).toBe(true);
      expect(reparsed.canvas.messages[0]?.messageType).toBe(expectedType);
    });

    it.each([
      ['solid-arrow-top-reverse', 'A/|-B: msg'],
      ['solid-arrow-bottom-reverse', 'A\\|-B: msg'],
      ['stick-arrow-top-reverse', 'A//-B: msg'],
      ['stick-arrow-bottom-reverse', 'A\\\\-B: msg'],
      ['solid-arrow-top-reverse-dotted', 'A/|--B: msg'],
      ['solid-arrow-bottom-reverse-dotted', 'A\\|--B: msg'],
      ['stick-arrow-top-reverse-dotted', 'A//--B: msg'],
      ['stick-arrow-bottom-reverse-dotted', 'A\\\\--B: msg'],
    ])('应 round-trip %s 反向异步箭头', (expectedType, syntax) => {
      const original = `sequenceDiagram
    ${syntax}`;

      const parsed = parseSequence(original);
      expect(parsed.success).toBe(true);
      expect(parsed.canvas.messages[0]?.messageType).toBe(expectedType);

      const serialized = serializeSequence(parsed.canvas);
      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.success).toBe(true);
      expect(reparsed.canvas.messages[0]?.messageType).toBe(expectedType);
    });
  });
});
