# 序列化显式声明跟踪设计文档

## 状态
[已执行]

## 背景

用户输入 `Alice->>+John: Hello`（无 `participant` 声明），序列化输出多了 `participant Alice` / `participant John`，破坏 round-trip 一致性。

**根因**：`serializeParticipants`（participant-serializer.ts）总是输出所有 nodes 的 participant 声明；parser 不区分显式声明（用户写了 `participant X`）vs 消息派生（消息中引用但未显式声明）。

**jison 语义分析**（已确认数据流）：

| 来源 | jison 规则 | apply 参数 | addActor `type` 参数 |
|------|-----------|-----------|---------------------|
| `participant Alice` | line 265 `$2.draw='participant'` | `{type:'addParticipant', draw:'participant'}` | `'participant'`（定义） |
| `actor Alice` | line 267 `$2.draw='actor'` | `{type:'addParticipant', draw:'actor'}` | `'actor'`（定义） |
| `Alice->>John: msg` | line 380 `actor: ACTOR {$$={type:'addParticipant', actor:$1}}` | `{type:'addParticipant', actor:'Alice'}`（无 draw） | `undefined` |
| `create participant Alice` | line 168 | `{type:'createParticipant', draw:'participant'}` | `'participant'`（定义） |

**判别信号**：`addActor` 第 4 参数 `type`（= `obj.draw`）：
- 定义（`'participant'`/`'actor'`/...）→ 显式声明
- `undefined` → 消息派生

---

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/src/parser/sequence/types.ts` | 修改 | Actor 接口新增 `explicitlyDeclared?: boolean` 字段 | serializer |
| `packages/serializer/src/parser/sequence/sequence-db.ts` | 修改 | `addActor` 推断 `isExplicit = type !== undefined`，设置 `actor.explicitlyDeclared`（已存在时取 OR 不降级） | serializer |
| `packages/serializer/src/types.ts` | 修改 | `MermaidNodeData` 新增 `sequenceExplicitlyDeclared?: boolean` 字段 | serializer |
| `packages/serializer/src/parser/sequence/sequence-parser.ts` | 修改 | `mapAstToCanvasState` 传播 `actor.explicitlyDeclared` → `node.data.sequenceExplicitlyDeclared` | serializer |
| `packages/serializer/src/parser/sequence/sequence-ast-mapper.ts` | 修改 | `mapCanvasStateToAst` 从 `node.data.sequenceExplicitlyDeclared` 读取（默认 `true`，UI 创建的 node 视为显式） | serializer |
| `packages/serializer/src/serializer/sequence/participant-serializer.ts` | 修改 | `serializeParticipants` 跳过 `sequenceExplicitlyDeclared === false` 的节点 | serializer |

---

## 调用路径

### 正向（source → CanvasState）

```
源代码 "Alice->>+John: Hello"
  ↓ jison 解析
  actor: ACTOR → {type:'addParticipant', actor:'Alice'}（无 draw）
  ↓ SequenceDB.apply({type:'addParticipant', actor:'Alice'})
  ↓ addActor('Alice', 'Alice', desc, type=undefined, config)
  ↓ isExplicit = (type !== undefined) = false
  ↓ Actor.explicitlyDeclared = false
  ↓ SequenceAST.actors['Alice'].explicitlyDeclared = false
  ↓ mapAstToCanvasState(ast)
  ↓ node.data.sequenceExplicitlyDeclared = actor.explicitlyDeclared = false
  ↓ CanvasState.nodes[0].data.sequenceExplicitlyDeclared = false
```

### 反向（CanvasState → source）

```
CanvasState.nodes[0].data.sequenceExplicitlyDeclared = false
  ↓ mapCanvasStateToAst(canvas)
  ↓ Actor.explicitlyDeclared = node.data.sequenceExplicitlyDeclared ?? true = false
  ↓ SequenceAST.actors['Alice'].explicitlyDeclared = false
  ↓ serializeSequence(ast) → serializeParticipants(nodes, boxes)
  ↓ 跳过 sequenceExplicitlyDeclared === false 的节点
  ↓ 输出：无 participant 声明（只输出消息）
```

### UI 创建节点（默认显式）

```
用户通过 UI 添加新参与者 "Bob"
  ↓ node.data.sequenceExplicitlyDeclared = undefined（未设置）
  ↓ mapCanvasStateToAst: explicitlyDeclared = undefined ?? true = true
  ↓ serializeParticipants: 输出 "participant Bob"
