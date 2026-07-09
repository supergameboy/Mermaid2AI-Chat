/**
 * erDiagram round-trip 专项测试 — 模块2/3 集成验证
 *
 * 单一职责：验证 erDiagram 的 parse → serialize → parse 等价性
 *
 * 测试覆盖（对齐 erDiagram 重构模块2/3 设计文档）:
 *   1. 基础关系（无属性）
 *   2. 实体属性（含 PK/FK/UK 键 + comment）
 *   3. 子图（subgraph ... end）
 *   4. classDef + class-apply 全局样式指令
 *   5. 内联 style 指令
 *   6. direction 指令
 *   7. 复杂组合（全部特性混合）
 *   8. 幂等性（serialize → parse → serialize 等价）
 *
 * 设计文档：docs/design/fractal-design-20260707-erDiagram重构/...-模块2-转换器.md
 */
import { describe, it, expect } from 'vitest';
import { parseMermaid, serializeMermaid } from '../../src/index.js';
import { roundTrip, deepEqual } from '../helpers/round-trip.js';
import type { CanvasState, GraphCanvasState } from '../../src/types.js';

/** 标准化源代码：去除空白行和尾部空格，用于字符串比较 */
function normalize(source: string): string {
  return source
    .split('\n')
    .map((l) => l.trimEnd())
    .filter((l) => l.length > 0)
    .join('\n');
}

/** 类型守卫：收窄 CanvasState 到 GraphCanvasState（ER 一定是 GraphCanvasState） */
function asGraphCanvas(canvas: CanvasState): GraphCanvasState {
  if (!('nodes' in canvas)) {
    throw new Error(`Expected GraphCanvasState, got ${canvas.diagramType}`);
  }
  return canvas;
}

/** 执行 ER round-trip 并验证 diagramType + 深度等价 */
function erRoundTrip(source: string): { serialized: string; canvas1: GraphCanvasState; canvas2: GraphCanvasState } {
  const result = roundTrip(
    source,
    (src) => {
      const r = parseMermaid(src);
      return { canvas: r.canvas, errors: r.errors };
    },
    serializeMermaid,
    (a, b) => deepEqual(a, b),
  );

  expect(result.passed, `round-trip 失败: ${result.reason ?? 'unknown'}
parseErrors1: ${JSON.stringify(result.parseErrors1)}
serializeErrors: ${JSON.stringify(result.serializeErrors)}
parseErrors2: ${JSON.stringify(result.parseErrors2)}
serialized code:
${result.serializedCode}`).toBe(true);

  if (result.canvas1 === null || result.canvas2 === null) {
    throw new Error('Canvas should not be null after successful round-trip');
  }
  return {
    serialized: result.serializedCode,
    canvas1: asGraphCanvas(result.canvas1),
    canvas2: asGraphCanvas(result.canvas2),
  };
}

