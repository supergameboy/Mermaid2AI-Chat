# Bug Hunt: 修改 Mermaid 代码后画布不同步

**排查时间**: 2026-06-20 04:26 (Asia/Shanghai)
**问题等级**: P0
**状态**: ✅ 已修复（待用户验证）

---

## L0 现象描述

**问题**: 用户修改 Mermaid 代码后，画布会正确更新。但之后编辑画布（拖拽节点、添加节点等）时，Mermaid 代码区域不再同步更新，代码与画布永久脱节。

**复现步骤**:
1. 在代码区域编辑 Mermaid 代码（如添加一个节点）
2. 失焦或 Ctrl+Enter 提交 → 画布正确更新
3. 在画布上拖拽节点 / 添加新节点 / 删除节点
4. **预期**: 代码区域实时更新为序列化后的新 Mermaid 代码
5. **实际**: 代码区域保持不变，不再同步

**频率**: 100% 必现（只要用户编辑过代码一次，后续画布操作永远不同步）

---

## L1 领域判断

**领域**: 前端（editor 包）

**判断依据**:
- 问题出在 CodeEditor 组件与 Canvas 组件之间的数据同步
- 不涉及后端、数据库、网络
- 纯前端状态管理问题

---

## L2 模块定位

**模块**: `@mermaid-editor/editor` 包

**相关模块**:
- `CodeEditor` 组件 — 代码编辑器，维护 localCode 状态
- `Canvas` 组件 — 画布，计算 mermaidCode 并传入 CodeEditor

**数据流**:
```
画布操作 → nodes/edges 变化 → mermaidCode (useMemo) → CodeEditor code prop → localCode (useEffect)
```

---

## L3 文件定位

**文件**:
1. `packages/editor/src/components/code-editor.tsx` — **主要问题文件**
2. `packages/editor/src/canvas.tsx` — 数据流上游
3. `packages/serializer/src/serializer.ts` — 序列化格式

---

## L4 代码定位

### 问题代码: `code-editor.tsx` L24-36

```tsx
// 画布变化 → 代码更新（仅在未聚焦且用户未手动编辑时同步）
useEffect(() => {
  if (!isFocused && !userEditedRef.current) {   // ← 条件2: userEditedRef 必须为 false
    setLocalCode(code || 'flowchart TD');
  }
}, [code, isFocused]);

// 解析成功后（code prop 变为用户输入的值），重置编辑标记
useEffect(() => {
  if (code === localCode && userEditedRef.current) {   // ← 重置条件: code === localCode
    userEditedRef.current = false;
  }
}, [code, localCode]);
```

### 关键变量追踪

| 时机 | localCode | code (prop) | userEditedRef | 同步生效? |
|------|-----------|-------------|---------------|-----------|
| 初始 | 'flowchart TD' | 'flowchart TD' | false | ✅ |
| 用户编辑代码 | 'flowchart TD\nA[hello]' | 'flowchart TD' | **true** | ❌ (正确，用户在编辑) |
| 用户失焦提交 | 'flowchart TD\nA[hello]' | 'flowchart TD' | true | ❌ (等待 code 变化) |
| Canvas 解析成功，mermaidCode 更新 | 'flowchart TD\nA[hello]' | 'flowchart TD\n  A[hello]' | **true** | ❌ (userEditedRef 阻断) |
| 重置 useEffect 检查 | 'flowchart TD\nA[hello]' | 'flowchart TD\n  A[hello]' | true | code !== localCode → **不重置** |
| 用户拖拽节点 | 'flowchart TD\nA[hello]' | 'flowchart TD\n  A[新位置hello]' | **true** | ❌ **永久不同步** |

### 格式差异证据: `serializer.ts` L29, L35

```typescript
nodeLines.push(`  ${serializeNode(node)}`);   // 2空格缩进
edgeLines.push(`  ${serializeEdge(edge)}`);   // 2空格缩进
```

`serializeMermaid` 输出固定 2 空格缩进。用户输入的代码缩进可能不同（无缩进、4空格、Tab等），导致 `code !== localCode`。

---

## L5 根因分析（五问法）

### 1. 为什么代码区域不更新？
因为 `userEditedRef.current` 为 true，CodeEditor 的同步 useEffect（L25-29）被跳过，`setLocalCode(code)` 不执行。

### 2. 为什么 `userEditedRef.current` 为 true？
用户编辑代码时 `handleChange` 设置了 `userEditedRef.current = true`（L39）。重置条件 `code === localCode`（L33）未满足，所以一直保持 true。

### 3. 为什么 `code === localCode` 未满足？
- `code` 是 `serializeMermaid` 的输出（固定 2 空格缩进格式）
- `localCode` 是用户输入的原始文本（格式任意）
- 即使解析成功，序列化后的代码格式与用户输入格式不一定相同
- 例：用户输入 `flowchart TD\nA[hello]`（无缩进）→ 序列化输出 `flowchart TD\n  A[hello]`（2空格缩进）→ 不相等

