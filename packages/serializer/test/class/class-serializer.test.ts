/**
 * class-serializer 行为验证测试
 *
 * M3 重构 L2-7：切换为通过统一入口 serializeMermaid 验证（老路径 serializeClass 已删除）。
 * 验证 classDiagram 序列化的行为：
 *   - 基本序列化（空画布、类节点、stereotype、泛型）
 *   - 成员序列化（visibility、static/abstract、方法参数、属性）
 *   - 关系序列化（7 种关系类型）
 *   - 基数和标签序列化
 *   - namespace 序列化（含嵌套）
 *   - Note 序列化
 *   - 样式系统（classDef、class 应用、style）
 *   - direction 序列化
 *   - 边界场景（非 classDiagram 类型）
 */
import { describe, it, expect } from 'vitest';
import { serializeMermaid } from '../../src/index.js';
import { RELATION_TYPE } from '../../src/parser/class/constants.js';
import type {
  GraphCanvasState,
  MermaidNode,
  MermaidEdge,
  NodeMember,
  ClassRelationType,
  ClassLineType,
  ClassStereotype,
  MermaidNodeData,
  MermaidEdgeData,
} from '../../src/types.js';

// ============================================================
// 辅助函数
// ============================================================

/** 创建 class CanvasState */
function createClassCanvas(
  nodes: MermaidNode[] = [],
  edges: MermaidEdge[] = [],
  metadata: Record<string, unknown> = {},
  direction?: string,
): GraphCanvasState {
  return {
    diagramType: 'classDiagram',
    nodes,
    edges,
    ...(direction ? { direction: direction as GraphCanvasState['direction'] } : {}),
    metadata,
  };
}

/** 创建类节点 */
function createClassNode(
  id: string,
  options: {
    label?: string;
    members?: NodeMember[];
    stereotype?: ClassStereotype;
    annotations?: string[];
    generics?: string;
    classNames?: string[];
    styles?: string[];
    parentId?: string;
  } = {},
): MermaidNode {
  const {
    label,
    members,
    stereotype,
    annotations,
    generics,
    classNames,
    styles,
    parentId,
  } = options;
  const data: MermaidNodeData = {
    label: label ?? id,
    shape: 'class-box',
    ...(members ? { members } : {}),
    ...(stereotype ? { stereotype } : {}),
    ...(annotations ? { annotations } : {}),
    ...(generics ? { generics } : {}),
    ...(classNames ? { classNames } : {}),
    ...(styles ? { styles } : {}),
  };
  return {
    id,
    type: 'class-box',
    position: { x: 0, y: 0 },
    data,
    ...(parentId ? { parentId, extent: 'parent' as const } : {}),
  };
}

/** 创建 namespace 节点（M3 重构：type='class-namespace'，对齐 ClassBlockType 命名规范） */
function createNamespaceNode(id: string, label?: string, parentId?: string): MermaidNode {
  return {
    id,
    type: 'class-namespace',
    position: { x: 0, y: 0 },
    data: {
      label: label ?? id,
      shape: 'rect',
    },
    ...(parentId ? { parentId, extent: 'parent' as const } : {}),
  };
}

/**
 * 语义关系类型 → 数值型关系字段 + 线型映射
 *
 * M3 重构后 MermaidEdgeData 使用数值型 relationType1/relationType2（对齐 jison ClassDB），
 * 语义类型 ClassRelationType 编码了 relationType + lineType 的组合：
 *   - extension    = EXTENSION(1) + line
 *   - realization  = EXTENSION(1) + dotted
 *   - composition  = COMPOSITION(2) + line
 *   - aggregation  = AGGREGATION(0) + line
 *   - association  = DEPENDENCY(3) + line
 *   - dependency   = DEPENDENCY(3) + dotted
 *   - lollipop     = LOLLIPOP(4) 在 target 端 + line
 */
const SEMANTIC_TO_RELATION_FIELDS: Readonly<Record<
  ClassRelationType,
  { relationType1?: number; relationType2?: number; lineType: ClassLineType }