describe('erDiagram round-trip 专项测试', () => {
  describe('1. 基础关系（无属性）', () => {
    it('should round-trip basic relationship without attributes', () => {
      const code = `erDiagram
  CUSTOMER ||--o{ ORDER : places
  ORDER ||--|{ LINE-ITEM : contains
  CUSTOMER }|..|{ DELIVERY-ADDRESS : uses
`;
      const { serialized, canvas1 } = erRoundTrip(code);
      expect(canvas1.diagramType).toBe('erDiagram');
      // 序列化后应包含所有关系
      expect(serialized).toContain('CUSTOMER ||--o{ ORDER : places');
      expect(serialized).toContain('ORDER ||--|{ LINE-ITEM : contains');
      expect(serialized).toContain('CUSTOMER }|..|{ DELIVERY-ADDRESS : uses');
    });

    it('should round-trip relationship with role label', () => {
      const code = `erDiagram
  CUSTOMER ||--o{ ORDER : "places order"
`;
      const { canvas1 } = erRoundTrip(code);
      expect(canvas1.edges).toHaveLength(1);
      expect(canvas1.edges[0]?.data.label).toContain('places order');
    });
  });

  describe('2. 实体属性', () => {
    it('should round-trip entity with attributes (PK/FK/UK + comment)', () => {
      const code = `erDiagram
  CUSTOMER {
    int id PK
    string name
    string email UK
    int account_id FK
  }
`;
      const { canvas1, canvas2 } = erRoundTrip(code);
      const node1 = canvas1.nodes.find((n) => n.id === 'CUSTOMER');
      const node2 = canvas2.nodes.find((n) => n.id === 'CUSTOMER');
      expect(node1?.data.attributes).toBeDefined();
      expect(node2?.data.attributes).toBeDefined();
      // 属性数量一致
      expect(node1?.data.attributes).toHaveLength(4);
      expect(node2?.data.attributes).toHaveLength(4);
    });

    it('should round-trip entity with comment in attribute', () => {
      const code = `erDiagram
  ORDER {
    int id PK "主键ID"
    string status "订单状态"
  }
`;
      const { canvas1, canvas2 } = erRoundTrip(code);
      const node1 = canvas1.nodes.find((n) => n.id === 'ORDER');
      const node2 = canvas2.nodes.find((n) => n.id === 'ORDER');
      const idAttr1 = node1?.data.attributes?.find((a) => a.name === 'id');
      const idAttr2 = node2?.data.attributes?.find((a) => a.name === 'id');
      expect(idAttr1?.comment).toBe('主键ID');
      expect(idAttr2?.comment).toBe('主键ID');
    });

    it('should round-trip entity with alias', () => {
      const code = `erDiagram
  CUSTOMER[客户] {
    int id PK
  }
`;
      const { canvas1 } = erRoundTrip(code);
      const node = canvas1.nodes.find((n) => n.id === 'CUSTOMER');
      expect(node?.data.alias).toBe('客户');
    });
  });

  describe('3. 子图（subgraph）', () => {
    it('should round-trip subgraph with entities', () => {
      const code = `erDiagram
subgraph group1
  CUSTOMER
  ORDER
end
`;
      const { canvas1, canvas2 } = erRoundTrip(code);
      const subgraph1 = canvas1.nodes.find((n) => n.type === 'er-subgraph');
      const subgraph2 = canvas2.nodes.find((n) => n.type === 'er-subgraph');
      expect(subgraph1?.id).toBe('group1');
      expect(subgraph2?.id).toBe('group1');
      // 子节点 parentId 应一致
      const customer1 = canvas1.nodes.find((n) => n.id === 'CUSTOMER');
      const customer2 = canvas2.nodes.find((n) => n.id === 'CUSTOMER');
      expect(customer1?.parentId).toBe('group1');
      expect(customer2?.parentId).toBe('group1');
    });

    it('should round-trip nested subgraphs', () => {
      const code = `erDiagram
subgraph outer
  subgraph inner
    A
  end
end
`;
      const { canvas1, canvas2 } = erRoundTrip(code);
      const outer1 = canvas1.nodes.find((n) => n.id === 'outer');
      const outer2 = canvas2.nodes.find((n) => n.id === 'outer');
      const inner1 = canvas1.nodes.find((n) => n.id === 'inner');
      const inner2 = canvas2.nodes.find((n) => n.id === 'inner');
      expect(outer1?.type).toBe('er-subgraph');
      expect(outer2?.type).toBe('er-subgraph');
      expect(inner1?.parentId).toBe('outer');
      expect(inner2?.parentId).toBe('outer');
      const a1 = canvas1.nodes.find((n) => n.id === 'A');
      const a2 = canvas2.nodes.find((n) => n.id === 'A');
      expect(a1?.parentId).toBe('inner');
      expect(a2?.parentId).toBe('inner');
    });

    it('should round-trip subgraph with direction', () => {
      const code = `erDiagram
subgraph group1
  direction TB
  CUSTOMER
  ORDER
end
`;
      const { canvas1 } = erRoundTrip(code);
      const subgraph = canvas1.nodes.find((n) => n.id === 'group1');
      expect(subgraph?.type).toBe('er-subgraph');
    });
  });

  describe('4. classDef + class-apply 全局样式指令', () => {
    it('should round-trip classDef and class-apply', () => {
      const code = `erDiagram
  CUSTOMER ||--o{ ORDER : places
  classDef customerStyle fill:#f9f,stroke:#333
  class CUSTOMER customerStyle
`;
      const { canvas1, canvas2 } = erRoundTrip(code);
      // metadata.erClasses 应包含 classDef
      expect(canvas1.metadata?.erClasses).toBeDefined();
      expect(canvas2.metadata?.erClasses).toBeDefined();
      const classDef1 = canvas1.metadata?.erClasses?.find((c) => c.id === 'customerStyle');
      const classDef2 = canvas2.metadata?.erClasses?.find((c) => c.id === 'customerStyle');
      expect(classDef1).toBeDefined();
      expect(classDef2).toBeDefined();
      expect(classDef1?.styles).toContain('fill:#f9f');
      expect(classDef2?.styles).toContain('fill:#f9f');
      // metadata.erClassApplyClasses 应包含 class-apply
      expect(canvas1.metadata?.erClassApplyClasses).toBeDefined();
      expect(canvas2.metadata?.erClassApplyClasses).toBeDefined();
      const apply1 = canvas1.metadata?.erClassApplyClasses?.find((a) => a.classNames.includes('customerStyle'));
      const apply2 = canvas2.metadata?.erClassApplyClasses?.find((a) => a.classNames.includes('customerStyle'));
      expect(apply1?.ids).toContain('CUSTOMER');
      expect(apply2?.ids).toContain('CUSTOMER');
    });

    it('should round-trip classDef with textStyles', () => {
      const code = `erDiagram
  CUSTOMER ||--o{ ORDER : places
  classDef customerStyle fill:#f9f,stroke:#333,color:#f00
  class CUSTOMER customerStyle
`;
      const { canvas1, canvas2 } = erRoundTrip(code);
      const classDef1 = canvas1.metadata?.erClasses?.find((c) => c.id === 'customerStyle');
      const classDef2 = canvas2.metadata?.erClasses?.find((c) => c.id === 'customerStyle');
      expect(classDef1?.styles.length).toBeGreaterThan(0);
      expect(classDef2?.styles.length).toBeGreaterThan(0);
    });

    it('should round-trip class-apply with multiple ids', () => {
      const code = `erDiagram
  CUSTOMER ||--o{ ORDER : places
  classDef highlightStyle fill:#ff0
  class CUSTOMER,ORDER highlightStyle
`;
      const { canvas1, canvas2 } = erRoundTrip(code);
      const apply1 = canvas1.metadata?.erClassApplyClasses?.find((a) => a.classNames.includes('highlightStyle'));
      const apply2 = canvas2.metadata?.erClassApplyClasses?.find((a) => a.classNames.includes('highlightStyle'));
      expect(apply1?.ids).toContain('CUSTOMER');
      expect(apply1?.ids).toContain('ORDER');
      expect(apply2?.ids).toContain('CUSTOMER');
      expect(apply2?.ids).toContain('ORDER');
    });
  });

  describe('5. 内联 style 指令', () => {
    it('should round-trip inline style', () => {
      const code = `erDiagram
  CUSTOMER ||--o{ ORDER : places
  style CUSTOMER fill:#bbf,stroke:#333
`;
      const { canvas1, canvas2 } = erRoundTrip(code);
      const node1 = canvas1.nodes.find((n) => n.id === 'CUSTOMER');
      const node2 = canvas2.nodes.find((n) => n.id === 'CUSTOMER');
      expect(node1?.data.styles).toBeDefined();
      expect(node2?.data.styles).toBeDefined();
      expect(node1?.data.styles?.length).toBeGreaterThan(0);
      expect(node2?.data.styles?.length).toBeGreaterThan(0);
    });

    it('should round-trip inline style with multiple properties', () => {
      const code = `erDiagram
  ORDER {
    int id PK
  }
  style ORDER fill:#bbf,stroke:#333,stroke-width:2px
`;
      const { canvas1, canvas2 } = erRoundTrip(code);
      const node1 = canvas1.nodes.find((n) => n.id === 'ORDER');
      const node2 = canvas2.nodes.find((n) => n.id === 'ORDER');
      expect(node1?.data.styles).toContain('fill:#bbf');
      expect(node2?.data.styles).toContain('fill:#bbf');
    });
  });

  describe('6. direction 指令', () => {
    it('should round-trip direction LR', () => {
      const code = `erDiagram
  direction LR
  CUSTOMER ||--o{ ORDER : places
`;
      const { canvas1, canvas2 } = erRoundTrip(code);
      expect(canvas1.direction).toBe('LR');
      expect(canvas2.direction).toBe('LR');
    });

    it('should round-trip direction TB', () => {
      const code = `erDiagram
  direction TB
  CUSTOMER ||--o{ ORDER : places
`;
      const { canvas1, canvas2 } = erRoundTrip(code);
      expect(canvas1.direction).toBe('TB');
      expect(canvas2.direction).toBe('TB');
    });

    it('should round-trip direction RL', () => {
      const code = `erDiagram
  direction RL
  CUSTOMER ||--o{ ORDER : places
`;
      const { canvas1, canvas2 } = erRoundTrip(code);
      expect(canvas1.direction).toBe('RL');
      expect(canvas2.direction).toBe('RL');
    });

    it('should round-trip direction BT', () => {
      const code = `erDiagram
  direction BT
  CUSTOMER ||--o{ ORDER : places
`;
      const { canvas1, canvas2 } = erRoundTrip(code);
      expect(canvas1.direction).toBe('BT');
      expect(canvas2.direction).toBe('BT');
    });
  });

  describe('7. 复杂组合（全部特性混合）', () => {
    it('should round-trip complex erDiagram with all features', () => {
      const code = `erDiagram
  direction LR
  CUSTOMER ||--o{ ORDER : places
  ORDER ||--|{ LINE-ITEM : contains
  CUSTOMER {
    int id PK
    string name
  }
  ORDER {
    int id PK
    string status
  }
  classDef customerStyle fill:#f9f,stroke:#333
  classDef orderStyle fill:#bbf,stroke:#333
  class CUSTOMER customerStyle
  class ORDER orderStyle
  style LINE-ITEM fill:#dfd
`;
      const { canvas1, canvas2 } = erRoundTrip(code);
      // 验证 direction
      expect(canvas1.direction).toBe('LR');
      expect(canvas2.direction).toBe('LR');
      // 验证 edges
      expect(canvas1.edges.length).toBe(2);
      expect(canvas2.edges.length).toBe(2);
      // 验证 nodes（3 实体 + 0 subgraph）
      const entities1 = canvas1.nodes.filter((n) => n.type === 'er-box');
      const entities2 = canvas2.nodes.filter((n) => n.type === 'er-box');
      expect(entities1.length).toBe(3);
      expect(entities2.length).toBe(3);
      // 验证 classDef
      expect(canvas1.metadata?.erClasses?.length).toBe(2);
      expect(canvas2.metadata?.erClasses?.length).toBe(2);
      // 验证 class-apply
      expect(canvas1.metadata?.erClassApplyClasses?.length).toBe(2);
      expect(canvas2.metadata?.erClassApplyClasses?.length).toBe(2);
      // 验证 inline style
      const lineItem1 = canvas1.nodes.find((n) => n.id === 'LINE-ITEM');
      const lineItem2 = canvas2.nodes.find((n) => n.id === 'LINE-ITEM');
      expect(lineItem1?.data.styles?.length).toBeGreaterThan(0);
      expect(lineItem2?.data.styles?.length).toBeGreaterThan(0);
    });

    it('should round-trip complex erDiagram with subgraph + all features', () => {
      const code = `erDiagram
  direction LR
subgraph group1
  CUSTOMER ||--o{ ORDER : places
end
  ORDER ||--|{ LINE-ITEM : contains
  CUSTOMER {
    int id PK
  }
  classDef customerStyle fill:#f9f,stroke:#333
  class CUSTOMER customerStyle
  style ORDER fill:#bbf
`;
      const { canvas1, canvas2 } = erRoundTrip(code);
      // 验证 subgraph
      const subgraph1 = canvas1.nodes.find((n) => n.type === 'er-subgraph');
      const subgraph2 = canvas2.nodes.find((n) => n.type === 'er-subgraph');
      expect(subgraph1?.id).toBe('group1');
      expect(subgraph2?.id).toBe('group1');
      // 验证 CUSTOMER 在 subgraph 内
      const customer1 = canvas1.nodes.find((n) => n.id === 'CUSTOMER');
      const customer2 = canvas2.nodes.find((n) => n.id === 'CUSTOMER');
      expect(customer1?.parentId).toBe('group1');
      expect(customer2?.parentId).toBe('group1');
      // 验证 direction
      expect(canvas1.direction).toBe('LR');
      expect(canvas2.direction).toBe('LR');
    });
  });

  describe('8. 幂等性（serialize → parse → serialize 等价）', () => {
    it('should be idempotent for basic relationship', () => {
      const code = `erDiagram
  CUSTOMER ||--o{ ORDER : places
  ORDER ||--|{ LINE-ITEM : contains
`;
      const parse1 = parseMermaid(code);
      expect(parse1.success).toBe(true);
      const serialize1 = serializeMermaid(parse1.canvas);
      expect(serialize1.errors).toHaveLength(0);

      const parse2 = parseMermaid(serialize1.mermaid);
      expect(parse2.success).toBe(true);
      const serialize2 = serializeMermaid(parse2.canvas);
      expect(serialize2.errors).toHaveLength(0);

      expect(normalize(serialize1.mermaid)).toBe(normalize(serialize2.mermaid));
    });

    it('should be idempotent for complex erDiagram', () => {
      const code = `erDiagram
  direction LR
  CUSTOMER ||--o{ ORDER : places
  CUSTOMER {
    int id PK
    string name
  }
  classDef customerStyle fill:#f9f,stroke:#333
  class CUSTOMER customerStyle
  style ORDER fill:#bbf
`;
      const parse1 = parseMermaid(code);
      expect(parse1.success).toBe(true);
      const serialize1 = serializeMermaid(parse1.canvas);
      expect(serialize1.errors).toHaveLength(0);

      const parse2 = parseMermaid(serialize1.mermaid);
      expect(parse2.success).toBe(true);
      const serialize2 = serializeMermaid(parse2.canvas);
      expect(serialize2.errors).toHaveLength(0);

      expect(normalize(serialize1.mermaid)).toBe(normalize(serialize2.mermaid));
    });

    it('should be idempotent for subgraph', () => {
      const code = `erDiagram
subgraph group1
  direction TB
  CUSTOMER
  ORDER
end
  CUSTOMER ||--o{ ORDER : places
`;
      const parse1 = parseMermaid(code);
      expect(parse1.success).toBe(true);
      const serialize1 = serializeMermaid(parse1.canvas);
      expect(serialize1.errors).toHaveLength(0);

      const parse2 = parseMermaid(serialize1.mermaid);
      expect(parse2.success).toBe(true);
      const serialize2 = serializeMermaid(parse2.canvas);
      expect(serialize2.errors).toHaveLength(0);

      expect(normalize(serialize1.mermaid)).toBe(normalize(serialize2.mermaid));
    });
  });

  describe('9. er-relation 边字段（erCardA/erCardB/erRoleA/erIdentification）', () => {
    it('should round-trip identifying relationship', () => {
      const code = `erDiagram
  CUSTOMER ||--o{ ORDER : places
`;
      const { canvas1, canvas2 } = erRoundTrip(code);
      const edge1 = canvas1.edges[0];
      const edge2 = canvas2.edges[0];
      expect(edge1?.data.erCardA).toBeDefined();
      expect(edge2?.data.erCardA).toBeDefined();
      expect(edge1?.data.erCardB).toBeDefined();
      expect(edge2?.data.erCardB).toBeDefined();
      expect(edge1?.data.erIdentification).toBeDefined();
      expect(edge2?.data.erIdentification).toBeDefined();
    });

    it('should round-trip non-identifying relationship', () => {
      const code = `erDiagram
  CUSTOMER }|..|{ DELIVERY-ADDRESS : uses
`;
      const { canvas1, canvas2 } = erRoundTrip(code);
      const edge1 = canvas1.edges[0];
      const edge2 = canvas2.edges[0];
      // erCardA/erCardB 应保留基数信息
      expect(edge1?.data.erCardA).toBe(edge2?.data.erCardA);
      expect(edge1?.data.erCardB).toBe(edge2?.data.erCardB);
      expect(edge1?.data.erIdentification).toBe(edge2?.data.erIdentification);
    });

    it('should round-trip relationship with role label', () => {
      const code = `erDiagram
  CUSTOMER ||--o{ ORDER : places
`;
      const { canvas1, canvas2 } = erRoundTrip(code);
      const edge1 = canvas1.edges[0];
      const edge2 = canvas2.edges[0];
      expect(edge1?.data.erRoleA).toBe(edge2?.data.erRoleA);
    });
  });

  describe('10. cssCompiledStyles 编译路径', () => {
    it('should compile classDef to cssCompiledStyles on entity', () => {
      const code = `erDiagram
  CUSTOMER ||--o{ ORDER : places
  classDef customerStyle fill:#f9f,stroke:#333
  class CUSTOMER customerStyle
`;
      const parse1 = parseMermaid(code);
      expect(parse1.success).toBe(true);
      const customer = asGraphCanvas(parse1.canvas).nodes.find((n) => n.id === 'CUSTOMER');
      // cssCompiledStyles 应由 Recognizer 编译填充
      expect(customer?.data.cssCompiledStyles).toBeDefined();
      expect(customer?.data.cssCompiledStyles?.length).toBeGreaterThan(0);
    });

    it('should apply inline style to node.data.styles (not cssCompiledStyles)', () => {
      const code = `erDiagram
  CUSTOMER ||--o{ ORDER : places
  style CUSTOMER fill:#bbf,stroke:#333
`;
      const parse1 = parseMermaid(code);
      expect(parse1.success).toBe(true);
      const customer = asGraphCanvas(parse1.canvas).nodes.find((n) => n.id === 'CUSTOMER');
      // 内联 style 存储在 node.data.styles（通过 ErStyleBlockConverter → mergeErNodeStyles），
      // 不编译到 cssCompiledStyles（cssCompiledStyles 只包含 classDef + class-apply 路径，
      // 由 finalizeBlocks.getCompiledStyles 从 classes Map 计算）
      expect(customer?.data.styles).toBeDefined();
      expect(customer?.data.styles?.length).toBeGreaterThan(0);
      expect(customer?.data.styles).toContain('fill:#bbf');
    });
  });
});
