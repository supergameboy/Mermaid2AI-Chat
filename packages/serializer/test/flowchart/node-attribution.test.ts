/**
 * 节点归属 Bug 修复测试
 *
 * v1 根因：mergeNode 中 parentId 被 incoming 覆盖（incoming-wins），
 *   导致跨 subgraph 引用的节点被错误归属到后出现的 subgraph。
 * v1 修复：mergeNode 中 parentId 首次定义生效（first-wins）。
 *
 * v2 修订：经官方 Mermaid 源码 flowDb.ts 验证，归属由 addSubGraph + makeUniq 决定
 *   （内层 subgraph 先注册 + makeUniq 先注册先占 = 内层优先归属）。
 *   v1 的 first-wins 对嵌套 subgraph 场景错误（I1 应归属内层 ModuleA 而非外层 L1）。
 * v2 修复：registerNode 改用 deepest-wins —— incoming.parentId 更深时覆盖 existing.parentId。
 *   平级 subgraph（同深度）行为不变（保留 existing = first-wins），v1 平级测试无回归。
 *   场景3（顶层→subgraph，深度 0→1）非平级：v2 修正为移入 subgraph，对齐 Mermaid 官方语义。
 *
 * 测试覆盖：
 *   1. 平级 subgraph 归属场景（v1 回归）
 *   2. 嵌套 subgraph 归属场景（v2 新增）
 *   3. 编辑操作 round-trip 稳定性（添加/删除/修改节点/子图/连接）
 *   4. 原代码 round-trip 完整验证
 *
 * 设计文档：docs/design/node-attribution-fix.md
 */

import { describe, it, expect } from 'vitest';
import { parseMermaid } from '../../src/parse-dispatcher.js';
import { serializeMermaid } from '../../src/serialize-dispatcher.js';
import type {
  GraphCanvasState,
  MermaidNode,
  MermaidEdge,
  MermaidShapeType,
} from '../../src/types.js';

// ============================================================
// 辅助函数
// ============================================================

function parse(code: string): GraphCanvasState {
  const result = parseMermaid(code);
  expect(result.success).toBe(true);
  return result.canvas as GraphCanvasState;
}

function serialize(canvas: GraphCanvasState): string {
  const result = serializeMermaid(canvas);
  expect(result.errors).toEqual([]);
  return result.mermaid;
}

/** 创建普通节点 */
function createNode(
  id: string,
  label: string,
  parentId?: string,
  shape: MermaidShapeType = 'rect',
): MermaidNode {
  return {
    id,
    type: 'default',
    position: { x: 0, y: 0 },
    data: { label, shape, isSubgraph: false },
    ...(parentId !== undefined ? { parentId } : {}),
  };
}

/** 创建 subgraph 节点 */
function createSubgraph(
  id: string,
  label: string,
  parentId?: string,
): MermaidNode {
  return {
    id,
    type: 'subgraph',
    position: { x: 0, y: 0 },
    data: { label, isSubgraph: true },
    ...(parentId !== undefined ? { parentId } : {}),
  };
}

/** 创建边 */
function createEdge(
  source: string,
  target: string,
  id?: string,
): MermaidEdge {
  return {
    id: id ?? `edge-${source}-${target}`,
    source,
    target,
    type: 'default',
    data: { edgeStyle: 'arrow' },
  };
}

/** 在 canvas 中查找节点 */
function findNode(canvas: GraphCanvasState, id: string): MermaidNode | undefined {
  return canvas.nodes.find((n) => n.id === id);
}

// ============================================================
// 1. 平级 subgraph 节点归属场景测试（v1 回归）
// ============================================================

