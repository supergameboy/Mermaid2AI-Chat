/**
 * B3.4 central-connection-render 单元测试 — Red 阶段失败测试
 *
 * 单一职责：验证 deriveCentralConnectionType 派生 + CentralConnectionRender 组件渲染
 *
 * 测试策略（设计文档 B3.4 central-connection 部分 v11）：
 *   - deriveCentralConnectionType：3 种 central-connection 类型 → 'forward'/'reverse'/'dual'，其他 26 种 → null
 *   - CentralConnectionRender：forward 在 toX 画 1 圆、reverse 在 fromX 画 1 圆、dual 在 fromX+toX 各画 1 圆（共 2 圆）
 *   - 圆形 SVG 属性：r=5、fill=#333（默认）/ #1890ff（selected）、stroke=none
 *   - 渲染顺序对齐官方 sequenceRenderer.ts:368-371（dual 先 from 后 to）
 *   - 自环边界场景（fromX === toX）：三种类型渲染正确，不抛错
 *
 * Red 阶段说明：
 *   - central-connection-render.tsx 尚未创建，导入会失败
 *   - Green 阶段创建 central-connection-render.tsx 后，编译通过 + 测试通过
 */
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import {
  deriveCentralConnectionType,
  CentralConnectionRender,
} from '@/sequence/central-connection-render.js';
import type { SequenceArrowType } from '@mermaid2aichat/serializer';

// ============================================================
// 1. deriveCentralConnectionType 派生测试
// ============================================================

describe('deriveCentralConnectionType', () => {
  describe('central-connection 三种类型', () => {
    it("central-connection → 'forward'", () => {
      expect(deriveCentralConnectionType('central-connection')).toBe('forward');
    });

    it("central-connection-reverse → 'reverse'", () => {
      expect(deriveCentralConnectionType('central-connection-reverse')).toBe('reverse');
    });

    it("central-connection-dual → 'dual'", () => {
      expect(deriveCentralConnectionType('central-connection-dual')).toBe('dual');
    });
  });

  describe('其他 26 种 SequenceArrowType → null', () => {
    // 8 基本箭头
    it('solid-arrow → null', () => {
      expect(deriveCentralConnectionType('solid-arrow')).toBeNull();
    });
    it('dotted-arrow → null', () => {
      expect(deriveCentralConnectionType('dotted-arrow')).toBeNull();
    });
    it('solid-open → null', () => {
      expect(deriveCentralConnectionType('solid-open')).toBeNull();
    });
    it('dotted-open → null', () => {
      expect(deriveCentralConnectionType('dotted-open')).toBeNull();
    });
    it('solid-cross → null', () => {
      expect(deriveCentralConnectionType('solid-cross')).toBeNull();
    });
    it('dotted-cross → null', () => {
      expect(deriveCentralConnectionType('dotted-cross')).toBeNull();
    });
    it('solid-point → null', () => {
      expect(deriveCentralConnectionType('solid-point')).toBeNull();
    });
    it('dotted-point → null', () => {
      expect(deriveCentralConnectionType('dotted-point')).toBeNull();
    });

    // 2 双向
    it('bidirectional-solid → null', () => {
      expect(deriveCentralConnectionType('bidirectional-solid')).toBeNull();
    });
    it('bidirectional-dotted → null', () => {
      expect(deriveCentralConnectionType('bidirectional-dotted')).toBeNull();
    });

    // 4 异步实线
    it('solid-top → null', () => {
      expect(deriveCentralConnectionType('solid-top')).toBeNull();
    });
    it('solid-bottom → null', () => {
      expect(deriveCentralConnectionType('solid-bottom')).toBeNull();
    });
    it('stick-top → null', () => {
      expect(deriveCentralConnectionType('stick-top')).toBeNull();
    });
    it('stick-bottom → null', () => {
      expect(deriveCentralConnectionType('stick-bottom')).toBeNull();
    });

    // 4 异步点线
    it('solid-top-dotted → null', () => {
      expect(deriveCentralConnectionType('solid-top-dotted')).toBeNull();
    });
    it('solid-bottom-dotted → null', () => {
      expect(deriveCentralConnectionType('solid-bottom-dotted')).toBeNull();
    });
    it('stick-top-dotted → null', () => {
      expect(deriveCentralConnectionType('stick-top-dotted')).toBeNull();
    });
    it('stick-bottom-dotted → null', () => {
      expect(deriveCentralConnectionType('stick-bottom-dotted')).toBeNull();
    });

    // 4 反向异步实线
    it('solid-arrow-top-reverse → null', () => {
      expect(deriveCentralConnectionType('solid-arrow-top-reverse')).toBeNull();
    });
    it('solid-arrow-bottom-reverse → null', () => {
      expect(deriveCentralConnectionType('solid-arrow-bottom-reverse')).toBeNull();
    });
    it('stick-arrow-top-reverse → null', () => {
      expect(deriveCentralConnectionType('stick-arrow-top-reverse')).toBeNull();
    });
    it('stick-arrow-bottom-reverse → null', () => {
      expect(deriveCentralConnectionType('stick-arrow-bottom-reverse')).toBeNull();
    });

    // 4 反向异步点线
    it('solid-arrow-top-reverse-dotted → null', () => {
      expect(deriveCentralConnectionType('solid-arrow-top-reverse-dotted')).toBeNull();
    });
    it('solid-arrow-bottom-reverse-dotted → null', () => {
      expect(deriveCentralConnectionType('solid-arrow-bottom-reverse-dotted')).toBeNull();
    });
    it('stick-arrow-top-reverse-dotted → null', () => {
      expect(deriveCentralConnectionType('stick-arrow-top-reverse-dotted')).toBeNull();
    });
    it('stick-arrow-bottom-reverse-dotted → null', () => {
      expect(deriveCentralConnectionType('stick-arrow-bottom-reverse-dotted')).toBeNull();
    });
  });

  describe('覆盖完整性验证', () => {
    // 全部 29 种 SequenceArrowType（与 arrow-markers.test.tsx 一致，确保派生函数覆盖完整）
    const allTypes: SequenceArrowType[] = [
      // 8 基本箭头
      'solid-arrow', 'dotted-arrow', 'solid-open', 'dotted-open',
      'solid-cross', 'dotted-cross', 'solid-point', 'dotted-point',
      // 2 双向
      'bidirectional-solid', 'bidirectional-dotted',
      // 4 异步实线
      'solid-top', 'solid-bottom', 'stick-top', 'stick-bottom',
      // 4 异步点线
      'solid-top-dotted', 'solid-bottom-dotted', 'stick-top-dotted', 'stick-bottom-dotted',
      // 4 反向异步实线
      'solid-arrow-top-reverse', 'solid-arrow-bottom-reverse',
      'stick-arrow-top-reverse', 'stick-arrow-bottom-reverse',
      // 4 反向异步点线
      'solid-arrow-top-reverse-dotted', 'solid-arrow-bottom-reverse-dotted',
      'stick-arrow-top-reverse-dotted', 'stick-arrow-bottom-reverse-dotted',
      // 3 central-connection
      'central-connection', 'central-connection-reverse', 'central-connection-dual',
    ];

    it('应覆盖全部 29 种 SequenceArrowType', () => {
      expect(allTypes).toHaveLength(29);
    });

    it('3 种 central-connection 类型应返回非 null 值', () => {
      const centralTypes = allTypes.filter(t => deriveCentralConnectionType(t) !== null);
      expect(centralTypes).toHaveLength(3);
      expect(centralTypes).toEqual([
        'central-connection',
        'central-connection-reverse',
        'central-connection-dual',
      ]);
    });

    it('其他 26 种类型应返回 null', () => {
      const nonCentralTypes = allTypes.filter(t => !t.startsWith('central-connection'));
      expect(nonCentralTypes).toHaveLength(26);
      for (const t of nonCentralTypes) {
        expect(deriveCentralConnectionType(t)).toBeNull();
      }
    });
  });
});

