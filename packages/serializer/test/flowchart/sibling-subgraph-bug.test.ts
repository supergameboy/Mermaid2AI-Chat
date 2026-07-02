/**
 * 平级 subgraph bug 复现测试
 *
 * 现象：解析平级 subgraph 时，所有 subgraph 被错误识别为嵌套结构
 * 根因：RecognizerCollector.addSubGraph 把 this.blocks（累积全部 block）当作当前 subgraph 的 childBlocks
 */

import { describe, it, expect } from 'vitest';
import { parseMermaid } from '../../src/parse-dispatcher.js';
import { serializeMermaid } from '../../src/serialize-dispatcher.js';
import type { GraphCanvasState } from '../../src/types.js';

function parse(code: string): GraphCanvasState {
  const result = parseMermaid(code);
  expect(result.success).toBe(true);
  return result.canvas as GraphCanvasState;
}

describe('平级 subgraph bug 复现', () => {
  it('两个平级 subgraph 应该都是顶层（parentId === undefined）', () => {
    const code = `flowchart TB
    subgraph A["A"]
      X[X]
    end
    subgraph B["B"]
      Y[Y]
    end`;

    const canvas = parse(code);

    const subgraphA = canvas.nodes.find((n) => n.id === 'A');
    const subgraphB = canvas.nodes.find((n) => n.id === 'B');

    expect(subgraphA).toBeDefined();
    expect(subgraphB).toBeDefined();
    // 关键断言：A 和 B 都应该是顶层 subgraph
    expect(subgraphA?.parentId).toBeUndefined();
    expect(subgraphB?.parentId).toBeUndefined();
  });

  it('三个平级 subgraph 应该都是顶层', () => {
    const code = `flowchart TB
    subgraph A["A"]
      X1[X1]
    end
    subgraph B["B"]
      X2[X2]
    end
    subgraph C["C"]
      X3[X3]
    end`;

    const canvas = parse(code);

    const subgraphA = canvas.nodes.find((n) => n.id === 'A');
    const subgraphB = canvas.nodes.find((n) => n.id === 'B');
    const subgraphC = canvas.nodes.find((n) => n.id === 'C');

    expect(subgraphA?.parentId).toBeUndefined();
    expect(subgraphB?.parentId).toBeUndefined();
    expect(subgraphC?.parentId).toBeUndefined();
  });

  it('round-trip 后应保持平级结构（B 不嵌套在 A 内）', () => {
    const code = `flowchart TB
    subgraph A["A"]
      X[X]
    end
    subgraph B["B"]
      Y[Y]
    end`;

    const canvas = parse(code);
    const serializeResult = serializeMermaid(canvas);
    expect(serializeResult.errors).toEqual([]);

    const serialized = serializeResult.mermaid;
    const lines = serialized.split('\n');

    const aOpenIdx = lines.findIndex((l) => l.includes('subgraph A'));
    const bOpenIdx = lines.findIndex((l) => l.includes('subgraph B'));
    expect(aOpenIdx).toBeGreaterThanOrEqual(0);
    expect(bOpenIdx).toBeGreaterThanOrEqual(0);

    // 找 A 的 close（A open 之后第一个 'end'）
    let aCloseIdx = -1;
    for (let i = aOpenIdx + 1; i < lines.length; i++) {
      if (lines[i].trim() === 'end') {
        aCloseIdx = i;
        break;
      }
    }
    expect(aCloseIdx).toBeGreaterThanOrEqual(0);

    // B 应该在 A 关闭之后（平级），而不是在 A 内部（嵌套）
    expect(bOpenIdx).toBeGreaterThan(aCloseIdx);
  });

  it('嵌套 subgraph 应该正确保持嵌套（回归保护）', () => {
    const code = `flowchart TB
    subgraph A["A"]
      subgraph B["B"]
        Y[Y]
      end
    end`;

    const canvas = parse(code);

    const subgraphA = canvas.nodes.find((n) => n.id === 'A');
    const subgraphB = canvas.nodes.find((n) => n.id === 'B');

    expect(subgraphA?.parentId).toBeUndefined();
    expect(subgraphB?.parentId).toBe('A');
  });
});