describe('平级 subgraph 节点归属 — 同深度保留 existing（deepest-wins 退化为 first-wins）', () => {
  it('场景1：带形状定义在 Start，裸引用在 L0 → B 归属 Start', () => {
    const code = `flowchart TB
    subgraph Start["开始"]
        A[获取当前时间] --> B[收集用户初步想法]
    end
    subgraph L0["L0 初步想法"]
        B --> C[识别设计决策点]
    end`;

    const canvas = parse(code);

    const bNode = findNode(canvas, 'B');
    expect(bNode).toBeDefined();
    expect(bNode?.parentId).toBe('Start');
    expect(bNode?.data.label).toBe('收集用户初步想法');
    expect(bNode?.data.shape).toBe('rect');
  });

  it('场景2：裸引用在 Start，带形状定义在 L0 → B 归属 Start', () => {
    // 用户明确指出：即使这样，Mermaid 官方也把 B 归属到 Start
    const code = `flowchart TB
    subgraph Start["开始"]
        A[获取当前时间]
        A --> B
    end
    subgraph L0["L0"]
        B[收集用户初步想法]
        B --> C[识别设计决策点]
    end`;

    const canvas = parse(code);

    const bNode = findNode(canvas, 'B');
    expect(bNode).toBeDefined();
    expect(bNode?.parentId).toBe('Start');
    expect(bNode?.data.label).toBe('收集用户初步想法');
  });

  it('场景3：顶层定义，subgraph 内引用 → 节点移入 subgraph（deepest-wins）', () => {
    // Mermaid 官方语义：边 A --> B 在 S 内声明，A 进入 S 的 node list，
    // makeUniq 不移除 A（无其他 subgraph 占有），S 占有 A。
    // v2 deepest-wins：incoming.parentId=S (depth=1) > existing.parentId=undefined (depth=0) → 覆盖。
    // 注：此场景非平级 subgraph（深度不同），v1 的"保持顶层"是错误推断，v2 修正。
    const code = `flowchart TB
    A[顶层节点]
    subgraph S["子图"]
        A --> B[子图节点]
    end`;

    const canvas = parse(code);

    const aNode = findNode(canvas, 'A');
    expect(aNode).toBeDefined();
    expect(aNode?.parentId).toBe('S');
  });

  it('场景4：subgraph 内定义，顶层引用 → 节点保持 subgraph 归属', () => {
    const code = `flowchart TB
    subgraph S["子图"]
        X[子图节点]
    end
    X --> Y[顶层节点]`;

    const canvas = parse(code);

    const xNode = findNode(canvas, 'X');
    expect(xNode).toBeDefined();
    expect(xNode?.parentId).toBe('S');
  });

  it('场景5：多重嵌套 + 跨 subgraph 引用', () => {
    const code = `flowchart TB
    subgraph Outer["外层"]
        subgraph Inner["内层"]
            A[节点A] --> B[节点B]
        end
    end
    subgraph Other["其他"]
        B --> C[节点C]
    end`;

    const canvas = parse(code);

    // B 首次在 Inner 中定义，应归属 Inner
    const bNode = findNode(canvas, 'B');
    expect(bNode).toBeDefined();
    expect(bNode?.parentId).toBe('Inner');
    expect(bNode?.data.label).toBe('节点B');

    // C 在 Other 中定义，应归属 Other
    const cNode = findNode(canvas, 'C');
    expect(cNode?.parentId).toBe('Other');
  });

  it('场景6：同一节点在三个 subgraph 中引用 → 归属第一个', () => {
    const code = `flowchart TB
    subgraph S1["子图1"]
        X[节点X] --> A1[A1]
    end
    subgraph S2["子图2"]
        X --> A2[A2]
    end
    subgraph S3["子图3"]
        X --> A3[A3]
    end`;

    const canvas = parse(code);

    const xNode = findNode(canvas, 'X');
    expect(xNode?.parentId).toBe('S1');
  });

  it('round-trip 后节点归属保持正确', () => {
    const code = `flowchart TB
    subgraph Start["开始"]
        A[获取当前时间] --> B[收集用户初步想法]
    end
    subgraph L0["L0"]
        B --> C[识别设计决策点]
    end`;

    const canvas = parse(code);
    const serialized = serialize(canvas);

    // 序列化后的代码中 B 应在 Start 内
    const lines = serialized.split('\n');
    const startOpenIdx = lines.findIndex((l) => l.includes('subgraph Start'));
    const startCloseIdx = lines.findIndex(
      (l, i) => i > startOpenIdx && l.trim() === 'end',
    );
    const l0OpenIdx = lines.findIndex((l) => l.includes('subgraph L0'));

    // 在 Start 和 end 之间找 B 的定义
    const startSection = lines.slice(startOpenIdx, startCloseIdx);
    const bInStart = startSection.some(
      (l) => l.includes('B[') || l.includes('B(') || l.includes('B{'),
    );
    expect(bInStart).toBe(true);

    // L0 区域不应包含 B 的形状定义
    const l0Section = lines.slice(
      l0OpenIdx,
      lines.findIndex((l, i) => i > l0OpenIdx && l.trim() === 'end'),
    );
    const bShapeInL0 = l0Section.some(
      (l) => l.includes('B[') || l.includes('B(') || l.includes('B{'),
    );
    expect(bShapeInL0).toBe(false);
  });
});

