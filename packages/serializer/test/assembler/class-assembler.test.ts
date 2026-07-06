/**
 * ClassAssembler 单元测试 — classDiagram 装配器（L2-4 新增）
 *
 * 设计文档：docs/design/fractal-design-20260703-classDiagram重构/...-模块3-装配器.md
 * 阶段：M3 重构 L2-6（ClassAssembler 单元测试）
 *
 * 覆盖范围：
 *   - namespace-open + namespace-close 配对：正确拼装（LIFO 校验通过）
 *   - namespaceId 不匹配：throw（LIFO 校验失败）
 *   - namespace 未关闭：throw 'unclosed scope(s)'
 *   - namespace-close 在 open 之前：throw 'stack underflow'
 *   - 嵌套 namespace：多层嵌套缩进正确
 *   - 非 namespace block 走 default 分支：class/relation/note 输出 indent + rawText
 *   - preserveIndent=false：扁平输出
 *   - 多行 rawText 缩进（class 块体含成员，P1 indentBlock 修复回归）
 *   - 顶层 DirectionBlock 拼装（[一-6-补] 修订：顶层 direction 由 Converter 产出）
 *
 * 设计决策（M3 方案B）：
 *   - 调用 baseAssembler.assembleBlocks 零代码重复
 *   - openBlockType='namespace-open', closeBlockType='namespace-close'
 *   - getScopeId 回调从 NamespaceOpenBlock/NamespaceCloseBlock 提取 namespaceId
 */
import { describe, it, expect } from 'vitest';
import { ClassAssembler } from '../../src/assembler/class-assembler.js';
import type {
  RecognizedBlock,
  NamespaceOpenBlock,
  NamespaceCloseBlock,
  ClassBlock,
  ClassMemberBlock,
  RelationBlock,
  NoteBlock,
  ClassDirectionBlock,
} from '../../src/recognizer/types.js';

// ============================================================
// 测试辅助：构造 class Block 数据
// ============================================================

/** 构造 NamespaceOpenBlock */
function makeNamespaceOpen(
  namespaceId: string,
  label: string | undefined,
  indent: number,
  rawText?: string,
): NamespaceOpenBlock {
  const displayLabel = label !== undefined && label !== '' ? label : namespaceId;
  return {
    type: 'namespace-open',
    sourceLine: undefined,
    rawText: rawText ?? `namespace ${displayLabel} {`,
    indent,
    namespaceId,
    label,
  };
}

/** 构造 NamespaceCloseBlock */
function makeNamespaceClose(namespaceId: string, indent: number, rawText?: string): NamespaceCloseBlock {
  return {
    type: 'namespace-close',
    sourceLine: undefined,
    rawText: rawText ?? '}',
    indent,
    namespaceId,
  };
}

/** 构造 ClassBlock（含 members[]，模拟多行 rawText） */
function makeClassBlock(
  classId: string,
  members: readonly ClassMemberBlock[],
  indent: number,
  rawText?: string,
): ClassBlock {
  // 模拟 ClassConverter.serializeBlock 产出的 rawText（多行 class 块体）
  const defaultRawText = members.length === 0
    ? `class ${classId}`
    : `class ${classId} {\n${members.map((m) => `  ${m.memberText}`).join('\n')}\n}`;
  return {
    type: 'class',
    sourceLine: undefined,
    rawText: rawText ?? defaultRawText,
    indent,
    classId,
    label: undefined,
    stereotype: undefined,
    annotations: [],
    members,
    cssClasses: [],
  };
}

/** 构造 RelationBlock */
function makeRelation(
  sourceId: string,
  targetId: string,
  indent: number,
  rawText?: string,
): RelationBlock {
  return {
    type: 'relation',
    sourceLine: undefined,
    rawText: rawText ?? `${sourceId} <|-- ${targetId}`,
    indent,
    sourceId,
    targetId,
    relationType1: 'none',
    relationType2: 1, // EXTENSION
    lineType: 0, // LINE
    cardinality1: undefined,
    cardinality2: undefined,
    label: undefined,
  };
}

/** 构造 NoteBlock */
function makeNote(text: string, classId: string | undefined, indent: number, rawText?: string): NoteBlock {
  const defaultRawText = classId !== undefined
    ? `note for ${classId} "${text}"`
    : `note "${text}"`;
  return {
    type: 'note',
    sourceLine: undefined,
    rawText: rawText ?? defaultRawText,
    indent,
    text,
    classId,
  };
}

/** 构造 ClassDirectionBlock（顶层 direction） */
function makeDirectionBlock(dir: 'TB' | 'LR' | 'BT' | 'RL', indent: number): ClassDirectionBlock {
  return {
    type: 'direction',
    sourceLine: undefined,
    rawText: `direction ${dir}`,
    indent,
    dir,
  };
}