### 4. 为什么重置逻辑依赖 `code === localCode`？
设计意图是"解析成功后 code prop 会变为用户输入的值，此时可以安全重置"。但这个假设是错误的——`serializeMermaid` 会重新格式化代码，parse→serialize 往返不保证字符串相等。

### 5. 为什么没有在提交时直接重置？
`handleBlur` 和 `handleKeyDown`（Ctrl+Enter）调用 `onCodeChange?.(localCode)` 后，没有重置 `userEditedRef.current`。遗漏了提交后重置的步骤。

### 根本原因

**CodeEditor 的 `userEditedRef` 重置逻辑依赖 `code === localCode` 字符串相等，但 `serializeMermaid` 的输出格式（2空格缩进）与用户输入格式不一定相同，导致重置条件永远不满足，`userEditedRef` 永久为 true，阻断了后续画布→代码的同步。**

---

## 修复方案

### 方案: 提交后立即重置 userEditedRef

**修改文件**: `packages/editor/src/components/code-editor.tsx`

**修改点**:

1. **移除 `code === localCode` 的重置 useEffect**（L31-36）— 该逻辑基于错误假设，删除

2. **在 `handleBlur` 和 `handleKeyDown` 中，调用 `onCodeChange` 后立即重置 `userEditedRef`**:
```tsx
const handleBlur = () => {
  setIsFocused(false);
  if (userEditedRef.current && localCode !== code) {
    onCodeChange?.(localCode);
    userEditedRef.current = false;  // 提交后立即重置
  }
};

const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    if (userEditedRef.current && localCode !== code) {
      onCodeChange?.(localCode);
      userEditedRef.current = false;  // 提交后立即重置
    }
  }
};
```

**修复后的数据流**:

| 时机 | localCode | code (prop) | userEditedRef | 同步生效? |
|------|-----------|-------------|---------------|-----------|
| 用户编辑代码 | '...\nA[hello]' | 'flowchart TD' | true | ❌ (正确) |
| 用户失焦提交 | '...\nA[hello]' | 'flowchart TD' | **false** (已重置) | ✅ (等待 code 变化) |
| Canvas 解析成功，mermaidCode 更新 | '...\nA[hello]' | '...\n  A[hello]' | false | ✅ **setLocalCode(code)** |
| 用户拖拽节点 | '...\n  A[hello]' (已同步) | '...\n  A[新]' | false | ✅ **同步** |

**为什么这是正确的**:
- 提交（blur/Ctrl+Enter）意味着用户完成了编辑意图
- 提交后重置 `userEditedRef`，允许后续画布变化同步到代码
- 解析成功：code prop 变化 → useEffect 同步 localCode = code（格式化后的版本）
- 解析失败：code prop 不变 → localCode 保留用户输入（但 userEditedRef 已 false，下次画布操作会覆盖——这是合理的，因为用户已放弃编辑）
- 用户仍在聚焦（Ctrl+Enter 不失焦）：isFocused = true → useEffect 不执行 → 保留 localCode

### 边界情况分析

| 场景 | 行为 | 正确? |
|------|------|-------|
| 解析成功 + 失焦 | userEditedRef=false, code 变化, isFocused=false → 同步 | ✅ |
| 解析成功 + Ctrl+Enter（仍聚焦） | userEditedRef=false, code 变化, isFocused=true → 不同步（保留用户输入） | ✅ |
| 解析失败 + 失焦 | userEditedRef=false, code 不变, localCode 保留用户输入 | ✅ |
| 解析失败 + Ctrl+Enter | userEditedRef=false, code 不变, isFocused=true → 保留用户输入 | ✅ |
| 解析失败后用户继续编辑 | handleChange → userEditedRef=true again | ✅ |
| 解析失败后用户失焦，画布有其他操作 | code 变化, isFocused=false, userEditedRef=false → 同步覆盖 localCode | ✅（用户已放弃编辑） |

---

## 四重验证

### 1. 正向验证（排查→文档）
- L0 现象 → L5 根因 → 修复方案，逻辑链完整 ✅

### 2. 反向验证（文档→排查）
- 修复方案移除 `code === localCode` 重置 → 提交后重置 → userEditedRef 正确归 false → 画布变化能同步 ✅

### 3. 正确性验证
- 修复后所有边界情况行为正确（见上表）✅

### 4. 一致性验证
- 修复方案与现有数据流设计一致（画布→mermaidCode→code prop→localCode）✅
- 不破坏现有功能（聚焦保护、错误显示等）✅

---

## 预防措施

1. **状态标记重置不应依赖值相等**：useRef 标记的重置应在明确的语义时机（如提交、取消）进行，而非依赖字符串相等
2. **序列化往返不保证字符串相等**：parse→serialize 往返会重新格式化，不应假设输出等于输入
