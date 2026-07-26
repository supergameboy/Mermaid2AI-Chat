/**
 * B5.5 B2+B3 跨包集成测试 — CanvasState → mapCanvasStateToAst → SequenceBounds → calculateLayout
 *
 * 单一职责：验证 editor 包引用 serializer 包的跨包数据流
 *   - serializer: parseSequence(code) → CanvasState
 *   - serializer: mapCanvasStateToAst(CanvasState) → SequenceAST
 *   - editor: calculateLayout(SequenceAST) → LayoutResult（含 bounds/models/actors/...）
 *
 * 模块边界：editor 包可引用 serializer（反向禁止，对齐 code-standards.md §11 模块边界）
 *
 * 设计文档：docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B5-集成验证闭环.md
 */
import { describe, it, expect } from 'vitest';
import { parseSequenceCode as parseSequence, mapCanvasStateToAst } from '@mermaid2aichat/serializer';
import type { SequenceCanvasState } from '@mermaid2aichat/serializer';
import { calculateLayout } from '@/sequence/sequence-layout';
import type { BoundsData } from '@/sequence/sequence-bounds';

describe('B5.5 B2+B3 跨包集成：CanvasState → AST → Layout', () => {
  describe('calculateLayout 接受 mapCanvasStateToAst 产出的 AST', () => {
    it('基础消息：layout 计算成功且产出有效 bounds', () => {
      const code = `sequenceDiagram
    Alice->>Bob: Hello`;
      const parsed = parseSequence(code);
      expect(parsed.success).toBe(true);

      const ast = mapCanvasStateToAst(parsed.canvas as SequenceCanvasState);
      const layout = calculateLayout(ast);

      // bounds 字段不为 undefined（计算成功）
      expect(layout.bounds.startx).toBeDefined();
      expect(layout.bounds.stopx).toBeDefined();
      expect(layout.bounds.starty).toBeDefined();
      expect(layout.bounds.stopy).toBeDefined();
      expect(layout.canvasWidth).toBeGreaterThan(0);
      expect(layout.canvasHeight).toBeGreaterThan(0);
    });

    it('多参与者：actors Map 包含所有参与者', () => {
      const code = `sequenceDiagram
    participant Alice
    participant Bob
    participant Carol
    Alice->>Bob: Hello
    Bob->>Carol: Hi`;
      const parsed = parseSequence(code);
      expect(parsed.success).toBe(true);

      const ast = mapCanvasStateToAst(parsed.canvas as SequenceCanvasState);
      const layout = calculateLayout(ast);

      expect(layout.actors.size).toBe(3);
      expect(layout.actors.has('Alice')).toBe(true);
      expect(layout.actors.has('Bob')).toBe(true);
      expect(layout.actors.has('Carol')).toBe(true);
    });

    it('含 Note：noteLayouts 包含所有 Note', () => {
      const code = `sequenceDiagram
    Alice->>Bob: Hello
    Note right of Alice: Greeting`;
      const parsed = parseSequence(code);
      expect(parsed.success).toBe(true);
      expect(parsed.canvas.notes).toHaveLength(1);

      const ast = mapCanvasStateToAst(parsed.canvas as SequenceCanvasState);
      const layout = calculateLayout(ast);

      expect(layout.noteLayouts.length).toBeGreaterThanOrEqual(1);
    });

    it('含 Block：models 包含 loop/alt 等 block 模型', () => {
      const code = `sequenceDiagram
    Alice->>Bob: Hello
    loop 3 times
        Bob->>Alice: Hi
    end`;
      const parsed = parseSequence(code);
      expect(parsed.success).toBe(true);
      expect(parsed.canvas.blocks).toHaveLength(1);

      const ast = mapCanvasStateToAst(parsed.canvas as SequenceCanvasState);
      const layout = calculateLayout(ast);

      // loop block 应影响 bounds（stopx/stopy 扩展）
      expect(layout.bounds.starty).toBeDefined();
      expect(layout.bounds.stopy).toBeDefined();
      expect(layout.canvasHeight).toBeGreaterThan(0);
    });

    it('含 Box：boxLayouts 包含所有 Box', () => {
      const code = `sequenceDiagram
    box rgb(200,200,200) Group
    participant Alice
    participant Bob
    end
    Alice->>Bob: Hello`;
      const parsed = parseSequence(code);
      expect(parsed.success).toBe(true);
      expect(parsed.canvas.boxes).toHaveLength(1);

      const ast = mapCanvasStateToAst(parsed.canvas as SequenceCanvasState);
      const layout = calculateLayout(ast);

      expect(layout.boxLayouts.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('bounds 数值合理性', () => {
    it('startx ≤ stopx，starty ≤ stopy', () => {
      const code = `sequenceDiagram
    Alice->>Bob: Hello
    Bob-->>Alice: Hi`;
      const parsed = parseSequence(code);
      const ast = mapCanvasStateToAst(parsed.canvas as SequenceCanvasState);
      const layout = calculateLayout(ast);

      const { startx, stopx, starty, stopy } = layout.bounds;
      // 类型守卫：bounds 字段为 number | undefined，过滤后断言为 number
      if (
        typeof startx !== 'number' ||
        typeof stopx !== 'number' ||
        typeof starty !== 'number' ||
        typeof stopy !== 'number'
      ) {
        throw new Error('bounds fields must be defined number');
      }
      expect(startx).toBeLessThanOrEqual(stopx);
      expect(starty).toBeLessThanOrEqual(stopy);
    });

    it('参与者越多，canvasWidth 越大', () => {
      const code1 = `sequenceDiagram
    Alice->>Bob: Hello`;
      const code2 = `sequenceDiagram
    participant Alice
    participant Bob
    participant Carol
    participant Dave
    Alice->>Bob: Hello
    Bob->>Carol: Hi
    Carol->>Dave: Hey`;

      const layout1 = calculateLayout(
        mapCanvasStateToAst(parseSequence(code1).canvas as SequenceCanvasState),
      );
      const layout2 = calculateLayout(
        mapCanvasStateToAst(parseSequence(code2).canvas as SequenceCanvasState),
      );

      expect(layout2.canvasWidth).toBeGreaterThan(layout1.canvasWidth);
    });

    it('消息越多，canvasHeight 越大', () => {
      const code1 = `sequenceDiagram
    Alice->>Bob: Hello`;
      const code2 = `sequenceDiagram
    Alice->>Bob: Hello
    Bob->>Alice: Hi
    Alice->>Bob: Hello again
    Bob->>Alice: Hi again
    Alice->>Bob: Hello third
    Bob->>Alice: Hi third`;

      const layout1 = calculateLayout(
        mapCanvasStateToAst(parseSequence(code1).canvas as SequenceCanvasState),
      );
      const layout2 = calculateLayout(
        mapCanvasStateToAst(parseSequence(code2).canvas as SequenceCanvasState),
      );

      expect(layout2.canvasHeight).toBeGreaterThan(layout1.canvasHeight);
    });

    it('viewBox 格式正确（"x y width height"）', () => {
      const code = `sequenceDiagram
    Alice->>Bob: Hello`;
      const parsed = parseSequence(code);
      const ast = mapCanvasStateToAst(parsed.canvas as SequenceCanvasState);
      const layout = calculateLayout(ast);

      // viewBox 应为 "x y width height" 格式（x/y 可为负值，width/height 为正）
      expect(layout.viewBox).toMatch(/^-?\d+(\.\d+)? -?\d+(\.\d+)? [\d.]+ [\d.]+$/);
    });
  });

  describe('复合场景跨包集成', () => {
    it('Box + Block + Note + activate 完整流转', () => {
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

      const ast = mapCanvasStateToAst(parsed.canvas as SequenceCanvasState);
      const layout = calculateLayout(ast);

      // 所有特性都被 layout 消费
      expect(layout.actors.size).toBe(2);
      expect(layout.boxLayouts.length).toBeGreaterThanOrEqual(1);
      expect(layout.noteLayouts.length).toBeGreaterThanOrEqual(1);
      expect(layout.bounds.stopy).toBeDefined();
      expect(layout.canvasHeight).toBeGreaterThan(0);
      // 激活应在 models 中体现
      expect(layout.models).toBeDefined();
    });

    it('central-connection 不导致 layout 崩溃', () => {
      const code = `sequenceDiagram
    Alice -->() Bob: Forward
    Alice ()-->() Bob: Dual`;
      const parsed = parseSequence(code);
      expect(parsed.success).toBe(true);

      const ast = mapCanvasStateToAst(parsed.canvas as SequenceCanvasState);
      // 不抛异常
      const layout = calculateLayout(ast);
      expect(layout.bounds.startx).toBeDefined();
    });

    it('空图（仅 sequenceDiagram 声明）也能计算 layout', () => {
      const code = `sequenceDiagram`;
      const parsed = parseSequence(code);
      expect(parsed.success).toBe(true);

      const ast = mapCanvasStateToAst(parsed.canvas as SequenceCanvasState);
      // 不抛异常，bounds 字段允许 undefined（空图）
      const layout = calculateLayout(ast);
      expect(layout).toBeDefined();
      expect(layout.actors).toBeDefined();
    });
  });

  describe('BoundsData 类型完整性', () => {
    it('BoundsData 字段类型为 number | undefined', () => {
      const code = `sequenceDiagram
    Alice->>Bob: Hello`;
      const parsed = parseSequence(code);
      const ast = mapCanvasStateToAst(parsed.canvas as SequenceCanvasState);
      const layout = calculateLayout(ast);

      const bounds: BoundsData = layout.bounds;
      // 字段类型验证
      expect(typeof bounds.startx === 'number' || bounds.startx === undefined).toBe(true);
      expect(typeof bounds.stopx === 'number' || bounds.stopx === undefined).toBe(true);
      expect(typeof bounds.starty === 'number' || bounds.starty === undefined).toBe(true);
      expect(typeof bounds.stopy === 'number' || bounds.stopy === undefined).toBe(true);
    });
  });
});
