# 模块 M13 — 集成验证模块设计文档

> **类型引用说明**: 本模块所有核心类型统一引用 `packages/serializer/src/types.ts`（M0 已定义），本模块不重新定义任何类型。集成测试和画布注册表均引用 M0 类型。

## 状态
[已执行]

## 背景
M0-M12 完成了 12 个图表类型的全量重构设计，每个模块独立设计了解析器、序列化器、编辑器画布、编辑面板。M13 是集成验证模块，负责：
1. **跨模块一致性验证** — 确保所有模块的 CanvasState 联合类型、MermaidNode/MermaidEdge 扩展字段、解析器/序列化器注册表一致
2. **端到端流程验证** — 从用户输入 Mermaid 代码 → 解析 → CanvasState → WebSocket → 编辑器渲染 → 编辑 → 序列化 → Mermaid 代码的完整 round-trip
3. **官方示例回归测试** — 所有 12 个图表类型的官方示例必须通过 round-trip 测试
4. **编辑功能完整性验证** — 所有模块的编辑面板必须支持完整的编辑操作
5. **模块边界验证** — 确保 serializer 不引用 React/DOM，editor 不引用 MCP/WebSocket
6. **构建系统验证** — jison 编译产物、tsup 打包、Vite 构建全部通过
7. **性能验证** — 大型图表（100+ 节点）的解析/渲染/编辑性能

## L0 决策依据
- **L0 决策 4**: 方案B 分模块重构 → M13 作为集成验证模块，在所有模块完成后进行
- **L0 决策 6**: 方案D 行为验证测试 → M13 包含完整的行为验证测试套件
- **institution.md**: "代码审查：证据驱动验证，禁止'大致通过'" → M13 必须有完整的验证证据
- **用户要求**: "必须按照标准形式识别和渲染！必须保证编辑功能完整完善！" → M13 验证所有模块符合标准

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/src/types.ts` | 不修改 | M0 已定义所有 CanvasState 联合类型（12 种 diagramType），本模块仅引用验证 | packages/serializer |
| `packages/serializer/src/parse-dispatcher.ts` | 不修改 | M1-M12 已接入 12 个解析器（switch-case 分发），本模块验证分发完整性 | packages/serializer |
| `packages/serializer/src/serialize-dispatcher.ts` | 不修改 | M1-M12 已接入 12 个序列化器（switch-case 分发）+ detectDiagramType，本模块验证分发完整性 | packages/serializer |
| `packages/serializer/src/browser.ts` | 不修改 | M1-M12 已导出所有公共 API，本模块验证导出完整性 | packages/serializer |
| `packages/serializer/test/integration/round-trip.test.ts` | 新增 | 端到端 round-trip 测试（所有 12 个图表类型，引用 M0 types.ts 类型） | packages/serializer |
| `packages/serializer/test/integration/official-examples.test.ts` | 新增 | 官方示例回归测试（所有 12 个图表类型的官方示例） | packages/serializer |
| `packages/serializer/test/integration/cross-module-consistency.test.ts` | 新增 | 跨模块一致性测试（CanvasState 联合类型/dispatcher 分发完整性/detectDiagramType 覆盖） | packages/serializer |
| `packages/serializer/test/integration/module-boundary.test.ts` | 新增 | 模块边界测试（serializer 不引用 React/DOM） | packages/serializer |
| `packages/editor/src/canvas.tsx` | 不修改 | 主分发器（diagramType → GraphCanvas/SequenceCanvas/GanttCanvas/renderSpecialized），本模块验证分发完整性 | packages/editor |
| `packages/editor/src/specialized/index.tsx` | 不修改 | 数据图表分发（renderSpecialized switch-case 4 种），本模块验证分发完整性 | packages/editor |
| `packages/editor/test/integration/render-test.test.tsx` | 新增 | 渲染测试（所有 12 个 Canvas 组件能正确渲染官方示例） | packages/editor |
| `packages/editor/test/integration/edit-test.test.tsx` | 新增 | 编辑测试（所有 12 个 Canvas 组件支持完整编辑操作） | packages/editor |
| `packages/server/test/integration/websocket-sync.test.ts` | 新增 | WebSocket 同步测试（CanvasState 联合类型的序列化/反序列化） | packages/server |
| `docs/design/fractal-design-20260621-全量重构/集成验证报告.md` | 新增 | 集成验证报告（所有验证结果汇总） | docs |

## 调用路径

### 集成验证流程
```
M0-M12 实现完成
  ↓
