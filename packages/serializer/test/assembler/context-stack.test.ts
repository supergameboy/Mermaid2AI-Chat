/**
 * ContextStack 单元测试 — 显式栈 LIFO 校验 + 栈非空不变式
 *
 * 设计文档：docs/design/fractal-design-20260703-classDiagram重构/...-模块3-装配器.md
 * 阶段：M3 重构 L2-6（FlowchartAssembler 重构回归测试 + baseAssembler 测试补充）
 *
 * 覆盖范围：
 *   - 初始状态：depth()=0，current() 返回默认帧 {indent:0, scopeId:undefined}
 *   - push + pop：正确压入弹出，depth() 不含默认帧
 *   - currentIndent()：返回 ' '.repeat(current().indent)
 *   - pop underflow：栈深度 0 时 pop → throw 程序错误（程序错误不可包容）
 *
 * 设计决策2（显式 ContextStack）：栈永不为空（构造函数初始化默认帧 + pop underflow 检查），
 * current() 无需 fallback，直接返回栈顶（P3-3 清理移除冗余 ?? DEFAULT_FRAME）。
 */
import { describe, it, expect } from 'vitest';
import { ContextStack } from '../../src/assembler/context-stack.js';
import type { StackFrame } from '../../src/assembler/types.js';

describe('ContextStack', () => {
  describe('初始状态', () => {
    it('should initialize with depth 0（默认帧不计入深度）', () => {
      const stack = new ContextStack<string>();
      expect(stack.depth()).toBe(0);
    });

    it('should return default frame {indent:0, scopeId:undefined} from current()', () => {
      const stack = new ContextStack<string>();
      const frame = stack.current();
      expect(frame).toEqual({ indent: 0, scopeId: undefined });
    });

    it('should return empty string from currentIndent() when depth is 0', () => {
      const stack = new ContextStack<string>();
      expect(stack.currentIndent()).toBe('');
    });
  });

  describe('push + pop', () => {
    it('should increase depth after push', () => {
      const stack = new ContextStack<string>();
      stack.push({ indent: 2, scopeId: 'A' });
      expect(stack.depth()).toBe(1);
    });

    it('should return pushed frame from current() after push', () => {
      const stack = new ContextStack<string>();
      const frame: StackFrame<string> = { indent: 2, scopeId: 'subgraph-A' };
      stack.push(frame);
      expect(stack.current()).toBe(frame);
    });

    it('should return pushed frame from pop()', () => {
      const stack = new ContextStack<string>();
      const frame: StackFrame<string> = { indent: 2, scopeId: 'ns-A' };
      stack.push(frame);
      const popped = stack.pop();
      expect(popped).toBe(frame);
    });

    it('should decrease depth after pop', () => {
      const stack = new ContextStack<string>();
      stack.push({ indent: 2, scopeId: 'A' });
      stack.pop();
      expect(stack.depth()).toBe(0);
    });

    it('should return default frame from current() after popping all pushed frames', () => {
      const stack = new ContextStack<string>();
      stack.push({ indent: 2, scopeId: 'A' });
      stack.push({ indent: 4, scopeId: 'B' });
      stack.pop();
      stack.pop();
      expect(stack.current()).toEqual({ indent: 0, scopeId: undefined });
    });

    it('should support multiple push/pop in LIFO order', () => {
      const stack = new ContextStack<string>();
      stack.push({ indent: 2, scopeId: 'A' });
      stack.push({ indent: 4, scopeId: 'B' });
      stack.push({ indent: 6, scopeId: 'C' });
      expect(stack.depth()).toBe(3);
      expect(stack.pop().scopeId).toBe('C');
      expect(stack.pop().scopeId).toBe('B');
      expect(stack.pop().scopeId).toBe('A');
      expect(stack.depth()).toBe(0);
    });
  });

  describe('currentIndent', () => {
    it('should return 2-space indent when current frame indent is 2', () => {
      const stack = new ContextStack<string>();
      stack.push({ indent: 2, scopeId: 'A' });
      expect(stack.currentIndent()).toBe('  ');
    });

    it('should return 4-space indent for nested frame', () => {
      const stack = new ContextStack<string>();
      stack.push({ indent: 2, scopeId: 'A' });
      stack.push({ indent: 4, scopeId: 'B' });
      expect(stack.currentIndent()).toBe('    ');
    });
  });

  describe('pop underflow — 程序错误不可包容', () => {
    it('should throw when popping empty stack (depth 0)', () => {
      const stack = new ContextStack<string>();
      expect(() => stack.pop()).toThrow(/stack underflow/);
    });

    it('should throw when popping after all frames already popped', () => {
      const stack = new ContextStack<string>();
      stack.push({ indent: 2, scopeId: 'A' });
      stack.pop();
      expect(() => stack.pop()).toThrow(/stack underflow/);
    });

    it('should preserve stack state after underflow throw (栈非空不变式)', () => {
      const stack = new ContextStack<string>();
      expect(() => stack.pop()).toThrow();
      // 栈仍可用（默认帧未被清空）
      expect(stack.depth()).toBe(0);
      expect(stack.current()).toEqual({ indent: 0, scopeId: undefined });
    });
  });

  describe('泛型化 TScopeId', () => {
    it('should support string scopeId (默认)', () => {
      const stack = new ContextStack<string>();
      stack.push({ indent: 2, scopeId: 'subgraph-A' });
      expect(stack.current().scopeId).toBe('subgraph-A');
    });

    it('should support number scopeId', () => {
      const stack = new ContextStack<number>();
      stack.push({ indent: 2, scopeId: 42 });
      expect(stack.current().scopeId).toBe(42);
    });

    it('should preserve undefined scopeId at top level', () => {
      const stack = new ContextStack<string>();
      expect(stack.current().scopeId).toBeUndefined();
    });
  });
});