// ============================================================
// 2. 嵌套 subgraph 节点归属场景测试（v2 新增）
// ============================================================

describe('嵌套 subgraph 节点归属 — deepest-wins 内层优先', () => {
  it('v2 场景1：I1 在 L1 声明，ModuleA 内作为边端点引用 → 归属 ModuleA', () => {
    // 对齐 mermaid.live 官方渲染：I1[模块A设计] 在 subgraph ModuleA 内
    const code = `flowchart TB
    subgraph L1["L1"]
        I1[模块A设计]
        subgraph ModuleA["模块A完整流程"]
            I1 --> MA1[创建模块文档]
        end
    end`;

    const canvas = parse(code);

    const i1Node = findNode(canvas, 'I1');
    expect(i1Node).toBeDefined();
    // deepest-wins：ModuleA(depth=2) > L1(depth=1) → 覆盖为 ModuleA
    expect(i1Node?.parentId).toBe('ModuleA');
    // label 保留首次定义的"模块A设计"（incoming 裸引用无 label key）
    expect(i1Node?.data.label).toBe('模块A设计');
  });

  it('v2 场景2：I1 在 L1 声明，I2 在 L1 声明，分别被 ModuleA/ModuleB 引用', () => {
    // 用户原始代码结构：I1→ModuleA，I2→ModuleB
    const code = `flowchart TB
    subgraph L1["L1"]
        I1[模块A设计]
        I2[模块B设计]
        subgraph ModuleA["模块A完整流程"]
            I1 --> MA1[创建模块文档]
        end
        subgraph ModuleB["模块B完整流程"]
            I2 --> MB1[创建模块文档]
        end
    end`;

    const canvas = parse(code);

    expect(findNode(canvas, 'I1')?.parentId).toBe('ModuleA');
    expect(findNode(canvas, 'I2')?.parentId).toBe('ModuleB');
    // label 保留
    expect(findNode(canvas, 'I1')?.data.label).toBe('模块A设计');
    expect(findNode(canvas, 'I2')?.data.label).toBe('模块B设计');
  });

  it('v2 场景3：深层声明，浅层引用 → 不回退到外层（保留更深的归属）', () => {
    // B 首次在 Inner(depth=2) 定义，随后在 Outer(depth=1) 引用 → 保留 Inner
    const code = `flowchart TB
    subgraph Outer["外层"]
        subgraph Inner["内层"]
            B[节点B]
        end
        B --> C[外层节点C]
    end`;

    const canvas = parse(code);

    const bNode = findNode(canvas, 'B');
    expect(bNode).toBeDefined();
    // deepest-wins：Outer(depth=1) < Inner(depth=2) → 不覆盖，保留 Inner
    expect(bNode?.parentId).toBe('Inner');
    expect(bNode?.data.label).toBe('节点B');
  });

  it('v2 场景4：三层嵌套，节点从中间层移到最内层', () => {
    // X 在 L2(depth=2) 声明，在 L3(depth=3) 引用 → 移到 L3
    const code = `flowchart TB
    subgraph L1["L1"]
        subgraph L2["L2"]
            X[节点X]
            subgraph L3["L3"]
                X --> Y[节点Y]
            end
        end
    end`;

    const canvas = parse(code);

    const xNode = findNode(canvas, 'X');
    expect(xNode).toBeDefined();
    // deepest-wins：L3(depth=3) > L2(depth=2) → 覆盖为 L3
    expect(xNode?.parentId).toBe('L3');
    expect(xNode?.data.label).toBe('节点X');
  });

  it('v2 场景5：内层声明后，外层再带形状重定义 → 不改变归属但更新 label', () => {
    // B 在 Inner(depth=2) 带形状定义，在 Outer(depth=1) 重新带形状定义
    // deepest-wins：Outer 更浅 → 不覆盖 parentId，但 mergeNodeData 用 incoming label 覆盖
    const code = `flowchart TB
    subgraph Outer["外层"]
        subgraph Inner["内层"]
            B[原始标签]
        end
        B[新标签]
    end`;

    const canvas = parse(code);

    const bNode = findNode(canvas, 'B');
    expect(bNode).toBeDefined();
    // 归属保留 Inner（更深层）
    expect(bNode?.parentId).toBe('Inner');
    // label 被外层重定义覆盖（mergeNodeData：incoming 非 undefined 覆盖 existing）
    expect(bNode?.data.label).toBe('新标签');
  });

  it('v2 场景6：round-trip 后嵌套归属保持正确', () => {
    const code = `flowchart TB
    subgraph L1["L1"]
        I1[模块A设计]
        subgraph ModuleA["模块A完整流程"]
            I1 --> MA1[创建模块文档]
        end
    end`;

    const canvas = parse(code);
    const serialized = serialize(canvas);
    const reparsed = parse(serialized);

    // round-trip 后 I1 仍归属 ModuleA
    expect(findNode(reparsed, 'I1')?.parentId).toBe('ModuleA');
    expect(findNode(reparsed, 'I1')?.data.label).toBe('模块A设计');
    // ModuleA 仍嵌套在 L1 内
    expect(findNode(reparsed, 'ModuleA')?.parentId).toBe('L1');
  });

  it('v2 场景7：跨层引用 + 平级 subgraph 混合场景', () => {
    // 混合：B 跨平级 subgraph（Start→L0 同深度，保留 Start）
    //       I1 跨嵌套 subgraph（L1→ModuleA 不同深度，移到 ModuleA）
    const code = `flowchart TB
    subgraph Start["开始"]
        A[开始] --> B[收集想法]
    end
    subgraph L0["L0"]
        B --> C[识别决策]
    end
    subgraph L1["L1"]
        I1[模块A设计]
        subgraph ModuleA["模块A"]
            I1 --> MA1[文档]
        end
    end`;

    const canvas = parse(code);

    // B：平级 subgraph，同深度保留 existing → Start
    expect(findNode(canvas, 'B')?.parentId).toBe('Start');
    // I1：嵌套 subgraph，deepest-wins → ModuleA
    expect(findNode(canvas, 'I1')?.parentId).toBe('ModuleA');
  });
});

