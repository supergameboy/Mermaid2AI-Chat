/**
 * baseAssembler 单元测试 — 通用 assembleBlocks 函数（diagramType 无关）
 *
 * 设计文档：docs/design/fractal-design-20260703-classDiagram重构/...-模块3-装配器.md
 * 阶段：M3 重构 L2-6（baseAssembler 测试补充）
 *
 * 覆盖范围：
 *   - 空 Block[]：返回空字符串
 *   - 单个 default block：输出 indent + rawText
 *   - openBlock + closeBlock 配对：正确 push/pop，输出 indent + rawText
 *   - scopeId 不匹配：throw 程序错误
 *   - 栈未归零（openBlock 无 closeBlock）：throw 'unclosed scope(s)'
 *   - 栈 underflow（closeBlock 在 openBlock 之前）：throw 'stack underflow'
 *   - preserveIndent=true（默认）：block.indent × ' ' 作为缩进
 *   - preserveIndent=false：扁平输出（indent=''）
 *   - 多行 rawText 缩进：每行都加 block 级 indent（P1 indentBlock 修复回归）
 *   - 多行 rawText 空行不应用 indent
 *
 * 设计点1（rawText 由 Converter 生成）：Assembler 仅做 `${indent}${block.rawText}` 拼接，
 * 不关心 Block 内部结构。baseAssembler 用开放类型参数测试，验证 diagramType 无关性。
 *
 * 程序错误不可包容（institution.md 第1.7条）：栈 underflow、scopeId 不匹配、栈未归零 → throw。
 */
import { describe, it, expect } from 'vitest';
import { assembleBlocks } from '../../src/assembler/base-assembler.js';
import type { RecognizedBlock } from '../../src/recognizer/types.js';
import type { AssembleInternalOptions } from '../../src/assembler/types.js';

// ============================================================
// 测试辅助：构造 Block 数据（diagramType 无关，用 'open'/'close'/'item' 通用类型）
// ============================================================

/** 构造 default block（非 open/close） */
function makeItemBlock(rawText: string, indent: number): RecognizedBlock<string> {
  return {
    type: 'item',
    sourceLine: undefined,
    rawText,
    indent,
  };
}

/** 构造 open block */
function makeOpenBlock(scopeId: string, rawText: string, indent: number): RecognizedBlock<string> {
  return {
    type: 'open',
    sourceLine: undefined,
    rawText,
    indent,
    scopeId, // 测试用扩展字段，getScopeId 回调负责提取
  } as RecognizedBlock<string> & { scopeId: string };
}

/** 构造 close block */
function makeCloseBlock(scopeId: string, rawText: string, indent: number): RecognizedBlock<string> {
  return {
    type: 'close',
    sourceLine: undefined,
    rawText,
    indent,
    scopeId,
  } as RecognizedBlock<string> & { scopeId: string };
}

/** 测试用 getScopeId 回调：从扩展字段 scopeId 提取 */
function getScopeId(block: RecognizedBlock<string>): string {
  const scopeId = (block as RecognizedBlock<string> & { scopeId?: string }).scopeId;
  if (scopeId === undefined) {
    throw new Error('Test harness: scopeId missing on open/close block');
  }
  return scopeId;
}

/** 构造测试用 options */
function makeOptions(overrides: Partial<AssembleInternalOptions> = {}): AssembleInternalOptions {
  return {
    openBlockType: 'open',
    closeBlockType: 'close',
    getScopeId,
    ...overrides,
  };
}

