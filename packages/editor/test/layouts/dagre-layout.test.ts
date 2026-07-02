/**
 * dagre-layout 单元测试 — 方向切换后 subgraph 尺寸正确性
 *
 * 验证 bug：切换图方向后，节点的连线异常的长
 * 根因：getNodeSize 对 subgraph 复用旧布局 node.width/height 作为 dagre 初始尺寸，
 *       dagre compound「只扩张不收缩」导致旧方向的大尺寸成为新方向下限。
 * 修复：getNodeSize 对 subgraph 始终返回 SUBGRAPH_DEFAULT_WIDTH/HEIGHT。
 *
 * 单一职责：验证 layoutWithDagre 在方向切换场景下 subgraph 输出尺寸正确
 */
import { describe, it, expect } from 'vitest';
import { layoutWithDagre } from '@/layouts/dagre-layout';
import type {
  MermaidNode,
  MermaidEdge,
  FlowchartDirection,
  MermaidShapeType,
} from '@mermaid2aichat/serializer';

// ============================================================
// 辅助构造函数
// ============================================================

/** 构造普通 rect 节点 */
function makeRectNode(
  id: string,
  label: string,
  parentId?: string,
): MermaidNode {
  return {
    id,
    position: { x: 0, y: 0 },
    data: { shape: 'rect' as MermaidShapeType, label },
    parentId,
  };
}

