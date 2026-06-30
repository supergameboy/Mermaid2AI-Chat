/**
 * FlowchartAssembler — 基于 ContextStack + rawText 组装代码
 *
 * 设计文档：docs/design/modular-recognizer-converter-assembler.md
 * 阶段：Stage 5
 *
 * 数据流（serialize 方向）：
 *   FlowchartRecognizedBlock[] → 代码字符串
 *     - SubgraphOpenBlock → stack.push + 输出 indent + rawText
 *     - SubgraphCloseBlock → stack.pop（LIFO 校验 subgraphId）+ 输出 indent + rawText
 *     - 其他 block → 输出 indent + rawText
 *
 * 设计决策：
 *   - 决策2：显式 ContextStack（LIFO 校验，不用递归 depth）
 *   - 严重-3：统一用 rawText（由 Converter 生成）
 *   - 严重-4：preserveIndent 选项控制缩进保留
 *   - 决策14：注释/空行 serialize 方向不还原
 *
 * 边归属：由 ConverterRegistry.serialize DFS 已正确处理（edgesBySubgraph 分组），
 *   Assembler 不重新判断，仅按 block 顺序拼接。
 *
 * 程序错误不可包容：栈未归零（subgraph 未关闭）或 subgraphId 不匹配时抛出错误。
 *
 * 模块边界：仅依赖 ./types.js、./context-stack.js、../recognizer/types.js，不引用 React/DOM。
 */

import type { FlowchartRecognizedBlock } from '../recognizer/types.js';
import type { AssembleOptions, IAssembler } from './types.js';
import { ContextStack } from './context-stack.js';

const DEFAULT_OPTIONS: AssembleOptions = { preserveIndent: true };

export class FlowchartAssembler implements IAssembler {
  /**
   * 组装 blocks 为代码字符串
   *
   * @param blocks - RecognizedBlock 数组（由 ConverterRegistry.serialize 产出，含正确 indent + rawText）
   * @param options - 组装选项（preserveIndent 默认 true）
   * @returns 代码字符串（不含 header，header 由入口函数 assemble() 生成）
   * @throws Error 当 subgraph-open/close 不配对或 subgraphId 不匹配时
   */
  assemble(
    blocks: readonly FlowchartRecognizedBlock[],
    options?: AssembleOptions,
  ): string {
    const opts = options ?? DEFAULT_OPTIONS;
    const stack = new ContextStack();
    const lines: string[] = [];

    for (const block of blocks) {
      const indent = opts.preserveIndent ? ' '.repeat(block.indent) : '';

      switch (block.type) {
        case 'subgraph-open': {
          stack.push({
            indent: block.indent + 2,
            subgraphId: block.subgraphId,
          });
          lines.push(`${indent}${block.rawText}`);
          break;
        }
        case 'subgraph-close': {
          const popped = stack.pop();
          if (popped.subgraphId !== block.subgraphId) {
            throw new Error(
              `FlowchartAssembler: subgraph-close mismatch — expected '${popped.subgraphId ?? 'undefined'}', got '${block.subgraphId}'`,
            );
          }
          lines.push(`${indent}${block.rawText}`);
          break;
        }
        default: {
          // vertex / edge / classDef / class-apply / style / linkStyle /
          // click / direction / title / accTitle / accDescription /
          // comment / blank — 统一输出 indent + rawText
          lines.push(`${indent}${block.rawText}`);
          break;
        }
      }
    }

    // 栈未归零说明 subgraph-open/close 不配对（程序错误）
    if (stack.depth() > 0) {
      throw new Error(
        `FlowchartAssembler: unclosed subgraph(s) — stack depth ${stack.depth()} at end of assembly`,
      );
    }

    return lines.join('\n');
  }
}
