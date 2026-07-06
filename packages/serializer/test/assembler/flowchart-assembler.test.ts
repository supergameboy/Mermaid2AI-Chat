/**
 * FlowchartAssembler 回归测试 — 验证 L2-3 重构（移除内联 ContextStack → 调用 baseAssembler）无副作用
 *
 * 设计文档：docs/design/fractal-design-20260703-classDiagram重构/...-模块3-装配器.md
 * 阶段：M3 重构 L2-6（FlowchartAssembler 重构回归测试）
 *
 * 覆盖范围：
 *   - subgraph-open + subgraph-close 配对：正确拼装（LIFO 校验通过）
 *   - subgraphId 不匹配：throw（LIFO 校验失败）
 *   - subgraph 未关闭：throw 'unclosed scope(s)'
 *   - subgraph-close 在 open 之前：throw 'stack underflow'
 *   - 嵌套 subgraph：多层嵌套缩进正确
 *   - 非 subgraph block 走 default 分支：vertex/edge 输出 indent + rawText
 *   - preserveIndent=false：扁平输出
 *   - 多行 rawText 缩进（通过 flowchart 数据流验证）
 *
 * L2-3 重构内容：
 *   - 移除内联 ContextStack 逻辑，改为调用 baseAssembler.assembleBlocks
 *   - assemble 签名泛型化为 RecognizedBlock<string>[]
 *   - 传入 getScopeId 回调提取 subgraphId
 *
 * 回归测试目的：确保重构后的 FlowchartAssembler 与重构前行为一致（output + throw 行为）。
 */
import { describe, it, expect } from 'vitest';
import { FlowchartAssembler } from '../../src/assembler/flowchart-assembler.js';
import type {
  RecognizedBlock,
  SubgraphOpenBlock,
  SubgraphCloseBlock,
  VertexBlock,
  EdgeBlock,
} from '../../src/recognizer/types.js';

// ============================================================
// 测试辅助：构造 flowchart Block 数据
// ============================================================

/** 构造 SubgraphOpenBlock */
function makeSubgraphOpen(
  subgraphId: string,
  title: string,
  indent: number,
  rawText?: string,
): SubgraphOpenBlock {
  return {
    type: 'subgraph-open',
    sourceLine: undefined,
    rawText: rawText ?? (title ? `subgraph ${subgraphId}[${title}]` : `subgraph ${subgraphId}`),
    indent,
    subgraphId,
    title,
    classNames: [],
    hasExplicitDir: false,
    dir: undefined,
  };
}

/** 构造 SubgraphCloseBlock */
function makeSubgraphClose(subgraphId: string, indent: number, rawText?: string): SubgraphCloseBlock {
  return {
    type: 'subgraph-close',
    sourceLine: undefined,
    rawText: rawText ?? 'end',
    indent,
    subgraphId,
  };
}

/** 构造 VertexBlock */
function makeVertex(nodeId: string, label: string, indent: number, rawText?: string): VertexBlock {
  return {
    type: 'vertex',
    sourceLine: undefined,
    rawText: rawText ?? `${nodeId}[${label}]`,
    indent,
    nodeId,
    label,
    labelType: undefined,
    shape: 'rect',
    inlineStyles: [],
    inlineClasses: [],
    dir: undefined,
    props: undefined,
  };
}

/** 构造 EdgeBlock */
function makeEdge(
  sourceId: string,
  targetId: string,
  indent: number,
  rawText?: string,
): EdgeBlock {
  return {
    type: 'edge',
    sourceLine: undefined,
    rawText: rawText ?? `${sourceId} --> ${targetId}`,
    indent,
    sourceId,
    targetId,
    hasSourceVertexDef: false,
    hasTargetVertexDef: false,
    edgeStyle: 'arrow',
    label: undefined,
    labelType: undefined,
    length: undefined,
    edgeId: undefined,
    classNames: [],
  };
}

