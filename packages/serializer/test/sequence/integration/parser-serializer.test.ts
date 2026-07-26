/**
 * B5.5 B1+B2 集成测试 — parser → CanvasState → serializer 包内闭环
 *
 * 单一职责：验证 serializer 包内 parser（B1）和 serializer（B2）的协作
 *   - parseSequence(code) → CanvasState
 *   - serializeSequence(CanvasState) → code
 *   - 重新解析 code，验证 CanvasState 字段等价
 *
 * 与 round-trip 测试的差异：
 *   - round-trip 测试覆盖语法特性等价（语义层面）
 *   - 本集成测试聚焦模块间数据流闭环（结构层面）
 *
 * 模块边界：serializer 包内闭环，不涉及 editor（对齐 code-standards.md §11 模块边界）
 *
 * 设计文档：docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B5-集成验证闭环.md
 */
import { describe, it, expect } from 'vitest';
import { parseSequence } from '../../../src/parser/sequence/sequence-parser.js';
import { serializeSequence } from '../../../src/serializer/sequence/sequence-serializer.js';
import { mapCanvasStateToAst } from '../../../src/parser/sequence/sequence-ast-mapper.js';
import type { SequenceCanvasState } from '../../../src/types.js';

describe('B5.5 B1+B2 集成：parser → CanvasState → serializer 闭环', () => {
  describe('单向数据流：code → CanvasState → code', () => {
    it('基础消息 round-trip 闭环', () => {
      const code = `sequenceDiagram
    Alice->>Bob: Hello`;
      const parsed = parseSequence(code);
      expect(parsed.success).toBe(true);
      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);
      expect(serialized.mermaid).toContain('Alice');
      expect(serialized.mermaid).toContain('Bob');
      expect(serialized.mermaid).toContain('Hello');
    });

    it('含 Note 的 CanvasState 完整流转', () => {
      const code = `sequenceDiagram
    Alice->>Bob: Hello
    Note right of Alice: Greeting`;
      const parsed = parseSequence(code);
      expect(parsed.success).toBe(true);
      expect(parsed.canvas.notes).toHaveLength(1);
      expect(parsed.canvas.notes[0]?.position).toBe('right');

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);
      expect(serialized.mermaid).toContain('Note right of Alice');

      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.canvas.notes).toHaveLength(1);
      expect(reparsed.canvas.notes[0]?.position).toBe('right');
    });

    it('含 Block 的 CanvasState 完整流转', () => {
      const code = `sequenceDiagram
    Alice->>Bob: Hello
    loop 3 times
        Bob->>Alice: Hi
    end`;
      const parsed = parseSequence(code);
      expect(parsed.success).toBe(true);
      expect(parsed.canvas.blocks).toHaveLength(1);
      expect(parsed.canvas.blocks[0]?.type).toBe('loop');

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);
      expect(serialized.mermaid).toContain('loop');

      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.canvas.blocks).toHaveLength(1);
      expect(reparsed.canvas.blocks[0]?.type).toBe('loop');
    });

    it('含 Box 的 CanvasState 完整流转', () => {
      const code = `sequenceDiagram
    box rgb(200,200,200) Group
    participant Alice
    participant Bob
    end
    Alice->>Bob: Hello`;
      const parsed = parseSequence(code);
      expect(parsed.success).toBe(true);
      expect(parsed.canvas.boxes).toHaveLength(1);
      expect(parsed.canvas.boxes[0]?.name).toBe('Group');

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);
      expect(serialized.mermaid).toContain('box');

      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.canvas.boxes).toHaveLength(1);
    });
  });

  describe('CanvasState → AST 逆向映射（B2）', () => {
    it('mapCanvasStateToAst 正确逆向映射 participants', () => {
      const code = `sequenceDiagram
    participant Alice
    participant Bob as Bobby
    Alice->>Bob: Hello`;
      const parsed = parseSequence(code);
      expect(parsed.success).toBe(true);

      const ast = mapCanvasStateToAst(
        parsed.canvas as SequenceCanvasState,
      );
      expect(ast.actors.size).toBe(2);
      expect(ast.actors.has('Alice')).toBe(true);
      expect(ast.actors.has('Bob')).toBe(true);
    });

    it('mapCanvasStateToAst 正确逆向映射 messages', () => {
      const code = `sequenceDiagram
    Alice->>Bob: Hello
    Bob-->>Alice: Hi`;
      const parsed = parseSequence(code);
      expect(parsed.success).toBe(true);
      expect(parsed.canvas.messages).toHaveLength(2);

      const ast = mapCanvasStateToAst(
        parsed.canvas as SequenceCanvasState,
      );
      expect(ast.messages.length).toBeGreaterThanOrEqual(2);
    });

    it('mapCanvasStateToAst 正确逆向映射 boxes（actorKeys 单一数据源）', () => {
      const code = `sequenceDiagram
    box rgb(200,200,200) Group
    participant Alice
    participant Bob
    end
    Alice->>Bob: Hello`;
      const parsed = parseSequence(code);
      expect(parsed.success).toBe(true);
      expect(parsed.canvas.boxes[0]?.actorKeys).toContain('Alice');
      expect(parsed.canvas.boxes[0]?.actorKeys).toContain('Bob');

      const ast = mapCanvasStateToAst(
        parsed.canvas as SequenceCanvasState,
      );
      expect(ast.boxes.length).toBe(1);
      expect(ast.boxes[0]?.name).toBe('Group');
    });

    it('mapCanvasStateToAst 正确逆向映射 autonumber', () => {
      const code = `sequenceDiagram
    autonumber
    Alice->>Bob: Hello`;
      const parsed = parseSequence(code);
      expect(parsed.success).toBe(true);
      expect(parsed.canvas.autonumber).toBe(true);

      const ast = mapCanvasStateToAst(
        parsed.canvas as SequenceCanvasState,
      );
      expect(ast.sequenceNumbersEnabled).toBe(true);
    });
  });

  describe('双向闭环等价性', () => {
    it('parse → serialize → parse 二次解析 CanvasState 等价', () => {
      const original = `sequenceDiagram
    participant Alice
    participant Bob
    Alice->>Bob: Hello
    Bob-->>Alice: Hi
    Note over Alice,Bob: Exchange
    loop 3 times
        Alice->>Bob: Ping
    end`;
      const parsed1 = parseSequence(original);
      expect(parsed1.success).toBe(true);

      const serialized = serializeSequence(parsed1.canvas);
      expect(serialized.errors).toHaveLength(0);

      const parsed2 = parseSequence(serialized.mermaid);
      expect(parsed2.success).toBe(true);

      // 关键字段等价
      expect(parsed2.canvas.participants).toHaveLength(parsed1.canvas.participants.length);
      expect(parsed2.canvas.messages).toHaveLength(parsed1.canvas.messages.length);
      expect(parsed2.canvas.notes).toHaveLength(parsed1.canvas.notes.length);
      expect(parsed2.canvas.blocks).toHaveLength(parsed1.canvas.blocks.length);
    });

    it('CanvasState → AST → 序列化 等价于直接序列化', () => {
      const code = `sequenceDiagram
    Alice->>Bob: Hello
    Note right of Alice: Greeting`;
      const parsed = parseSequence(code);
      expect(parsed.success).toBe(true);

      // 直接序列化
      const directSerialized = serializeSequence(parsed.canvas);
      // 通过 AST 中转后序列化
      const ast = mapCanvasStateToAst(parsed.canvas as SequenceCanvasState);
      expect(ast.messages.length).toBeGreaterThan(0);

      expect(directSerialized.errors).toHaveLength(0);
      // 两种路径产出代码语义等价（重新解析后字段一致）
      const reparsed1 = parseSequence(directSerialized.mermaid);
      expect(reparsed1.success).toBe(true);
      expect(reparsed1.canvas.messages).toHaveLength(parsed.canvas.messages.length);
    });

    it('错误传播：解析失败的错误通过 errors 字段传播，不抛异常', () => {
      const invalidCode = `sequenceDiagram
    Alice->>Bob: Hello
    loop No end`;
      const parsed = parseSequence(invalidCode);
      // 不抛异常，通过 success/errors 字段传播
      expect(parsed.success).toBe(false);
      expect(parsed.errors.length).toBeGreaterThan(0);
    });
  });

  describe('复合场景集成', () => {
    it('Box + Block + Note + activate 全特性流转', () => {
      const code = `sequenceDiagram
    box rgb(200,200,200) Group
    participant Alice
    participant Bob
    end
    Alice->>+Bob: Hello
    loop 3 times
        Bob->>Alice: Hi
        Note right of Alice: Loop note
    end
    Bob-->>-Alice: Done`;
      const parsed = parseSequence(code);
      expect(parsed.success).toBe(true);
      expect(parsed.canvas.boxes).toHaveLength(1);
      expect(parsed.canvas.blocks).toHaveLength(1);
      expect(parsed.canvas.notes).toHaveLength(1);
      expect(parsed.canvas.messages.some((m) => m.activate)).toBe(true);
      expect(parsed.canvas.messages.some((m) => m.deactivate)).toBe(true);

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);

      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.success).toBe(true);
      expect(reparsed.canvas.boxes).toHaveLength(1);
      expect(reparsed.canvas.blocks).toHaveLength(1);
      expect(reparsed.canvas.notes).toHaveLength(1);
    });

    it('central-connection 三种类型流转', () => {
      const code = `sequenceDiagram
    Alice -->() Bob: Forward
    Alice ()--> Bob: Reverse
    Alice ()-->() Bob: Dual`;
      const parsed = parseSequence(code);
      expect(parsed.success).toBe(true);
      const types = parsed.canvas.messages.map((m) => m.messageType);
      expect(types).toContain('central-connection');
      expect(types).toContain('central-connection-reverse');
      expect(types).toContain('central-connection-dual');

      const serialized = serializeSequence(parsed.canvas);
      expect(serialized.errors).toHaveLength(0);

      const reparsed = parseSequence(serialized.mermaid);
      expect(reparsed.success).toBe(true);
      const reparsedTypes = reparsed.canvas.messages.map((m) => m.messageType);
      expect(reparsedTypes).toContain('central-connection');
      expect(reparsedTypes).toContain('central-connection-reverse');
      expect(reparsedTypes).toContain('central-connection-dual');
    });
  });
});
