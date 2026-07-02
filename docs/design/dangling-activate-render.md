# dangling-activate 激活条渲染差异修复 设计文档

## 状态
[已执行]

## 背景

### 问题现象

用户报告：对于以下 mermaid 代码，我们的渲染把消息3的激活条延伸到画布底部，但官方 mermaid **不渲染**该激活条。

```
sequenceDiagram

Alice->>+John: Hello John, how are you?
John-->>-Alice: Hi Alice, I can hear you!
Alice->>+John: John, can you hear me?
John-->>Alice: I feel great!
Alice->>John: 啊啊啊
```

- 消息1 `Alice->>+John` 的 `+` 激活 John，被消息2 `John-->>-Alice` 的 `-` 正确停用 → 正常配对
- 消息3 `Alice->>+John` 的 `+` 激活 John，后续消息4/5都没有 `-` 停用 John → **dangling-activate**

**我们的渲染**（用户选中的 SVG）：
- 第1条激活条：`<rect x="355.44" y="111" width="10" height="54">` — 正确配对 ✓
- 第2条激活条：`<rect x="355.44" y="221" width="10" height="224">` — dangling，延伸到画布底部 y=445 ✗

**官方 mermaid v11 渲染**（实测，[tmp/mermaid-official-dangling-activate.png](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/tmp/mermaid-official-dangling-activate.png)）：
- 第1条激活条：`<rect x="327" y="123" width="10" height="58" class="activation0">` — 正确配对 ✓
- **第2条激活条不存在** — dangling-activate 不渲染 ✓

### 根因分析