>> = {
  extension: { relationType1: RELATION_TYPE.EXTENSION, lineType: 'line' },
  realization: { relationType1: RELATION_TYPE.EXTENSION, lineType: 'dotted' },
  composition: { relationType1: RELATION_TYPE.COMPOSITION, lineType: 'line' },
  aggregation: { relationType1: RELATION_TYPE.AGGREGATION, lineType: 'line' },
  // association: DEPENDENCY 在右端（A --> B），与 parser 的 `A --> B` → relationType2=3 对齐
  association: { relationType2: RELATION_TYPE.DEPENDENCY, lineType: 'line' },
  dependency: { relationType1: RELATION_TYPE.DEPENDENCY, lineType: 'dotted' },
  lollipop: { relationType2: RELATION_TYPE.LOLLIPOP, lineType: 'line' },
};

/** 创建关系边 */
function createRelationEdge(
  id: string,
  source: string,
  target: string,
  relationType: ClassRelationType,
  options: {
    label?: string;
    cardinality?: { from: string; to: string };
  } = {},
): MermaidEdge {
  const { label, cardinality } = options;
  const mapped = SEMANTIC_TO_RELATION_FIELDS[relationType];
  const data: MermaidEdgeData = {
    edgeStyle: mapped.lineType === 'dotted' ? 'dotted' : 'line',
    ...(mapped.relationType1 !== undefined ? { relationType1: mapped.relationType1 } : {}),
    ...(mapped.relationType2 !== undefined ? { relationType2: mapped.relationType2 } : {}),
    lineType: mapped.lineType,
    ...(label ? { label, relationLabel: label } : {}),
    ...(cardinality ? { cardinality1: cardinality.from, cardinality2: cardinality.to } : {}),
  };
  return {
    id,
    source,
    target,
    type: 'class-relation',
    data,
  };
}

/** 创建成员 */
function createMember(
  name: string,
  options: {
    visibility?: '+' | '-' | '#' | '~' | '';
    isMethod?: boolean;
    type?: string;
    returnType?: string;
    parameters?: string;
    isStatic?: boolean;
    isAbstract?: boolean;
  } = {},
): NodeMember {
  const {
    visibility = '+',
    isMethod = false,
    type,
    returnType,
    parameters,
    isStatic = false,
    isAbstract = false,
  } = options;
  return {
    name,
    visibility,
    isStatic,
    isAbstract,
    isMethod,
    ...(type !== undefined ? { type } : {}),
    ...(returnType !== undefined ? { returnType } : {}),
    ...(parameters !== undefined ? { parameters } : {}),
  };
}

// ============================================================
// 测试用例
// ============================================================