// ============================================================
// 3. 编辑操作 round-trip 稳定性测试
// ============================================================

describe('编辑操作 round-trip 稳定性', () => {
  const baseCode = `flowchart TB
    subgraph Start["开始"]
        A[获取当前时间] --> B[收集用户初步想法]
    end
    subgraph L0["L0"]
        B --> C[识别设计决策点]
    end`;

  // --- 添加操作 ---

  it('添加节点：在 Start 中添加新节点 D', () => {
    const canvas = parse(baseCode);
    canvas.nodes.push(createNode('D', '新节点D', 'Start'));
    const serialized = serialize(canvas);

    // 重新解析验证
    const reparsed = parse(serialized);
    const dNode = findNode(reparsed, 'D');
    expect(dNode).toBeDefined();
    expect(dNode?.parentId).toBe('Start');
    expect(dNode?.data.label).toBe('新节点D');
  });

  it('添加子图：添加新的顶层 subgraph', () => {
    const canvas = parse(baseCode);
    canvas.nodes.push(createSubgraph('NewSub', '新子图'));
    canvas.nodes.push(createNode('E', '新节点E', 'NewSub'));
    const serialized = serialize(canvas);

    const reparsed = parse(serialized);
    const newSub = findNode(reparsed, 'NewSub');
    expect(newSub).toBeDefined();
    expect(newSub?.parentId).toBeUndefined();
    expect(newSub?.data.isSubgraph).toBe(true);

    const eNode = findNode(reparsed, 'E');
    expect(eNode?.parentId).toBe('NewSub');
  });

  it('添加连接：A --> C 跨 subgraph 连接', () => {
    const canvas = parse(baseCode);
    canvas.edges.push(createEdge('A', 'C'));
    const serialized = serialize(canvas);

    const reparsed = parse(serialized);
    const acEdge = reparsed.edges.find(
      (e) => e.source === 'A' && e.target === 'C',
    );
    expect(acEdge).toBeDefined();
  });

  // --- 删除操作 ---

  it('删除节点：删除 C（含相关边）', () => {
    const canvas = parse(baseCode);
    canvas.nodes = canvas.nodes.filter((n) => n.id !== 'C');
    canvas.edges = canvas.edges.filter(
      (e) => e.source !== 'C' && e.target !== 'C',
    );
    const serialized = serialize(canvas);

    const reparsed = parse(serialized);
    expect(findNode(reparsed, 'C')).toBeUndefined();
  });

  it('删除子图：删除 L0（含内部节点和边）', () => {
    const canvas = parse(baseCode);
    // 删除 L0 subgraph 及其子节点
    canvas.nodes = canvas.nodes.filter((n) => n.parentId !== 'L0' && n.id !== 'L0');
    // 删除相关边
    canvas.edges = canvas.edges.filter((e) => {
      const sourceNode = canvas.nodes.find((n) => n.id === e.source);
      const targetNode = canvas.nodes.find((n) => n.id === e.target);
      return sourceNode !== undefined && targetNode !== undefined;
    });
    const serialized = serialize(canvas);

    const reparsed = parse(serialized);
    expect(findNode(reparsed, 'L0')).toBeUndefined();
    expect(findNode(reparsed, 'C')).toBeUndefined();
    // Start 和 B 应该保留
    expect(findNode(reparsed, 'Start')).toBeDefined();
    expect(findNode(reparsed, 'B')).toBeDefined();
  });

  it('删除连接：删除 B --> C', () => {
    const canvas = parse(baseCode);
    canvas.edges = canvas.edges.filter(
      (e) => !(e.source === 'B' && e.target === 'C'),
    );
    const serialized = serialize(canvas);

    const reparsed = parse(serialized);
    const bcEdge = reparsed.edges.find(
      (e) => e.source === 'B' && e.target === 'C',
    );
    expect(bcEdge).toBeUndefined();
    // B 和 C 节点应该保留
    expect(findNode(reparsed, 'B')).toBeDefined();
    expect(findNode(reparsed, 'C')).toBeDefined();
  });

  // --- 修改操作 ---

  it('修改节点：修改 B 的 label', () => {
    const canvas = parse(baseCode);
    const bNode = findNode(canvas, 'B');
    expect(bNode).toBeDefined();
    bNode!.data.label = '修改后的标签';
    const serialized = serialize(canvas);

    const reparsed = parse(serialized);
    expect(findNode(reparsed, 'B')?.data.label).toBe('修改后的标签');
  });

  it('修改节点：修改 B 的 shape（rect → diamond）', () => {
    const canvas = parse(baseCode);
    const bNode = findNode(canvas, 'B');
    expect(bNode).toBeDefined();
    bNode!.data.shape = 'diamond';
    const serialized = serialize(canvas);

    const reparsed = parse(serialized);
    expect(findNode(reparsed, 'B')?.data.shape).toBe('diamond');
  });

  it('修改子图：修改 Start 的 label', () => {
    const canvas = parse(baseCode);
    const startNode = findNode(canvas, 'Start');
    expect(startNode).toBeDefined();
    startNode!.data.label = '修改后的开始';
    const serialized = serialize(canvas);

    const reparsed = parse(serialized);
    expect(findNode(reparsed, 'Start')?.data.label).toBe('修改后的开始');
  });

  it('更改连接：将 B --> C 改为 B --> A（反向）', () => {
    const canvas = parse(baseCode);
    const bcEdge = canvas.edges.find(
      (e) => e.source === 'B' && e.target === 'C',
    );
    expect(bcEdge).toBeDefined();
    bcEdge!.target = 'A';
    const serialized = serialize(canvas);

    const reparsed = parse(serialized);
    const baEdge = reparsed.edges.find(
      (e) => e.source === 'B' && e.target === 'A',
    );
    expect(baEdge).toBeDefined();
    // 原 B --> C 应不存在
    const bcEdgeAfter = reparsed.edges.find(
      (e) => e.source === 'B' && e.target === 'C',
    );
    expect(bcEdgeAfter).toBeUndefined();
  });

  // --- 综合操作 ---

  it('综合操作：添加节点 + 添加连接 + 修改标签', () => {
    const canvas = parse(baseCode);
    // 添加新节点 D 到 L0
    canvas.nodes.push(createNode('D', '新节点D', 'L0'));
    // 添加 C --> D 连接
    canvas.edges.push(createEdge('C', 'D'));
    // 修改 A 的标签
    const aNode = findNode(canvas, 'A');
    aNode!.data.label = '修改后的A';

    const serialized = serialize(canvas);
    const reparsed = parse(serialized);

    // 验证 D 在 L0 中
    expect(findNode(reparsed, 'D')?.parentId).toBe('L0');
    // 验证 C --> D 连接存在
    expect(
      reparsed.edges.find((e) => e.source === 'C' && e.target === 'D'),
    ).toBeDefined();
    // 验证 A 的标签已修改
    expect(findNode(reparsed, 'A')?.data.label).toBe('修改后的A');
    // 验证 B 仍在 Start 中（deepest-wins 同深度保留 existing，等价于 first-wins）
    expect(findNode(reparsed, 'B')?.parentId).toBe('Start');
  });

  it('多重嵌套编辑：3层嵌套 + 跨层引用', () => {
    const code = `flowchart TB
    subgraph L1["L1"]
        subgraph L2["L2"]
            subgraph L3["L3"]
                A[节点A] --> B[节点B]
            end
        end
    end
    subgraph Other["其他"]
        B --> C[节点C]
    end`;

    const canvas = parse(code);

    // B 应在 L3 中（首次定义）
    expect(findNode(canvas, 'B')?.parentId).toBe('L3');

    // 添加新节点到 L2
    canvas.nodes.push(createNode('D', 'L2节点', 'L2'));
    // 添加 D --> A 连接（跨层）
    canvas.edges.push(createEdge('D', 'A'));

    const serialized = serialize(canvas);
    const reparsed = parse(serialized);

    // 验证 D 在 L2 中
    expect(findNode(reparsed, 'D')?.parentId).toBe('L2');
    // 验证 D --> A 连接存在
    expect(
      reparsed.edges.find((e) => e.source === 'D' && e.target === 'A'),
    ).toBeDefined();
    // 验证 B 仍在 L3 中
    expect(findNode(reparsed, 'B')?.parentId).toBe('L3');
  });
});