`packages/editor/src/sequence/sequence-layout.ts` 阶段4.5（[line 883-907](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/editor/src/sequence/sequence-layout.ts#L883-L907)）的兜底逻辑错误：

```typescript
// 当前错误实现：延伸到画布底部
const currentVerticalPos = bounds.getVerticalPos();
const { models } = bounds.getBounds();
for (const activation of models.activations) {
  if (activation.stopy === 0) {
    activation.stopy = currentVerticalPos; // ← 错误：应该过滤掉而非延伸
  }
}
```

**错误假设**：B3.2 设计阶段假设"mermaid 语法允许 `+` 不配对 `-`，activation 应延伸到 sequence 末尾"。

**实测推翻假设**：官方 mermaid v11 对 dangling-activate **不渲染激活条**（验证证据：3 个 case 实测）：
- Case 1（用户报告场景）：仅渲染 1 条激活条（正确配对的），dangling 不渲染
- Case 2（纯 dangling-activate）：完全无激活条
- Case 3（正常 +/- 配对）：1 条激活条（对照基准）

### stopy 字段语义

`sequence-bounds.ts` 的 activation model 中 `stopy` 字段：
- `newActivation`（[line 362](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/editor/src/sequence/sequence-bounds.ts#L362)）: `stopy: 0`（占位）
- `endActivation`（[line 407](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/editor/src/sequence/sequence-bounds.ts#L407)）: `activation.stopy = message.stopy`（仅当 `-` 出现时调用，且 `message.stopy` 必为正值）

**判据可靠性**：
- 正常配对的 activation：`stopy` 被 `endActivation` 设置为 `message.stopy`（正值，因为 `message.stopy = msgModel.starty + msgModel.height`，而 `starty ≥ 35`（`SEQUENCE_LAYOUT_CONFIG.boxMargin = 10` + actor 高度推进 + `messageMargin = 35` 累积，第一行消息 starty 实测 = 111））
- dangling-activate 的 activation：`stopy` 保持 `0`（`endActivation` 从未被调用）
- 所以 `stopy === 0` 是 dangling-activate 的可靠判据，不会误判正常配对项

### 用户要求

> 又发现了激活条渲染差异，"John, can you hear me?"没有返回，不应该渲染激活条。

意图：对齐官方 mermaid 行为 — dangling-activate 不渲染激活条。

---

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/editor/src/sequence/sequence-layout.ts` | 修改 | 阶段4.5 从"延伸到末尾"改为"过滤掉 dangling-activate" | `packages/editor` |
| `packages/editor/test/sequence/dangling-activate-filter.test.ts` | 新增 | 阶段4.5 过滤逻辑单元测试（正常配对保留 / dangling 过滤 / 混合场景） | `packages/editor` |
| `docs/design/dangling-activate-render.md` | 新增 | 本设计文档 | docs |

### 模块边界验证（对齐 code-standards.md 第7章）

- 修改集中在 `sequence-layout.ts`（layout 层）— ✅ 符合 editor 模块职责
- 不修改 `sequence-bounds.ts`（算法移植层不变，stopy 初始化为 0 的占位语义保持）— ✅
- 不修改 `ActivationBar` 渲染层（渲染层从 layout.models.activations 取，过滤后不含 dangling 项，渲染层无需感知 dangling）— ✅
- 不修改 `validate-activation-pairing.ts`（拦截策略不变 — dangling-activate 仍不拦截，用户可输入此代码；只是不渲染激活条）— ✅
- 不修改 `illegal-operation-interception.md` 设计文档（拦截层面与渲染层面独立）— ✅

---

## 调用路径

### 路径1：正常配对（+/- 配对）

```
processMessages
  → newActivation(message, actors)  // stopy=0
    → this.activations.push(activation)
    → this.models.addActivation(activation)
  → endActivation({from, stopy: msg.stopy})  // 仅 splice 私有栈
    → activation.stopy = msg.stopy  // stopy 被设置为正值
→ 阶段4.5 过滤：stopy !== 0，保留
→ ActivationBar 渲染（正常激活条）
```

### 路径2：dangling-activate（+ 无 -）

```
processMessages
  → newActivation(message, actors)  // stopy=0
    → this.activations.push(activation)
    → this.models.addActivation(activation)
  // 无 endActivation 调用，stopy 保持 0
→ 阶段4.5 过滤：stopy === 0，从 models.activations 移除
→ ActivationBar 不渲染该 activation（数据源中已无此项）
```

### 路径3：混合场景（用户报告的 Case 1）

```
消息1: Alice->>+John  → newActivation(John)  stopy=0
消息2: John-->>-Alice → endActivation(John)  stopy=msg2.stopy（正值）
消息3: Alice->>+John  → newActivation(John)  stopy=0（新激活，栈中第2项）
消息4: John-->>Alice   → 无 -，不调用 endActivation
消息5: Alice->>John    → 无 -，不调用 endActivation
→ 阶段4.5 过滤前 models.activations = [激活1(stopy=正值), 激活3(stopy=0)]
→ 阶段4.5 过滤后 models.activations = [激活1]  // 激活3被移除
→ ActivationBar 仅渲染激活1（对齐官方 mermaid v11 实测）
```

### 跨模块调用点

无新增跨模块调用点。修改是 `calculateLayout` 内部数据流调整，不涉及跨包调用。

### 跨进程边界

无新增跨进程边界。仅修改本地 layout 计算，不涉及 WebSocket 消息协议（豁免 client-sync-standards.md 同步检查）。

---

## 接口签名

**无新增公共 API**。仅修改 `calculateLayout` 内部阶段4.5 实现。

### 修改前（错误）

```typescript
// packages/editor/src/sequence/sequence-layout.ts 阶段4.5
const currentVerticalPos = bounds.getVerticalPos();
const { models } = bounds.getBounds();
for (const activation of models.activations) {
  if (activation.stopy === 0) {
    activation.stopy = currentVerticalPos; // 延伸到末尾（错误）
  }
}
```

### 修改后（正确）

```typescript
// packages/editor/src/sequence/sequence-layout.ts 阶段4.5
//
// dangling-activate 过滤（不渲染激活条）
//
// 背景：mermaid 语法允许 `+` 不配对 `-`（dangling-activate），但官方 mermaid v11 实测
//   对 dangling-activate 不渲染激活条（验证证据：tmp/mermaid-official-dangling-activate.png
//   + chrome-devtools evaluate_script 实测 3 个 case）
//   原因：newActivation 创建时 stopy=0（占位），endActivation 时填入实际值（必为正值）
//   若无匹配 endActivation，stopy 保持 0
//
// 修复策略：从 models.activations 中过滤掉 stopy===0 的 dangling 项
//   对齐官方 mermaid v11 实测行为（dangling-activate 不渲染激活条）
//   渲染层（ActivationBar）从 layout.models.activations 取，过滤后不包含 dangling 项
//
// 历史背景：阶段4.5 原为"延伸到末尾"兜底（B3.2 设计假设官方延伸到末尾），
//   2026-07-02 实测推翻该假设（官方不渲染 dangling），改为过滤
//
// 单一职责：过滤逻辑放在 calculateLayout（布局入口对 LayoutResult 负全责），
//   不污染 SequenceBounds（bounds 类只关心算法移植，不关心 mermaid 语法语义）
const { models } = bounds.getBounds();
models.activations = models.activations.filter((activation) => activation.stopy !== 0);
```

---

## 设计评审检查

### 评审检查点（对齐 institution.md 第5章 + design-first.md 第3.2章）

- [x] **设计是否符合"做最对的，不做最简单的"** — 过滤是正确做法（对齐官方实测），非 workaround
- [x] **设计是否引入 fallback 掩盖缺陷** — 否，过滤是基于"stopy=0 是 dangling-activate 的可靠判据"的明确逻辑，非兜底
- [x] **设计是否破坏单一数据源** — 否，`models.activations` 仍是 ActivationBar 的单一数据源，只是 layout 输出阶段过滤
- [x] **设计是否保留过渡期代码** — 否，直接替换错误逻辑，无过渡期代码
- [x] **设计是否与现有架构冲突** — 否，layout 层负责"渲染就绪数据"是其既有职责（阶段4.6 loop 兜底也是同样模式）
- [x] **拦截层面与渲染层面独立** — dangling-activate 在 `validate-activation-pairing` 中仍不拦截（用户可输入），仅在 layout 输出阶段过滤渲染

### 验证依据

- 官方 mermaid v11 实测（chrome-devtools evaluate_script）：
  - Case 1: 1 条激活条（class `activation0`），dangling 不渲染
  - Case 2: 0 条激活条（纯 dangling）
  - Case 3: 1 条激活条（正常配对，对照组）
- 验证截图：[tmp/mermaid-official-dangling-activate.png](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/tmp/mermaid-official-dangling-activate.png)
- 官方源码（master/develop 分支 sequenceRenderer.ts）：
  - `newActivation`: `stopy: undefined`（[line 147](file:///C:/Users/super/AppData/Local/Temp/trae/toolcall-output/0423e9c0-71dc-4861-813f-f2676dae803c.txt#L147)）
  - `endActivation`: 仅 splice，不设置 stopy（[line 152-160](file:///C:/Users/super/AppData/Local/Temp/trae/toolcall-output/0423e9c0-71dc-4861-813f-f2676dae803c.txt#L152-L160)）
  - 源码中无 activation 渲染逻辑（master/develop 分支重构中状态，渲染逻辑可能在编译产物中）

---

## 评审记录

- **评审时间**: 2026-07-02
- **评审依据**: 官方 mermaid v11 实测（3 个 case）+ 官方源码分析
- **评审结论**: 已通过（用户批准设计文档后进入实现）
- **修订历史**: 无（首次设计）

---

## 实现验证记录（2026-07-02）

### 单元测试
- 新增 `packages/editor/test/sequence/dangling-activate-filter.test.ts`（8 个测试用例）
- 更新 `packages/editor/test/sequence/sequence-layout.test.ts`（2 个旧测试用例适配过滤行为）
- 全量测试：443 个测试全通过
- typecheck 通过

### 子 Agent 独立审查
- 架构审查 PASS：无 P0/P1/P2 业务代码问题
- 3 项 P3 文档偏差（已在本节修复）：状态标签失实、数值描述不精确、评审结论待确认

### 浏览器实测验证（chrome-devtools）
- **环境**: web-editor dev server (http://localhost:5174/) + 用户报告代码
- **结果**: 仅 1 条激活条 `<rect x="355.44" y="111" width="10" height="54">`（msg1-msg2 正常配对）
- **dangling-activate**（msg3 `Alice->>+John: John, can you hear me?`）正确不渲染
- **对齐官方 mermaid v11**：Case 1 行为一致（1 条激活条）
- 验证截图：见 chrome-devtools take_screenshot 输出
