/**
 * ContextStack — 显式栈实现（决策2）
 *
 * 设计文档：docs/design/modular-recognizer-converter-assembler.md
 * 阶段：Stage 5
 *
 * 职责：维护 subgraph 嵌套状态，提供 LIFO 校验
 * - SubgraphOpenBlock → push({ indent, subgraphId })
 * - SubgraphCloseBlock → pop() + subgraphId 匹配校验
 *
 * 不用于计算输出缩进（block.indent 已由 ConverterRegistry.serialize DFS 设置）。
 * currentIndent() 仅为调试/验证便利方法。
 *
 * 栈非空不变式（P3-3 清理后明确）：
 *   - 构造函数初始化默认帧 → frames 永不为空
 *   - pop() 有 underflow 检查 → length <= 1 时 throw，不会清空数组
 *   - current() 无需 fallback，直接返回栈顶（程序错误不可包容）
 *
 * 程序错误不可包容（code-standards 第5章）：空栈 pop 抛出错误。
 *
 * 模块边界：仅依赖 ./types.js，不引用 React/DOM。
 */

import type { IContextStack, StackFrame } from './types.js';

const DEFAULT_FRAME: StackFrame = { indent: 0, subgraphId: undefined };

export class ContextStack implements IContextStack {
  private readonly frames: StackFrame[] = [{ ...DEFAULT_FRAME }];

  current(): StackFrame {
    // 栈永不为空（构造函数初始化 + pop underflow 检查），直接返回栈顶
    // P3-3 清理：移除冗余 ?? DEFAULT_FRAME fallback（fallback 掩盖程序错误）
    return this.frames[this.frames.length - 1];
  }

  currentIndent(): string {
    return ' '.repeat(this.current().indent);
  }

  push(frame: StackFrame): void {
    this.frames.push(frame);
  }

  pop(): StackFrame {
    if (this.frames.length <= 1) {
      throw new Error(
        'ContextStack.pop: stack underflow — subgraph-close without matching subgraph-open',
      );
    }
    const frame = this.frames.pop();
    if (frame === undefined) {
      // 类型守卫：Array.prototype.pop() 返回 T | undefined，length > 1 保证非空但 TS 无法推断
      throw new Error(
        'ContextStack.pop: stack invariant violated — pop returned undefined',
      );
    }
    return frame;
  }

  depth(): number {
    return this.frames.length - 1;
  }
}