1. 类型一致性验证
   ├─ 检查 CanvasState 联合类型包含所有 12 种 diagramType
   ├─ 检查 MermaidNode.data 包含所有模块的扩展字段
   ├─ 检查 MermaidEdge.data 包含所有模块的扩展字段
   └─ 检查 GraphCanvasState/ChartCanvasState 子类型完整
  ↓
2. dispatcher 分发完整性验证
   ├─ 检查 parse-dispatcher.ts 的 parseMermaid 覆盖所有 12 种 diagramType
   ├─ 检查 serialize-dispatcher.ts 的 serializeMermaid 覆盖所有 12 种 diagramType
   ├─ 检查 serialize-dispatcher.ts 的 detectDiagramType 覆盖所有 12 种首行关键字
   ├─ 检查 canvas.tsx 的 Canvas 组件覆盖所有 12 种 diagramType 分发
   └─ 检查 specialized/index.tsx 的 renderSpecialized 覆盖 4 种数据图表分发
  ↓
3. 模块边界验证
   ├─ packages/serializer 不引用 react/react-dom/d3
   ├─ packages/editor 不引用 ws/mcp
   ├─ packages/server 不引用 react/react-dom
   └─ packages/vscode-extension 不直接访问 Store
  ↓
4. 官方示例 round-trip 测试
   ├─ flowchart: 4 个官方示例
   ├─ sequence: 3 个官方示例
   ├─ class: 2 个官方示例
   ├─ er: 2 个官方示例
   ├─ state: 3 个官方示例
   ├─ mindmap: 2 个官方示例
   ├─ architecture: 3 个官方示例
   ├─ gantt: 2 个官方示例
   ├─ pie: 2 个官方示例
   ├─ timeline: 2 个官方示例
   ├─ quadrantChart: 2 个官方示例
   └─ xychart: 3 个官方示例
  ↓
5. 编辑功能验证
   ├─ 每个 Canvas 组件支持拖拽节点
   ├─ 每个 Canvas 组件支持双击编辑
   ├─ 每个 Canvas 组件支持右键菜单
   ├─ 每个 Canvas 组件支持添加/删除节点
   └─ 每个 Canvas 组件支持属性面板编辑
  ↓
6. WebSocket 同步验证
   ├─ CanvasState 联合类型的 JSON 序列化/反序列化
   ├─ canvas_update 消息广播
   ├─ canvas_edit 消息部分更新
   └─ 多客户端冲突解决（Last Write Wins）
  ↓
7. 构建系统验证
   ├─ pnpm typecheck 通过
   ├─ pnpm lint 通过
   ├─ pnpm test 通过（所有单元测试 + 集成测试）
   ├─ pnpm build 通过（所有包构建成功）
   └─ jison 编译产物生成正确
  ↓
8. 性能验证（后续迭代，M13 未实现）
   ├─ 100 节点 flowchart 解析 < 100ms
   ├─ 100 节点 flowchart 渲染 < 500ms
   ├─ 100 节点 flowchart 编辑 < 50ms
   └─ round-trip < 200ms
   ↓
