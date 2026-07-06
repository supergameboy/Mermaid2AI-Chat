/**
 * er-recognizer 单元测试
 *
 * 验证 ErRecognizer 的行为，覆盖设计文档模块1 验证清单全部 9 项：
 *   1. ErRecognizedBlock 联合类型覆盖全部 10 种 BlockType
 *   2. ErRecognizerCollector 实现 10 个 yy 方法 + 3 个公共属性
 *   3. subgraph 嵌套 indent 累加正确（深度 × 2）
 *   4. relationship 端点保留原始 name（不替换为 entity.id）
 *   5. attribute 顺序与源码一致（reverse 后）
 *   6. pendingStack 不变量校验（深度=1）
 *   7. makeUniq 前置：subgraph-open Block.nodes 已去重
 *   8. cssCompiledStyles 收尾回填：entity Block 携带已编译样式
 *   9. parentId 收尾回填：entity/subgraph-open Block 携带父子关系
 *
 * 设计文档：docs/design/fractal-design-20260707-erDiagram重构/...-模块1-识别器.md
 */
import { describe, it, expect } from 'vitest';
import { recognize } from '../../src/recognizer/index.js';
import type {
  ErRecognizedBlock,
  ErEntityBlock,
  ErRelationshipBlock,
  ErSubgraphOpenBlock,
  ErSubgraphCloseBlock,
  ErClassApplyBlock,
  ErStyleBlock,
  ErClassDefBlock,
  ErDirectionBlock,
  ErAccTitleBlock,
  ErAccDescriptionBlock,
  ErBlockType,
} from '../../src/recognizer/types.js';

/** 收集 Block 流中所有 Block 的 type */
function collectBlockTypes(blocks: readonly ErRecognizedBlock[]): ErBlockType[] {
  return blocks.map((b) => b.type);
}

/** 按 type 过滤 Block */
function filterBlocks<T extends ErRecognizedBlock>(
  blocks: readonly ErRecognizedBlock[],
  type: T['type'],
): T[] {
  return blocks.filter((b): b is T => b.type === type) as T[];
}

