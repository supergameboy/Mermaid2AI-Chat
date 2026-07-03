/**
 * B3.4 arrow-markers 单元测试
 *
 * 单一职责：验证 getArrowMarkerConfig 映射正确性 + SequenceArrowMarkers 组件渲染 9 个 marker
 *
 * 测试策略（设计文档 B3.4 marker 策略B）：
 *   - getArrowMarkerConfig：26 种箭头类型 → 9 个 marker + marker-end/marker-start 配置
 *   - central-connection 三种类型返回空对象（CentralConnectionRender 渲染圆形节点，不使用 marker）
 *   - 未知类型抛错（程序错误不可包容）
 *   - SequenceArrowMarkers 组件渲染 9 个 marker（5 现有 + 4 新增）
 *
 * 策略B（多类型共用 marker）：
 *   - solid/dotted 共用 marker，线型由 stroke-dasharray 控制
 *   - 正向箭头用 marker-end，反向箭头用 marker-start
 *   - 反向箭头 top/bottom 反转（对齐官方 mermaid sequenceRenderer.ts:606-624）
 */
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { getArrowMarkerConfig, SequenceArrowMarkers } from '@/sequence/arrow-markers.js';
import type { SequenceArrowType } from '@mermaid2aichat/serializer';

// ============================================================
// 1. getArrowMarkerConfig 映射测试
// ============================================================