describe('assembleBlocks — 通用拼装函数', () => {
  describe('空输入', () => {
    it('should return empty string for empty blocks', () => {
      expect(assembleBlocks([], makeOptions())).toBe('');
    });
  });

  describe('单个 default block', () => {
    it('should output indent + rawText for single item block', () => {
      const blocks: RecognizedBlock<string>[] = [makeItemBlock('A[Hello]', 0)];
      expect(assembleBlocks(blocks, makeOptions())).toBe('A[Hello]');
    });

    it('should apply indent based on block.indent', () => {
      const blocks: RecognizedBlock<string>[] = [makeItemBlock('A[Hello]', 2)];
      expect(assembleBlocks(blocks, makeOptions())).toBe('  A[Hello]');
    });
  });

  describe('openBlock + closeBlock 配对', () => {
    it('should output open and close blocks with correct indent', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeOpenBlock('A', 'subgraph A', 0),
        makeCloseBlock('A', 'end', 0),
      ];
      expect(assembleBlocks(blocks, makeOptions())).toBe('subgraph A\nend');
    });

    it('should output nested open/close with increasing indent', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeOpenBlock('A', 'subgraph A', 0),
        makeOpenBlock('B', 'subgraph B', 2),
        makeItemBlock('A --> B', 4),
        makeCloseBlock('B', 'end', 2),
        makeCloseBlock('A', 'end', 0),
      ];
      const expected = [
        'subgraph A',
        '  subgraph B',
        '    A --> B',
        '  end',
        'end',
      ].join('\n');
      expect(assembleBlocks(blocks, makeOptions())).toBe(expected);
    });
  });

  describe('scopeId 不匹配 — 程序错误不可包容', () => {
    it('should throw when close block scopeId does not match open block', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeOpenBlock('A', 'subgraph A', 0),
        makeCloseBlock('B', 'end', 0), // 不匹配的 scopeId
      ];
      expect(() => assembleBlocks(blocks, makeOptions())).toThrow(/scopeId mismatch/);
    });

    it('should throw when nested close block scopeId does not match', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeOpenBlock('A', 'subgraph A', 0),
        makeOpenBlock('B', 'subgraph B', 2),
        makeCloseBlock('A', 'end', 2), // 应该是 'B' 但传 'A'
      ];
      expect(() => assembleBlocks(blocks, makeOptions())).toThrow(/scopeId mismatch/);
    });
  });

  describe('栈未归零 — 程序错误不可包容', () => {
    it('should throw when open block has no matching close', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeOpenBlock('A', 'subgraph A', 0),
        makeItemBlock('A --> B', 2),
      ];
      expect(() => assembleBlocks(blocks, makeOptions())).toThrow(/unclosed scope/);
    });

    it('should throw when multiple open blocks have no matching close', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeOpenBlock('A', 'subgraph A', 0),
        makeOpenBlock('B', 'subgraph B', 2),
      ];
      expect(() => assembleBlocks(blocks, makeOptions())).toThrow(/unclosed scope.*stack depth 2/);
    });
  });

  describe('栈 underflow — 程序错误不可包容', () => {
    it('should throw when close block appears before any open block', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeCloseBlock('A', 'end', 0),
      ];
      expect(() => assembleBlocks(blocks, makeOptions())).toThrow(/stack underflow/);
    });

    it('should throw when close block appears after popping all open blocks', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeOpenBlock('A', 'subgraph A', 0),
        makeCloseBlock('A', 'end', 0),
        makeCloseBlock('B', 'end', 0), // 多余的 close
      ];
      expect(() => assembleBlocks(blocks, makeOptions())).toThrow(/stack underflow/);
    });
  });

  describe('preserveIndent 选项', () => {
    it('should preserve indent when preserveIndent is true (default)', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeOpenBlock('A', 'subgraph A', 0),
        makeItemBlock('A --> B', 2),
        makeCloseBlock('A', 'end', 0),
      ];
      const expected = [
        'subgraph A',
        '  A --> B',
        'end',
      ].join('\n');
      expect(assembleBlocks(blocks, makeOptions({ preserveIndent: true }))).toBe(expected);
    });

    it('should flatten output when preserveIndent is false', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeOpenBlock('A', 'subgraph A', 0),
        makeItemBlock('A --> B', 2),
        makeCloseBlock('A', 'end', 0),
      ];
      // preserveIndent=false 时所有 indent=''，扁平输出
      const expected = [
        'subgraph A',
        'A --> B',
        'end',
      ].join('\n');
      expect(assembleBlocks(blocks, makeOptions({ preserveIndent: false }))).toBe(expected);
    });
  });

  describe('多行 rawText 缩进（P1 indentBlock 修复回归）', () => {
    it('should apply block-level indent to every non-empty line of multi-line rawText', () => {
      // 模拟 class 块体（多行 rawText）：class Foo {\n  +field: Type\n}
      const rawText = 'class Foo {\n  +field: Type\n}';
      const blocks: RecognizedBlock<string>[] = [
        makeOpenBlock('NS', 'namespace NS {', 0),
        makeItemBlock(rawText, 2),
        makeCloseBlock('NS', 'end', 0),
      ];
      const expected = [
        'namespace NS {',
        '  class Foo {',
        '    +field: Type', // 内部 2 空格 + block 级 2 空格 = 4 空格
        '  }',
        'end',
      ].join('\n');
      expect(assembleBlocks(blocks, makeOptions())).toBe(expected);
    });

    it('should not apply indent to empty lines in multi-line rawText', () => {
      // 多行 rawText 含空行
      const rawText = 'line1\n\nline3';
      const blocks: RecognizedBlock<string>[] = [
        makeItemBlock(rawText, 2),
      ];
      const expected = '  line1\n\n  line3'; // 空行保持空字符串，不加 indent
      expect(assembleBlocks(blocks, makeOptions())).toBe(expected);
    });

    it('should handle single-line rawText via fast path (no newline)', () => {
      const blocks: RecognizedBlock<string>[] = [makeItemBlock('A[Hello]', 2)];
      expect(assembleBlocks(blocks, makeOptions())).toBe('  A[Hello]');
    });

    it('should apply indent to multi-line rawText at top level (indent=0)', () => {
      const rawText = 'class Foo {\n  +field: Type\n}';
      const blocks: RecognizedBlock<string>[] = [makeItemBlock(rawText, 0)];
      // indent=0 时所有行前缀为空字符串
      const expected = 'class Foo {\n  +field: Type\n}';
      expect(assembleBlocks(blocks, makeOptions())).toBe(expected);
    });

    it('should preserve internal relative indent of multi-line rawText', () => {
      // 内部相对缩进保留（成员的 2 空格 class 体缩进）
      const rawText = 'class Bar {\n  +attr: Type\n  -method(): ReturnType\n}';
      const blocks: RecognizedBlock<string>[] = [
        makeOpenBlock('NS', 'namespace NS {', 0),
        makeItemBlock(rawText, 2),
        makeCloseBlock('NS', 'end', 0),
      ];
      const expected = [
        'namespace NS {',
        '  class Bar {',
        '    +attr: Type',
        '    -method(): ReturnType',
        '  }',
        'end',
      ].join('\n');
      expect(assembleBlocks(blocks, makeOptions())).toBe(expected);
    });
  });

  describe('Block[] 顺序拼装（不重排）', () => {
    it('should output blocks in original order', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeItemBlock('A', 0),
        makeItemBlock('B', 0),
        makeItemBlock('C', 0),
      ];
      expect(assembleBlocks(blocks, makeOptions())).toBe('A\nB\nC');
    });

    it('should preserve interleaved open/close/item order', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeItemBlock('before', 0),
        makeOpenBlock('A', 'open A', 0),
        makeItemBlock('inside', 2),
        makeCloseBlock('A', 'close A', 0),
        makeItemBlock('after', 0),
      ];
      const expected = [
        'before',
        'open A',
        '  inside',
        'close A',
        'after',
      ].join('\n');
      expect(assembleBlocks(blocks, makeOptions())).toBe(expected);
    });
  });

  describe('diagramType 无关性', () => {
    it('should work with flowchart-style block types (subgraph-open/close)', () => {
      const options = makeOptions({
        openBlockType: 'subgraph-open',
        closeBlockType: 'subgraph-close',
      });
      const blocks: RecognizedBlock<string>[] = [
        makeOpenBlock('S1', 'subgraph S1', 0),
        makeItemBlock('A --> B', 2),
        makeCloseBlock('S1', 'end', 0),
      ];
      const expected = [
        'subgraph S1',
        '  A --> B',
        'end',
      ].join('\n');
      expect(assembleBlocks(blocks, options)).toBe(expected);
    });

    it('should work with class-style block types (namespace-open/close)', () => {
      const options = makeOptions({
        openBlockType: 'namespace-open',
        closeBlockType: 'namespace-close',
      });
      const blocks: RecognizedBlock<string>[] = [
        makeOpenBlock('NS1', 'namespace NS1 {', 0),
        makeItemBlock('class Foo', 2),
        makeCloseBlock('NS1', 'end', 0),
      ];
      const expected = [
        'namespace NS1 {',
        '  class Foo',
        'end',
      ].join('\n');
      expect(assembleBlocks(blocks, options)).toBe(expected);
    });
  });
});
