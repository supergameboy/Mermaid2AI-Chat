# 成就：项目规则体系重新搭建

## 基本信息
- **日期**：2026-07-26
- **执行者**：主 Agent（project-rules-setup 技能）
- **任务类型**：基础设施
- **优先级**：P0

## 任务目标
使用 `project-rules-setup` 技能重新搭建项目三层规则体系（institution/standards/methodology），覆盖核心规则、配套支持文档、三索引文档系统，以及 Hook 自动化（可选）。

## 完成内容

### 1. Tier 1 制度层（1 份）
- 重写 [institution.md](../../.trae/rules/institution.md) — 21 项核心原则、11 阶段全生命周期、三层规则优先级

### 2. Tier 2 标准层（6 份）
- 重写 [design-first.md](../../.trae/rules/design-first.md) — 实现效果优先、全量落地验证、`[已执行]` 硬约束
- 重写 [code-standards.md](../../.trae/rules/code-standards.md) — 新增第8章「架构优先视角」、模块边界表
- 重写 [environment-standards.md](../../.trae/rules/environment-standards.md) — 新增服务操作规则
- 新建 [document-standards.md](../../.trae/rules/document-standards.md) — 文档更新时机、三索引系统
- 新建 [sync-standards.md](../../.trae/rules/sync-standards.md) — 三源同步、双向一致性（取代 client-sync-standards.md）
- 新建 [prompt-standards.md](../../.trae/rules/prompt-standards.md) — snake_case 命名、frontmatter 要求

### 3. Tier 3 方法论层（6 份）
- 重写 [tdd-methodology.md](../../.trae/rules/tdd-methodology.md) — 设 alwaysApply: false，新增测试覆盖维度
- 新建 [test-methodology.md](../../.trae/rules/test-methodology.md) — 测试协作流程、前置检查
- 新建 [review-methodology.md](../../.trae/rules/review-methodology.md) — 证据驱动验收 + 独立子 Agent 收敛
- 新建 [审查文档.md](../../.trae/rules/审查文档.md) — 实现前审查 + 11 项高风险否决项
- 新建 [审查方案落地情况.md](../../.trae/rules/审查方案落地情况.md) — 实现后审查 10 维度
- 新建 [bugfix-methodology.md](../../.trae/rules/bugfix-methodology.md) — 4 步法 + 用户确认强制

### 4. 配套支持文档（3 份）
- 新建 [docs/design/directory-specification.md](../design/directory-specification.md) — 项目目录规范 + 决策树
- 新建 [docs/design/architecture-baseline.md](../design/architecture-baseline.md) — 架构基线 + 启动证据包
- 新建 [docs/design/api-response-matrix.md](../design/api-response-matrix.md) — MCP 工具 + HTTP + WS 消息矩阵

### 5. 三索引文档系统（3 份）
- 新建 [docs/参考文档索引.md](../参考文档索引.md) — 主索引（活跃文档）
- 新建 [docs/archive-index.md](../archive-index.md) — 归档索引
- 新建 [docs/achievement/README.md](./README.md) — 成就记录索引

## 关键决策

### 决策1：严格按 skill 模板重写已有规则
- **理由**：用户明确要求"严格按 skill 模板重写"，不保留旧规则的项目特定内容
- **影响**：旧 `client-sync-standards.md` 被 `sync-standards.md` 取代（待删除）

### 决策2：三层规则体系的优先级
- **优先级**：Institution > Standards > Methodology
- **方法论内部**：Design First > TDD > 其他方法论
- **理由**：设计是契约，实现是填充；TDD 是设计通过后的实现手段

### 决策3：实现效果优先（Implementation-Effect-First）
- **理由**：代码因环境/依赖变化，但实现效果要求是普适固定的
- **影响**：设计文档使用图表/表格/文字描述效果，禁止代码片段

### 决策4：独立子 Agent 审查收敛机制
- **理由**：子 Agent 上下文差异可能导致审查偏差，需要每轮全新独立审查
- **影响**：审查子 Agent 只接收"设计目标 + 文件列表"，不接收修复历史

### 决策5：11 项高风险否决项
- **理由**：方案审查时某些信号必须立即打回，避免低质量方案进入实施
- **影响**：包括问题定义模糊、无根因分析、fallback 掩盖缺陷等

## 经验教训

### 教训1：规则体系必须分清层次
- 早期规则文件混杂了制度、标准、方法论内容，导致冲突时无明确优先级
- 解决：严格按 Institution > Standards > Methodology 三层分类

### 教训2：测试不应反过来约束代码设计
- 早期 TDD 方法论过度强调测试先行，导致代码为迁就测试而设计
- 解决：TDD 从属于设计先行，测试是功能和代码的附属产物

### 教训3：fallback 是掩盖主逻辑缺陷的低级做法
- 早期代码存在多处 fallback 兜底，掩盖了主逻辑错误
- 解决：在 institution.md 第1章原则7明确禁止，并在审查文档.md 设为高风险否决项

### 教训4：实现效果比代码细节更重要
- 早期设计文档包含大量代码片段，导致环境变化时设计文档过时
- 解决：实现效果优先，设计文档使用图表/表格/文字描述

## 相关文档

### 规则文件
- [institution.md](../../.trae/rules/institution.md)
- [design-first.md](../../.trae/rules/design-first.md)
- [code-standards.md](../../.trae/rules/code-standards.md)
- [environment-standards.md](../../.trae/rules/environment-standards.md)
- [document-standards.md](../../.trae/rules/document-standards.md)
- [sync-standards.md](../../.trae/rules/sync-standards.md)
- [prompt-standards.md](../../.trae/rules/prompt-standards.md)
- [tdd-methodology.md](../../.trae/rules/tdd-methodology.md)
- [test-methodology.md](../../.trae/rules/test-methodology.md)
- [review-methodology.md](../../.trae/rules/review-methodology.md)
- [审查文档.md](../../.trae/rules/审查文档.md)
- [审查方案落地情况.md](../../.trae/rules/审查方案落地情况.md)
- [bugfix-methodology.md](../../.trae/rules/bugfix-methodology.md)

### 支持文档
- [docs/design/directory-specification.md](../design/directory-specification.md)
- [docs/design/architecture-baseline.md](../design/architecture-baseline.md)
- [docs/design/api-response-matrix.md](../design/api-response-matrix.md)

### 索引文档
- [docs/参考文档索引.md](../参考文档索引.md)
- [docs/archive-index.md](../archive-index.md)
- [docs/achievement/README.md](./README.md)