describe('getArrowMarkerConfig', () => {
  describe('基本箭头（marker-end）', () => {
    it('solid-arrow → markerEnd=filled', () => {
      const config = getArrowMarkerConfig('solid-arrow');
      expect(config.markerEnd).toBe('url(#seq-arrow-filled)');
      expect(config.markerStart).toBeUndefined();
    });
    it('dotted-arrow → markerEnd=filled（策略B：solid/dotted 共用 marker）', () => {
      const config = getArrowMarkerConfig('dotted-arrow');
      expect(config.markerEnd).toBe('url(#seq-arrow-filled)');
      expect(config.markerStart).toBeUndefined();
    });
    it('solid-open → markerEnd=open', () => {
      const config = getArrowMarkerConfig('solid-open');
      expect(config.markerEnd).toBe('url(#seq-arrow-open)');
    });
    it('dotted-open → markerEnd=open', () => {
      const config = getArrowMarkerConfig('dotted-open');
      expect(config.markerEnd).toBe('url(#seq-arrow-open)');
    });
    it('solid-cross → markerEnd=cross', () => {
      const config = getArrowMarkerConfig('solid-cross');
      expect(config.markerEnd).toBe('url(#seq-arrow-cross)');
    });
    it('dotted-cross → markerEnd=cross', () => {
      const config = getArrowMarkerConfig('dotted-cross');
      expect(config.markerEnd).toBe('url(#seq-arrow-cross)');
    });
    it('solid-point → markerEnd=point', () => {
      const config = getArrowMarkerConfig('solid-point');
      expect(config.markerEnd).toBe('url(#seq-arrow-point)');
    });
    it('dotted-point → markerEnd=point', () => {
      const config = getArrowMarkerConfig('dotted-point');
      expect(config.markerEnd).toBe('url(#seq-arrow-point)');
    });
  });

  describe('双向箭头（marker-start + marker-end）', () => {
    it('bidirectional-solid → markerStart=bidirectional + markerEnd=filled', () => {
      const config = getArrowMarkerConfig('bidirectional-solid');
      expect(config.markerStart).toBe('url(#seq-arrow-bidirectional)');
      expect(config.markerEnd).toBe('url(#seq-arrow-filled)');
    });
    it('bidirectional-dotted → markerStart=bidirectional + markerEnd=filled（策略B）', () => {
      const config = getArrowMarkerConfig('bidirectional-dotted');
      expect(config.markerStart).toBe('url(#seq-arrow-bidirectional)');
      expect(config.markerEnd).toBe('url(#seq-arrow-filled)');
    });
  });

  describe('异步箭头-正向（marker-end）', () => {
    it('solid-top → markerEnd=solid-top', () => {
      const config = getArrowMarkerConfig('solid-top');
      expect(config.markerEnd).toBe('url(#seq-arrow-solid-top)');
      expect(config.markerStart).toBeUndefined();
    });
    it('solid-top-dotted → markerEnd=solid-top（策略B）', () => {
      const config = getArrowMarkerConfig('solid-top-dotted');
      expect(config.markerEnd).toBe('url(#seq-arrow-solid-top)');
    });
    it('solid-bottom → markerEnd=solid-bottom', () => {
      const config = getArrowMarkerConfig('solid-bottom');
      expect(config.markerEnd).toBe('url(#seq-arrow-solid-bottom)');
    });
    it('solid-bottom-dotted → markerEnd=solid-bottom', () => {
      const config = getArrowMarkerConfig('solid-bottom-dotted');
      expect(config.markerEnd).toBe('url(#seq-arrow-solid-bottom)');
    });
    it('stick-top → markerEnd=stick-top', () => {
      const config = getArrowMarkerConfig('stick-top');
      expect(config.markerEnd).toBe('url(#seq-arrow-stick-top)');
    });
    it('stick-top-dotted → markerEnd=stick-top', () => {
      const config = getArrowMarkerConfig('stick-top-dotted');
      expect(config.markerEnd).toBe('url(#seq-arrow-stick-top)');
    });
    it('stick-bottom → markerEnd=stick-bottom', () => {
      const config = getArrowMarkerConfig('stick-bottom');
      expect(config.markerEnd).toBe('url(#seq-arrow-stick-bottom)');
    });
    it('stick-bottom-dotted → markerEnd=stick-bottom', () => {
      const config = getArrowMarkerConfig('stick-bottom-dotted');
      expect(config.markerEnd).toBe('url(#seq-arrow-stick-bottom)');
    });
  });

  describe('异步箭头-反向（marker-start，top/bottom 反转）', () => {
    it('solid-arrow-top-reverse → markerStart=solid-bottom（top 反转）', () => {
      const config = getArrowMarkerConfig('solid-arrow-top-reverse');
      expect(config.markerStart).toBe('url(#seq-arrow-solid-bottom)');
      expect(config.markerEnd).toBeUndefined();
    });
    it('solid-arrow-top-reverse-dotted → markerStart=solid-bottom（策略B）', () => {
      const config = getArrowMarkerConfig('solid-arrow-top-reverse-dotted');
      expect(config.markerStart).toBe('url(#seq-arrow-solid-bottom)');
    });
    it('solid-arrow-bottom-reverse → markerStart=solid-top（bottom 反转）', () => {
      const config = getArrowMarkerConfig('solid-arrow-bottom-reverse');
      expect(config.markerStart).toBe('url(#seq-arrow-solid-top)');
    });
    it('solid-arrow-bottom-reverse-dotted → markerStart=solid-top', () => {
      const config = getArrowMarkerConfig('solid-arrow-bottom-reverse-dotted');
      expect(config.markerStart).toBe('url(#seq-arrow-solid-top)');
    });
    it('stick-arrow-top-reverse → markerStart=stick-bottom', () => {
      const config = getArrowMarkerConfig('stick-arrow-top-reverse');
      expect(config.markerStart).toBe('url(#seq-arrow-stick-bottom)');
    });
    it('stick-arrow-top-reverse-dotted → markerStart=stick-bottom', () => {
      const config = getArrowMarkerConfig('stick-arrow-top-reverse-dotted');
      expect(config.markerStart).toBe('url(#seq-arrow-stick-bottom)');
    });
    it('stick-arrow-bottom-reverse → markerStart=stick-top', () => {
      const config = getArrowMarkerConfig('stick-arrow-bottom-reverse');
      expect(config.markerStart).toBe('url(#seq-arrow-stick-top)');
    });
    it('stick-arrow-bottom-reverse-dotted → markerStart=stick-top', () => {
      const config = getArrowMarkerConfig('stick-arrow-bottom-reverse-dotted');
      expect(config.markerStart).toBe('url(#seq-arrow-stick-top)');
    });
  });

  describe('central-connection（圆形节点，不使用 marker）', () => {
    it('central-connection → 空对象', () => {
      const config = getArrowMarkerConfig('central-connection');
      expect(config.markerEnd).toBeUndefined();
      expect(config.markerStart).toBeUndefined();
    });
    it('central-connection-reverse → 空对象', () => {
      const config = getArrowMarkerConfig('central-connection-reverse');
      expect(config.markerEnd).toBeUndefined();
      expect(config.markerStart).toBeUndefined();
    });
    it('central-connection-dual → 空对象', () => {
      const config = getArrowMarkerConfig('central-connection-dual');
      expect(config.markerEnd).toBeUndefined();
      expect(config.markerStart).toBeUndefined();
    });
  });

  describe('未知类型应抛错', () => {
    it('unknown type → throw Error', () => {
      expect(() => getArrowMarkerConfig('unknown-type' as SequenceArrowType)).toThrow(
        /unknown messageType/,
      );
    });
  });

  describe('覆盖完整性验证（26 种箭头 + 3 种 central-connection = 29 种）', () => {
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

    it('每种类型都应返回有效配置（不抛错）', () => {
      for (const t of allTypes) {
        const config = getArrowMarkerConfig(t);
        // 至少有一个属性，或两个都 undefined（central-connection）
        expect(config).toBeDefined();
      }
    });
  });
});