输出集成验证报告
```

## 接口签名

> **类型引用**: 所有类型从 `@mermaid2aichat/serializer` import（指向 `packages/serializer/src/types.ts`），本模块不重新定义任何类型。

```typescript
// 从 @mermaid2aichat/serializer 引用（不重新定义）
import type {
  CanvasState,
  DiagramType,
  GraphCanvasState,
  ChartCanvasState,
  MermaidNode,
  MermaidEdge,
  ErrorCollector,
  ParseResult,
  SerializeResult,
} from '@mermaid2aichat/serializer';
import { parseMermaid, serializeMermaid, detectDiagramType } from '@mermaid2aichat/serializer';
```

### dispatcher 分发验证工具

```typescript
/** 验证 parseMermaid 覆盖所有 diagramType */
function verifyParseDispatcher(): {
  success: boolean;
  coveredTypes: DiagramType[];
  missingTypes: DiagramType[];
};

/** 验证 serializeMermaid 覆盖所有 diagramType */
function verifySerializeDispatcher(): {
  success: boolean;
  coveredTypes: DiagramType[];
  missingTypes: DiagramType[];
};

/** 验证 detectDiagramType 覆盖所有首行关键字 */
function verifyDetectDiagramType(): {
  success: boolean;
  coveredKeywords: string[];
  missingKeywords: string[];
};
```

### 集成测试工具

```typescript
/** round-trip 测试工具 */
function testRoundTrip(source: string, diagramType: DiagramType): {
  success: boolean;
  originalSource: string;
  parsedCanvas: CanvasState;
  serializedSource: string;
  errors: string[];
};

/** 官方示例测试工具 */
function testOfficialExample(example: { title: string; code: string }, diagramType: DiagramType): {
  success: boolean;
  message: string;
};

