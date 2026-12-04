# AutoPRD — 产品设计与技术架构方案

> 文档状态：已确认（MVP 规划阶段）  
> 创建时间：2026-12-04  
> 核心目标：打造“AI 对话引导 → 结构化大纲 → 模块级 PRD 与原型一对一同步 → 在线编辑预览 → 一键导出”的一体化产品设计工作台。

---

## 1. 背景与核心痛点

传统产品研发流程中，**需求文档（PRD）与交互原型高度割裂**：
- 文档改了，原型未同步；
- 开发看原型时，难以快速定位对应的业务规则与字段说明；
- 大模型虽然能写文档、也能写前端代码，但缺乏结构化约束，多轮对话后容易丢失上下文或产生错位。

**AutoPRD 的核心解法**：通过底层数据结构强制实现 **“模块（页面）级的 PRD Markdown 与原型代码一对一绑定”**，在同一个工作台内完成对话生成、实时预览、手动微调与打包交付。

---

## 2. 技术选型（KISS 原则）

采用 `pnpm` Monorepo，前后端全 TypeScript，零重型外部中间件依赖，支持本地或团队内网开箱即用。

| 层级 | 选型 | 说明 |
| :--- | :--- | :--- |
| **包管理与工程** | `pnpm` Workspace (`apps/web`, `apps/server`, `packages/shared`) | 前后端共享类型契约，结构清晰 |
| **后端框架** | Node.js + TypeScript + **Fastify** | 轻量高性能，原生友好支持 SSE 流式响应 |
| **数据存储** | **SQLite** + **Drizzle ORM** | 单文件数据库，零运维成本，后续可平滑迁移 PostgreSQL |
| **AI 接入层** | **OpenAI SDK**（兼容协议模式） | 通过配置 `baseURL` + `apiKey` + `model` 统一接入 DeepSeek、OpenAI、通义千问、Claude 中转及本地 Ollama |
| **前端工作台** | **Vue 3 + Vite + TypeScript + Element Plus** | 与默认生成的原型技术栈生态保持一致 |
| **原型沙箱** | `<iframe sandbox="allow-scripts">` + Vue 3 / Element Plus CDN | 零构建延迟、秒级实时渲染，安全隔离 |
| **打包导出** | `archiver` | 服务端生成 Markdown 合并文档及可离线演示的多页 HTML 原型 Zip 包 |

---

## 3. 核心数据模型（SQLite）

### 3.1 `ai_configs`（大模型配置）
| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `id` | TEXT (PK) | 配置唯一 ID |
| `name` | TEXT | 配置名称（如 `DeepSeek-V3`、`本地 Ollama`） |
| `baseUrl` | TEXT | OpenAI 兼容接口地址 |
| `apiKey` | TEXT | API 密钥 |
| `model` | TEXT | 模型标识符 |
| `isDefault` | INTEGER | 是否为默认模型（0/1） |
| `createdAt` | INTEGER | 创建时间戳 |

### 3.2 `projects`（项目）
| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `id` | TEXT (PK) | 项目唯一 ID |
| `name` | TEXT | 项目名称 |
| `description` | TEXT | 一句话需求描述 |
| `techStack` | TEXT | 原型目标技术栈（默认 `vue3-element`） |
| `outlineMd` | TEXT | 全局系统大纲与公共规范说明（Markdown） |
| `createdAt` | INTEGER | 创建时间戳 |
| `updatedAt` | INTEGER | 更新时间戳 |

### 3.3 `modules`（功能模块树 — 无限层级目录与叶子页面分离）
- **目录节点（有子节点）**：仅作为上级菜单分组，可编写模块概述 PRD，不生成原型画面。
- **叶子节点（无子节点）**：真正的功能页面，实现 **PRD Markdown 与独立单页原型一对一绑定**（原型代码严禁包含系统侧边栏和全局顶栏）。

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `id` | TEXT (PK) | 模块唯一 ID |
| `projectId` | TEXT (FK) | 所属项目 ID |
| `parentId` | TEXT | 父级模块 ID（支持无限层级树形菜单，可空） |
| `title` | TEXT | 模块/页面名称（如“订单管理”） |
| `sortOrder` | INTEGER | 排序序号 |
| `prdMarkdown` | TEXT | 该模块/页面专属的 PRD 文档内容（Markdown） |
| `prototypeHtml` | TEXT | 叶子页面专属的可独立运行原型代码（纯内容区，无外层导航壳） |
| `updatedAt` | INTEGER | 更新时间戳 |