describe('ClassSerializer 行为验证', () => {
  describe('基本序列化', () => {
    it('应序列化空画布为 classDiagram 头', () => {
      const canvas = createClassCanvas();
      const result = serializeMermaid(canvas);

      expect(result.errors).toHaveLength(0);
      expect(result.mermaid).toBe('classDiagram\n');
    });

    it('应序列化无成员的类节点为单行声明', () => {
      const canvas = createClassCanvas([createClassNode('Animal')]);
      const result = serializeMermaid(canvas);

      expect(result.errors).toHaveLength(0);
      expect(result.mermaid).toContain('class Animal');
    });

    it('应序列化带成员的类节点为多行块', () => {
      const canvas = createClassCanvas([
        createClassNode('Animal', {
          members: [
            createMember('name', { visibility: '+', type: 'String' }),
            createMember('age', { visibility: '-', type: 'int' }),
            createMember('eat', { visibility: '+', isMethod: true, returnType: 'void' }),
          ],
        }),
      ]);
      const result = serializeMermaid(canvas);

      expect(result.errors).toHaveLength(0);
      expect(result.mermaid).toContain('class Animal {');
      expect(result.mermaid).toContain('+name: String');
      expect(result.mermaid).toContain('-age: int');
      expect(result.mermaid).toContain('+eat(): void');
      expect(result.mermaid).toContain('}');
    });
  });

  describe('stereotype 序列化', () => {
    it('应序列化 interface stereotype', () => {
      const canvas = createClassCanvas([
        createClassNode('Shape', {
          stereotype: 'interface',
          annotations: ['interface'],
          members: [createMember('draw', { visibility: '+', isMethod: true, returnType: 'void' })],
        }),
      ]);
      const result = serializeMermaid(canvas);

      expect(result.errors).toHaveLength(0);
      expect(result.mermaid).toContain('<<interface>>');
      expect(result.mermaid).toContain('+draw(): void');
    });

    it('应序列化 abstract stereotype', () => {
      const canvas = createClassCanvas([
        createClassNode('Animal', {
          stereotype: 'abstract',
          annotations: ['abstract'],
          members: [createMember('sound', { visibility: '+', isMethod: true, returnType: 'void' })],
        }),
      ]);
      const result = serializeMermaid(canvas);

      expect(result.errors).toHaveLength(0);
      expect(result.mermaid).toContain('<<abstract>>');
    });

    it('应序列化 enum stereotype', () => {
      const canvas = createClassCanvas([
        createClassNode('Color', {
          stereotype: 'enum',
          annotations: ['enum'],
        }),
      ]);
      const result = serializeMermaid(canvas);

      expect(result.errors).toHaveLength(0);
      expect(result.mermaid).toContain('<<enum>>');
    });
  });

  describe('泛型序列化', () => {
    it('应序列化泛型类为 List~Item~ 语法', () => {
      const canvas = createClassCanvas([
        createClassNode('List', {
          generics: 'Item',
          members: [createMember('items', { visibility: '+', type: 'Item[]' })],
        }),
      ]);
      const result = serializeMermaid(canvas);

      expect(result.errors).toHaveLength(0);
      expect(result.mermaid).toContain('class List~Item~');
    });
  });

  describe('成员序列化', () => {
    it('应序列化 + visibility', () => {
      const canvas = createClassCanvas([
        createClassNode('A', {
          members: [createMember('attr', { visibility: '+', type: 'Type' })],
        }),
      ]);
      const result = serializeMermaid(canvas);

      expect(result.mermaid).toContain('+attr: Type');
    });

    it('应序列化 - visibility', () => {
      const canvas = createClassCanvas([
        createClassNode('A', {
          members: [createMember('attr', { visibility: '-', type: 'Type' })],
        }),
      ]);
      const result = serializeMermaid(canvas);

      expect(result.mermaid).toContain('-attr: Type');
    });

    it('应序列化 # visibility', () => {
      const canvas = createClassCanvas([
        createClassNode('A', {
          members: [createMember('attr', { visibility: '#', type: 'Type' })],
        }),
      ]);
      const result = serializeMermaid(canvas);

      expect(result.mermaid).toContain('#attr: Type');
    });

    it('应序列化 ~ visibility', () => {
      const canvas = createClassCanvas([
        createClassNode('A', {
          members: [createMember('attr', { visibility: '~', type: 'Type' })],
        }),
      ]);
      const result = serializeMermaid(canvas);

      expect(result.mermaid).toContain('~attr: Type');
    });

    it('应序列化 static classifier *', () => {
      const canvas = createClassCanvas([
        createClassNode('A', {
          members: [createMember('staticAttr', { visibility: '+', type: 'Type', isStatic: true })],
        }),
      ]);
      const result = serializeMermaid(canvas);

      expect(result.mermaid).toContain('+staticAttr: Type*');
    });

    it('应序列化 abstract classifier $', () => {
      const canvas = createClassCanvas([
        createClassNode('A', {
          members: [createMember('abstractMethod', {
            visibility: '+',
            isMethod: true,
            returnType: 'void',
            isAbstract: true,
          })],
        }),
      ]);
      const result = serializeMermaid(canvas);

      expect(result.mermaid).toContain('+abstractMethod(): void$');
    });

    it('应序列化方法参数', () => {
      const canvas = createClassCanvas([
        createClassNode('A', {
          members: [createMember('method', {
            visibility: '+',
            isMethod: true,
            parameters: 'param1: Type, param2: Type',
            returnType: 'ReturnType',
          })],
        }),
      ]);
      const result = serializeMermaid(canvas);

      expect(result.mermaid).toContain('+method(param1: Type, param2: Type): ReturnType');
    });

    it('应序列化无类型属性', () => {
      const canvas = createClassCanvas([
        createClassNode('A', {
          members: [createMember('attr', { visibility: '+', type: undefined })],
        }),
      ]);
      const result = serializeMermaid(canvas);

      expect(result.mermaid).toContain('+attr');
      expect(result.mermaid).not.toContain('+attr:');
    });
  });

  describe('关系序列化（7 种类型）', () => {
    it('应序列化 extension 关系为 <|--', () => {
      const canvas = createClassCanvas(
        [createClassNode('A'), createClassNode('B')],
        [createRelationEdge('e1', 'A', 'B', 'extension')],
      );
      const result = serializeMermaid(canvas);

      expect(result.errors).toHaveLength(0);
      expect(result.mermaid).toContain('A <|-- B');
    });

    it('应序列化 composition 关系为 *--', () => {
      const canvas = createClassCanvas(
        [createClassNode('A'), createClassNode('B')],
        [createRelationEdge('e1', 'A', 'B', 'composition')],
      );
      const result = serializeMermaid(canvas);

      expect(result.errors).toHaveLength(0);
      expect(result.mermaid).toContain('A *-- B');
    });

    it('应序列化 aggregation 关系为 o--', () => {
      const canvas = createClassCanvas(
        [createClassNode('A'), createClassNode('B')],
        [createRelationEdge('e1', 'A', 'B', 'aggregation')],
      );
      const result = serializeMermaid(canvas);

      expect(result.errors).toHaveLength(0);
      expect(result.mermaid).toContain('A o-- B');
    });

    it('应序列化 association 关系为 -->', () => {
      const canvas = createClassCanvas(
        [createClassNode('A'), createClassNode('B')],
        [createRelationEdge('e1', 'A', 'B', 'association')],
      );
      const result = serializeMermaid(canvas);

      expect(result.errors).toHaveLength(0);
      expect(result.mermaid).toContain('A --> B');
    });

    it('应序列化 dependency 关系为 <..', () => {
      const canvas = createClassCanvas(
        [createClassNode('A'), createClassNode('B')],
        [createRelationEdge('e1', 'A', 'B', 'dependency')],
      );
      const result = serializeMermaid(canvas);

      expect(result.errors).toHaveLength(0);
      expect(result.mermaid).toContain('A <.. B');
    });

    it('应序列化 realization 关系为 <|..', () => {
      const canvas = createClassCanvas(
        [createClassNode('A'), createClassNode('B')],
        [createRelationEdge('e1', 'A', 'B', 'realization')],
      );
      const result = serializeMermaid(canvas);

      expect(result.errors).toHaveLength(0);
      expect(result.mermaid).toContain('A <|.. B');
    });

    it('应序列化 lollipop 关系为 --()', () => {
      const canvas = createClassCanvas(
        [createClassNode('A'), createClassNode('B')],
        [createRelationEdge('e1', 'A', 'B', 'lollipop')],
      );
      const result = serializeMermaid(canvas);

      expect(result.errors).toHaveLength(0);
      // M3 重构：lollipop 真实语法是 `--()` (LOLLIPOP token)，不是 `--o` (AGGREGATION)
      expect(result.mermaid).toContain('A --() B');
    });
  });

  describe('基数和标签序列化', () => {
    it('应序列化基数', () => {
      const canvas = createClassCanvas(
        [createClassNode('A'), createClassNode('B')],
        [createRelationEdge('e1', 'A', 'B', 'association', {
          cardinality: { from: '1', to: '0..*' },
        })],
      );
      const result = serializeMermaid(canvas);

      expect(result.errors).toHaveLength(0);
      expect(result.mermaid).toContain('"1"');
      expect(result.mermaid).toContain('"0..*"');
      expect(result.mermaid).toContain('A "1" --> "0..*" B');
    });

    it('应序列化标签', () => {
      const canvas = createClassCanvas(
        [createClassNode('A'), createClassNode('B')],
        [createRelationEdge('e1', 'A', 'B', 'association', { label: 'places' })],
      );
      const result = serializeMermaid(canvas);

      expect(result.errors).toHaveLength(0);
      expect(result.mermaid).toContain('A --> B : places');
    });

    it('应序列化基数和标签', () => {
      const canvas = createClassCanvas(
        [createClassNode('A'), createClassNode('B')],
        [createRelationEdge('e1', 'A', 'B', 'association', {
          cardinality: { from: '1', to: '0..*' },
          label: 'places',
        })],
      );
      const result = serializeMermaid(canvas);

      expect(result.errors).toHaveLength(0);
      expect(result.mermaid).toContain('A "1" --> "0..*" B : places');
    });
  });

  describe('namespace 序列化', () => {
    it('应序列化 namespace 含子类', () => {
      const canvas = createClassCanvas([
        createNamespaceNode('A'),
        createClassNode('B', {
          members: [createMember('attr', { visibility: '+', type: 'Type' })],
          parentId: 'A',
        }),
      ]);
      const result = serializeMermaid(canvas);

      expect(result.errors).toHaveLength(0);
      expect(result.mermaid).toContain('namespace A {');
      expect(result.mermaid).toContain('class B {');
      expect(result.mermaid).toContain('+attr: Type');
      expect(result.mermaid).toContain('}');
    });

    it('应序列化嵌套 namespace', () => {
      const canvas = createClassCanvas([
        createNamespaceNode('A'),
        createNamespaceNode('A.B', 'A.B', 'A'),
        createClassNode('C', { parentId: 'A.B' }),
      ]);
      const result = serializeMermaid(canvas);

      expect(result.errors).toHaveLength(0);
      expect(result.mermaid).toContain('namespace A {');
      expect(result.mermaid).toContain('namespace A.B {');
      expect(result.mermaid).toContain('class C');
    });
  });

  describe('Note 序列化', () => {
    it('应从 metadata.classNotes 序列化 note', () => {
      const canvas = createClassCanvas(
        [createClassNode('A')],
        [],
        {
          classNotes: [{
            classId: 'A',
            text: 'this is a note',
          }],
        },
      );
      const result = serializeMermaid(canvas);

      expect(result.errors).toHaveLength(0);
      expect(result.mermaid).toContain('note for A "this is a note"');
    });

    it('应转义 note 文本中的双引号', () => {
      const canvas = createClassCanvas(
        [createClassNode('A')],
        [],
        {
          classNotes: [{
            classId: 'A',
            text: 'say "hello"',
          }],
        },
      );
      const result = serializeMermaid(canvas);

      expect(result.errors).toHaveLength(0);
      expect(result.mermaid).toContain('note for A "say \\"hello\\""');
    });

    it('应从 note 节点和 note 边推断序列化', () => {
      const canvas = createClassCanvas(
        [
          createClassNode('A'),
          {
            id: 'note-1',
            type: 'class-note',
            position: { x: 0, y: 0 },
            data: { label: 'inferred note', shape: 'note' },
          },
        ],
        [
          {
            id: 'edge-A-note-1',
            source: 'A',
            target: 'note-1',
            type: 'note-edge',
            data: { edgeStyle: 'dotted' },
          },
        ],
      );
      const result = serializeMermaid(canvas);

      expect(result.errors).toHaveLength(0);
      expect(result.mermaid).toContain('note for A "inferred note"');
    });
  });

  describe('样式系统序列化', () => {
    it('应序列化 classDef 语句', () => {
      const canvas = createClassCanvas(
        [],
        [],
        {
          classDefs: [{
            className: 'red',
            styles: ['fill:#f00'],
            textStyles: [],
          }],
        },
      );
      const result = serializeMermaid(canvas);

      expect(result.errors).toHaveLength(0);
      expect(result.mermaid).toContain('classDef red fill:#f00');
    });

    it('应序列化 classDef 含多个样式', () => {
      const canvas = createClassCanvas(
        [],
        [],
        {
          classDefs: [{
            className: 'red',
            styles: ['fill:#f00', 'stroke:#900'],
            textStyles: [],
          }],
        },
      );
      const result = serializeMermaid(canvas);

      expect(result.errors).toHaveLength(0);
      expect(result.mermaid).toContain('classDef red fill:#f00,stroke:#900');
    });

    it('应序列化 class 应用语句', () => {
      const canvas = createClassCanvas([
        createClassNode('A', { classNames: ['red'] }),
      ]);
      const result = serializeMermaid(canvas);

      expect(result.errors).toHaveLength(0);
      expect(result.mermaid).toContain('class A ::: red');
    });

    it('应序列化多个 class 应用', () => {
      const canvas = createClassCanvas([
        createClassNode('A', { classNames: ['red', 'bold'] }),
      ]);
      const result = serializeMermaid(canvas);

      expect(result.errors).toHaveLength(0);
      expect(result.mermaid).toContain('class A ::: red');
      expect(result.mermaid).toContain('class A ::: bold');
    });

    it('应序列化 style 语句', () => {
      const canvas = createClassCanvas([
        createClassNode('A', { styles: ['fill:#f00'] }),
      ]);
      const result = serializeMermaid(canvas);

      expect(result.errors).toHaveLength(0);
      expect(result.mermaid).toContain('style A fill:#f00');
    });

    it('应序列化 style 含多个样式', () => {
      const canvas = createClassCanvas([
        createClassNode('A', { styles: ['fill:#f00', 'stroke:#900'] }),
      ]);
      const result = serializeMermaid(canvas);

      expect(result.errors).toHaveLength(0);
      expect(result.mermaid).toContain('style A fill:#f00,stroke:#900');
    });
  });

  describe('direction 序列化', () => {
    it('应从 metadata.direction 序列化 direction', () => {
      const canvas = createClassCanvas(
        [createClassNode('A')],
        [],
        { direction: 'LR' },
      );
      const result = serializeMermaid(canvas);

      expect(result.errors).toHaveLength(0);
      expect(result.mermaid).toContain('direction LR');
    });

    it('无 metadata.direction 时不输出 direction block', () => {
      // M3 修订：删除 ?? graphCanvas.direction fallback 后，
      // 仅 canvas.direction 设置但 metadata.direction 未设置时不应输出 direction
      // （原始无 direction 声明的代码不应被序列化为 direction TD，对齐官方示例）
      const canvas = createClassCanvas(
        [createClassNode('A')],
        [],
        {},
        'TB',
      );
      const result = serializeMermaid(canvas);

      expect(result.errors).toHaveLength(0);
      expect(result.mermaid).not.toContain('direction');
    });
  });

  describe('无障碍信息序列化', () => {
    it('应序列化 accTitle 和 accDescription', () => {
      const canvas = createClassCanvas(
        [createClassNode('A')],
        [],
        {
          accTitle: 'My Title',
          accDescription: 'My Description',
        },
      );
      const result = serializeMermaid(canvas);

      expect(result.errors).toHaveLength(0);
      expect(result.mermaid).toContain('accTitle: My Title');
      expect(result.mermaid).toContain('accDescr: My Description');
    });
  });

  describe('完整画布序列化', () => {
    it('应序列化包含多种元素的完整画布', () => {
      const canvas = createClassCanvas(
        [
          createClassNode('Animal', {
            members: [
              createMember('name', { visibility: '+', type: 'String' }),
              createMember('eat', { visibility: '+', isMethod: true, returnType: 'void' }),
            ],
          }),
          createClassNode('Dog'),
          createClassNode('Cat'),
        ],
        [
          createRelationEdge('e1', 'Animal', 'Dog', 'extension'),
          createRelationEdge('e2', 'Animal', 'Cat', 'extension'),
        ],
        { direction: 'LR' },
      );
      const result = serializeMermaid(canvas);

      expect(result.errors).toHaveLength(0);
      expect(result.mermaid).toContain('classDiagram');
      expect(result.mermaid).toContain('direction LR');
      expect(result.mermaid).toContain('class Animal {');
      expect(result.mermaid).toContain('+name: String');
      expect(result.mermaid).toContain('+eat(): void');
      expect(result.mermaid).toContain('class Dog');
      expect(result.mermaid).toContain('class Cat');
      expect(result.mermaid).toContain('Animal <|-- Dog');
      expect(result.mermaid).toContain('Animal <|-- Cat');
    });
  });
});
