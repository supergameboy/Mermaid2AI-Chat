/**
 * findStartNode 单元测试 — 流程图逻辑起点节点查找
 *
 * 验证 findStartNode 在各种场景下正确返回逻辑起点节点：
 *   - 无入边的顶层节点为起点
 *   - fallback：循环图 → 第一个顶层节点
 *   - fallback：全嵌套 → nodes[0]
 *   - 空画布 → undefined
 *
 * 单一职责：验证 findStartNode 的节点选择算法
 */
import { describe, it, expect } from 'vitest';
import { findStartNode } from '@/graph-canvas-helpers';
import type { MermaidNode, MermaidEdge, MermaidShapeType } from '@mermaid2aichat/serializer';

/** 构造普通 rect 节点 */
function makeNode(id: string, parentId?: string): MermaidNode {
  return {
    id,
    position: { x: 0, y: 0 },
    data: { shape: 'rect' as MermaidShapeType, label: id },
    parentId,
  };
}

/** 构造 subgraph 节点 */
function makeSubgraph(id: string, parentId?: string): MermaidNode {
  return {
    id,
    position: { x: 0, y: 0 },
    data: { isSubgraph: true, label: id },
    parentId,
  };
}

/** 构造箭头边 */
function makeEdge(source: string, target: string): MermaidEdge {
  return {
    id: `${source}-${target}`,
    source,
    target,
    data: { edgeStyle: 'arrow' },
  };
}

describe('findStartNode - 流程图逻辑起点查找', () => {
  it('空画布返回 undefined', () => {
    expect(findStartNode([], [])).toBeUndefined();
  });

  it('单节点（无边）：返回该节点', () => {
    const nodes = [makeNode('A')];
    expect(findStartNode(nodes, [])?.id).toBe('A');
  });

  it('线性链 A → B → C：返回 A（无入边的顶层节点）', () => {
    const nodes = [makeNode('A'), makeNode('B'), makeNode('C')];
    const edges = [makeEdge('A', 'B'), makeEdge('B', 'C')];
    expect(findStartNode(nodes, edges)?.id).toBe('A');
  });

  it('多起点：A → B, C → D，返回第一个无入边节点（A）', () => {
    const nodes = [makeNode('A'), makeNode('B'), makeNode('C'), makeNode('D')];
    const edges = [makeEdge('A', 'B'), makeEdge('C', 'D')];
    expect(findStartNode(nodes, edges)?.id).toBe('A');
  });

  it('中间节点为起点：B → A → C，A 有入边，B 无入边，返回 B', () => {
    const nodes = [makeNode('A'), makeNode('B'), makeNode('C')];
    const edges = [makeEdge('B', 'A'), makeEdge('A', 'C')];
    expect(findStartNode(nodes, edges)?.id).toBe('B');
  });

  it('循环图 A → B → A：所有顶层节点都有入边，fallback 到第一个顶层节点', () => {
    const nodes = [makeNode('A'), makeNode('B')];
    const edges = [makeEdge('A', 'B'), makeEdge('B', 'A')];
    expect(findStartNode(nodes, edges)?.id).toBe('A');
  });

  it('自环 A → A：A 有入边（自环），fallback 到第一个顶层节点', () => {
    const nodes = [makeNode('A'), makeNode('B')];
    const edges = [makeEdge('A', 'A')];
    // A 有入边（自环），B 无入边 → 返回 B
    expect(findStartNode(nodes, edges)?.id).toBe('B');
  });

  it('subgraph 有入边时跳过：顶层 subgraph 有入边，返回无入边的顶层普通节点', () => {
    const nodes = [
      makeSubgraph('sg'),
      makeNode('A', 'sg'),
      makeNode('B', 'sg'),
      makeNode('C'), // 顶层节点，无入边
    ];
    const edges = [makeEdge('A', 'B'), makeEdge('C', 'sg')]; // sg 有入边
    // 顶层节点：sg, C；sg 有入边（C→sg），C 无入边 → 返回 C
    expect(findStartNode(nodes, edges)?.id).toBe('C');
  });

  it('subgraph 无入边时作为起点：顶层 subgraph 无入边，返回该 subgraph', () => {
    const nodes = [
      makeSubgraph('sg'),
      makeNode('A', 'sg'),
      makeNode('B', 'sg'),
      makeNode('C'), // 顶层节点，无入边
    ];
    const edges = [makeEdge('A', 'B')];
    // 顶层节点：sg, C；都无入边 → 返回 sg（数组顺序第一个）
    expect(findStartNode(nodes, edges)?.id).toBe('sg');
  });

  it('全嵌套（所有节点在 subgraph 内）：fallback 到 nodes[0]', () => {
    const nodes = [
      makeSubgraph('sg'),
      makeNode('A', 'sg'),
      makeNode('B', 'sg'),
    ];
    const edges = [makeEdge('A', 'B')];
    // 无顶层节点 → fallback 到 nodes[0] = 'sg'
    expect(findStartNode(nodes, edges)?.id).toBe('sg');
  });

  it('subgraph 作为顶层起点：顶层 subgraph 无入边时返回该 subgraph', () => {
    const nodes = [
      makeSubgraph('sg1'),
      makeNode('A', 'sg1'),
      makeSubgraph('sg2'),
      makeNode('B', 'sg2'),
    ];
    const edges = [makeEdge('A', 'B')];
    // sg1 和 sg2 都是顶层，都无入边 → 返回 sg1（第一个）
    expect(findStartNode(nodes, edges)?.id).toBe('sg1');
  });

  it('顶层节点顺序保持数组顺序：第一个无入边节点胜出', () => {
    const nodes = [makeNode('X'), makeNode('Y'), makeNode('Z')];
    const edges = [makeEdge('X', 'Z'), makeEdge('Y', 'Z')];
    // X 和 Y 都无入边，X 在前 → 返回 X
    expect(findStartNode(nodes, edges)?.id).toBe('X');
  });

  it('全部顶层节点都有入边的非循环图（多源汇入）：fallback 到第一个顶层节点', () => {
    // 场景：A → C, B → C，但 C 是唯一的顶层节点且有两个入边
    // 此场景下 C 是顶层且有入边，无其他顶层 → fallback 到 C
    const nodes = [makeNode('C')];
    const edges = [makeEdge('A', 'C'), makeEdge('B', 'C')];
    // A 和 B 不在 nodes 中（只有 C），C 是唯一顶层且有入边 → fallback 到 C
    expect(findStartNode(nodes, edges)?.id).toBe('C');
  });
});