### 3.4 `messages`（对话历史）
| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `id` | TEXT (PK) | 消息唯一 ID |
| `projectId` | TEXT (FK) | 所属项目 ID |
| `moduleId` | TEXT | 关联模块 ID（为空表示“项目大纲阶段”对话） |
| `role` | TEXT | `user` / `assistant` / `system` |
| `content` | TEXT | 对话内容 |
| `createdAt` | INTEGER | 创建时间戳 |

---

## 4. AI 协同交互协议设计

为确保所有兼容模型在流式输出时都能稳定同时更新“对话解释”、“大纲”、“PRD”与“原型代码”，采用 **流式文本 + 结构化协议分隔块** 机制：

1. **大纲构思阶段**（未选中具体模块，或处于项目初始化引导）
   - AI 先用自然语言与产品经理确认业务边界，随后输出：
     ```text
     <<<OUTLINE_JSON>>>
     { "outlineMd": "...", "modules": [{ "title": "订单管理", "summary": "..." }] }
     <<<END_OUTLINE_JSON>>>
     ```
   - 后端流式识别该区块并自动解析写入 `projects.outlineMd` 与 `modules` 表，前端左侧大纲树实时刷新。

2. **单模块精雕阶段**（选中某个具体模块，如“订单管理”）
   - 上下文注入：项目背景 + 当前模块的 `prdMarkdown` + 当前模块的 `prototypeHtml`。
   - AI 输出修改说明，并按需附带：
     - `<<<PRD_MD>>> ... <<<END_PRD_MD>>>`：更新当前模块 PRD
     - `<<<PROTOTYPE_HTML>>> ... <<<END_PROTOTYPE_HTML>>>`：更新当前模块原型页面
   - 前端流式接收并在区块闭合时实时刷新中间栏（PRD）与右侧栏（`iframe` 原型预览）。

3. **双向手动编辑与再同步**
   - 产品人员可直接在中间栏编辑保存 `prdMarkdown`。
   - 支持快捷指令（如“根据我刚刚修改的 PRD 更新右侧原型”），保持文档与画面始终一致。

---

## 5. 工作台界面布局

- **顶部工具栏**：项目切换 / 新建、当前大模型选择器 & 配置管理弹窗、导出按钮（导出完整 `.md` / 导出原型 `.zip`）。
- **左栏（导航 + AI 对话）**：
  - 上半部分：系统模块树（支持点击切换模块、手动新增/重命名/删除模块）。
  - 下半部分：AI 对话区（随选中模块自动切换上下文与历史记录）。
- **中栏（PRD 文档区）**：支持 Markdown 源码编辑、实时渲染预览、一键保存。
- **右栏（原型预览区）**：`iframe` 沙箱实时渲染当前模块对应的原型页面，支持桌面端/移动端视口切换及源码查看。

---

## 6. 分阶段任务清单 (Roadmap)

### Phase 1：MVP 最小闭环（当前实施目标）
- [ ] **阶段一：初始化 Monorepo 骨架与共享类型**
  - 初始化 `pnpm-workspace.yaml`、`tsconfig.base.json` 及 `packages/shared` 数据契约。
- [ ] **阶段二：搭建 Node.js 后端与 SQLite 数据库**
  - 初始化 Fastify 服务、Drizzle + SQLite 表结构。
  - 实现 `ai_configs`、`projects`、`modules` 的完整 CRUD 接口。
- [ ] **阶段三：实现 AI 网关与流式协议解析**
  - 封装基于 OpenAI SDK 的多模型流式对话接口（SSE）与连通性测试接口。
  - 实现大纲、模块 PRD 与原型协议块解析与自动落库逻辑。
- [ ] **阶段四：开发 Vue 3 三栏联动工作台前端**
  - 实现顶部栏、大模型配置管理弹窗与项目管理。
  - 实现左栏（模块树 + 流式对话）、中栏（Markdown 编辑/预览）、右栏（`iframe` 原型预览）一对一联动。
- [x] **阶段五：实现导出功能与联调**
  - 导出合并后的完整 `project-prd.md`（按无限层级树缩进输出）。
  - 导出包含无限层级可折叠左侧导航总入口（`index.html`，支持菜单搜索、面包屑与「查看本页 PRD」抽屉）及各叶子页面独立 HTML 的可离线演示 `.zip` 原型包。

### Phase 2：工程化与协作增强（后续迭代）
- [ ] 全局设计规范注入（统一主题色、布局框架，保证多页面原型视觉一致）。
- [ ] 模块版本快照与 Diff 对比（支持一键回滚）。
- [ ] 导出完整的 `Vue 3 + Vite + Element Plus` 标准前端工程包。
- [ ] 只读分享链接（生成链接供研发直接在线查看模块 PRD 与对应原型）。
