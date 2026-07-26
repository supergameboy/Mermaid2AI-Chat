# docs/

## 用途

项目文档主目录，承载所有非源码、非配置的文档资产，包含设计文档、架构基线、需求文档、审查报告、调试记录、帮助文档、经验文件、成就记录和三索引文件。

参见 [directory-specification.md](./design/directory-specification.md) §6「docs/ 文档目录」。

---

## 目录结构

```
docs/
├── architecture/             # 架构文档
├── design/                   # 设计文档（含分形设计子目录、架构基线、目录规范、API 矩阵）
├── debug/                    # 调试记录（bug-hunt-{YYYYMMDD}-{topic}.md）
├── graph/                    # 图论分析报告
├── refactor/                 # 重构方案
├── requirements/             # 需求文档
├── review/                   # 审查报告（证据驱动验收表）
├── testing/                  # 测试计划
├── help/                     # 帮助文档（开发者避坑手册等）
├── experience/               # 经验文件（活跃→归档，活跃不超过 5 份）
├── archive/                  # 归档文档（按原路径镜像）
├── Issues/                   # 通用问题记录
├── achievement/              # 成就记录索引
├── test-results/             # 测试结果落盘
├── todo.md                   # 任务列表（持续更新，不归档）
├── 参考文档索引.md            # 主索引（活跃文档，单一数据源）
├── archive-index.md          # 归档索引（已归档文档）
└── README.md                 # 本文件
```

---

## 文件命名规则

| 类型 | 命名规则 | 示例 |
|------|---------|------|
| 设计文档（单主题） | `{topic}.md` 或 `fractal-design-{YYYYMMDD}-{topic}.md` | `subgraph-auto-resize.md` |
| 设计文档（分形） | `fractal-design-{YYYYMMDD}-{topic}/`（目录） | `fractal-design-20260621-全量重构/` |
| 调试记录 | `bug-hunt-{YYYYMMDD}-{topic}.md` | `bug-hunt-20260624-subgraph.md` |
| 经验文件 | `exp-{YYYYMMDD}-{topic}.md` | `exp-20260726-jison-compile.md` |
| 审查报告 | `review-{YYYYMMDD}-{topic}.md` 或 `full-review-{YYYYMMDD}-{topic}.md` | `full-review-20260619-总规划落地审查.md` |
| 测试结果 | `{category}-{YYYYMMDD}.md` | `unit-20260726.md` |
| 成就记录 | `{YYYYMMDD}-{topic}.md` | `20260726-project-rules-setup.md` |
| 需求文档 | 中文命名（`需求规格说明书.md`） | `需求规格说明书.md` |
| 帮助文档 | `{topic}.md` 或中文命名 | `developer-handbook.md` |

---

## 索引文件

| 索引文件 | 用途 | 维护规则 |
|---------|------|---------|
| [参考文档索引.md](./参考文档索引.md) | 主索引，记录所有活跃文档 | 新增/修订/归档时必须同步更新；维护 §0.1 状态统计 |
| [archive-index.md](./archive-index.md) | 归档索引，记录所有已归档/废弃文档 | 归档时同步登记；不归档文档不进入本索引 |
| [achievement/README.md](./achievement/README.md) | 成就记录索引 | 每次完成任务后必须登记 |

---

## 禁止放置

- **源码文件** — 放在 `packages/{包名}/src/`
- **构建产物** — 放在 `dist/` 或各包下的 `dist/`
- **临时调试文件** — 放在 `debug-temp/`（根目录）
- **配置文件** — 放在项目根目录或对应包目录（`tsconfig.json`、`package.json` 等）
- **CI/CD 配置** — 放在 `.github/workflows/`
- **Hook 脚本** — 放在 `.trae/hooks/`
- **重新定义核心类型** — MermaidNode/MermaidEdge 只在 `packages/serializer/src/types.ts`

---

## 关键约束

1. **单一数据源**：主索引是文档状态的唯一权威，归档索引是归档文档的唯一权威，成就索引是成就记录的唯一权威
2. **状态标签强制**：所有设计/修复文档必须在顶部标注状态（`[未执行]` / `[部分执行]` / `[已执行]` / `[已废弃]` / `[有冲突]`）；调试记录、帮助文档、索引文件使用 `N/A`
3. **归档操作四步**：移入 `archive/` → 顶部添加归档标记 → 从主索引移除 → 登记到归档索引
4. **不归档文档**：todo.md、避坑手册、索引文件、架构基线、目录规范长期保留，不归档
5. **经验文件活跃上限**：活跃经验文件不超过 5 份，超过时按主题关联性合并归档

参见 [document-standards.md](../.trae/rules/document-standards.md) 「文档规范」。