/** 模块边界检查工具 */
function checkModuleBoundary(packagePath: string, forbiddenImports: string[]): {
  success: boolean;
  violations: Array<{ file: string; import: string }>;
};
```

## 关键决策

### 决策 1：集成测试分层
**选择**: 分 4 层集成测试
**理由**:
- 单元测试覆盖单个模块（M0-M12 各自的 behavior.test.ts）
- 集成测试覆盖跨模块交互
- 端到端测试覆盖完整流程
- 性能测试覆盖大规模场景
**分层**:
1. 跨模块一致性测试（类型/注册表）
2. 模块边界测试（依赖方向）
3. 官方示例 round-trip 测试（功能正确性）
4. 端到端测试（WebSocket/webview）

### 决策 2：官方示例作为回归测试基线
**选择**: 所有 12 个图表类型的官方示例必须通过 round-trip
**理由**:
- 官方示例是标准形式的权威定义
- round-trip 幂等性是解析器/序列化器正确性的核心指标
- 用户要求"必须按照标准形式识别和渲染"
**实现要点**:
- 从 `mermaid-develop/packages/examples/src/examples/*.ts` 提取所有示例
- 对每个示例：parse(source) → serialize(canvas) → parse(serialized) → 比较 canvas 相等
- 允许空白差异，但语义必须等价

### 决策 3：模块边界静态检查
**选择**: 使用静态分析检查模块边界
**理由**:
- institution.md code-standards.md 第7章明确定义模块边界
- 静态检查能在 CI 阶段发现违规
**检查规则**:
- `packages/serializer/src/**/*.ts` 不能 import `react`/`react-dom`/`d3`
- `packages/editor/src/**/*.ts` 不能 import `ws`/`@modelcontextprotocol`
- `packages/server/src/**/*.ts` 不能 import `react`/`react-dom`
- `packages/vscode-extension/src/**/*.ts` 不能直接 import `packages/server/src/store`

### 决策 4：switch-case 分发模式验证
**选择**: 验证现有的 switch-case 分发模式覆盖完整性，不引入注册表
**理由**:
- 代码库现状使用 switch-case 分发（parse-dispatcher/serialize-dispatcher/canvas.tsx/specialized/index.tsx）
- switch-case 的穷尽检查（never 类型）能在编译时发现遗漏的 diagramType
- 注册表模式增加复杂度且无明确收益，违反"做最对的，不做最简单的"原则（不引入不必要的抽象）
**验证要点**:
- parse-dispatcher.ts 的 parseMermaid 覆盖所有 12 种 diagramType
- serialize-dispatcher.ts 的 serializeMermaid 覆盖所有 12 种 diagramType
- serialize-dispatcher.ts 的 detectDiagramType 覆盖所有 12 种首行关键字
- canvas.tsx 的 Canvas 组件覆盖所有 12 种 diagramType 分发
- specialized/index.tsx 的 renderSpecialized 覆盖 4 种数据图表分发

### 决策 5：性能基准（后续迭代）
**选择**: 设定性能基准作为后续迭代任务，M13 聚焦功能正确性
**理由**:
- 性能基准测试需要独立的基准测试环境和大量样本数据
- M13 核心目标是验证功能正确性和模块边界完整性
- 性能问题可在功能稳定后单独优化
**基准（后续迭代）**:
- 解析（100 节点）：< 100ms
- 渲染（100 节点）：< 500ms
- 编辑（单次操作）：< 50ms
- round-trip（100 节点）：< 200ms
**M13 实现状态**: 性能验证未实现，作为后续迭代任务单独验证

### 决策 6：集成验证报告
**选择**: 输出结构化的集成验证报告
**理由**:
- institution.md "代码审查：证据驱动验证，禁止'大致通过'"
- 报告提供完整的验证证据
- 便于用户审查和归档
**报告内容**:
- 验证时间
- 验证环境
- 各项验证结果（通过/失败/跳过）
- 失败项详情
- 性能数据
- 结论

## 评审检查点

- [x] 文件清单已明确，模块边界无违反
- [x] 调用路径已画出，覆盖所有验证流程
- [x] 接口签名已定义，类型严格无 `any`
- [x] 无架构缺陷（覆盖所有 12 个模块的集成验证）
- [x] 设计符合"做最对的，不做最简单的"（4 层集成测试 + 性能基准）
- [x] 无 fallback 掩盖缺陷（验证失败即报告，不掩盖）
- [x] 无过渡期代码（直接实现完整验证）
- [x] 无与现有架构冲突（基于 CanvasState 联合类型）

## 评审记录
- 评审时间：2026-06-21（v1/v2），2026-06-23（v3），2026-06-23（v4 实现完成）
- 评审结论：v4 实现完成，全部验证通过
- 修订历史：
  - v1（2026-06-21）：初始设计
  - v2（2026-06-21）：M0 类型统一修订
    - 移除所有类型重定义，改为从 `packages/serializer/src/types.ts` import
    - 更新集成测试引用，所有集成测试引用 M0 types.ts 中的类型
    - 更新画布注册表，canvas registry 统一管理所有图表类型，引用 M0 类型
    - 文件清单中 `types.ts` 改为"不修改"（M0 已定义所有 CanvasState 联合类型）
    - 添加 import 语句明确类型引用来源
  - v3（2026-06-23）：与代码库现状一致性修订（基于 M1-M12 实现经验 + 代码库现状检查）
    - 文件清单修订：
      - 移除 `parser-registry.ts`（代码库使用 `parse-dispatcher.ts` switch-case 模式，非注册表模式）
      - 移除 `serializer-registry.ts`（代码库使用 `serialize-dispatcher.ts` switch-case 模式）
      - 移除 `canvas-registry.ts`（代码库使用 `canvas.tsx` + `specialized/index.tsx` switch-case 分发）
      - 移除 `packages/serializer/src/index.ts` 修改（browser.ts 已导出全部公共 API）
      - 移除 `packages/editor/src/index.ts` 修改（不修改）
      - 移除 `packages/vscode-extension/src/integration/end-to-end.test.ts`（vscode-extension 集成测试不在 M13 范围）
      - 集成测试目录从 `src/integration/` 改为 `test/integration/`（对齐项目 test/ 目录约定）
      - 新增 `packages/serializer/src/browser.ts` 验证（验证导出完整性）
      - 新增 `packages/editor/src/canvas.tsx` 验证（验证主分发器完整性）
      - 新增 `packages/editor/src/specialized/index.tsx` 验证（验证数据图表分发完整性）
    - 接口签名修订：
      - 移除 `CanvasRegistry`/`CanvasProps` 接口（代码库使用 switch-case 分发，非注册表模式）
      - 移除 `DiagramParser`/`DiagramSerializer` 接口引用（代码库使用独立函数模式 parseFlowchartCode/serializeFlowchart）
      - 移除 `TypedParseResult`（实际是 `ParseResult`）
      - 修正 import 路径 `@mermaid-serializer/types` → `@mermaid2aichat/serializer`
      - 新增 dispatcher 分发验证工具签名（verifyParseDispatcher/verifySerializeDispatcher/verifyDetectDiagramType）
  - v4（2026-06-23）：实现完成，全部验证通过
    - 集成测试文件创建：
      - `packages/serializer/test/integration/cross-module-consistency.test.ts`（12 tests）
      - `packages/serializer/test/integration/module-boundary.test.ts`（3 tests）
      - `packages/serializer/test/integration/round-trip.test.ts`（39 tests）
      - `packages/serializer/test/integration/official-examples.test.ts`（53 tests）
      - `packages/editor/test/integration/render-test.test.tsx`（31 tests）
      - `packages/editor/test/integration/edit-test.test.tsx`（79 tests）
      - `packages/server/test/integration/websocket-sync.test.ts`（15 tests）
    - 配置文件修改：
      - `packages/editor/tsconfig.json` 添加 `@/*` paths 映射（支持测试中的别名导入）
      - `packages/editor/vitest.config.ts` 新增（配置 test 环境 + `@` 别名）
      - `packages/server/vitest.config.ts` 添加 `test/**/*.test.ts` 到 include
    - 集成验证报告：`docs/design/fractal-design-20260621-全量重构/集成验证报告.md`
    - 验证结果：typecheck 5 包通过，1031 测试全部通过（serializer 879 + editor 110 + server 42）
    - 实现要点：
      - React.memo 包装的组件 typeof 返回 'object'，验证函数接受 'function' | 'object' 两种类型
      - architecture 边语法 `source:L --> R:target` 中服务名不能使用方向关键字单字母（L/R/T/B）
      - WebSocket 测试使用 TestClient 消息队列模式避免 reconnect_sync 消息丢失竞态
      - canvas_edit 广播排除发送方（broadcastCanvasUpdate 传 excludeClient），consumed_update 回传发送方
    - 调用路径修订：注册表验证 → dispatcher 分发完整性验证
    - 决策 4 修订：从"画布注册表统一管理"改为"switch-case 分发模式验证"（对齐代码库现状，不引入不必要的注册表抽象）
  - v5（2026-06-23）：子 Agent 独立审查修复
    - M3 修复：render-test.test.tsx round-trip 测试描述从"所有 diagramType"改为"抽样验证"（全量 round-trip 由 serializer 包覆盖）
    - M4 修复：决策 5 性能基准标记为"后续迭代"，调用路径步骤 8 标记"M13 未实现"
    - m1 修复：移除 render-test.test.tsx 中 `if (type !== 'gantt')` 死代码（GRAPH_DIAGRAM_TYPES 不含 gantt）
    - m2 修复：websocket-sync.test.ts reconnect_sync 测试添加 afterEach 清理客户端连接
    - m3 修复：reconnect_sync 测试 `toBeGreaterThanOrEqual(1)` 改为 `toBe(1)`（restoreFromPersist 创建恰好 1 个默认视图）
    - m4 修复：集成验证报告"E2E 测试未纳入"措辞修正为"UI 层 E2E 测试未纳入"，明确端到端流程已通过集成测试覆盖
    - M1 完整修复：集成验证报告汇总表模块边界测试数从 14 改为 3（与实际测试数一致）
    - M5 完整修复：module-boundary.test.ts 添加 `export...from` re-export 语句检测