// ============================================================
// 2. CentralConnectionRender 组件测试
// ============================================================

describe('CentralConnectionRender', () => {
  describe('forward 类型（在 toX 位置渲染 1 个圆形）', () => {
    it('应在 toX 位置渲染 1 个 circle', () => {
      const { container } = render(
        <CentralConnectionRender
          fromX={100}
          toX={300}
          y={150}
          type="forward"
          selected={false}
        />,
      );

      const circles = container.querySelectorAll('circle');
      expect(circles).toHaveLength(1);
      expect(circles[0]).toHaveAttribute('cx', '300');
      expect(circles[0]).toHaveAttribute('cy', '150');
    });
  });

  describe('reverse 类型（在 fromX 位置渲染 1 个圆形）', () => {
    it('应在 fromX 位置渲染 1 个 circle', () => {
      const { container } = render(
        <CentralConnectionRender
          fromX={100}
          toX={300}
          y={150}
          type="reverse"
          selected={false}
        />,
      );

      const circles = container.querySelectorAll('circle');
      expect(circles).toHaveLength(1);
      expect(circles[0]).toHaveAttribute('cx', '100');
      expect(circles[0]).toHaveAttribute('cy', '150');
    });
  });

  describe('dual 类型（在 fromX + toX 各渲染 1 个圆形，共 2 个）', () => {
    it('应渲染 2 个 circle（一个在 fromX，一个在 toX）', () => {
      const { container } = render(
        <CentralConnectionRender
          fromX={100}
          toX={300}
          y={150}
          type="dual"
          selected={false}
        />,
      );

      const circles = container.querySelectorAll('circle');
      expect(circles).toHaveLength(2);
      // 渲染顺序对齐官方 sequenceRenderer.ts:368-371：先 from 后 to
      expect(circles[0]).toHaveAttribute('cx', '100');
      expect(circles[1]).toHaveAttribute('cx', '300');
    });
  });

  describe('圆形 SVG 属性', () => {
    it('r=5（对齐官方 sequenceRenderer.ts:322 r: 5）', () => {
      const { container } = render(
        <CentralConnectionRender
          fromX={100}
          toX={300}
          y={150}
          type="forward"
          selected={false}
        />,
      );

      const circle = container.querySelector('circle');
      expect(circle).toHaveAttribute('r', '5');
    });

    it('默认 fill=#333（与消息线 stroke 颜色一致）', () => {
      const { container } = render(
        <CentralConnectionRender
          fromX={100}
          toX={300}
          y={150}
          type="forward"
          selected={false}
        />,
      );

      const circle = container.querySelector('circle');
      expect(circle?.getAttribute('style')).toContain('var(--seq-central-circle-fill)');
    });

    it('stroke=none（不描边，对齐官方渲染视觉）', () => {
      const { container } = render(
        <CentralConnectionRender
          fromX={100}
          toX={300}
          y={150}
          type="forward"
          selected={false}
        />,
      );

      const circle = container.querySelector('circle');
      expect(circle).toHaveAttribute('stroke', 'none');
    });

    it('不应设置 width/height 属性（P3-NEW-3：SVG circle 用 r 定义大小）', () => {
      const { container } = render(
        <CentralConnectionRender
          fromX={100}
          toX={300}
          y={150}
          type="forward"
          selected={false}
        />,
      );

      const circle = container.querySelector('circle');
      // width/height 对 SVG circle 无意义，不应设置
      expect(circle).not.toHaveAttribute('width');
      expect(circle).not.toHaveAttribute('height');
    });
  });

  describe('selected 状态（P1-NEW-4：selected 时 fill 改为 #1890ff）', () => {
    it('selected=false 时 fill=#333', () => {
      const { container } = render(
        <CentralConnectionRender
          fromX={100}
          toX={300}
          y={150}
          type="forward"
          selected={false}
        />,
      );

      const circle = container.querySelector('circle');
      expect(circle?.getAttribute('style')).toContain('var(--seq-central-circle-fill)');
    });

    it('selected=true 时 fill=#1890ff（与消息线 selected 颜色一致）', () => {
      const { container } = render(
        <CentralConnectionRender
          fromX={100}
          toX={300}
          y={150}
          type="forward"
          selected={true}
        />,
      );

      const circle = container.querySelector('circle');
      expect(circle?.getAttribute('style')).toContain('var(--seq-central-circle-selected-fill)');
    });

    it('dual 类型 selected=true 时两个圆都使用 #1890ff', () => {
      const { container } = render(
        <CentralConnectionRender
          fromX={100}
          toX={300}
          y={150}
          type="dual"
          selected={true}
        />,
      );

      const circles = container.querySelectorAll('circle');
      expect(circles).toHaveLength(2);
      expect(circles[0]?.getAttribute('style')).toContain('var(--seq-central-circle-selected-fill)');
      expect(circles[1]?.getAttribute('style')).toContain('var(--seq-central-circle-selected-fill)');
    });
  });

  describe('自环边界场景（fromX === toX，不抛错）', () => {
    it('forward 自环：在 toX 位置渲染 1 个圆形（与 fromX 重叠）', () => {
      const { container } = render(
        <CentralConnectionRender
          fromX={175}
          toX={175}
          y={150}
          type="forward"
          selected={false}
        />,
      );

      const circles = container.querySelectorAll('circle');
      expect(circles).toHaveLength(1);
      expect(circles[0]).toHaveAttribute('cx', '175');
    });

    it('reverse 自环：在 fromX 位置渲染 1 个圆形（与 toX 重叠）', () => {
      const { container } = render(
        <CentralConnectionRender
          fromX={175}
          toX={175}
          y={150}
          type="reverse"
          selected={false}
        />,
      );

      const circles = container.querySelectorAll('circle');
      expect(circles).toHaveLength(1);
      expect(circles[0]).toHaveAttribute('cx', '175');
    });

    it('dual 自环：渲染 2 个圆（两圆位置完全重叠，视觉上为一个圆）', () => {
      const { container } = render(
        <CentralConnectionRender
          fromX={175}
          toX={175}
          y={150}
          type="dual"
          selected={false}
        />,
      );

      const circles = container.querySelectorAll('circle');
      // dual 类型渲染 2 个圆，即使位置重叠（视觉边界场景可接受，不抛错）
      expect(circles).toHaveLength(2);
      expect(circles[0]).toHaveAttribute('cx', '175');
      expect(circles[1]).toHaveAttribute('cx', '175');
    });
  });

  describe('渲染顺序（对齐官方 sequenceRenderer.ts:368-371）', () => {
    it('dual 类型：先渲染 fromX 圆，后渲染 toX 圆（注释、JSX、官方源码三者一致）', () => {
      const { container } = render(
        <CentralConnectionRender
          fromX={100}
          toX={300}
          y={150}
          type="dual"
          selected={false}
        />,
      );

      const circles = container.querySelectorAll('circle');
      expect(circles).toHaveLength(2);
      // P3-1 修复：先 from 后 to（对齐官方 sequenceRenderer.ts:368-371）
      expect(circles[0]).toHaveAttribute('cx', '100');
      expect(circles[1]).toHaveAttribute('cx', '300');
    });
  });
});