// ============================================================
// 2. SequenceArrowMarkers 组件测试
// ============================================================

describe('SequenceArrowMarkers', () => {
  it('应渲染 9 个 marker（5 现有 + 4 新增）', () => {
    const { container } = render(<SequenceArrowMarkers />);
    const markers = container.querySelectorAll('marker');
    expect(markers).toHaveLength(9);
  });

  it('应包含 5 个现有 marker id', () => {
    const { container } = render(<SequenceArrowMarkers />);
    const ids = Array.from(container.querySelectorAll('marker')).map(m => m.id);
    expect(ids).toContain('seq-arrow-filled');
    expect(ids).toContain('seq-arrow-open');
    expect(ids).toContain('seq-arrow-cross');
    expect(ids).toContain('seq-arrow-point');
    expect(ids).toContain('seq-arrow-bidirectional');
  });

  it('应包含 4 个新增 marker id', () => {
    const { container } = render(<SequenceArrowMarkers />);
    const ids = Array.from(container.querySelectorAll('marker')).map(m => m.id);
    expect(ids).toContain('seq-arrow-solid-top');
    expect(ids).toContain('seq-arrow-solid-bottom');
    expect(ids).toContain('seq-arrow-stick-top');
    expect(ids).toContain('seq-arrow-stick-bottom');
  });

  describe('4 个新增 marker 的 SVG 属性（对齐官方 svgDraw.js）', () => {
    it('seq-arrow-solid-top: path d + refX/refY + orient', () => {
      const { container } = render(<SequenceArrowMarkers />);
      const marker = container.querySelector('#seq-arrow-solid-top');
      expect(marker).not.toBeNull();
      const path = marker?.querySelector('path');
      expect(path).not.toBeNull();
      expect(path?.getAttribute('d')).toBe('M 0 0 L 10 8 L 0 8 z');
      expect(marker?.getAttribute('refX')).toBe('7.9');
      expect(marker?.getAttribute('refY')).toBe('7.25');
      expect(marker?.getAttribute('orient')).toBe('auto-start-reverse');
    });

    it('seq-arrow-solid-bottom: path d + refX/refY', () => {
      const { container } = render(<SequenceArrowMarkers />);
      const marker = container.querySelector('#seq-arrow-solid-bottom');
      const path = marker?.querySelector('path');
      expect(path?.getAttribute('d')).toBe('M 0 0 L 10 0 L 0 8 z');
      expect(marker?.getAttribute('refX')).toBe('7.9');
      expect(marker?.getAttribute('refY')).toBe('0.75');
    });

    it('seq-arrow-stick-top: path d + stroke + fill=none', () => {
      const { container } = render(<SequenceArrowMarkers />);
      const marker = container.querySelector('#seq-arrow-stick-top');
      const path = marker?.querySelector('path');
      expect(path?.getAttribute('d')).toBe('M 0 0 L 7 7');
      expect(path?.getAttribute('style')).toContain('var(--seq-arrow-color)');
      expect(path?.getAttribute('fill')).toBe('none');
    });

    it('seq-arrow-stick-bottom: path d + stroke + fill=none', () => {
      const { container } = render(<SequenceArrowMarkers />);
      const marker = container.querySelector('#seq-arrow-stick-bottom');
      const path = marker?.querySelector('path');
      expect(path?.getAttribute('d')).toBe('M 0 7 L 7 0');
      expect(path?.getAttribute('style')).toContain('var(--seq-arrow-color)');
      expect(path?.getAttribute('fill')).toBe('none');
    });
  });
});
