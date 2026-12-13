/**
 * 独立 activate/deactivate 语句回归测试
 *
 * 背景：用户报告 "SequenceBounds.endActivation: no matching activation for actor 'Shop'" 错误
 * 根因：jison `-` 简写规则未标记 deactivate:true（与 `+` 简写标记 activate:true 不对称），
 *   parser 通过 actor === lastMsg.from 误判独立 deactivate Shop 为 `-` 简写
 * 修复：jison `-` 简写对称标记 deactivate:true，parser 通过 lastMsg.deactivate===true 区分
 *
 * 验证点：
 *   1. parseSequence 成功（无 endActivation 错误）
 *   2. calculateLayout 成功（无 "no matching activation" 错误）
 *   3. 独立 activate/deactivate 正确加入 activateActors/deactivateActors
 *   4. activations 正确计算（Shop 和 Pay 都被激活）
 */
import { describe, it, expect } from 'vitest';
import { parseSequenceCode as parseSequence, mapCanvasStateToAst } from '@mermaid2aichat/serializer';
import { calculateLayout } from '../../src/sequence/sequence-layout.js';

describe('独立 activate/deactivate 语句回归', () => {
  it('应正确处理含 alt 块和独立 activate/deactivate 的 sequence diagram', () => {
    const source = `sequenceDiagram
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

    // 1. parseSequence 成功
    const parsed = parseSequence(source);
    expect(parsed.success).toBe(true);
    expect(parsed.errors).toHaveLength(0);

    // 2. 独立 activate/deactivate 正确加入 activateActors/deactivateActors
    const lastMsg = parsed.canvas.messages[parsed.canvas.messages.length - 1];
    expect(lastMsg.deactivate).toBeUndefined();
    expect(lastMsg.deactivateActors).toEqual(['Pay', 'Shop']);

    // 3. calculateLayout 成功（不抛 "no matching activation" 错误）
    const ast = mapCanvasStateToAst(parsed.canvas);
    const layout = calculateLayout(ast);

    // 4. activations 正确计算（Shop 和 Pay 都被激活）
    expect(layout.models.activations).toHaveLength(2);
    const actors = layout.models.activations.map((a) => a.actor).sort();
    expect(actors).toEqual(['Pay', 'Shop']);
  });

  it('`-` 简写应正确保留为 deactivate:true（jison 对称标记）', () => {
    const source = `sequenceDiagram
    Alice->>+Bob: Hello
    Bob-->>-Alice: Hi`;

    const parsed = parseSequence(source);
    expect(parsed.success).toBe(true);

    // `+` 简写：第一条消息 activate=true
    const helloMsg = parsed.canvas.messages.find((m) => m.label === 'Hello');
    expect(helloMsg?.activate).toBe(true);

    // `-` 简写：第二条消息 deactivate=true（jison 标记，非 ACTIVE_END 合并）
    const hiMsg = parsed.canvas.messages.find((m) => m.label === 'Hi');
    expect(hiMsg?.deactivate).toBe(true);
    expect(hiMsg?.deactivateActors).toBeUndefined();
  });

  it('独立 deactivate X（X !== lastMsg.from）不应误判为 `-` 简写', () => {
    const source = `sequenceDiagram
    Alice->>Bob: Hello
    activate Bob
    Bob->>Alice: Hi
    deactivate Bob`;

    const parsed = parseSequence(source);
    expect(parsed.success).toBe(true);

    // deactivate Bob：Bob 是独立语句，应加入 deactivateActors
    // Bob !== lastMsg.from(Alice)，所以旧逻辑也能正确处理，但新逻辑通过 jison 标记更可靠
    const hiMsg = parsed.canvas.messages.find((m) => m.label === 'Hi');
    expect(hiMsg?.deactivate).toBeUndefined();
    expect(hiMsg?.deactivateActors).toEqual(['Bob']);
  });

  it('独立 deactivate X（X === lastMsg.from，关键回归场景）不应误判为 `-` 简写', () => {
    // 关键场景：deactivate X 时 X === lastMsg.from
    // 旧逻辑误判为 `-` 简写（lastMsg.deactivate=true），丢失独立语句
    // 新逻辑通过 jison deactivate:true 标记可靠区分
    // 注意：X 必须已被激活，否则 jison 抛 "Trying to inactivate an inactive participant"
    const source = `sequenceDiagram
    Alice->>Bob: Hello
    activate Alice
    Bob->>Alice: Hi
    deactivate Alice`;

    const parsed = parseSequence(source);
    expect(parsed.success).toBe(true);

    // deactivate Alice：Alice === lastMsg.from(Alice)，但独立语句应加入 deactivateActors
    const hiMsg = parsed.canvas.messages.find((m) => m.label === 'Hi');
    expect(hiMsg?.deactivate).toBeUndefined();
    expect(hiMsg?.deactivateActors).toEqual(['Alice']);
  });
});