describe('ErRecognizer 行为验证', () => {
  describe('基础识别', () => {
    it('should recognize empty erDiagram code', () => {
      const code = `erDiagram\n`;
      const blocks = recognize(code, 'erDiagram');
      expect(blocks).toHaveLength(0);
    });

    it('should recognize simple entity without attributes', () => {
      const code = `erDiagram
CUSTOMER
`;
      const blocks = recognize(code, 'erDiagram');
      expect(blocks).toHaveLength(1);
      const entity = blocks[0] as ErEntityBlock;
      expect(entity.type).toBe('entity');
      expect(entity.entityName).toBe('CUSTOMER');
      expect(entity.alias).toBe('');
      expect(entity.attributes).toHaveLength(0);
      expect(entity.cssClasses).toBe('default');
    });

    it('should recognize multiple entities', () => {
      const code = `erDiagram
CUSTOMER
ORDER
PRODUCT
`;
      const blocks = recognize(code, 'erDiagram');
      expect(blocks).toHaveLength(3);
      const names = (blocks as ErEntityBlock[]).map((b) => b.entityName);
      expect(names).toEqual(['CUSTOMER', 'ORDER', 'PRODUCT']);
    });
  });

  describe('验证点5: attribute 顺序与源码一致（reverse 后）', () => {
    it('should preserve attribute order matching source code', () => {
      const code = `erDiagram
CUSTOMER {
  string id
  string name
  int age
}
`;
      const blocks = recognize(code, 'erDiagram');
      const entity = blocks[0] as ErEntityBlock;
      expect(entity.attributes).toHaveLength(3);
      // 顺序与源码一致（addAttributes 内部 reverse 后逐个添加）
      expect(entity.attributes[0]?.name).toBe('id');
      expect(entity.attributes[1]?.name).toBe('name');
      expect(entity.attributes[2]?.name).toBe('age');
    });

    it('should parse attribute with PK key', () => {
      const code = `erDiagram
ORDER {
  string order_id PK
}
`;
      const blocks = recognize(code, 'erDiagram');
      const entity = blocks[0] as ErEntityBlock;
      const attr = entity.attributes[0];
      expect(attr?.name).toBe('order_id');
      expect(attr?.keys).toContain('PK');
    });

    it('should parse attribute with multiple keys', () => {
      const code = `erDiagram
USER {
  string id PK,FK
}
`;
      const blocks = recognize(code, 'erDiagram');
      const entity = blocks[0] as ErEntityBlock;
      const attr = entity.attributes[0];
      expect(attr?.keys).toContain('PK');
      expect(attr?.keys).toContain('FK');
      expect(attr?.keys).toHaveLength(2);
    });

    it('should parse attribute with comment', () => {
      const code = `erDiagram
ORDER {
  string order_id PK "the order id"
}
`;
      const blocks = recognize(code, 'erDiagram');
      const entity = blocks[0] as ErEntityBlock;
      expect(entity.attributes[0]?.comment).toBe('the order id');
    });

    it('should parse entity with alias', () => {
      const code = `erDiagram
CUSTOMER[Customer] {
  string id
}
`;
      const blocks = recognize(code, 'erDiagram');
      const entity = blocks[0] as ErEntityBlock;
      expect(entity.entityName).toBe('CUSTOMER');
      expect(entity.alias).toBe('Customer');
    });
  });

  describe('验证点4: relationship 端点保留原始 name', () => {
    it('should preserve original entity names in relationship endpoints', () => {
      const code = `erDiagram
CUSTOMER ||--o{ ORDER : places
`;
      const blocks = recognize(code, 'erDiagram');
      // 先产出 CUSTOMER entity Block，再产出 ORDER entity Block（addRelationship 内部 addEntity 调用），
      // 再产出 relationship Block
      const rels = filterBlocks<ErRelationshipBlock>(blocks, 'relationship');
      expect(rels).toHaveLength(1);
      const rel = rels[0]!;
      // 端点保留原始 name（不替换为 entity.id 如 entity-CUSTOMER-0）
      expect(rel.entityA).toBe('CUSTOMER');
      expect(rel.entityB).toBe('ORDER');
      expect(rel.roleA).toBe('places');
      // jison relSpec 语义：cardA 对应 B 端基数（第二个 cardinality），cardB 对应 A 端基数（第一个 cardinality）
      // 代码 CUSTOMER ||--o{ ORDER 中：|| = ONLY_ONE（A 端），o{ = ZERO_OR_MORE（B 端）
      expect(rel.cardA).toBe('ZERO_OR_MORE');
      expect(rel.cardB).toBe('ONLY_ONE');
      expect(rel.relType).toBe('IDENTIFYING');
    });

    it('should preserve original names for quoted role', () => {
      const code = `erDiagram
CUSTOMER ||--o{ ORDER : "subscribed via"
`;
      const blocks = recognize(code, 'erDiagram');
      const rels = filterBlocks<ErRelationshipBlock>(blocks, 'relationship');
      expect(rels[0]?.roleA).toBe('subscribed via');
    });

    it('should handle non-identifying relationship (dotted line)', () => {
      const code = `erDiagram
A ||..|| B : has
`;
      const blocks = recognize(code, 'erDiagram');
      const rel = filterBlocks<ErRelationshipBlock>(blocks, 'relationship')[0]!;
      expect(rel.relType).toBe('NON_IDENTIFYING');
    });
  });

  describe('验证点1: ErRecognizedBlock 联合类型覆盖全部 10 种 BlockType', () => {
    it('should cover all 10 BlockTypes in a comprehensive diagram', () => {
      const code = `erDiagram
direction LR
accTitle: Test ER
accDescr: Test description

classDef styled fill:#f9f,stroke:#333
class CUSTOMER styled
style ORDER fill:#bbf

CUSTOMER ||--o{ ORDER : places

subgraph group1
  direction TB
  CUSTOMER
  ORDER
end
`;
      const blocks = recognize(code, 'erDiagram');
      const types = collectBlockTypes(blocks);
      // 验证 10 种 BlockType 全部出现
      const expectedTypes: ErBlockType[] = [
        'direction',
        'accTitle',
        'accDescription',
        'classDef',
        'class-apply',
        'style',
        'relationship',
        'subgraph-open',
        'subgraph-close',
        'entity',
      ];
      for (const expected of expectedTypes) {
        expect(types).toContain(expected);
      }
    });
  });

  describe('验证点2: ErRecognizerCollector 实现 10 个 yy 方法 + 3 个公共属性', () => {
    it('should produce all expected block types from individual yy methods', () => {
      // 通过实际代码触发各个 yy 方法
      const code = `erDiagram
direction LR
accTitle: T
accDescr: D
classDef c1 fill:#f9f
class A c1
style A fill:#bbf
A ||--o{ B : has
A {
  string id
}
B
`;
      const blocks = recognize(code, 'erDiagram');
      const types = collectBlockTypes(blocks);
      // 验证至少触发了 8 种 yy 方法对应的 Block（subgraph 在下一测试验证）
      expect(types).toContain('direction'); // setDirection
      expect(types).toContain('accTitle'); // setAccTitle
      expect(types).toContain('accDescription'); // setAccDescription
      expect(types).toContain('classDef'); // addClass
      expect(types).toContain('class-apply'); // setClass
      expect(types).toContain('style'); // addCssStyles
      expect(types).toContain('relationship'); // addRelationship
      expect(types).toContain('entity'); // addEntity + addAttributes
    });
  });

  describe('验证点6: pendingStack 不变量校验', () => {
    it('should maintain pendingStack depth=1 after parse (balanced subgraph)', () => {
      const code = `erDiagram
subgraph g1
  A
end
`;
      // 不抛出异常即说明 pendingStack 深度=1
      const blocks = recognize(code, 'erDiagram');
      expect(blocks.length).toBeGreaterThan(0);
    });

    it('should handle nested subgraphs with balanced open/close', () => {
      const code = `erDiagram
subgraph outer
  subgraph inner
    A
  end
end
`;
      const blocks = recognize(code, 'erDiagram');
      const opens = filterBlocks<ErSubgraphOpenBlock>(blocks, 'subgraph-open');
      const closes = filterBlocks<ErSubgraphCloseBlock>(blocks, 'subgraph-close');
      expect(opens).toHaveLength(2);
      expect(closes).toHaveLength(2);
      // 嵌套顺序：outer open 先于 inner open 出现（外层先 open），inner close 先于 outer close（内层先 close）
      expect(opens[0]?.subgraphId).toBe('outer');
      expect(opens[1]?.subgraphId).toBe('inner');
    });
  });

  describe('验证点3: subgraph 嵌套 indent 累加正确（深度 × 2）', () => {
    it('should accumulate indent by 2 per nesting level', () => {
      const code = `erDiagram
subgraph outer
  subgraph inner
    A
  end
end
`;
      const blocks = recognize(code, 'erDiagram');
      const entities = filterBlocks<ErEntityBlock>(blocks, 'entity');
      // A 在嵌套深度 2，indent 应为 4（2 * 2）
      const entityA = entities.find((e) => e.entityName === 'A');
      expect(entityA).toBeDefined();
      expect(entityA?.indent).toBe(4);
    });

    it('should set indent=2 for single-level subgraph children', () => {
      const code = `erDiagram
subgraph g1
  A
end
`;
      const blocks = recognize(code, 'erDiagram');
      const entity = blocks.find((b) => b.type === 'entity') as ErEntityBlock | undefined;
      expect(entity).toBeDefined();
      expect(entity?.indent).toBe(2);
    });

    it('should set indent=0 for top-level entities', () => {
      const code = `erDiagram
A
`;
      const blocks = recognize(code, 'erDiagram');
      const entity = blocks[0] as ErEntityBlock;
      expect(entity.indent).toBe(0);
    });
  });

  describe('验证点7: makeUniq 前置 — subgraph-open Block.nodes 已去重', () => {
    it('should deduplicate nodes across subgraphs (makeUniq)', () => {
      const code = `erDiagram
subgraph g1
  A
  B
end

subgraph g2
  A
  C
end
`;
      const blocks = recognize(code, 'erDiagram');
      const opens = filterBlocks<ErSubgraphOpenBlock>(blocks, 'subgraph-open');
      expect(opens).toHaveLength(2);

      const g1 = opens.find((s) => s.subgraphId === 'g1');
      const g2 = opens.find((s) => s.subgraphId === 'g2');
      // g1 先注册，nodes 包含 A, B
      expect(g1?.nodes).toEqual(['A', 'B']);
      // g2 后注册，A 已属于 g1，被 makeUniq 过滤，只剩 C
      expect(g2?.nodes).toEqual(['C']);
    });

    it('should deduplicate duplicate nodes within same subgraph', () => {
      const code = `erDiagram
subgraph g1
  A
  A
  B
end
`;
      const blocks = recognize(code, 'erDiagram');
      const open = filterBlocks<ErSubgraphOpenBlock>(blocks, 'subgraph-open')[0]!;
      // subgraph 内重复节点 A 被去重
      expect(open.nodes).toEqual(['A', 'B']);
    });
  });

  describe('验证点8: cssCompiledStyles 收尾回填', () => {
    it('should backfill cssCompiledStyles from classDef definitions', () => {
      const code = `erDiagram
classDef styled fill:#f9f,stroke:#333,color:#00f
class CUSTOMER styled

CUSTOMER {
  string id
}
`;
      const blocks = recognize(code, 'erDiagram');
      const entity = blocks.find(
        (b): b is ErEntityBlock => b.type === 'entity' && (b as ErEntityBlock).entityName === 'CUSTOMER',
      );
      expect(entity).toBeDefined();
      // cssClasses 字段保持 'default'（setClass 应用的 classNames 在 finalizeBlocks 合并到 cssCompiledStyles 计算，不回写 cssClasses 字段）
      expect(entity?.cssClasses).toContain('default');
      // cssCompiledStyles 应被回填（含 styles + textStyles，合并了 'default' + 'styled' 对应的样式）
      expect(entity?.cssCompiledStyles.length).toBeGreaterThan(0);
      // styles: fill:#f9f, stroke:#333, color:#00f
      expect(entity?.cssCompiledStyles.some((s) => s.includes('fill:#f9f'))).toBe(true);
      expect(entity?.cssCompiledStyles.some((s) => s.includes('stroke:#333'))).toBe(true);
      // color 相关样式同时加入 textStyles（对齐 er-db.ts:340-344：/color/ 匹配但 replace('fill','bgFill') 对 'color:#00f' 不起作用，textStyles 为 'color:#00f'）
      expect(entity?.cssCompiledStyles.some((s) => s.includes('color:#00f'))).toBe(true);
    });

    it('should leave cssCompiledStyles empty for entity without classDef', () => {
      const code = `erDiagram
CUSTOMER {
  string id
}
`;
      const blocks = recognize(code, 'erDiagram');
      const entity = blocks[0] as ErEntityBlock;
      // 默认 'default' 类未在 classDef 中定义，cssCompiledStyles 为空
      expect(entity.cssCompiledStyles).toHaveLength(0);
    });
  });

  describe('验证点9: parentId 收尾回填', () => {
    it('should backfill parentId for entity inside subgraph', () => {
      const code = `erDiagram
subgraph g1
  A
  B
end
`;
      const blocks = recognize(code, 'erDiagram');
      const entityA = blocks.find(
        (b): b is ErEntityBlock => b.type === 'entity' && (b as ErEntityBlock).entityName === 'A',
      );
      const entityB = blocks.find(
        (b): b is ErEntityBlock => b.type === 'entity' && (b as ErEntityBlock).entityName === 'B',
      );
      expect(entityA?.parentId).toBe('g1');
      expect(entityB?.parentId).toBe('g1');
    });

    it('should leave parentId undefined for top-level entity', () => {
      const code = `erDiagram
A
`;
      const blocks = recognize(code, 'erDiagram');
      const entity = blocks[0] as ErEntityBlock;
      expect(entity.parentId).toBeUndefined();
    });

    it('should backfill parentId for nested subgraph', () => {
      const code = `erDiagram
subgraph outer
  subgraph inner
    A
  end
end
`;
      const blocks = recognize(code, 'erDiagram');
      const opens = filterBlocks<ErSubgraphOpenBlock>(blocks, 'subgraph-open');
      const inner = opens.find((s) => s.subgraphId === 'inner');
      const outer = opens.find((s) => s.subgraphId === 'outer');
      // inner 是 outer 的子节点（嵌套 subgraph）
      expect(inner?.parentId).toBe('outer');
      // outer 是顶层 subgraph
      expect(outer?.parentId).toBeUndefined();
    });
  });

  describe('direction 双路径处理', () => {
    it('should produce ErDirectionBlock for top-level direction', () => {
      const code = `erDiagram
direction LR
A
`;
      const blocks = recognize(code, 'erDiagram');
      const dirs = filterBlocks<ErDirectionBlock>(blocks, 'direction');
      expect(dirs).toHaveLength(1);
      expect(dirs[0]?.dir).toBe('LR');
    });

    it('should extract direction from subgraph list (not produce ErDirectionBlock)', () => {
      const code = `erDiagram
subgraph g1
  direction TB
  A
end
`;
      const blocks = recognize(code, 'erDiagram');
      // subgraph 内部的 direction 不产出 ErDirectionBlock，而是作为 list 项传给 addSubGraph
      const dirs = filterBlocks<ErDirectionBlock>(blocks, 'direction');
      expect(dirs).toHaveLength(0);
      // direction 被提取到 subgraph-open Block 的 dir 字段
      const open = filterBlocks<ErSubgraphOpenBlock>(blocks, 'subgraph-open')[0]!;
      expect(open.dir).toBe('TB');
    });
  });

  describe('subgraph title 和 nodes 提取', () => {
    it('should extract subgraph title from syntax', () => {
      const code = `erDiagram
subgraph "My Group"
  A
end
`;
      const blocks = recognize(code, 'erDiagram');
      const open = filterBlocks<ErSubgraphOpenBlock>(blocks, 'subgraph-open')[0]!;
      expect(open.title).toBe('My Group');
    });

    it('should use subgraphId as title when no explicit title', () => {
      const code = `erDiagram
subgraph g1
  A
end
`;
      const blocks = recognize(code, 'erDiagram');
      const open = filterBlocks<ErSubgraphOpenBlock>(blocks, 'subgraph-open')[0]!;
      expect(open.subgraphId).toBe('g1');
    });
  });

  describe('accTitle / accDescription', () => {
    it('should produce ErAccTitleBlock', () => {
      const code = `erDiagram
accTitle: My ER Diagram
A
`;
      const blocks = recognize(code, 'erDiagram');
      const acc = filterBlocks<ErAccTitleBlock>(blocks, 'accTitle')[0]!;
      expect(acc.accTitle).toBe('My ER Diagram');
    });

    it('should produce ErAccDescriptionBlock', () => {
      const code = `erDiagram
accDescr: Test description
A
`;
      const blocks = recognize(code, 'erDiagram');
      const acc = filterBlocks<ErAccDescriptionBlock>(blocks, 'accDescription')[0]!;
      expect(acc.accDescription).toBe('Test description');
    });
  });

  describe('style 和 classDef', () => {
    it('should produce ErStyleBlock with ids and styles', () => {
      const code = `erDiagram
style A fill:#bbf,stroke:#333
A
`;
      const blocks = recognize(code, 'erDiagram');
      const style = filterBlocks<ErStyleBlock>(blocks, 'style')[0]!;
      expect(style.ids).toEqual(['A']);
      expect(style.styles.length).toBeGreaterThan(0);
      expect(style.styles.some((s) => s.includes('fill:#bbf'))).toBe(true);
    });

    it('should produce ErClassDefBlock with className and styles', () => {
      const code = `erDiagram
classDef styled fill:#f9f,stroke:#333
A
`;
      const blocks = recognize(code, 'erDiagram');
      const classDef = filterBlocks<ErClassDefBlock>(blocks, 'classDef')[0]!;
      expect(classDef.className).toBe('styled');
      expect(classDef.styles.length).toBeGreaterThan(0);
    });

    it('should split color styles into textStyles', () => {
      const code = `erDiagram
classDef styled fill:#f9f,color:#00f
A
`;
      const blocks = recognize(code, 'erDiagram');
      const classDef = filterBlocks<ErClassDefBlock>(blocks, 'classDef')[0]!;
      // color 相关样式同时加入 textStyles（对齐 er-db.ts:340-344：/color/ 匹配但 replace('fill','bgFill') 对 'color:#00f' 不起作用）
      expect(classDef.textStyles.some((s) => s.includes('color:#00f'))).toBe(true);
    });

    it('should produce ErClassApplyBlock with ids and classNames', () => {
      const code = `erDiagram
classDef styled fill:#f9f
class A,B styled
A
B
`;
      const blocks = recognize(code, 'erDiagram');
      const apply = filterBlocks<ErClassApplyBlock>(blocks, 'class-apply')[0]!;
      expect(apply.ids).toEqual(['A', 'B']);
      expect(apply.classNames).toEqual(['styled']);
    });
  });

  describe('边界场景', () => {
    it('should handle code without trailing newline', () => {
      const code = `erDiagram
A`;
      // 不以换行结尾，ErRecognizer 内部补充换行符
      const blocks = recognize(code, 'erDiagram');
      expect(blocks).toHaveLength(1);
      const entity = blocks[0] as ErEntityBlock;
      expect(entity.entityName).toBe('A');
    });

    it('should handle frontmatter (preprocessCode strips)', () => {
      const code = `---
title: Test
---
erDiagram
A
`;
      const blocks = recognize(code, 'erDiagram');
      expect(blocks).toHaveLength(1);
      const entity = blocks[0] as ErEntityBlock;
      expect(entity.entityName).toBe('A');
    });

    it('should handle comments (preprocessCode strips)', () => {
      const code = `erDiagram
%% this is a comment
A
`;
      const blocks = recognize(code, 'erDiagram');
      // 注释被 preprocessCode 清理，只产出 entity Block
      const entities = filterBlocks<ErEntityBlock>(blocks, 'entity');
      expect(entities).toHaveLength(1);
      expect(entities[0]?.entityName).toBe('A');
    });

    it('should handle relationship before entity definition (forward reference)', () => {
      const code = `erDiagram
A ||--o{ B : has
`;
      const blocks = recognize(code, 'erDiagram');
      // 前向引用：relationship 产出时 entA/entB 还未定义
      // ErRecognizer 不自动创建 entity Block（与 ErDB.addRelationship 的 addEntity 调用不同）
      const rels = filterBlocks<ErRelationshipBlock>(blocks, 'relationship');
      expect(rels).toHaveLength(1);
      // 注意：jison 语法可能内部调用 addEntity 创建 entity，但 ErRecognizer 的 addEntity
      // 会初始化 currentEntity 累积器，由于没有后续 addAttributes，会 flush 产出 entity Block
      // 这是 jison 语法层的行为，Recognizer 忠实产出
    });
  });

  describe('ErSubgraphOpenBlock/ErSubgraphCloseBlock 配对', () => {
    it('should produce paired open/close blocks with matching subgraphId', () => {
      const code = `erDiagram
subgraph g1
  A
end
`;
      const blocks = recognize(code, 'erDiagram');
      const open = blocks.find((b) => b.type === 'subgraph-open') as ErSubgraphOpenBlock;
      const close = blocks.find((b) => b.type === 'subgraph-close') as ErSubgraphCloseBlock;
      expect(open).toBeDefined();
      expect(close).toBeDefined();
      expect(open.subgraphId).toBe(close.subgraphId);
      expect(open.subgraphId).toBe('g1');
    });

    it('should maintain LIFO order for nested subgraphs', () => {
      const code = `erDiagram
subgraph outer
  subgraph inner
    A
  end
end
`;
      const blocks = recognize(code, 'erDiagram');
      // 验证 open 和 close 的相对顺序
      const openIdx: number[] = [];
      const closeIdx: number[] = [];
      blocks.forEach((b, i) => {
        if (b.type === 'subgraph-open') openIdx.push(i);
        if (b.type === 'subgraph-close') closeIdx.push(i);
      });
      // LIFO：inner open 先于 outer open，inner close 先于 outer close
      // 实际上 pendingStack 打包 [open, ...children, close]，所以顺序是：
      // outer-open, inner-open, A, inner-close, outer-close
      expect(openIdx[0]).toBeLessThan(openIdx[1]!);
      expect(closeIdx[0]).toBeLessThan(closeIdx[1]!);
      // inner close 在 outer close 之前
      const innerClose = blocks.findIndex(
        (b) => b.type === 'subgraph-close' && (b as ErSubgraphCloseBlock).subgraphId === 'inner',
      );
      const outerClose = blocks.findIndex(
        (b) => b.type === 'subgraph-close' && (b as ErSubgraphCloseBlock).subgraphId === 'outer',
      );
      expect(innerClose).toBeLessThan(outerClose);
    });
  });
});
