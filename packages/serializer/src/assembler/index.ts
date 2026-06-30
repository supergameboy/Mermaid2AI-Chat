/**
 * Assembler 入口 — canvas → code
 *
 * 设计文档：docs/design/modular-recognizer-converter-assembler.md
 * 阶段：Stage 5
 *
 * 数据流：
 *   assemble(canvas, options) → AssembleResult { code, errors }
 *     1. 按 canvas.diagramType 路由（P1-5 修订）
 *     2. flowchart：
 *        a. 生成 header（`flowchart ${direction}`，direction 来自 canvas.direction，默认 'TB'）
 *        b. ConverterRegistry.serialize(canvas, 'flowchart') → blocks[]
 *        c. FlowchartAssembler.assemble(blocks, options) → body string
 *        d. 组合 header + body → code
 *     3. 其他 diagramType：返回错误（决策7：仅 flowchart 走新路径）
 *
 * header 生成说明：
 *   - `flowchart TB` 不作为 block 产出（ConverterRegistry.serialize 不产出 header block）
 *   - 由入口函数直接生成 header 行（diagramType 声明 + 顶层方向）
 *   - 顶层方向来自 canvas.direction，默认 'TB'（对齐当前 flowchart-serializer.ts:80）
 *
 * 错误处理（P2-2 修订，对齐 parseBlocks 模式）：
 *   - serialize 方向的输入是 model（已经过 parse 校验），LIFO 不配对是程序错误（不可恢复）
 *   - 程序错误不可包容：不 catch，让 throw 暴露 bug（对齐 parseBlocks 的 throw err 模式）
 *   - errors 数组保留为 []（预留接口，目前无"非致命错误"场景）
 *
 * 模块边界：依赖 ./types.js、./flowchart-assembler.js、../converter/registry.js、
 *   ../converter/types.js、../types.js，不引用 React/DOM。
 */

import type { AssembleResult } from '../converter/types.js';
import type { CanvasState, FlowchartDirection, GraphCanvasState } from '../types.js';
import type { AssembleOptions } from './types.js';
import { converterRegistry } from '../converter/registry.js';
import { FlowchartAssembler } from './flowchart-assembler.js';

const flowchartAssembler = new FlowchartAssembler();

const DEFAULT_FLOWCHART_DIRECTION: FlowchartDirection = 'TB';

/**
 * 组装 CanvasState 为 Mermaid 代码
 *
 * @param canvas - CanvasState（任意图表类型）
 * @param options - 组装选项（preserveIndent 默认 true）
 * @returns AssembleResult { code, errors }
 */
export function assemble(
  canvas: CanvasState,
  options?: AssembleOptions,
): AssembleResult {
  if (canvas.diagramType !== 'flowchart') {
    // 决策7：仅 flowchart 走新路径，其他类型暂不支持
    return {
      code: '',
      errors: [{
        message: `Assembler: diagramType '${canvas.diagramType}' not yet implemented (only 'flowchart' supported)`,
      }],
    };
  }

  const graphCanvas = canvas as GraphCanvasState;

  // 1. 生成 frontmatter（title，对齐官方 metadata.title 序列化方式）
  //    frontmatter 在 flowchart 声明之前，是文档级元数据而非 block 级内容
  const frontmatter = graphCanvas.metadata?.title !== undefined
    ? `---\ntitle: ${graphCanvas.metadata.title}\n---\n`
    : '';

  // 2. 生成 header（flowchart + direction）
  const direction = graphCanvas.direction ?? DEFAULT_FLOWCHART_DIRECTION;
  const header = `flowchart ${direction}`;

  // 3. ConverterRegistry.serialize → blocks[] + FlowchartAssembler.assemble → body
  // P2-2 修订：不 catch — serialize/assemble 抛出的都是程序错误（model 已过 parse 校验），
  // 程序错误不可包容，让 throw 暴露 bug（对齐 parseBlocks 的 throw err 模式）
  const blocks = converterRegistry.serialize(canvas, 'flowchart');
  const body = flowchartAssembler.assemble(blocks, options);

  // 4. 组合 frontmatter + header + body（末尾追加换行符，对齐老路径 serializeFlowchart 行为）
  const code = body.length > 0
    ? `${frontmatter}${header}\n${body}\n`
    : `${frontmatter}${header}\n`;
  return { code, errors: [] };
}

// ============================================================
// 类型重导出（方便外部消费）
// ============================================================

export type {
  AssembleOptions,
  IAssembler,
  IContextStack,
  StackFrame,
} from './types.js';
export { ContextStack } from './context-stack.js';
export { FlowchartAssembler } from './flowchart-assembler.js';
