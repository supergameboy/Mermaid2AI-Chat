# Serializer 包浏览器/Node.js 入口分离 设计文档

## 状态
[已执行]

## 背景

### 问题现象
`packages/web-editor` 执行 `vite build` 时失败：
```
"fileURLToPath" is not exported by "__vite-browser-external"
../serializer/dist/index.js (241:9)
```

### 根因分析
`packages/serializer` 单一入口 `src/index.ts` 混合了两类代码：

1. **浏览器安全代码**（types、serializers、utility 函数、`serializeMermaid`、`detectDiagramType`）
2. **Node.js 专属代码**（6 个专用解析器 + jison-parser.ts，均使用 `node:module`/`node:url`/`node:path` 的 `createRequire`/`fileURLToPath`/`dirname`/`join` 动态 `require()` jison 生成的 CJS 文件）

`mermaid-dispatcher.ts` 同时导出浏览器安全的 `serializeMermaid`/`detectDiagramType` 和 Node.js 专属的 `parseMermaid`，导致任何导入 dispatcher 的代码都会拉入 Node.js 内置模块。

### 影响范围
- **受影响（浏览器环境）**: `packages/web-editor`、`packages/editor`、`packages/vscode-extension`（webview 部分）— 仅使用类型和 `isGraphCanvasState`/`migrateCanvasState`/`createEmptyCanvasState` 等纯函数
- **不受影响（Node.js 环境）**: `packages/server` — 使用 `parseMermaid`/`serializeMermaid`/`detectDiagramType`

### 架构缺陷判定
符合「架构缺陷必须解决」原则：单一入口混合不兼容运行时的代码，违反单一职责和模块边界清晰性。

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/src/serialize-dispatcher.ts` | 新增 | 浏览器安全的序列化调度（`serializeMermaid`、`detectDiagramType`） | serializer |
| `packages/serializer/src/parse-dispatcher.ts` | 新增 | Node.js 专属的解析调度（`parseMermaid`），导入专用解析器 | serializer |
| `packages/serializer/src/browser.ts` | 新增 | 浏览器安全入口（类型 + 序列化器 + 工具 + serializeMermaid + detectDiagramType） | serializer |
| `packages/serializer/src/index.ts` | 修改 | 全量入口（re-export browser.ts + Node.js 专属解析器 + parseMermaid） | serializer |
| `packages/serializer/src/mermaid-dispatcher.ts` | 删除 | 拆分为 serialize-dispatcher.ts 和 parse-dispatcher.ts | serializer |
| `packages/serializer/tsup.config.ts` | 新增 | 多入口构建配置（browser + full） | serializer |
| `packages/serializer/package.json` | 修改 | exports 添加 browser 条件，scripts 指向 tsup.config.ts | serializer |

## 调用路径

### 浏览器环境（web-editor、editor、vscode-extension webview）
```
@mermaid2aichat/serializer
  → package.json exports["."]["browser"] → dist/browser.js
  → src/browser.ts
  → types.ts (纯类型/函数)
  → serializer/* (CanvasState → Mermaid code)
  → serialize-dispatcher.ts (serializeMermaid, detectDiagramType)
```
**无 Node.js 内置模块依赖**，Vite 可正常打包。

### Node.js 环境（server）
```
@mermaid2aichat/serializer
  → package.json exports["."]["import"] → dist/index.js
  → src/index.ts
  → re-export browser.ts (全部浏览器安全代码)
  → parse-dispatcher.ts (parseMermaid)
    → parser/flowchart/flowchart-parser.ts (createRequire, fileURLToPath, dirname, join)
    → parser/sequence/sequence-parser.ts
    → parser/class/class-parser.ts
    → parser/er/er-parser.ts
    → parser/state/state-parser.ts
  → parser/jison-parser.ts (parseFlowchart, parseSequence, ... 等 AST 级解析器)
```
**Node.js 内置模块仅在 Node.js 入口可用**，server 正常使用。

### 跨模块调用点
- `packages/server/src/tools/create-view.ts`: `import { parseMermaid, isGraphCanvasState, detectDiagramType }` — 走 Node.js 入口，无变化
- `packages/server/src/tools/get-input.ts`: `import { serializeMermaid, isGraphCanvasState }` — 走 Node.js 入口，无变化
- `packages/web-editor/src/store.ts`: `import { isGraphCanvasState, migrateCanvasState }` — 走 browser 入口，无变化
- `packages/editor/src/canvas.tsx`: `import { isGraphCanvasState }` — 走 browser 入口，无变化
- `packages/vscode-extension/src/panel-manager.ts`: `import { isGraphCanvasState, migrateCanvasState }` — 走 browser 入口，无变化

**消费者代码无需任何修改**，由 package.json exports 条件自动路由。

## 接口签名

### `src/serialize-dispatcher.ts`（浏览器安全）
```typescript
import type { CanvasState, DiagramType, SerializeResult } from './types.js';

/** 序列化 CanvasState 为 Mermaid 代码（浏览器安全） */
export function serializeMermaid(canvas: CanvasState): SerializeResult;

