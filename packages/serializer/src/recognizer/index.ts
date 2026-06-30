/**
 * Recognizer 层入口 — IBlockRecognizer 接口 + RecognizerRegistry + recognize 入口
 *
 * 设计文档：docs/design/modular-recognizer-converter-assembler.md
 * 阶段：Stage 3（flowchart 识别器已接入）
 *
 * 数据流：
 *   parse 方向：code → recognize(code, diagramType) → FlowchartRecognizedBlock[] → Converter.parseBlocks
 *
 * 模块边界：仅依赖 ./types.js（RecognizedBlock）、./flowchart-recognizer.js（FlowchartRecognizer）
 * 和 ../types.js（DiagramType），不引用 React/DOM。
 */

import type { DiagramType } from '../types.js';
import type { FlowchartRecognizedBlock } from './types.js';
import { FlowchartRecognizer } from './flowchart-recognizer.js';

// ============================================================
// 1. 识别器接口
// ============================================================

/** 识别器接口 */
export interface IBlockRecognizer {
  /**
   * 识别代码产出 block 流。
   *
   * 忠实产出全部 block（含注释/空行），不做过滤；过滤/格式选项由 Assembler 承担，故无 options 参数（轻微-1）。
   * recognize 入口的 diagramType 仅用于 Registry 路由，不透传给具体 recognizer。
   */
  recognize(code: string): readonly FlowchartRecognizedBlock[];
}

// ============================================================
// 2. 识别器注册表接口
// ============================================================

/** 识别器注册表 */
export interface RecognizerRegistry {
  /**
   * 获取识别器。
   * 未注册的 diagramType 返回 undefined，由调用方（parse-dispatcher）回退到老路径（决策7；轻微-3）。
   */
  get(diagramType: DiagramType): IBlockRecognizer | undefined;
}

// ============================================================
// 3. 内部注册表 — 按 diagramType 路由到对应 Recognizer 实例
// ============================================================

/**
 * 内部识别器注册表
 *
 * Recognizer 实例为无状态对象（每次 recognize 调用内部创建独立的 Collector），
 * 因此可作为模块级单例共享。
 *
 * 当前注册项（Stage 3）：
 *   - 'flowchart' → FlowchartRecognizer
 *
 * 后续阶段将扩展注册其他 diagramType 的 Recognizer。
 */
const recognizerMap: ReadonlyMap<DiagramType, IBlockRecognizer> = new Map<
  DiagramType,
  IBlockRecognizer
>([['flowchart', new FlowchartRecognizer()]]);

// ============================================================
// 4. 识别入口
// ============================================================

/**
 * 识别入口 — 按 diagramType 路由到对应 Recognizer.
 *
 * @param code 原始 Mermaid 代码
 * @param diagramType 图表类型（仅用于 Registry 路由，不透传给具体 recognizer）
 * @returns 识别块流（忠实产出，含注释/空行，不做过滤）
 *
 * @throws Error 当 diagramType 未注册对应 Recognizer 时抛出。
 *   决策7；轻微-3：parse-dispatcher 在 Stage 5 接入时，需在调用 recognize 前判断 diagramType
 *   是否已注册（通过 diagramType === 'flowchart' 等显式判断，或扩展本模块导出 isRecognizerRegistered），
 *   未注册则回退到老路径。
 */
export function recognize(
  code: string,
  diagramType: DiagramType,
): readonly FlowchartRecognizedBlock[] {
  const recognizer = recognizerMap.get(diagramType);
  if (recognizer === undefined) {
    throw new Error(`No recognizer registered for diagram type: ${diagramType}`);
  }
  return recognizer.recognize(code);
}