describe('ClassAssembler — L2-4 单元测试', () => {
  const assembler = new ClassAssembler();

  describe('namespace-open + namespace-close 配对', () => {
    it('should assemble single namespace with content', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeNamespaceOpen('NS', 'Namespace', 0),
        makeClassBlock('Foo', [], 2),
        makeNamespaceClose('NS', 0),
      ];
      const result = assembler.assemble(blocks);
      const expected = [
        'namespace Namespace {',
        '  class Foo',
        '}',
      ].join('\n');
      expect(result).toBe(expected);
    });

    it('should use namespaceId as display label when label is undefined', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeNamespaceOpen('Animals', undefined, 0),
        makeNamespaceClose('Animals', 0),
      ];
      const result = assembler.assemble(blocks);
      const expected = [
        'namespace Animals {',
        '}',
      ].join('\n');
      expect(result).toBe(expected);
    });

    it('should use namespaceId as display label when label is empty string', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeNamespaceOpen('Animals', '', 0),
        makeNamespaceClose('Animals', 0),
      ];
      expect(assembler.assemble(blocks)).toBe('namespace Animals {\n}');
    });
  });

  describe('嵌套 namespace 缩进', () => {
    it('should assemble nested namespaces with correct indent', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeNamespaceOpen('Outer', 'Outer', 0),
        makeNamespaceOpen('Inner', 'Inner', 2),
        makeClassBlock('Foo', [], 4),
        makeNamespaceClose('Inner', 2),
        makeNamespaceClose('Outer', 0),
      ];
      const result = assembler.assemble(blocks);
      const expected = [
        'namespace Outer {',
        '  namespace Inner {',
        '    class Foo',
        '  }',
        '}',
      ].join('\n');
      expect(result).toBe(expected);
    });

    it('should assemble 3-level nested namespaces', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeNamespaceOpen('L1', 'L1', 0),
        makeNamespaceOpen('L2', 'L2', 2),
        makeNamespaceOpen('L3', 'L3', 4),
        makeClassBlock('Leaf', [], 6),
        makeNamespaceClose('L3', 4),
        makeNamespaceClose('L2', 2),
        makeNamespaceClose('L1', 0),
      ];
      const result = assembler.assemble(blocks);
      const expected = [
        'namespace L1 {',
        '  namespace L2 {',
        '    namespace L3 {',
        '      class Leaf',
        '    }',
        '  }',
        '}',
      ].join('\n');
      expect(result).toBe(expected);
    });
  });

  describe('非 namespace block 走 default 分支', () => {
    it('should output class blocks with indent + rawText', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeClassBlock('Foo', [], 0),
        makeClassBlock('Bar', [], 0),
      ];
      expect(assembler.assemble(blocks)).toBe('class Foo\nclass Bar');
    });

    it('should output relation blocks with indent + rawText', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeClassBlock('Animal', [], 0),
        makeClassBlock('Dog', [], 0),
        makeRelation('Animal', 'Dog', 0),
      ];
      const result = assembler.assemble(blocks);
      const expected = [
        'class Animal',
        'class Dog',
        'Animal <|-- Dog',
      ].join('\n');
      expect(result).toBe(expected);
    });

    it('should output note blocks with indent + rawText', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeClassBlock('Foo', [], 0),
        makeNote('This is a note', 'Foo', 0),
      ];
      const result = assembler.assemble(blocks);
      const expected = [
        'class Foo',
        'note for Foo "This is a note"',
      ].join('\n');
      expect(result).toBe(expected);
    });

    it('should output standalone note (no classId) with indent + rawText', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeNote('Standalone note', undefined, 0),
      ];
      expect(assembler.assemble(blocks)).toBe('note "Standalone note"');
    });

    it('should output mixed class/relation/note/namespace blocks', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeClassBlock('Top', [], 0),
        makeNamespaceOpen('NS', 'NS', 0),
        makeClassBlock('Inner', [], 2),
        makeRelation('Top', 'Inner', 2),
        makeNote('Note inside', 'Inner', 2),
        makeNamespaceClose('NS', 0),
      ];
      const result = assembler.assemble(blocks);
      const expected = [
        'class Top',
        'namespace NS {',
        '  class Inner',
        '  Top <|-- Inner',
        '  note for Inner "Note inside"',
        '}',
      ].join('\n');
      expect(result).toBe(expected);
    });
  });

  describe('namespaceId 不匹配 — 程序错误不可包容', () => {
    it('should throw when namespace-close namespaceId does not match open', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeNamespaceOpen('A', 'A', 0),
        makeNamespaceClose('B', 0),
      ];
      expect(() => assembler.assemble(blocks)).toThrow(/scopeId mismatch/);
    });
  });

  describe('namespace 未关闭 — 程序错误不可包容', () => {
    it('should throw when namespace-open has no matching close', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeNamespaceOpen('A', 'A', 0),
        makeClassBlock('Foo', [], 2),
      ];
      expect(() => assembler.assemble(blocks)).toThrow(/unclosed scope/);
    });
  });

  describe('namespace-close 在 open 之前 — 程序错误不可包容', () => {
    it('should throw when namespace-close appears before any open', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeNamespaceClose('A', 0),
      ];
      expect(() => assembler.assemble(blocks)).toThrow(/stack underflow/);
    });
  });

  describe('preserveIndent=false 选项', () => {
    it('should flatten output when preserveIndent is false', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeNamespaceOpen('NS', 'NS', 0),
        makeClassBlock('Foo', [], 2),
        makeNamespaceClose('NS', 0),
      ];
      const result = assembler.assemble(blocks, { preserveIndent: false });
      const expected = [
        'namespace NS {',
        'class Foo',
        '}',
      ].join('\n');
      expect(result).toBe(expected);
    });
  });

  describe('多行 rawText 缩进（P1 indentBlock 修复回归）', () => {
    it('should apply block-level indent to every non-empty line of class block body', () => {
      // 模拟 ClassConverter 产出的多行 class 块体 rawText
      const members: ClassMemberBlock[] = [
        { memberText: '+attr: Type', memberKind: 'attribute' },
        { memberText: '-method(): ReturnType', memberKind: 'method' },
      ];
      const blocks: RecognizedBlock<string>[] = [
        makeNamespaceOpen('NS', 'NS', 0),
        makeClassBlock('Foo', members, 2), // indent=2，namespace 内
        makeNamespaceClose('NS', 0),
      ];
      const result = assembler.assemble(blocks);
      const expected = [
        'namespace NS {',
        '  class Foo {',
        '    +attr: Type', // 内部 2 空格 + block 级 2 空格 = 4 空格
        '    -method(): ReturnType',
        '  }',
        '}',
      ].join('\n');
      expect(result).toBe(expected);
    });

    it('should apply indent to multi-line class block at top level (indent=0)', () => {
      const members: ClassMemberBlock[] = [
        { memberText: '+attr: Type', memberKind: 'attribute' },
      ];
      const blocks: RecognizedBlock<string>[] = [
        makeClassBlock('Foo', members, 0),
      ];
      // indent=0 时所有行前缀为空字符串，但内部相对缩进（2 空格 class 体）保留
      const expected = [
        'class Foo {',
        '  +attr: Type',
        '}',
      ].join('\n');
      expect(assembler.assemble(blocks)).toBe(expected);
    });

    it('should handle deeply nested multi-line class block', () => {
      const members: ClassMemberBlock[] = [
        { memberText: '+attr: Type', memberKind: 'attribute' },
      ];
      const blocks: RecognizedBlock<string>[] = [
        makeNamespaceOpen('L1', 'L1', 0),
        makeNamespaceOpen('L2', 'L2', 2),
        makeClassBlock('Deep', members, 4),
        makeNamespaceClose('L2', 2),
        makeNamespaceClose('L1', 0),
      ];
      const result = assembler.assemble(blocks);
      const expected = [
        'namespace L1 {',
        '  namespace L2 {',
        '    class Deep {',
        '      +attr: Type', // 内部 2 空格 + block 级 4 空格 = 6 空格
        '    }',
        '  }',
        '}',
      ].join('\n');
      expect(result).toBe(expected);
    });
  });

  describe('顶层 DirectionBlock 拼装（[一-6-补] 修订）', () => {
    it('should output top-level direction block as separate line', () => {
      // 顶层 direction 由 ClassConverterRegistry.serialize 全局指令步骤产出 DirectionBlock
      // Assembler 仅拼接，不在 header 处理 direction（[一-6-补] 修订）
      const blocks: RecognizedBlock<string>[] = [
        makeDirectionBlock('LR', 0),
        makeClassBlock('A', [], 0),
        makeClassBlock('B', [], 0),
      ];
      const result = assembler.assemble(blocks);
      const expected = [
        'direction LR',
        'class A',
        'class B',
      ].join('\n');
      expect(result).toBe(expected);
    });

    it('should support direction TB at top level', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeDirectionBlock('TB', 0),
        makeClassBlock('A', [], 0),
      ];
      expect(assembler.assemble(blocks)).toBe('direction TB\nclass A');
    });
  });

  describe('空 Block[]', () => {
    it('should return empty string for empty blocks', () => {
      expect(assembler.assemble([])).toBe('');
    });
  });
});
