/**
 * Assembler 层类型定义 — StackFrame + IContextStack + IAssembler + AssembleOptions
 *
 * 设计文档：docs/design/modular-recognizer-converter-assembler.md
 * 阶段：Stage 5（Assembler 层）
 *
 * 数据流（serialize 方向）：
 *   ConverterRegistry.serialize(canvas) → FlowchartRecognizedBlock[]
 *   → IAssembler.assemble(blocks) → 代码字符串
 *
 * 设计决策2：采用显式 ContextStack（StackFrame = { indent, subgraphId }），
 *   不用递归 depth（递归隐式栈无法应对 LIFO 校验，显式栈可查询、可调试）。
 *
 * 设计偏差：AssembleOptions 从 index.ts 移到 types.ts，
 *   原因：IAssembler.assemble 签名引用 AssembleOptions，
 *   若 AssembleOptions 在 index.ts 而 IAssembler 在 types.ts 会产生循环依赖。
 *
 * 模块边界：仅依赖 ../recognizer/types.js，不引用 React/DOM。
 */

import type { FlowchartRecognizedBlock } from '../recognizer/types.js';

// ============================================================
// 1. StackFrame + IContextStack（决策2：显式栈）
// ============================================================

/** 栈帧（决策2：删除冗余 blockType 字段） */
export interface StackFrame {
  /** 当前缩进级别（空格数） */
  readonly indent: number;
  /** 当前所属 subgraph ID（顶层为 undefined） */
  readonly subgraphId: string | undefined;
}

/**
 * ContextStack 接口（决策2）
 *
 * 维护 subgraph 嵌套状态，提供 LIFO 校验。
 * - push：SubgraphOpenBlock 时压入新帧
 * - pop：SubgraphCloseBlock 时弹出帧（LIFO 校验 subgraphId 匹配）
 *
 * 栈非空不变式：构造函数初始化默认帧 + pop underflow 检查 → 栈永不为空。
 * current() 直接返回栈顶，无需 fallback（程序错误不可包容）。
 *
 * 不用于计算输出缩进（block.indent 已由 ConverterRegistry.serialize DFS 设置）。
 * currentIndent() 提供调试/验证便利方法。
 */
export interface IContextStack {
  /** 获取栈顶帧（栈永不为空：构造函数初始化默认帧 + pop underflow 检查） */
  current(): StackFrame;
  /** 获取当前缩进字符串（' '.repeat(current().indent)） */
  currentIndent(): string;
  /** 压入新帧 */
  push(frame: StackFrame): void;
  /** 弹出栈顶帧（空栈时抛出程序错误 — 不包容程序错误） */
  pop(): StackFrame;
  /** 栈深度（不含默认帧，0 表示顶层） */
  depth(): number;
}

// ============================================================
// 2. AssembleOptions（严重-4 修订：从 preserveFormat 收缩语义）
// ============================================================

/**
 * 组装选项
 *
 * 严重-4 修订：从 preserveFormat（保留全部格式含注释/空行）收缩为 preserveIndent（仅保留缩进）。
 * 注释/空行在 model 中转阶段丢失，serialize 方向不还原（决策14）。
 */
export interface AssembleOptions {
  /**
   * 是否保留缩进，默认 true
   * - true：使用 block.indent 作为缩进（subgraph 嵌套缩进）
   * - false：扁平输出（indent=0，调试用）
   */
  readonly preserveIndent: boolean;
}

// ============================================================
// 3. IAssembler 接口
// ============================================================

/**
 * Assembler 接口
 *
 * 组装 RecognizedBlock[] 为代码字符串。
 * - 仅做文本拼接（indent + rawText），不做 model 转换
 * - SubgraphOpenBlock → push stack + 输出 indent + rawText
 * - SubgraphCloseBlock → pop stack（LIFO 校验）+ 输出 indent + rawText
 * - 其他 block → 输出 indent + rawText（严重-3 决策：统一用 rawText）
 *
 * 边归属：由 ConverterRegistry.serialize 的 DFS 遍历已正确处理（按 subgraphId 分组），
 *   Assembler 不重新判断边归属，仅按 block 顺序拼接文本。
 */
export interface IAssembler {
  assemble(
    blocks: readonly FlowchartRecognizedBlock[],
    options?: AssembleOptions,
  ): string;
}