// ============================================================
// 4. 原代码 round-trip 完整验证
// ============================================================

describe('原代码 round-trip 完整验证', () => {
  it('B[收集用户初步想法] 应归属 Start subgraph', () => {
    const code = `flowchart TB
    subgraph Start["开始"]
        A[获取当前时间] --> B[收集用户初步想法]
    end
    subgraph L0["L0 初步想法（概念级）"]
        B --> C[识别设计决策点]
        C --> D{提供三套设计方案}
        D --> E[AskUserQuestion 用户选择]
        E --> F[记录决策到需求规格说明书]
        F --> G[推荐L1模块划分]
        G --> H[询问用户确认]
    end
    subgraph L1["L1 功能模块级"]
        H --> I1[模块A设计]
        subgraph ModuleA["模块A完整流程"]
            I1 --> MA1[创建模块文档]
            MA1 --> MA2[L1设计分析]
        end
        subgraph ModuleB["模块B完整流程"]
            I2[模块B设计]
            I2 --> MB1[创建模块文档]
        end
    end`;

    const canvas = parse(code);

    // B 必须在 Start 中
    expect(findNode(canvas, 'B')?.parentId).toBe('Start');

    // 跨 subgraph 引用的节点归属验证
    // H 首次在 L0 中定义（G --> H[询问用户确认]），无更深层 subgraph 引用 → 归属 L0
    expect(findNode(canvas, 'H')?.parentId).toBe('L0');
    // I1 在 L1 中声明（H --> I1[模块A设计]），随后在 ModuleA 中作为边端点引用（I1 --> MA1）
    // deepest-wins：ModuleA(depth=2) > L1(depth=1) → 归属 ModuleA（对齐 mermaid.live 官方渲染）
    expect(findNode(canvas, 'I1')?.parentId).toBe('ModuleA');
    // I2 首次在 ModuleB 中定义（I2[模块B设计]），无更深层引用 → 归属 ModuleB
    expect(findNode(canvas, 'I2')?.parentId).toBe('ModuleB');

    // subgraph 嵌套结构验证
    expect(findNode(canvas, 'ModuleA')?.parentId).toBe('L1');
    expect(findNode(canvas, 'ModuleB')?.parentId).toBe('L1');

    // round-trip 后序列化再解析，归属不变
    const serialized = serialize(canvas);
    const reparsed = parse(serialized);
    expect(findNode(reparsed, 'B')?.parentId).toBe('Start');
    expect(findNode(reparsed, 'H')?.parentId).toBe('L0');
  });

  it('原代码全量 round-trip：7个平级 subgraph + 2个嵌套', () => {
    const code = `flowchart TB
    subgraph Start["开始"]
        A[获取当前时间] --> B[收集用户初步想法]
    end
    subgraph L0["L0 初步想法（概念级）"]
        B --> C[识别设计决策点]
        C --> D{提供三套设计方案}
        D --> E[AskUserQuestion 用户选择]
        E --> F[记录决策到需求规格说明书]
        F --> G[推荐L1模块划分]
        G --> H[询问用户确认]
    end
    subgraph L1["L1 功能模块级（宏观级-顺序执行）"]
        H --> I1[模块A设计]
        I1 --> I2[模块B设计]
        subgraph ModuleA["模块A完整流程"]
            I1 --> MA1[创建模块文档]
            MA1 --> MA2[L1设计分析]
        end
        subgraph ModuleB["模块B完整流程"]
            I2 --> MB1[创建模块文档]
            MB1 --> MB2[L1设计分析]
        end
    end
    subgraph L2_L3["L2-L4 递归细化"]
        IN[模块N设计]
        IN --> J[L2子功能级]
    end
    subgraph Validate["验证流程"]
        J --> K[准备验证]
        K --> L{验证通过?}
        L -->|是| M[完成]
        L -->|否| N[修正]
    end`;

    const canvas = parse(code);

    // 7 个平级顶层 subgraph
    const topSubgraphs = canvas.nodes.filter(
      (n) => n.data.isSubgraph === true && n.parentId === undefined,
    );
    expect(topSubgraphs.length).toBe(5); // Start, L0, L1, L2_L3, Validate

    // 2 个嵌套 subgraph（ModuleA, ModuleB 在 L1 内）
    const moduleA = findNode(canvas, 'ModuleA');
    const moduleB = findNode(canvas, 'ModuleB');
    expect(moduleA?.parentId).toBe('L1');
    expect(moduleB?.parentId).toBe('L1');

    // B 必须在 Start 中（核心 bug 验证）
    expect(findNode(canvas, 'B')?.parentId).toBe('Start');

    // round-trip 一致性
    const serialized = serialize(canvas);
    const reparsed = parse(serialized);
    expect(findNode(reparsed, 'B')?.parentId).toBe('Start');
    expect(findNode(reparsed, 'ModuleA')?.parentId).toBe('L1');
  });
});
