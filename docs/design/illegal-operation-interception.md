# 非法操作拦截方案设计文档

## 状态
[已执行]

## 背景

### 问题现象

用户报告：把一条"发送消息"拖到"接收消息"之后，画布崩溃并抛出错误：

```
Error: SequenceBounds.endActivation: no matching activation for actor "John" (call newActivation before endActivation)
The above error occurred in the <SequenceCanvas> component:
```

### 根因分析

**直接原因**：拖拽重排后 `-` 停用出现在 `+` 激活之前，`endActivation` 在 activations 栈中找不到匹配项抛错。

**根本原因**：
1. **源头无校验**：多个修改 edges 的 handler 直接写入 `setEdges`，无任何业务校验。
2. **错误传播路径无拦截**：`useMemo(() => calculateLayout(ast), [ast])`（[sequence-canvas.tsx:283](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/editor/src/sequence/sequence-canvas.tsx#L283)）内抛错沿 React 渲染树冒泡，无 ErrorBoundary 拦截，导致整个 `<SequenceCanvas>` 子树白屏。

### 用户要求

> 出现非法操作时应该拦截提醒。

用户已确认方案：**双保险（源头拦截 + ErrorBoundary）+ Toast 通知**。

### 设计目标

1. **源头拦截**（主防线）：在数据写入 `setEdges` 之前校验激活/停用配对合法性，非法操作不写入并 Toast 提醒。
2. **ErrorBoundary 兜底**（次防线）：捕获未预见的运行时错误（如未来扩展引入的新 bug），显示友好提示而非白屏。
3. **Toast 通知**：所有拦截场景统一通过 `showToast(message, 'error')` 反馈用户。
4. **不掩盖错误**：`sequence-bounds.ts` 的 `endActivation` 抛错行为保持不变（程序错误不可包容，institutions.md 第1.7条）。源头拦截是阻止用户进入非法状态，而非让非法状态被静默接受。

### 校验范围限定

**仅拦截 `dangling-deactivate`**（`-` 停用时栈中无匹配激活）— 这是导致 `endActivation` 抛错的唯一原因。

**不拦截 `dangling-activate`**（`+` 激活后无配对 `-`）— mermaid 语法允许此场景，由 [sequence-layout.ts:883-907](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/editor/src/sequence/sequence-layout.ts#L883) 阶段4.5 兜底延伸到 sequence 末尾，属合法语法非程序错误。

---

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/editor/src/sequence/validate-activation-pairing.ts` | 新增 | 校验 edges 数组的激活/停用配对合法性（模拟 newActivation/endActivation 栈语义） | `packages/editor` |
| `packages/editor/src/components/sequence-canvas-error-boundary.tsx` | 新增 | React ErrorBoundary class 组件，兜底捕获 SequenceCanvas 子树渲染错误 | `packages/editor` |
| `packages/editor/test/sequence/validate-activation-pairing.test.ts` | 新增 | 校验函数单元测试（合法/非法场景覆盖） | `packages/editor` |
| `packages/editor/src/sequence/sequence-canvas.tsx` | 修改 | 提取 `validateAndToast` 辅助函数；7 个 handler 接入源头拦截 | `packages/editor` |
| `packages/editor/src/canvas.tsx` | 修改 | 在 `<SequenceCanvas>` 外层包裹 `<SequenceCanvasErrorBoundary>` | `packages/editor` |

### 模块边界验证（对齐 code-standards.md 第7章）

- 校验函数 `validate-activation-pairing.ts` 仅依赖 `@mermaid2aichat/serializer` 的 `MermaidEdge` 类型，不引入 React/DOM — ✅ 符合 editor 模块职责
- ErrorBoundary 是 React 组件，放在 `packages/editor/src/components/` — ✅ 符合 editor 模块职责
- 不修改 `packages/serializer`（协议真相源不变）— ✅
- 不修改 `packages/server`（Store 不变）— ✅
- 不修改 `sequence-bounds.ts` 的抛错行为（程序错误不可包容）— ✅

---

## setEdges 调用点完整矩阵

经 grep 搜索 `sequence-canvas.tsx` 中所有 `setEdges(` 调用，共 10 处，逐个评估接入策略：

| 行号 | 调用点 | 是否影响激活/停用配对 | 设计处理 | 理由 |
|------|--------|---------------------|----------|------|
| 235 | `syncCanvas.edges` 服务端同步 | 否 | 豁免 | 服务端是真相源，本地不应校验服务端推送的状态 |
| 343 | `handleCodeChange` 用户编辑代码 | **是** | **接入** | 用户可能输入语法合法但语义非法的代码（如 `-` 在 `+` 之前） |
| 413 | `confirmMessageEdit` 改 label | 否 | 豁免 | 仅修改 `edge.data.label`，不影响 activate/deactivate/source/target/sequence |
| 448 | `handleUpdateMessage` 切换 +/- | 是 | 接入 | 直接修改 activate/deactivate |
| 455 | `handleUpdateMessageSource` | 是 | 接入 | 修改 source 影响 `-` 停用的 actor |
| 462 | `handleUpdateMessageTarget` | 是 | 接入 | 修改 target 影响 `+` 激活的 actor |
| 551 | `handleDeleteParticipant` | **是** | **接入** | 删除参与者导致其相关 `+`/`-` edge 被移除，可能断裂其他参与者的配对 |
| 559 | `handleDeleteMessage` | **是** | **接入** | 删除带 activate/deactivate 的消息会导致配对断裂 |
| 722 | `handleCreateMessage` 新建 | 否 | 豁免 | 新建消息默认无 activate/deactivate，不影响配对 |
| 749 | `handleReorderMessage` 重排 | 是 | 接入 | 重排 sequence 顺序可能导致 `-` 在 `+` 之前 |

**接入合计**：7 个 handler（含新增 3 个：handleCodeChange、handleDeleteParticipant、handleDeleteMessage）。

---

## 调用路径

### 路径1：合法操作（校验通过）

```
用户拖拽消息
  → use-sequence-reorder.endDrag()
  → onReorderMessage(messageId, fromIndex, toIndex)
  → handleReorderMessage 构造 nextEdges（重排 sequence）
  → validateAndToast(nextEdges) → true
  → setEdges(nextEdges)
  → setTimeout(() => notifyUpdate(), 0)（emit canvas change，延迟到下一 tick 确保 ref 已更新）
  → React 重渲染 → calculateLayout(ast) → 正常布局
```

### 路径2：非法操作（源头拦截）

```
用户拖拽消息（导致 `-` 在 `+` 之前）
  → use-sequence-reorder.endDrag()
  → onReorderMessage(messageId, fromIndex, toIndex)
  → handleReorderMessage 构造 nextEdges（重排 sequence）
  → validateAndToast(nextEdges)
    → validateActivationPairing(nextEdges)
      → 遍历 edges，模拟栈操作
      → 检测到 dangling-deactivate（`-` 时栈中无匹配 actor）
      → 返回 { valid: false, issues: [{ type: 'dangling-deactivate', ... }] }
    → showToast(issues[0].message, 'error')
    → return false
  → 不 setEdges，状态不变
  → React 不重渲染，calculateLayout 不被触发
  → 用户通过 Toast 看到具体问题
```

### 路径3：代码编辑拦截（handleCodeChange）

```
用户在 CodeEditor 输入非法代码（如 `-` 在 `+` 之前）
  → CodeEditor onChange(code)
  → handleCodeChange(code)
  → codeConverter.codeToCanvas(code) 解析成功（语法合法）
  → 构造 nextEdges = newCanvas.edges
  → validateAndToast(nextEdges) → false
    → showToast('代码中存在激活/停用配对失配：...', 'error')
  → 不 setNodes/setEdges/setMetadata（保持上一份合法状态）
  → setCodeError('代码中存在激活/停用配对失配：...')
  → CodeEditor 显示错误提示（受控组件 code={mermaidCode}，mermaidCode 未更新故回退到上一份合法代码）
  → 用户修正代码后，handleCodeChange 再次触发，校验通过，画布更新
```

### 路径4：删除操作拦截（handleDeleteMessage / handleDeleteParticipant）

```
用户按 Delete 删除带 activate 的消息
  → handleDeleteMessage 构造 nextEdges = edges.filter(e => e.id !== id)
  → validateAndToast(nextEdges) → false（后续 deactivate 变成 dangling）
    → showToast('删除该消息会导致激活/停用配对断裂', 'error')
  → 不 setEdges，状态不变，消息保留
```

### 路径5：ErrorBoundary 兜底（未预见错误）

```
某操作触发 calculateLayout 内未预见的运行时错误
  → 错误沿 React 渲染树冒泡
  → SequenceCanvasErrorBoundary.componentDidCatch 捕获
  → state.hasError = true
  → showToast(`画布渲染异常：${error.message}`, 'error')
  → render() 返回降级 UI（友好提示 + 刷新页面建议，非白屏）
  → 用户刷新页面，syncCanvas 重新推送，画布恢复
```

### 跨模块调用点

| 调用点 | 调用方 | 被调用方 | 说明 |
|--------|--------|---------|------|
| 1 | `sequence-canvas.tsx` `validateAndToast` | `validate-activation-pairing.ts` `validateActivationPairing` | editor 内部调用 |
| 2 | `sequence-canvas.tsx` `validateAndToast` | `toast.tsx` `showToast` | editor 内部调用（已在双端挂载 ToastContainer） |
| 3 | `canvas.tsx` 渲染分支 | `sequence-canvas-error-boundary.tsx` | editor 内部调用 |
| 4 | `sequence-canvas-error-boundary.tsx` `componentDidCatch` | `toast.tsx` `showToast` | editor 内部调用 |

### 跨进程边界

无新增跨进程边界。Toast 通知机制已有，无需修改 WebSocket 消息协议（豁免 client-sync-standards.md 同步检查清单中的"新增消息类型"项）。

---

## 接口签名

### 1. 校验函数（新增）

```typescript
// packages/editor/src/sequence/validate-activation-pairing.ts

import type { MermaidEdge } from '@mermaid2aichat/serializer';

/** 校验问题类型（仅 dangling-deactivate，dangling-activate 是 mermaid 合法语法不拦截） */
export type ActivationValidationIssueType = 'dangling-deactivate';

/** 单个校验问题 */
export interface ActivationValidationIssue {
  /** 问题类型：dangling-deactivate=`-` 时栈中无匹配激活 */
  type: ActivationValidationIssueType;
  /** 触发问题的 edge.id */
  edgeId: string;
  /** 触发问题的 actor id */
  actor: string;
  /** 用户可读的问题描述（直接作为 Toast 内容） */
  message: string;
}

/** 校验结果 */
export interface ActivationValidationResult {
  /** valid=true 表示合法，可以写入；valid=false 表示非法，必须拦截 */
  valid: boolean;
  /** 所有问题列表（valid=true 时为空数组） */
  issues: ActivationValidationIssue[];
}

/**
 * 校验消息序列中激活/停用配对是否合法
 *
 * 校验规则（对齐 sequence-bounds.ts newActivation/endActivation 栈语义）：
 *   - `+`（edge.data.activate=true）激活 TARGET（edge.target），入栈
 *   - `-`（edge.data.deactivate=true）停用 SOURCE（edge.source），从栈顶向下查找最近的匹配并移除
 *   - `-` 时栈中无匹配 → 非法（dangling-deactivate）→ 拦截 + Toast
 *   - 遍历结束栈非空 → 合法（dangling-activate，由 sequence-layout.ts 阶段4.5 兜底延伸到末尾）
 *
 * 算法对齐点：
 *   1. `+` 激活 TARGET 的语义来自 sequence-layout.ts:537 注释（from: to, to: from 传入 newActivation）
 *   2. `-` 停用 SOURCE 的语义来自 sequence-layout.ts:567（endActivation({ from: msg.from })）
 *   3. 从栈顶向下查找最近的匹配项对齐 sequence-bounds.ts:391-397 endActivation 的 LIFO 弹出语义
 *
 * activate 和 deactivate 在同一条 edge 上可同时为 true（罕见但允许），
 * 算法用两个独立 if 而非 if/else if 处理。
 *
 * @param edges CanvasState 的 edges 数组（函数内部按 edge.data.sequence 升序排序后校验）
 * @returns 校验结果
 */
export function validateActivationPairing(edges: MermaidEdge[]): ActivationValidationResult;
```

### 2. ErrorBoundary 组件（新增）

```typescript
// packages/editor/src/components/sequence-canvas-error-boundary.tsx

import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

/**
 * SequenceCanvas 错误边界 — 兜底捕获 SequenceCanvas 子树渲染错误
 *
 * 单一职责：捕获子树渲染错误，显示友好提示，避免整个 App 白屏
 *
 * 设计原则（institution.md 第1.7条）：
 *   - 源头拦截是主防线，ErrorBoundary 是兜底（双保险）
 *   - 源头拦截已挡住已知非法操作（拖拽 + checkbox + 删除 + 代码编辑）
 *   - ErrorBoundary 主要应对未来扩展引入的未预见错误
 *   - 不掩盖错误：componentDidCatch 中调用 showToast 提示用户
 *   - 错误信息透传到 UI，便于用户报告和定位
 *
 * 恢复机制：
 *   - ErrorBoundary 触发后用户需刷新页面（syncCanvas 重新推送，画布恢复）
 *   - 不提供自动恢复（避免复杂度，源头拦截已覆盖已知场景，触发概率极低）
 */
export class SequenceCanvasErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, errorMessage: '' };

  static getDerivedStateFromError(error: Error): State;
  componentDidCatch(error: Error, errorInfo: ErrorInfo): void;
  render(): ReactNode;
}
```

### 3. 辅助函数（在 sequence-canvas.tsx 内部新增，模块私有不导出）

```typescript
// packages/editor/src/sequence/sequence-canvas.tsx 内部新增

/**
 * 校验 edges 并在非法时 Toast 提示（源头拦截统一入口）
 *
 * 算法：
 *   1. 调用 validateActivationPairing(edges)
 *   2. valid=true → return true（调用方负责 setEdges + notifyUpdate）
 *   3. valid=false → showToast(issues[0].message, 'error') + return false（调用方不写入）
 *
 * 注意：本函数不负责 setEdges/notifyUpdate，仅负责校验 + Toast。
 * 调用方根据返回值决定是否写入，便于复合场景（如 handleDeleteParticipant
 * 需要同时 setNodes/setEdges/setMetadata，校验失败时全部不写入）。
 *
 * @returns 是否合法（true=可以写入，false=已 Toast 提示，不要写入）
 */
const validateAndToast: (edges: MermaidEdge[]) => boolean;
```

### 4. Handler 改造（修改 sequence-canvas.tsx）

7 个 handler 改造为「构造 nextEdges → validateAndToast → 通过才写入」模式：

```typescript
// 1. handleReorderMessage（拖拽重排）— 现有 line 732-753
const handleReorderMessage = useCallback(
  (messageId: string, fromIndex: number, toIndex: number) => {
    const sorted = [...edgesRef.current].sort((a, b) => {
      const sa = typeof a.data.sequence === 'number' ? a.data.sequence : 0;
      const sb = typeof b.data.sequence === 'number' ? b.data.sequence : 0;
      return sa - sb;
    });
    if (fromIndex < 0 || fromIndex >= sorted.length) return;
    const clampedTo = Math.max(0, Math.min(toIndex, sorted.length));
    const [moved] = sorted.splice(fromIndex, 1);
    sorted.splice(clampedTo, 0, moved);
    const nextEdges = sorted.map((e, i) => ({
      ...e,
      data: { ...e.data, sequence: i },
    }));
    if (validateAndToast(nextEdges)) {
      setEdges(nextEdges);
      setTimeout(() => notifyUpdate(), 0);
    }
  },
  [validateAndToast, notifyUpdate],
);

// 2. handleUpdateMessage（checkbox 切换 activate/deactivate）— 现有 line 447-452
const handleUpdateMessage = useCallback(
  (id: string, data: Partial<MermaidEdge['data']>) => {
    const nextEdges = edgesRef.current.map((e) =>
      e.id === id ? { ...e, data: { ...e.data, ...data } } : e
    );
    if (validateAndToast(nextEdges)) {
      setEdges(nextEdges);
      setTimeout(() => notifyUpdate(), 0);
    }
  },
  [validateAndToast, notifyUpdate],
);

// 3. handleUpdateMessageSource（修改 source）— 现有 line 454-459
const handleUpdateMessageSource = useCallback(
  (id: string, source: string) => {
    const nextEdges = edgesRef.current.map((e) =>
      e.id === id ? { ...e, source } : e
    );
    if (validateAndToast(nextEdges)) {
      setEdges(nextEdges);
      setTimeout(() => notifyUpdate(), 0);
    }
  },
  [validateAndToast, notifyUpdate],
);

// 4. handleUpdateMessageTarget（修改 target）— 现有 line 461-466
const handleUpdateMessageTarget = useCallback(
  (id: string, target: string) => {
    const nextEdges = edgesRef.current.map((e) =>
      e.id === id ? { ...e, target } : e
    );
    if (validateAndToast(nextEdges)) {
      setEdges(nextEdges);
      setTimeout(() => notifyUpdate(), 0);
    }
  },
  [validateAndToast, notifyUpdate],
);

// 5. handleDeleteMessage（删除消息）— 现有 line 557-559
//    原：setEdges((eds) => eds.filter((e) => e.id !== id))
//    改：构造 nextEdges → 校验 → 写入
if (selection.type === 'message') {
  const id = selection.id as string;
  const nextEdges = edgesRef.current.filter((e) => e.id !== id);
  if (validateAndToast(nextEdges)) {
    setEdges(nextEdges);
    setTimeout(() => notifyUpdate(), 0);
    setSelection(null);
  }
}

// 6. handleDeleteParticipant（删除参与者）— 现有 line 548-556
//    原：setNodes/setEdges/setMetadata 三者独立 setXxx
//    改：构造 nextNodes/nextEdges/nextMetadata → 校验 nextEdges → 通过才全部写入
if (selection.type === 'participant') {
  const id = selection.id as string;
  const nextNodes = nodesRef.current.filter((n) => n.id !== id);
  const nextEdges = edgesRef.current.filter((e) => e.source !== id && e.target !== id);
  const nextMetadata = {
    ...metadataRef.current,
    participants: metadataRef.current?.participants?.filter((p) => p.id !== id) ?? [],
    notes: metadataRef.current?.notes?.filter((n) => n.participantId !== id) ?? [],
  };
  if (validateAndToast(nextEdges)) {
    setNodes(nextNodes);
    setEdges(nextEdges);
    setMetadata(nextMetadata);
    setTimeout(() => notifyUpdate(), 0);
    setSelection(null);
  }
}

// 7. handleCodeChange（代码编辑）— 现有 line 319-350
//    原：解析成功直接 setNodes/setEdges/setMetadata/setMermaidCode
//    改：解析成功后校验 nextEdges，通过才写入；失败 setCodeError
const handleCodeChange = useCallback((code: string) => {
  const result = codeConverter.codeToCanvas(code);
  if (!result.success) {
    setCodeError(result.errors.map((e) => e.message).join('; '));
    return;
  }
  const newCanvas = result.canvas;
  if (newCanvas.diagramType !== 'sequenceDiagram') {
    setCodeError(null);
    const newMermaid = canvasEmitter.emitCanvasChange(newCanvas);
    setMermaidCode(newMermaid);
    return;
  }
  if (!isGraphCanvasState(newCanvas)) {
    setCodeError('内部错误：解析结果不是 GraphCanvasState');
    return;
  }
  // 源头拦截：校验激活/停用配对
  if (!validateAndToast(newCanvas.edges)) {
    setCodeError('代码中存在激活/停用配对失配，画布保持上一份合法状态');
    return;
  }
  setNodes(newCanvas.nodes);
  setEdges(newCanvas.edges);
  setMetadata(newCanvas.metadata);
  setCodeError(null);
  setSelection(null);
  const newMermaid = canvasEmitter.emitCanvasChange(newCanvas);
  setMermaidCode(newMermaid);
}, [codeConverter, canvasEmitter, validateAndToast]);
```

### 5. canvas.tsx 改造

```typescript
// packages/editor/src/canvas.tsx line 48-55
import { SequenceCanvasErrorBoundary } from './components/sequence-canvas-error-boundary.js';

// ...

if (syncCanvas.diagramType === 'sequenceDiagram' && isGraphCanvasState(syncCanvas)) {
  return (
    <SequenceCanvasErrorBoundary>
      <SequenceCanvas
        {...props}
        syncCanvas={syncCanvas}
      />
    </SequenceCanvasErrorBoundary>
  );
}
```

---

## 校验算法（实现细节，作为契约的补充说明）

```typescript
export function validateActivationPairing(edges: MermaidEdge[]): ActivationValidationResult {
  // 1. 按 edge.data.sequence 升序排序（对齐 mapCanvasStateToAst 的 events.sort）
  const sorted = [...edges].sort((a, b) => {
    const sa = typeof a.data.sequence === 'number' ? a.data.sequence : 0;
    const sb = typeof b.data.sequence === 'number' ? b.data.sequence : 0;
    return sa - sb;
  });

  // 2. 模拟 newActivation/endActivation 栈操作
  // 栈元素：{ actor, edgeId }（actor 可重复，支持同一 actor 多次嵌套激活）
  const stack: Array<{ actor: string; edgeId: string }> = [];
  const issues: ActivationValidationIssue[] = [];

  for (const edge of sorted) {
    // `+` 激活 TARGET（edge.target）— 入栈
    if (edge.data.activate === true) {
      stack.push({ actor: edge.target, edgeId: edge.id });
    }
    // `-` 停用 SOURCE（edge.source）— 从栈顶向下查找最近的匹配并移除（LIFO 语义）
    // 独立 if（非 else if），允许同一条 edge 同时 activate 和 deactivate
    if (edge.data.deactivate === true) {
      let matchIndex = -1;
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].actor === edge.source) {
          matchIndex = i;
          break;
        }
      }
      if (matchIndex === -1) {
        // 非法：deactivate 前无对应 activate
        issues.push({
          type: 'dangling-deactivate',
          edgeId: edge.id,
          actor: edge.source,
          message: `参与者 "${edge.source}" 的停用操作没有对应的激活操作（请检查消息顺序）`,
        });
      } else {
        stack.splice(matchIndex, 1);
      }
    }
  }

  // 3. 不检查栈中残留（dangling-activate 是 mermaid 合法语法，
  //    由 sequence-layout.ts:883-907 阶段4.5 兜底延伸到末尾，不拦截）

  return { valid: issues.length === 0, issues };
}
```

### 算法关键决策

1. **栈元素存 `{actor, edgeId}` 而非仅 actor**：保留 edge.id 信息便于未来扩展（如 warning 场景定位激活 edge）。当前仅 dangling-deactivate 拦截，edgeId 用于 issue 报告。
2. **从栈顶向下查找最近的匹配项**：对齐 `sequence-bounds.ts:391-397` `endActivation` 的 LIFO 弹出语义（栈顶优先），保证校验逻辑与实际运行时行为一致。
3. **activate 和 deactivate 用两个独立 if**：支持同一条 edge 同时勾选 `+` 和 `-` 的边界场景（虽然罕见，但 UI 允许）。
4. **不检查 dangling-activate**：mermaid 语法允许 `+` 无配对 `-`（activation 延伸到 sequence 末尾），由 sequence-layout.ts 阶段4.5 兜底处理。拦截会阻止合法操作（如用户先创建 `+` 消息、再创建 `-` 消息的中间态）。

---

## 评审检查点

### 设计先行检查（institution.md 第3.2条）

- [x] **做最对的而非最简单的**：双保险而非单点拦截；提取 `validateAndToast` 辅助函数统一 7 个 handler 而非各自重复校验逻辑；完整覆盖所有 setEdges 调用点
- [x] **不引入 fallback 掩盖缺陷**：`sequence-bounds.ts` 抛错行为保持不变；源头拦截是阻止用户进入非法状态，而非让非法状态被静默接受
- [x] **不破坏单一数据源**：校验逻辑只读取 `edges`，不引入新的状态存储；Toast 通知复用已有 `showToast` API
- [x] **不保留过渡期代码**：7 个 handler 一次性全部接入校验，不留过渡阶段
- [x] **不与现有架构冲突**：Toast 已在双端 App.tsx 挂载；ErrorBoundary 是 React 标准模式；校验函数纯函数无副作用

### 架构缺陷检查（institution.md 第1章）

- [x] **单一数据源**：`edges` 是唯一数据源，校验函数不引入第二份
- [x] **代码为准**：本设计严格遵循 `sequence-bounds.ts` 现有 `newActivation/endActivation` 栈语义，不发明新规则
- [x] **闭环管理**：从源头拦截 → Toast 提示 → ErrorBoundary 兜底，完整覆盖
- [x] **架构缺陷必须解决**：源头无校验是架构缺陷，本设计正面解决而非绕行
- [x] **逻辑清晰，数据畅通**：7 个 handler → validateAndToast → validateActivationPairing → showToast/setEdges，路径单一可追溯

### 客户端同步检查（client-sync-standards.md）

- [x] **不新增 WebSocket 消息类型**：豁免同步检查
- [x] **不修改消息载荷结构**：豁免同步检查
- [x] **校验逻辑在 editor 模块**：双端共用 `@mermaid2aichat/editor`，天然同步

### 子 Agent 审查响应（2026-07-02）

| 子 Agent 提出的问题 | 严重度 | 处理决策 |
|---------------------|--------|---------|
| 遗漏 `handleCodeChange` 入口 | P0 | **已接入** — 校验失败时 setCodeError + 不写入 |
| 遗漏 `handleDeleteMessage` 入口 | P0 | **已接入** — 校验失败时不删除 |
| 遗漏 `handleDeleteParticipant` 入口 | P0 | **已接入** — 三 state 原子写入（全通过才写，失败全不写） |
| `applyEdgesIfValid` 同步 notifyUpdate 读 stale ref | P1 | **已修订** — 改为 `validateAndToast` 仅校验+Toast，setEdges 后 `setTimeout(() => notifyUpdate(), 0)` 由调用方执行 |
| `dangling-activate` 过度校验 | P1 | **已修订** — 移除 dangling-activate 拦截，仅拦截 dangling-deactivate |
| `activate && deactivate` 同 true 数据丢失 | P2 | **本次不处理** — 不导致崩溃，属数据一致性问题，留作后续优化 |
| ErrorBoundary 缺少恢复机制 | P2 | **本次不处理** — 源头拦截覆盖已知场景，ErrorBoundary 触发概率极低，用户刷新页面即可恢复 |
| 返回值未使用 | P3 | **已修订** — `validateAndToast` 返回 boolean，调用方根据返回值决定是否写入 |
| 文件清单未穷举 setEdges 调用点 | P3 | **已修订** — 补充完整 10 处调用点矩阵 |
| lastMatchIndex 命名歧义 | P3 | **已修订** — 改为 `matchIndex`，描述改为「从栈顶向下查找最近的匹配项（LIFO 语义）」 |

---

## 评审记录

- **评审时间**：2026-07-02
- **评审方式**：
  1. 子 Agent 独立审查（发现 3 个 P0 + 2 个 P1 + 2 个 P2 + 3 个 P3）
  2. 主 Agent 修订设计文档（采纳所有 P0/P1 修订，P2/P3 部分采纳）
  3. 待用户确认后进入实现
- **修订历史**：
  - v1（2026-07-02）：初稿，提出双保险 + Toast 通知方案，覆盖 4 个 handler
  - v2（2026-07-02）：子 Agent 审查后修订，覆盖 7 个 handler（新增 handleCodeChange/handleDeleteMessage/handleDeleteParticipant），移除 dangling-activate 拦截，修复 stale ref 问题，补充完整 setEdges 调用点矩阵

## 执行记录

- **执行时间**：2026-07-02
- **执行方式**：TDD（Red → Green → Refactor）
- **实现产物**：
  1. `packages/editor/src/sequence/validate-activation-pairing.ts` — 校验函数（16 个单元测试全通过）
  2. `packages/editor/src/components/sequence-canvas-error-boundary.tsx` — ErrorBoundary 组件 + 配套 CSS
  3. `packages/editor/src/sequence/sequence-canvas.tsx` — validateAndToast 辅助函数 + 7 个 handler 接入源头拦截
  4. `packages/editor/src/canvas.tsx` — SequenceCanvas 外层包裹 ErrorBoundary
- **验证结果**：
  - typecheck 通过（无错误）
  - 全量测试通过（435 个测试，16 个测试文件）
  - 子 Agent 独立审查通过（10 处 setEdges 调用点全覆盖、校验逻辑对齐 sequence-bounds.ts 栈语义、7 handler 改造正确含 handleDeleteParticipant 三 state 原子写入、ErrorBoundary 接线正确、数据流无断裂无 stale ref）
- **与设计一致性**：实现严格遵循设计文档 v2 的文件清单、调用路径、接口签名，无偏差