/** 构造 subgraph 节点 */
function makeSubgraphNode(
  id: string,
  label: string,
  opts: { width?: number; height?: number; parentId?: string } = {},
): MermaidNode {
  return {
    id,
    type: 'subgraph',
    position: { x: 0, y: 0 },
    data: { isSubgraph: true, label },
    parentId: opts.parentId,
    width: opts.width,
    height: opts.height,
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

/** 从布局结果中取出 subgraph 节点 */
function getSubgraph(nodes: MermaidNode[], id: string): MermaidNode {
  const sg = nodes.find((n) => n.id === id);
  if (!sg) throw new Error(`subgraph ${id} not found`);
  return sg;
}

// ============================================================
// 测试
// ============================================================

describe('layoutWithDagre - 方向切换 subgraph 尺寸', () => {
  it('subgraph 携带极端旧 width/height 时，LR 布局输出不应被旧值锁定', () => {
    // 模拟方向切换：subgraph 携带上一次 TB 布局的极端大尺寸
    // 修复前：getNodeSize 返回 9999 → dagre 初始 9999 → 输出 9999（BUG）
    // 修复后：getNodeSize 返回默认 300 → dagre 从 300 扩张到子节点包围盒（正确）
    const nodes: MermaidNode[] = [
      makeSubgraphNode('sg', 'SG', { width: 9999, height: 9999 }),
      makeRectNode('A', 'A', 'sg'),
      makeRectNode('B', 'B', 'sg'),
    ];
    const edges: MermaidEdge[] = [makeEdge('A', 'B')];

    const result = layoutWithDagre(nodes, edges, 'LR');
    const sg = getSubgraph(result.nodes, 'sg');

    // 核心断言：输出尺寸不应被旧值 9999 锁定
    expect(sg.width).toBeLessThan(1000);
    expect(sg.height).toBeLessThan(1000);
    // 应基于子节点包围盒 + padding，远小于 9999
    expect(sg.width).toBeGreaterThan(0);
    expect(sg.height).toBeGreaterThan(0);
  });

  it('subgraph 携带极端旧 width/height 时，TB 布局输出不应被旧值锁定', () => {
    const nodes: MermaidNode[] = [
      makeSubgraphNode('sg', 'SG', { width: 9999, height: 9999 }),
      makeRectNode('A', 'A', 'sg'),
      makeRectNode('B', 'B', 'sg'),
    ];
    const edges: MermaidEdge[] = [makeEdge('A', 'B')];

    const result = layoutWithDagre(nodes, edges, 'TB');
    const sg = getSubgraph(result.nodes, 'sg');

    expect(sg.width).toBeLessThan(1000);
    expect(sg.height).toBeLessThan(1000);
  });

  it('TB → LR 方向切换：LR 的 subgraph 高度不应大于 TB 的 subgraph 高度（旧 height 不作为下限）', () => {
    // TB 方向：2 个子节点垂直堆叠 → subgraph 较高
    // LR 方向：2 个子节点水平排列 → subgraph 应较矮
    // 修复前：LR 的 height 被 TB 的旧 height 锁定 → LR height ≥ TB height（BUG）
    // 修复后：LR 的 height 基于水平排列的子节点 → LR height < TB height（正确）
    const initialNodes: MermaidNode[] = [
      makeSubgraphNode('sg', 'SG'),
      makeRectNode('A', 'A', 'sg'),
      makeRectNode('B', 'B', 'sg'),
    ];
    const edges: MermaidEdge[] = [makeEdge('A', 'B')];

    // 第一次布局：TB
    const tbResult = layoutWithDagre(initialNodes, edges, 'TB');
    const tbSg = getSubgraph(tbResult.nodes, 'sg');
    const tbHeight = tbSg.height!;

    // 第二次布局：LR（使用 TB 输出的节点，携带 TB 的 width/height）
    const lrResult = layoutWithDagre(tbResult.nodes, edges, 'LR');
    const lrSg = getSubgraph(lrResult.nodes, 'sg');
    const lrHeight = lrSg.height!;

    // LR 方向子节点水平排列，subgraph 应比 TB 方向矮
    // 修复前 lrHeight 会被 tbHeight 锁定，导致 lrHeight >= tbHeight
    expect(lrHeight).toBeLessThan(tbHeight);
  });

  it('LR → TB 方向切换：TB 的 subgraph 宽度不应大于 LR 的 subgraph 宽度（旧 width 不作为下限）', () => {
    const initialNodes: MermaidNode[] = [
      makeSubgraphNode('sg', 'SG'),
      makeRectNode('A', 'A', 'sg'),
      makeRectNode('B', 'B', 'sg'),
    ];
    const edges: MermaidEdge[] = [makeEdge('A', 'B')];

    // 第一次布局：LR（子节点水平排列 → subgraph 较宽）
    const lrResult = layoutWithDagre(initialNodes, edges, 'LR');
    const lrSg = getSubgraph(lrResult.nodes, 'sg');
    const lrWidth = lrSg.width!;

    // 第二次布局：TB（使用 LR 输出的节点，携带 LR 的 width/height）
    const tbResult = layoutWithDagre(lrResult.nodes, edges, 'TB');
    const tbSg = getSubgraph(tbResult.nodes, 'sg');
    const tbWidth = tbSg.width!;

    // TB 方向子节点垂直堆叠，subgraph 应比 LR 方向窄
    expect(tbWidth).toBeLessThan(lrWidth);
  });

  it('TB → LR → TB 往返切换：subgraph 尺寸稳定不增长', () => {
    const initialNodes: MermaidNode[] = [
      makeSubgraphNode('sg', 'SG'),
      makeRectNode('A', 'A', 'sg'),
      makeRectNode('B', 'B', 'sg'),
      makeRectNode('C', 'C', 'sg'),
    ];
    const edges: MermaidEdge[] = [
      makeEdge('A', 'B'),
      makeEdge('B', 'C'),
    ];

    // TB → LR → TB → LR 多次切换
    let currentNodes = initialNodes;
    const tbSizes: { w: number; h: number }[] = [];
    const lrSizes: { w: number; h: number }[] = [];

    for (let i = 0; i < 3; i++) {
      const tbResult = layoutWithDagre(currentNodes, edges, 'TB');
      const tbSg = getSubgraph(tbResult.nodes, 'sg');
      tbSizes.push({ w: tbSg.width!, h: tbSg.height! });

      const lrResult = layoutWithDagre(tbResult.nodes, edges, 'LR');
      const lrSg = getSubgraph(lrResult.nodes, 'sg');
      lrSizes.push({ w: lrSg.width!, h: lrSg.height! });

      currentNodes = lrResult.nodes;
    }

    // TB 方向三次切换尺寸应稳定（允许微小浮点差异，不允许增长）
    expect(Math.abs(tbSizes[0].w - tbSizes[1].w)).toBeLessThan(1);
    expect(Math.abs(tbSizes[0].w - tbSizes[2].w)).toBeLessThan(1);
    expect(Math.abs(tbSizes[0].h - tbSizes[1].h)).toBeLessThan(1);
    expect(Math.abs(tbSizes[0].h - tbSizes[2].h)).toBeLessThan(1);

    // LR 方向三次切换尺寸应稳定
    expect(Math.abs(lrSizes[0].w - lrSizes[1].w)).toBeLessThan(1);
    expect(Math.abs(lrSizes[0].w - lrSizes[2].w)).toBeLessThan(1);
    expect(Math.abs(lrSizes[0].h - lrSizes[1].h)).toBeLessThan(1);
    expect(Math.abs(lrSizes[0].h - lrSizes[2].h)).toBeLessThan(1);
  });

  it('空 subgraph 方向切换：使用默认尺寸，不携带旧值', () => {
    // 空 subgraph（无子节点）携带旧极端尺寸
    const nodes: MermaidNode[] = [
      makeSubgraphNode('empty', 'Empty', { width: 9999, height: 9999 }),
    ];
    const edges: MermaidEdge[] = [];

    const result = layoutWithDagre(nodes, edges, 'LR');
    const sg = getSubgraph(result.nodes, 'empty');

    // 空 subgraph 应使用默认尺寸 300x200，不被旧值 9999 锁定
    expect(sg.width).toBe(300);
    expect(sg.height).toBe(200);
  });

  it('嵌套 subgraph 方向切换：内层旧尺寸不污染外层布局', () => {
    // 外层 sg_outer 包含内层 sg_inner，内层携带极端旧尺寸
    const nodes: MermaidNode[] = [
      makeSubgraphNode('sg_outer', 'Outer'),
      makeSubgraphNode('sg_inner', 'Inner', {
        width: 9999,
        height: 9999,
        parentId: 'sg_outer',
      }),
      makeRectNode('A', 'A', 'sg_inner'),
      makeRectNode('B', 'B', 'sg_inner'),
    ];
    const edges: MermaidEdge[] = [makeEdge('A', 'B')];

    const result = layoutWithDagre(nodes, edges, 'LR');

    const inner = getSubgraph(result.nodes, 'sg_inner');
    const outer = getSubgraph(result.nodes, 'sg_outer');

    // 内层 subgraph 不应被旧值 9999 锁定
    expect(inner.width).toBeLessThan(1000);
    expect(inner.height).toBeLessThan(1000);
    // 外层 subgraph 包含内层，也不应被旧值污染到 9999 量级
    expect(outer.width).toBeLessThan(2000);
    expect(outer.height).toBeLessThan(2000);
  });

  it('无 subgraph 的图方向切换：节点尺寸不受影响（回归保护）', () => {
    // 纯普通节点，无 subgraph —— 方向切换不应影响节点尺寸
    const nodes: MermaidNode[] = [
      makeRectNode('A', 'A'),
      makeRectNode('B', 'B'),
      makeRectNode('C', 'C'),
    ];
    const edges: MermaidEdge[] = [makeEdge('A', 'B'), makeEdge('B', 'C')];

    const tbResult = layoutWithDagre(nodes, edges, 'TB');
    const lrResult = layoutWithDagre(nodes, edges, 'LR');

    // 普通节点尺寸由形状/标签决定，与方向无关
    const tbA = tbResult.nodes.find((n) => n.id === 'A')!;
    const lrA = lrResult.nodes.find((n) => n.id === 'A')!;
    expect(tbA.width).toBe(lrA.width);
    expect(tbA.height).toBe(lrA.height);
  });

  it('subgraph 子节点间距：LR 方向不应因旧 TB 尺寸导致垂直间距过大', () => {
    // 场景：TB 布局后 subgraph 很高，切换到 LR 后子节点垂直间距应正常
    const initialNodes: MermaidNode[] = [
      makeSubgraphNode('sg', 'SG'),
      makeRectNode('A', 'A', 'sg'),
      makeRectNode('B', 'B', 'sg'),
    ];
    const edges: MermaidEdge[] = [makeEdge('A', 'B')];

    // TB 布局（subgraph 变高）
    const tbResult = layoutWithDagre(initialNodes, edges, 'TB');

    // LR 布局（使用 TB 输出，subgraph 携带旧的较大 height）
    const lrResult = layoutWithDagre(tbResult.nodes, edges, 'LR');

    const sg = getSubgraph(lrResult.nodes, 'sg');
    // subgraph 高度应基于 LR 方向的子节点排列（水平），远小于 TB 的高度
    // 修复前：LR 的 height 被 TB 旧值锁定，subgraph 过高，子节点垂直间距过大
    const tbSg = getSubgraph(tbResult.nodes, 'sg');
    expect(sg.height).toBeLessThan(tbSg.height!);
  });
});