describe('FlowchartAssembler — L2-3 重构回归测试', () => {
  const assembler = new FlowchartAssembler();

  describe('subgraph-open + subgraph-close 配对', () => {
    it('should assemble single subgraph with content', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeSubgraphOpen('A', 'Group A', 0),
        makeVertex('A1', 'Node A1', 2),
        makeSubgraphClose('A', 0),
      ];
      const result = assembler.assemble(blocks);
      const expected = [
        'subgraph A[Group A]',
        '  A1[Node A1]',
        'end',
      ].join('\n');
      expect(result).toBe(expected);
    });

    it('should assemble two sibling subgraphs', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeSubgraphOpen('A', 'Group A', 0),
        makeVertex('A1', 'A1', 2),
        makeSubgraphClose('A', 0),
        makeSubgraphOpen('B', 'Group B', 0),
        makeVertex('B1', 'B1', 2),
        makeSubgraphClose('B', 0),
      ];
      const result = assembler.assemble(blocks);
      const expected = [
        'subgraph A[Group A]',
        '  A1[A1]',
        'end',
        'subgraph B[Group B]',
        '  B1[B1]',
        'end',
      ].join('\n');
      expect(result).toBe(expected);
    });
  });

  describe('嵌套 subgraph 缩进', () => {
    it('should assemble nested subgraphs with correct indent', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeSubgraphOpen('Outer', 'Outer', 0),
        makeSubgraphOpen('Inner', 'Inner', 2),
        makeVertex('N1', 'N1', 4),
        makeSubgraphClose('Inner', 2),
        makeSubgraphClose('Outer', 0),
      ];
      const result = assembler.assemble(blocks);
      const expected = [
        'subgraph Outer[Outer]',
        '  subgraph Inner[Inner]',
        '    N1[N1]',
        '  end',
        'end',
      ].join('\n');
      expect(result).toBe(expected);
    });

    it('should assemble 3-level nested subgraphs', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeSubgraphOpen('L1', 'L1', 0),
        makeSubgraphOpen('L2', 'L2', 2),
        makeSubgraphOpen('L3', 'L3', 4),
        makeVertex('Leaf', 'Leaf', 6),
        makeSubgraphClose('L3', 4),
        makeSubgraphClose('L2', 2),
        makeSubgraphClose('L1', 0),
      ];
      const result = assembler.assemble(blocks);
      const expected = [
        'subgraph L1[L1]',
        '  subgraph L2[L2]',
        '    subgraph L3[L3]',
        '      Leaf[Leaf]',
        '    end',
        '  end',
        'end',
      ].join('\n');
      expect(result).toBe(expected);
    });
  });

  describe('非 subgraph block 走 default 分支', () => {
    it('should output vertex blocks with indent + rawText', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeVertex('A', 'Hello', 0),
        makeVertex('B', 'World', 0),
      ];
      expect(assembler.assemble(blocks)).toBe('A[Hello]\nB[World]');
    });

    it('should output edge blocks with indent + rawText', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeVertex('A', 'A', 0),
        makeVertex('B', 'B', 0),
        makeEdge('A', 'B', 0),
      ];
      expect(assembler.assemble(blocks)).toBe('A[A]\nB[B]\nA --> B');
    });

    it('should output mixed vertex/edge/subgraph blocks', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeVertex('Start', 'Start', 0),
        makeSubgraphOpen('Group', 'Group', 0),
        makeVertex('Inner', 'Inner', 2),
        makeEdge('Start', 'Inner', 2),
        makeSubgraphClose('Group', 0),
      ];
      const result = assembler.assemble(blocks);
      const expected = [
        'Start[Start]',
        'subgraph Group[Group]',
        '  Inner[Inner]',
        '  Start --> Inner',
        'end',
      ].join('\n');
      expect(result).toBe(expected);
    });
  });

  describe('subgraphId 不匹配 — 程序错误不可包容', () => {
    it('should throw when subgraph-close subgraphId does not match open', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeSubgraphOpen('A', 'A', 0),
        makeSubgraphClose('B', 0), // 不匹配
      ];
      expect(() => assembler.assemble(blocks)).toThrow(/scopeId mismatch/);
    });
  });

  describe('subgraph 未关闭 — 程序错误不可包容', () => {
    it('should throw when subgraph-open has no matching close', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeSubgraphOpen('A', 'A', 0),
        makeVertex('A1', 'A1', 2),
      ];
      expect(() => assembler.assemble(blocks)).toThrow(/unclosed scope/);
    });
  });

  describe('subgraph-close 在 open 之前 — 程序错误不可包容', () => {
    it('should throw when subgraph-close appears before any open', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeSubgraphClose('A', 0),
      ];
      expect(() => assembler.assemble(blocks)).toThrow(/stack underflow/);
    });
  });

  describe('preserveIndent=false 选项', () => {
    it('should flatten output when preserveIndent is false', () => {
      const blocks: RecognizedBlock<string>[] = [
        makeSubgraphOpen('A', 'A', 0),
        makeVertex('A1', 'A1', 2),
        makeSubgraphClose('A', 0),
      ];
      const result = assembler.assemble(blocks, { preserveIndent: false });
      const expected = [
        'subgraph A[A]',
        'A1[A1]',
        'end',
      ].join('\n');
      expect(result).toBe(expected);
    });
  });

  describe('多行 rawText 缩进（P1 indentBlock 修复回归）', () => {
    it('should apply block-level indent to every non-empty line of multi-line rawText', () => {
      // 模拟 subgraph 内含多行 rawText 的 block（虽然 flowchart 通常无多行 rawText，但 baseAssembler 通用支持）
      const multiLineRawText = 'A[Hello]\nB[World]';
      const blocks: RecognizedBlock<string>[] = [
        makeSubgraphOpen('G', 'G', 0),
        {
          type: 'vertex',
          sourceLine: undefined,
          rawText: multiLineRawText,
          indent: 2,
          nodeId: 'A',
          label: 'Hello',
          labelType: undefined,
          shape: 'rect',
          inlineStyles: [],
          inlineClasses: [],
          dir: undefined,
          props: undefined,
        } as VertexBlock,
        makeSubgraphClose('G', 0),
      ];
      const result = assembler.assemble(blocks);
      const expected = [
        'subgraph G[G]',
        '  A[Hello]',
        '  B[World]',
        'end',
      ].join('\n');
      expect(result).toBe(expected);
    });
  });

  describe('空 Block[]', () => {
    it('should return empty string for empty blocks', () => {
      expect(assembler.assemble([])).toBe('');
    });
  });
});