```

---

## 接口签名

### 1. Actor 接口新增字段（types.ts）

```typescript
export interface Actor {
  // ... 现有字段 ...
  /**
   * 是否为显式声明（`participant`/`actor` 语句）vs 消息派生
   *
   * - true: 用户显式写了 `participant X` / `actor X` / `create participant X`
   * - false: 从消息引用派生（`X->>Y: msg` 中 X/Y 未显式声明）
   * - undefined: 兼容旧数据（mapCanvasStateToAst 默认为 true，UI 创建视为显式）
   *
   * 序列化层（serializeParticipants）跳过 explicitlyDeclared === false 的 actor
   */
  explicitlyDeclared?: boolean;
}
```

### 2. addActor 推断逻辑（sequence-db.ts）

```typescript
// 在 addActor 方法内，创建 actor 对象时：
const isExplicit = type !== undefined;
// ...
const actor: Actor = {
  // ... 现有字段 ...
  explicitlyDeclared: old?.explicitlyDeclared === true || isExplicit,
};
```

**语义保证**：
- 新 actor（old undefined）：`undefined === true || isExplicit` = `isExplicit`
- 已存在 + 早期返回（`name === old.name && description == null`）：保留 old.explicitlyDeclared 不变
- 已存在 + 覆盖：`old.explicitlyDeclared === true || isExplicit` — 显式不降级（OR 语义）

### 3. MermaidNodeData 新增字段（types.ts）

```typescript
export type MermaidNodeData = {
  // ... 现有字段 ...
  /** sequenceDiagram: 是否为显式声明（participant/actor 语句）vs 消息派生
   *  undefined 表示 UI 创建或旧数据，序列化时默认视为显式（输出 participant 声明） */
  sequenceExplicitlyDeclared?: boolean;
};
```

### 4. mapAstToCanvasState 传播（sequence-parser.ts）

```typescript
// 在 actors → nodes 映射循环内：
const data: MermaidNodeData = {
  // ... 现有字段 ...
  sequenceExplicitlyDeclared: actor.explicitlyDeclared,
};
```

### 5. mapCanvasStateToAst 读取（sequence-ast-mapper.ts）

```typescript
// 在 buildActorFromNode 函数内：
function buildActorFromNode(node: MermaidNode, ...): Actor {
  return {
    // ... 现有字段 ...
    // UI 创建的 node（sequenceExplicitlyDeclared undefined）视为显式声明
    explicitlyDeclared: node.data.sequenceExplicitlyDeclared ?? true,
  };
}
```

### 6. serializeParticipants 过滤（participant-serializer.ts）

```typescript
// 在遍历无 box 参与者时：
for (const node of nodes) {
  if (!boxedActorKeys.has(node.id)) {
    // 跳过消息派生的参与者（非显式声明）
    if (node.data.sequenceExplicitlyDeclared === false) continue;
    lines.push(serializeSingleParticipant(node));
  }
}

// 在遍历 box 内参与者时：
for (const actorKey of box.actorKeys) {
  const node = nodes.find((n) => n.id === actorKey);
  if (node) {
    // box 内参与者总是显式声明（jison box_section 只允许 participant_statement）
    // 此处保留原逻辑，不跳过（防御性：若 sequenceExplicitlyDeclared === false 仍输出，
    //   因为 box 结构需要参与者填充，否则输出空 box "box Foo\nend" 更奇怪）
    lines.push(`  ${serializeSingleParticipant(node)}`);
  }
}
```

---

## 边界场景验证

| 场景 | 输入 | 预期输出 | 验证 |
|------|------|---------|------|
| 纯消息（无 participant） | `Alice->>+John: Hello` | `Alice->>+John: Hello`（无 participant） | ✓ 两者 explicitlyDeclared=false |
| 显式 participant | `participant Alice\nAlice->>+John: Hello` | `participant Alice\nAlice->>+John: Hello` | ✓ Alice=true, John=false |
| 显式 actor | `actor Alice\nAlice->>+John: Hello` | `actor Alice\nAlice->>+John: Hello` | ✓ Alice=true, John=false |
| 别名 | `participant Alice as Alice2\nAlice->>+John: Hello` | `participant Alice as Alice2\nAlice->>+John: Hello` | ✓ Alice=true |
| create participant | `create participant Alice\nAlice->>+John: Hello` | `create participant Alice\nAlice->>+John: Hello` | ✓ Alice=true |
| 先消息后 participant | `Alice->>+John: Hello\nparticipant Alice` | `participant Alice\nAlice->>+John: Hello` | ✓ Alice 升级为 true（OR 语义） |
| UI 添加节点 | 解析后通过 UI 添加 Bob | 输出 `participant Bob` | ✓ undefined ?? true = true |
| box 内参与者 | `box Foo\nparticipant A\nend\nA->>B: msg` | `box Foo\nparticipant A\nend\nA->>B: msg` | ✓ A=true, B=false（box 外派生） |
| Note 派生 | `note left of Alice: msg`（无 participant） | `note left of Alice: msg`（无 participant） | ✓ Alice=false（note actor 派生） |

---

## 评审记录

- 评审时间：2026-07-02
- 评审结论：待用户确认