/** 从代码首行检测图表类型（浏览器安全，纯字符串匹配） */
export function detectDiagramType(code: string): DiagramType | null;
```

### `src/parse-dispatcher.ts`（Node.js 专属）
```typescript
import type { CanvasState, DiagramType, ParseResult, ParseError } from './types.js';

/** parseMermaid 选项 */
export interface ParseMermaidOptions {
  diagramType?: DiagramType;
}

/** 解析 Mermaid 代码为 CanvasState（Node.js 专属，依赖 jison 解析器） */
export function parseMermaid(code: string, options?: ParseMermaidOptions): ParseResult;
```

### `src/browser.ts`（浏览器安全入口）
导出内容（全部浏览器安全）：
- 所有类型（types.ts）
- 所有序列化器（serializer/*）
- 所有工具函数（id-generator, error-collector, escape-helpers）
- `serializeMermaid`, `detectDiagramType`（from serialize-dispatcher.ts）
- 所有 DB 类（FlowDB, SequenceDB, ClassDB, ErDB, StateDB）— 纯类定义，不含 jison 加载逻辑

**不导出**：
- `parseFlowchart`, `parseSequence`, ... 等 jison AST 解析器（jison-parser.ts）
- `parseFlowchartCode`, `parseSequenceCode`, ... 等专用解析器（*-parser.ts）
- `parseMermaid`（parse-dispatcher.ts）

### `src/index.ts`（全量入口，Node.js）
- re-export `* from './browser.js'`
- 额外导出：
  - `parseFlowchart`, `parseSequence`, `parseClass`, `parseER`, `parseMindmap`, `parseGantt`, `parseTimeline`, `parseQuadrant`, `parseXYChart`, `clearParserCache`（from jison-parser.ts）
  - `parseFlowchartCode`, `parseSequenceCode`, `parseClassCode`, `parseERCode`, `parseState`（from 专用解析器）
  - `parseMermaid`, `ParseMermaidOptions`（from parse-dispatcher.ts）

### `tsup.config.ts`
```typescript
import { defineConfig } from 'tsup';

