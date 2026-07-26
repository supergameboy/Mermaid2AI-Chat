# docs/experience/

## 用途

经验文件目录，记录**重大且具有普遍性**的问题（跨模块或可能复现），与一次性 bug 调试记录（`docs/debug/`）和开发者避坑手册（`docs/help/developer-handbook.md`）形成互补。

参见 [document-standards.md](../../.trae/rules/document-standards.md) §3「经验文件管理」。

---

## 文件命名规则

`exp-{YYYYMMDD}-{topic}.md`

示例：
- `exp-20260726-jison-compile-pipeline.md`
- `exp-20260726-websocket-broadcast-exclude.md`
- `exp-20260726-mermaid-ast-roundtrip.md`

---

## 写入条件

### 必须写入

- 跨模块的协调问题（如 serializer 改动影响 editor 渲染）
- 可能复现的根因问题（如 Jison 文法编译失败、WebSocket 消息循环）
- 涉及架构决策的权衡点（如乐观更新 vs 服务端权威）
- 通用工具链问题（如 pnpm workspace 配置、tsconfig 继承）

### 不写入（应放入其他位置）

| 情形 | 应放入 |
|------|--------|
| 一次性 bug 修复 | `docs/achievement/{date}-{topic}.md` |
| 调试过程记录 | `docs/debug/bug-hunt-{YYYYMMDD}-{topic}.md` |
| 通用避坑条目 | `docs/help/developer-handbook.md` |
| 设计决策 | `docs/design/{topic}.md` 的「关键决策」章节 |

### 写入前检查

- 搜索本目录已有经验文件，确认无重复条目
- 若新经验与旧经验主题相关，应**整合归档**而非新增

---

## 文件格式（四列）

每份经验文件必须包含一个或多个四列表格：

```markdown
# 经验：{主题}

## 基本信息
- **日期**：{YYYY-MM-DD}
- **关联模块**：{serializer/editor/server/vscode-extension/web-editor/全栈}
- **关联任务**：{任务编号或名称}

## 经验内容

| 坑是什么 | 怎么避 | 相关工具/文件 | 统一原则 |
|---------|--------|-------------|---------|
| 问题描述（现象+根因） | 避免方法（具体步骤） | 相关工具/文件路径 | 遵循的原则（引用 institution.md 原则号） |

## 复现链接（如适用）

- 调试记录：`docs/debug/bug-hunt-{date}-{topic}.md`
- 设计文档：`docs/design/{topic}.md`
- 审查报告：`docs/review/review-{date}-{topic}.md`
```

---

## 活跃与归档

### 活跃上限

- 本目录**活跃经验文件不超过 5 份**
- 超过 5 份时必须按主题关联性合并归档

### 归档操作

1. 选择主题关联性最强的若干份合并为一份
2. 将合并后的旧文件移动到 `docs/archive/experience/`
3. 在原文件顶部添加归档标记：`> **归档日期**: {YYYY-MM-DD} | **归档原因**: 整合归档`
4. 从主索引 [参考文档索引.md](../参考文档索引.md) 移除旧条目，添加新合并条目
5. 在 [archive-index.md](../archive-index.md) 登记归档记录

---

## 禁止放置

- **一次性 bug 调试记录** — 放在 `docs/debug/`
- **任务完成成就** — 放在 `docs/achievement/`
- **设计文档** — 放在 `docs/design/`
- **审查报告** — 放在 `docs/review/`
- **通用避坑手册** — 放在 `docs/help/developer-handbook.md`
- **临时调试文件** — 放在 `debug-temp/`

---

## 关键约束

1. **四列格式强制** — 所有经验文件必须使用「坑是什么→怎么避→相关工具/文件→统一原则」四列格式
2. **关联原则号** — 「统一原则」列必须引用 `institution.md` 第1章的具体原则编号（如「原则7：架构缺陷必须解决」）
3. **活跃上限强制** — 活跃文件超过 5 份时必须触发整合归档，禁止超期堆积
4. **写入前查重** — 禁止与已有经验文件重复，重复时整合而非新增
5. **写入条件严格** — 一次性 bug 不写经验文件，只写成就记录；只有跨模块/可复现的才写

参见 [document-standards.md](../../.trae/rules/document-standards.md) §3「经验文件管理」和 [institution.md](../../.trae/rules/institution.md) §2.11「文档维护阶段」M4。