export default defineConfig([
  {
    entry: { browser: 'src/browser.ts', index: 'src/index.ts' },
    format: ['esm', 'cjs'],
    dts: true,
    clean: true,
    // Node.js 内置模块不打包，保持 external
    external: ['node:module', 'node:url', 'node:path'],
  },
]);
```

### `package.json` exports
```json
{
  "exports": {
    ".": {
      "browser": "./dist/browser.js",
      "import": "./dist/index.js",
      "require": "./dist/index.cjs",
      "types": "./dist/index.d.ts"
    }
  },
  "types": "./dist/index.d.ts",
  "main": "./dist/index.cjs",
  "module": "./dist/index.js"
}
```

**types 条件统一指向 `dist/index.d.ts`**：类型定义在编译时使用，浏览器和 Node.js 共享同一套类型声明。运行时才根据 browser/import 条件分离代码。

## 评审检查点

### 设计是否符合核心原则
- [x] **架构缺陷必须解决**: 单一入口混合不兼容运行时代码，通过条件导出分离
- [x] **禁止 fallback 掩盖缺陷**: 不使用 Vite polyfill/shim 掩盖问题，而是从源头分离
- [x] **单一数据源**: 类型定义仍由 `types.ts` 统一管理，browser.ts 和 index.ts 仅做导出聚合
- [x] **无过渡期代码**: 直接拆分到位，不保留旧 mermaid-dispatcher.ts
- [x] **做最对的**: 使用标准 package.json 条件导出机制，消费者零改动

### 模块边界验证
- `packages/serializer` 职责不变（Mermaid 解析/序列化）
- 浏览器入口不引用 React/DOM（符合 code-standards 第7章）
- Node.js 入口不引用 React/DOM
- 消费者（web-editor、editor、server、vscode-extension）import 路径不变

### 风险点
1. **types 条件**: 部分旧版 TypeScript 解析器可能不识别 `browser` 条件下的类型，需验证 `types` 条件优先级
2. **tsup 多入口**: 需确认 tsup 8.x 支持多入口 + dts 生成
3. **jison 编译**: `compile:jison` 脚本生成 `src/parser/jison/*.cjs`，需确保这些文件不被 browser 入口引用

## 设计偏差修订（2026-06-22）

### 偏差发现
实现过程中发现 `packages/editor` 在浏览器中需要使用 `parseFlowchartCode`、`parseSequenceCode`、`parseMermaid` 等解析器函数（用于代码编辑器实时解析）。这些函数被归入 Node.js 专属入口，导致 editor 构建失败。

### 根因重新分析
真正的根因不是「序列化器包混合了不兼容运行时的代码」，而是 **jison 0.4.18 生成 CJS 文件，通过 `createRequire`/`require()` 动态加载，这是 Node.js 专属模式**。

如果将 jison 生成的 CJS 转换为 ESM，用静态 `import` 加载，则所有解析器都浏览器兼容，无需拆分入口。

### 修订方案
1. **修改 `compile-jison.mts`**: 生成 ESM 文件（`.js`）而非 CJS（`.cjs`），将 `exports.X = Y` 转换为 `export const X = Y`
2. **修改 `jison-parser.ts`**: 用静态 `import` 替代 `createRequire`/`require()`，移除 `node:module`/`node:url`/`node:path` 依赖
3. **修改 5 个专用解析器**（flowchart/sequence/class/er/state）: 同上
4. **保留入口分离**: browser.ts 导出所有（含解析器），index.ts re-export browser.ts（保持条件导出架构，为未来 Node.js 专属代码预留）

### 修订后的文件清单
| 文件路径 | 操作 | 职责 |
|---------|------|------|
| `packages/serializer/scripts/compile-jison.mts` | 修改 | 生成 ESM 文件，转换 CJS exports 为 ESM exports |
| `packages/serializer/src/parser/jison-parser.ts` | 修改 | 静态 import 替代 createRequire |
| `packages/serializer/src/parser/flowchart/flowchart-parser.ts` | 修改 | 同上 |
| `packages/serializer/src/parser/sequence/sequence-parser.ts` | 修改 | 同上 |
| `packages/serializer/src/parser/class/class-parser.ts` | 修改 | 同上 |
| `packages/serializer/src/parser/er/er-parser.ts` | 修改 | 同上 |
| `packages/serializer/src/parser/state/state-parser.ts` | 修改 | 同上 |
| `packages/serializer/src/browser.ts` | 修改 | 添加解析器导出（现已浏览器安全） |
| `packages/serializer/src/index.ts` | 修改 | 简化为 re-export browser.ts |

## 评审记录
- 评审时间: 2026-06-22
- 评审结论: 用户确认后实现中发现偏差，修订方案为让 jison 解析器浏览器兼容
- 修订时间: 2026-06-22

## 执行验证（2026-06-22）

### 构建验证
- [x] `pnpm --filter @mermaid2aichat/serializer build` — 成功（ESM + CJS + DTS，10 个 jison 文件编译为 ESM）
- [x] `pnpm --filter @mermaid2aichat/web-editor build` — 成功（201 modules transformed，`fileURLToPath` 错误已消除）

### 类型检查
- [x] `pnpm typecheck` — 5 个包全部通过（serializer、editor、server、vscode-extension、web-editor）

### 测试验证
- [x] serializer: 401 tests passed（15 test files）
- [x] server: 27 tests passed（1 test file）
- editor: 无测试文件（pre-existing，非回归）

### 实际产物
- `dist/browser.js` (4.00 KB) + `dist/browser.cjs` (491.05 KB) + `dist/browser.d.ts` (117.92 KB)
- `dist/index.js` (4.00 KB) + `dist/index.cjs` (491.03 KB) + `dist/index.d.ts` (3.93 KB)
- `dist/chunk-UZYGEUB4.js` (485.25 KB) — 共享 chunk（jison 解析器）

### 结论
原始 `fileURLToPath` 构建错误已彻底解决。jison CJS → ESM 转换方案验证通过，
所有解析器（jison-parser + 5 个专用解析器）浏览器兼容，parseMermaid 在浏览器可用。
