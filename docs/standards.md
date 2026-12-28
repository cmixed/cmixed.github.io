# 项目标准（工程・视觉・内容・文档・交付）

> 读者：维护本站的人与 AI。**动手前先读 [`AGENTS.md`](../AGENTS.md)**（硬规则与命令入口），
> 再按本文件执行；当前设计决策见 [`design.md`](design.md)，历史过程见 [`changelog.md`](changelog.md)。

## 0. 优先级与适用范围

发生冲突时按下面的顺序取信，越靠前越硬：

| 顺序 | 文件 | 提供什么 | 什么时候更新 |
| --- | --- | --- | --- |
| 1 | [`AGENTS.md`](../AGENTS.md) | 不可协商的执行规则、命令、提交格式 | 规则本身变化时 |
| 2 | 本文件 `docs/standards.md` | 工程标准：怎么做、检查什么 | 标准变化时 |
| 3 | [`design.md`](design.md) | 当前视觉 / 交互的设计决策与理由 | 设计行为变化时 |
| 4 | [`changelog.md`](changelog.md) | 历史过程与当时的实测数据 | 每轮改动追加 |
| 5 | `docs/compose/**` | 一次性计划与报告（归档） | 不再更新 |

生成物（[`colors.md`](colors.md)、`src/lib/brand-icons.ts`、`dist/**`、`blog/vendor/highlight.min.js`）
不是标准来源，也不要手改；改源头再重新生成。

## 1. 技术栈与命令

- **运行环境**：Node ≥ 22.18（CI 用 24）、pnpm 12（由 `vp` 调用）、TypeScript 7。
- **工具链**：Vite+（`vp`：Vite 8 / Rolldown / Oxlint / Oxfmt / Vitest）。唯一入口是 `vp`。
- **运行时**：零框架、零运行时依赖；交互只用原生 DOM API 与 Canvas。
- **样式**：原生 CSS，无预处理器；深浅两套主题。

| 命令 | 作用 | 备注 |
| --- | --- | --- |
| `npx vp check` | 格式 + lint + 类型 | 交付前第一道 |
| `npx vp test run` | 单元测试 | 第二道 |
| `npm run build` | **全量构建** | markdown → 图片 → 主站 → hljs → 博客 → 小窝 |
| `npx vp build` | 只建主站 | **会清空 `dist/`**，博客 / 小窝会消失；不要当全量构建用 |
| `npx vp dev` | 开发服务器 | 客户端脚本现编译现发 |
| `npx vp run blog` / `nook` | 只建博客 / 小窝 | 依赖已有的 `dist/assets` CSS |
| `pnpm color-docs` | 重新生成 `docs/colors.md` | 改任何颜色 token 后必跑 |
| `pnpm color-docs --check` / `pnpm spring --check` / `pnpm brand-icons --check` / `pnpm icons --check` | 验证生成物是否最新，不写盘 | 改源头后先跑对应生成器，再跑 check |
| `pnpm brand-icons` | 重新生成 `src/lib/brand-icons.ts` | 加语言 / 平台时改 `SOURCES` 再跑 |
| `pnpm sync:projects` | 拉取各项目仓库 `.github/project-card.json` 并同步到 `src/data/projects.toml` | `--check` 只检查不写盘；定时 workflow 与构建前会跑 |
| `npx tsx scripts/quarter-summary.ts --ci` | 季度总结缺口检查 | CI 用，只提醒不改写 |

交付顺序固定：`vp check` → `vp test run` → `npm run build`。不可跳过、不可用 `--no-verify` 绕过钩子。

## 2. 单一来源（改之前先找它）

| 东西 | 唯一来源 | 生成物 / 允许的副本 | 校验 |
| --- | --- | --- | --- |
| 卡片结构 | `src/lib/card.ts` 的 `renderCard()` | 无 | `card-system.test.ts` |
| 图标 | `src/lib/icons.ts` | `fab.ts` / `card-preview.ts` 的字符串副本（不能 import） | `fab-dock.test.ts` 逐字钉住 |
| 颜色 token | `src/style.css` 的 `:root` / `[data-theme="light"]` | `docs/colors.md`（生成）、`public/404.html` 暗色子集（构建期注入） | `color-docs.test.ts` 三方比对 |
| 材质 / 尺寸 / 断点 | `src/style.css` | 页面内联样式只写布局 | 视觉回归测试 |
| 客户端脚本 | `src/client/*.ts` | `dist/{theme,cursor,ui,list}.js`（esbuild 产物） | `client-scripts.ts` 分组 + 类型检查 |
| 提交标题解析 | `scripts/site-meta.ts` 的 `COMMIT_TITLE` / `parseCommitLine()` | 无 | `site-meta.test.ts` |
| 站点「关于本站」 | `README.md` | `dist/site-about.json`（构建期渲染） | `site-meta.test.ts` |
| 站点「更新日志」 | git 历史 | `dist/site-commits.json` | `site-meta.test.ts` |
| 项目卡片说明 | 各项目仓库的 `.github/project-card.json`（本站自身也从本地该文件同步） | `src/data/projects.toml` 的展示字段（同步副本，本地值作保底；`id` / `title` / `url` / `priority` 与排序本站维护） | `project-card.test.ts` |
| 季度总结 | `src/data/quarter-summaries.toml` | 无（构建期只读） | `quarter-summary.ts` |

规则：

- **不新增第二份来源**。需要差异化时用属性 / 枚举（如卡片的 `data-kind` × `data-surface`），
  不要复制一套 HTML、一套类名或一套颜色。
- 副本无法避免时（客户端脚本不能 import 图标库），必须用测试逐字钉住，改一处同步全部。
- 生成物永不手改；`public/404.html` 的暗色 token 由 `scripts/inline-tokens.ts` 在构建期注入，测试会比对它与 `:root`。

## 3. 代码标准

- **源码一律 TypeScript**：`src/`、`blog/`、`nook/`、`scripts/` 都在 `vp check` 的类型检查内。
  唯一例外是 `blog/vendor/highlight.min.js`（生成物）。
- **客户端脚本是经典脚本**：`src/client/*.ts` 由 `scripts/client-scripts.ts` 用 esbuild 单独编译，
  **禁止顶层 `import` / `export`**（会被当 module，且编译期会直接抛错）。新增源码要同步配置分组：

  | 产物 | 源码 | 加载范围 |
  | --- | --- | --- |
  | `theme.js` | theme | `<head>` 同步，首帧前定主题 |
  | `cursor.js` | cursor | 仅独立 `public/404.html` |
  | `ui.js` | cursor / fab / scrollbar / card-popover / card-preview / card-action / keys / nav-meta / caret / focus-scroll / outline | 全站主页面 |
  | `list.js` | search / sort / filter-panel / filters / card-rail | 博客 / 小窝列表页 |

- **不引入运行时依赖 / 框架**；需要交互能力时先看现有 `src/client` 有没有可复用件。
- **数据格式分层**：`src/data/projects.toml` / `src/data/quarter-summaries.toml` 用 TOML（构建期 Node 侧
  `smol-toml` 读取，不进前端包）：`projects.toml` 由 `scripts/project-data.ts` 解析并通过 `virtual:projects`
  注入主站，展示字段由 `scripts/sync-projects.ts` 从各项目仓库的 `.github/project-card.json` 同步覆盖，
  本地值作保底（约束见 `docs/project-card.md`）；`skills.json` 保持 JSON（Vite 原生 import、
  `resolveJsonModule` 类型推导）。`dist/**/data.json` 是运行时 JSON 生成物，永远不要换成 TOML。
- **HTML 转义在边界做**：用户可见文本经 `esc()` / `escapeHtml()` 再拼进 HTML；
  卡片内动作必须是 `role="link"` + `tabindex="0"` + `data-card-action` 的 span（根节点是 `<a>`，链接不能套链接）。
- **颜色分三层，组件只读角色**：色板（`:root` 的色号）→ 角色（`--ink-*` / `--line` /
  `--surface-*` / `--stamp-*` / `--badge-*` / `--scrim*`）→ 组件。组件里**不要**出现
  `#rrggbb` / `rgba()`，也**不要**直接读 `var(--text)` / `var(--primary)` / `var(--border)`
  这类纯色板 —— 用对应角色。域（nook 下载、`body.reading`）只覆盖角色，不改色板。
  `color-architecture.test.ts` 会扫描组件区，两条都会失败。
- **样式只用 token**：颜色、边框、阴影、圆角、间距都从 `src/style.css` 取；面板改底色用
  `background-color`，**不要用 `background:` 简写**（会把共享的受光 `background-image` 重置成 `none`）。
- **动效只碰 `transform` / `opacity`**；静止时零每帧开销；系统 `prefers-reduced-motion` 下停掉
  漂移 / 掠光 / 指针 / 打字机；`prefers-reduced-transparency` 下退回不透明表面。
- **测试是设计的一部分**：每个不变量至少一条源码级断言（读 CSS / TS / HTML 文本），
  放在 `src/__tests__/`，与实现同一次提交。不要只测「函数能跑」，要测「规则没被改坏」。

### 3.1 容易踩的实现细节

- **客户端脚本为什么必须单独编译**：进 Vite 打包图会被加 hash、变成 module，而主题脚本必须在
  `<head>` 同步跑完（否则首帧闪）。`scripts/client-scripts.ts` 用 esbuild 输出固定文件名，
  HTML 里用 `?v=<内容 hash>` 失效缓存；`vp build` 作为 asset 写出，`vp dev` 中间件现编译现发。
- **图标规范**：`src/lib/icons.ts` 是唯一来源 —— 24×24、`currentColor`、1.7px 描边、圆头圆角；
  首页用 `{{icon:name}}` 令牌（`scripts/icon-tokens.ts`），博客 / 小窝构建用 `replaceIcons()`。
  `fab.ts`（home / blog / nook / back / website / package / pin / up / down / help / dock）与
  `card-preview.ts`（eye）是字符串副本，不能 import，`fab-dock.test.ts` 逐字钉住。
  GitHub mark 是唯一品牌例外；不再用 emoji 或字体字符；圆点类小图标（rss 圆点、标签孔洞）
  仍用 `fill`；12–14px 容器的 `stroke-width` 在 CSS 补到 2–2.4。
- **图标尺寸**：favicon 只给一份 SVG；192 只作 `apple-touch-icon`。没有 `sizes` 的
  `rel="icon"` 会被 Chrome 当候选额外拉取（位图时代实测 38.4KB）。
- **面板底色**：用 `background-color`，不要 `background:` 简写（会重置共享的六层受光图）。
- **卡片**：三处入口都调 `renderCard()`（`src/main.ts`、`blog/build.ts`、`nook/build.ts`），
  差异只用 `data-kind`（home / blog / nook）× `data-surface`（preview / list）；角标走
  `cardAttribute()`，标签行顺序、日期块、`+N` 都只在 `src/lib/card.ts` 定。

## 4. 响应式与视觉标准

### 断点（`src/style.css` 现状）

| 阈值 | 变化 |
| --- | --- |
| ≤360px | 极窄：坞按钮 42px / 32px、导航再让位、部分标签撤出 |
| ≤480px | 页脚居中两行；导航工具缩到 36px |
| ≤600px | `--dock-gap` 收到 1rem；列表筛选横排更紧 |
| ≤768px | 导航右组只留工具钮（无抽屉）；页脚开始按坞高让位；列表筛选横排 |
| ≥769px | 页脚不预留坞的占位（坞在正中、文字在两侧） |
| ≥1024px | section 内容框到 960px 上限 |
| ≥1280px | 筛选栏左侧托盘；section 1120px；列表坞多一颗 |
| ≥1536px | section 1280px；页脚内容框 1216px |

### 页脚与浮坞的契约

| 宽度 | 页脚 | 底部留白 | 与坞 |
| --- | --- | --- | --- |
| ≥769px | 单行状态条，版权左 / 入口右 | `1.15rem` | 坞浮正中，横向让开，**不预留** |
| 481–768px | 单行，两侧收安全区 | `--dock-h + --dock-gap + 1rem` | 会贴到文字，按坞高让位 |
| ≤480px | 居中两行 | 同上 | 同上 |
| 任意 + 坞收起 | 贴底 | `1.15rem` | `.is-off`，让位收回（`html[data-dock-hidden]`） |

另外两条硬约束：

1. **页脚永远是文档最后一行**：`body` 纵向 flex + `footer { margin-top: auto }`；
   短列表页也不许把 `body` 底色露在页脚下面。
2. **隐藏的卡片浮窗不参与布局**：收起用 `display: none`（`transition` 里带 `allow-discrete`），
   不能退回 `visibility: hidden`，否则绝对定位盒子会把可滚动高度撑高。
   显示后由 `card-popover.ts` 在悬停 / 聚焦的下一帧补量位置与 `data-scrollable`。

改动页脚 / 坞 / 卡片浮窗后，至少跑「五种页面 × 1440 / 1024 / 769 / 768 / 480 / 390」：
页脚底边贴住视口底、两组文字不被坞盖住。新增坞内按钮时先在 **769px** 重测那一档。

### 主题与验收

- 颜色只来自 token；改完同时看 `data-theme="dark"` 与 `"light"`，对比度和层次都不能塌。
- 实心块：统一青绿 `--stamp-fill` / `--stamp-ink`（默认角色，指向 `--accent-*`）；
  裸 `#fff` 只允许出现在「压在实心底上的文字」且要注释；
  `--mica-wash-2` 是唯一保留的纯白 token（中性洗色）。
- **强调色只有一套青绿**：选中、导航当前页、复制、下载都走青绿 / 中性，不再有第二强调色；
  动作靠图标、`aria-label`、快捷键与 hover 区分。分类是「属性」用中性；日期块的信息型走
  `--stamp-soft-*` 淡青芯，兼动作才升到 `--stamp-fill` 实心青，不再按下载 / 网站分色相。
  `accent-only.test.ts` 钉住「没有 `--cool-*` 残留」与组件只读角色。
- **文章阅读页是独立的玻璃 scope**：正文取更暗的 `--surface-glass`，目录取更浅的
  `--surface-glass-toc`，只靠明度分层；边缘不发光、不描边、无硬影、无常驻
  `backdrop-filter`，只保留顶部受光向下淡出。域只覆盖角色，详情页整盒为面板时要
  自己让出导航间距，正文列宽不变。scope 外的导航 / 坞 / 页脚保持青绿，链接与目录
  当前项仍用 `--ink-accent`。`read-paper.test.ts` 钉住玻璃 token、对比度、目录亮于正文
  与作用范围。
- **按钮一律「体 + 顶部 1px 受光」，不画整圈颜色边框**：层级靠体实度、字亮与尺寸，
  hover 只加深体；颜色边框只留给输入框、焦点环与代码语言角标。`button-material.test.ts`
  钉住按钮族没有彩色边框、每颗都有顶受光。
- **无头浏览器恒报 `hover: none` / `pointer: none`**：验证桌面 hover 分支时注入样式压掉触屏规则，
  或看真机；否则会对着错的渲染调样式。

## 5. 内容标准

### 博客

- 位置：`blog/post/<slug>.md`；带图用目录 `blog/post/<slug>/<slug>.md` + `asset/`。
- front-matter：`title`、`date`、`tags`、`description`、`pinned`（可选 `updated`）。
- 正文支持 `==高亮==`、表格、代码块、`mermaid` 代码块；图片见下方「图片」条。
- `mermaid` 代码块在构建期由 pele 渲成内联 SVG，颜色由 `--pele-*` 从站点 token 继承，
  **正文里不要再手写 `style` / `classDef` 的颜色**（会钉死一个不跟主题走的色）。
  边标签超过 200px 会被渲染器硬换行，长标签自己用 `<br/>` 指定断点。

### 图片

- 放在文章同目录的 `asset/` 下，源文件可以是 **png / jpg / jpeg / webp**；
  正文一律引用同名 **`.avif`**（相对路径 `./asset/x.avif`）。
- 转换是**手工一步**：`pnpm optimize-images`（增量，已有且不比源图旧就跳过）。
  `pnpm build` 只跑 `--check`，**不再代转** —— 忘了转会构建失败，而不是往工作树里写文件。
- 统一编码参数：`quality: 75` / `effort: 6`，宽超过 **1440px**（内容列 720 × 2x）等比缩到 1440。
  这组值是实测出来的（文字截图 41.5–42.4dB，3x 放大后无差异），改之前先重测。
- 存量图要统一到新参数时跑一次 `pnpm optimize-images --recompress`（幂等：省不到 8% 的跳过）。
- **nook 暂不支持正文内嵌图片**：`nook/build.ts` 只拷 `r.file` 这一张下载文件，
  同目录的图不会进 `dist/`。要支持得先改那里的拷贝逻辑。
- 发布日与更新日并存：`date` 是发布，`updated` / git 最后提交用于「更新于」。

### 资源小窝

- 位置：`nook/file/<category>/<slug>/index.md`，`category` ∈ `code` / `doc` / `tool` / `website`。
- front-matter：`title`、`category`、`description`、`date`、`updated`、`tags`、`pin`；
  `file`（下载）与 `url`（外链）二选一。
- 文件大小构建期读取；`updated` 缺省时等于 `date`；`_template/index.md` 是可复制模板。

### 项目卡片

- 展示内容来源：每个项目仓库的 `.github/project-card.json`；字段约束与可直接复制给项目仓库 AI 的
  文档见 [`project-card.md`](project-card.md)。
- 清单：`src/data/projects.toml` 的 `[[projects]]` 保存本站字段 `id` / `title` / `url` / `priority`，
  以及展示字段的保底值；首页按 `priority` 从高到低排序，同值按文件顺序。
- 同步：`pnpm sync:projects` 拉取、校验并只更新 `src/data/projects.toml` 的
  `subtitle` / `desc` / `language` / `platform` / `tags`；`id` / `title` / `url` / `priority` 与排序由本站保留。
- 定时任务 `.github/workflows/sync-projects.yml` 每天检查，有变化时提交
  `chore(projects): sync project descriptions`；部署构建前也会尝试同步（失败不阻塞部署，
  但会输出 `::warning` 注解，避免同步静默回退到保底内容）。

### Markdown 检查

- 规则与范围在 `.markdownlint-cli2.jsonc`；**检查范围包含 `README.md`、`AGENTS.md` 与
  `docs/{design,changelog,standards,project-card}.md`**，与博客 / 小窝一起由测试守住。
- 新增需要长期维护的文档，要同步加进 `globs`，否则它不会被检查。
- 只启用基础规则（标题层级、前后空行、表格、裸 URL、代码块语言、尾换行）；
  不要为了过检查去关闭规则，先改文档。

## 6. 文档标准

### 文档地图

| 文件 | 定位 | 主要内容 |
| --- | --- | --- |
| `AGENTS.md` | AI / 协作者入口 | 硬规则、命令、提交格式、文档地图 |
| `README.md` | 仓库首页 + 站点「关于本站」内容源 | 项目介绍、技术栈、特性、当前规则速查表、结构、运行、构建、内容维护、命令 |
| `docs/standards.md` | 工程标准 | 单一来源、代码 / 视觉 / 内容 / 文档 / 交付规则 |
| `docs/design.md` | 当前设计说明 | 每条视觉 / 交互规则的当前状态、理由、实测数据 |
| `docs/changelog.md` | 演进记录（历史） | 按时间追加的过程、当时判断与被覆盖的结论 |
| `docs/project-card.md` | 项目卡片约束 | 各项目仓库 `.github/project-card.json` 的字段 / 写法约束，可直接复制给项目仓库 AI |
| `docs/colors.md` | 生成色板 | 110 个 token × 两套主题，脚本生成 |
| `docs/compose/**` | 归档 | 一次性计划 / 报告，不作当前依据 |

### 事实放在哪

- **当前规则速查** → README 的「设计说明」表（站内弹窗也读它）。
- **为什么、当前细节、实测数据** → `docs/design.md`。README 不再承载长篇设计正文。
- **规范 / 检查项 / 流程** → 本文件。
- **历史** → `docs/changelog.md`，只追加，不改写旧条目。
- **生成结果** → `docs/colors.md` 等，只由脚本写。

同一件事不要在两处写两遍。README 需要提及时，用一句话 + 链接。

### 改文档的矩阵

| 你改了什么 | 必须同步 |
| --- | --- |
| 视觉 / 交互行为 | 代码 + `docs/design.md` 当前段落 + `docs/changelog.md` 追加 + README 速查表（规则变了才改）+ 回归测试 |
| 当前规则表中的一行 | README 表格 + 对应 `docs/design.md` 段落 |
| 工程规范 / 流程 | `AGENTS.md`（硬规则）与/或 `docs/standards.md` + `docs/changelog.md` |
| 构建 / 部署 / 命令 | README 命令与构建段 + `AGENTS.md` 命令表 + 本文件 |
| 新增长期文档 | 本文件文档地图 + `.markdownlint-cli2.jsonc` 的 `globs` |
| README 的 h1/h2 标题 | `scripts/site-meta.ts` 的 `wrapSections()`（h2 自动进导轨，h1 只作整篇标题）+ `site-meta.test.ts` |

### 写作规则

- 用中文写；英文专名保留原拼写（`TypeScript`、`Vite`、`TOC`、`JSON-LD`、`GitHub`）。
- 先结论后理由；给数字（实测 px、gzip 大小、断点）而不是「更好了」。
- 链接用相对路径：`docs/` 内互相链接写 `xxx.md`，README 链接写 `docs/xxx.md`。
  站内「关于本站」会把 README 的相对链接改写成 GitHub 地址，不要写死绝对路径。
  相对链接必须指向仓库内真实文件 —— `docs-links.test.ts` 会逐条解析并检查。
- **README 是站点内容**：它会被渲染进页脚弹窗，按 h1/h2 分节。保持访客可读，
  不把工程细节堆进来；不要随意改 `##` 标题（弹窗目录依赖标题文本）。
- 历史条目只追加；如果旧结论被新方案取代，在新条目里写明「取代了哪一条」，
  让 `docs/design.md` 的当前状态成为唯一现行依据。

## 7. 改动流程

1. **定位单一来源**：先查本文第 2 节与 `docs/design.md`，不要从最近的实现倒推。
2. **改一处**：结构走 `renderCard()`、图标走 `icons.ts`、颜色 / 尺寸走 `style.css`、
   客户端逻辑走 `src/client/*.ts`。
3. **同步文档与测试**：按第 6 节矩阵；每个不变量补一条源码级测试。
4. **验证**：

   ```bash
   npx vp check
   npx vp test run
   npm run build
   ```

   视觉改动再加五页 × 多宽度与深浅两主题的实测；颜色改动加 `pnpm color-docs` 与 `pnpm test`。
5. **提交**：代码与文档分成 `feat/fix/style/...` 与 `docs:` 两条（见第 8 节）。

### 常见任务去哪

| 任务 | 主要文件 |
| --- | --- |
| 加文章 | `blog/post/<slug>.md`（front-matter 见第 5 节） |
| 加资源 | `nook/file/<category>/<slug>/index.md` |
| 改卡片结构 / 标签行 | `src/lib/card.ts` + `src/style.css` + `card-system.test.ts` |
| 改卡片浮窗 | `src/client/card-popover.ts` + `src/style.css` + `card-popover.test.ts` |
| 改颜色 | `src/style.css` → `pnpm color-docs` → `pnpm test`；同步 `public/404.html` 暗色子集 |
| 加图标 | `src/lib/icons.ts`；客户端脚本副本同步并更新 `fab-dock.test.ts` |
| 加语言 / 平台品牌 | `scripts/build-brand-icons.ts` 的 `SOURCES` → `pnpm brand-icons` |
| 改断点 / 页脚 / 坞 | `src/style.css` + `docs/design.md` + 对应回归测试 |
| 改构建 / 注入 | `vite.config.ts`、`scripts/*.ts`、`package.json` + README 构建段 |
| 改站点元信息 | `scripts/site-meta.ts`（README 渲染、提交解析、章节切分） |

## 8. 提交与交付

- **Conventional Commits**，完整规则见 [`AGENTS.md`](../AGENTS.md#提交信息强制)；
  唯一判定在 `scripts/site-meta.ts` 的 `COMMIT_TITLE`，不合规会中断构建。
- 类型只用：`feat` `fix` `docs` `style` `refactor` `perf` `test` `build` `ci` `chore` `revert`。
- 冒号后恰好一个空格；description 非空、祈使语气、首字母小写；专名保留原拼写。
- 代码一条、`docs:` 一条；不要为不合规标题加白名单 / 兜底 / 展示层归一化。
- 不跳过钩子（`--no-verify`）；不在未确认时 `push` / `--force`。
- `MAX_COMMITS` 目前 800；接近上限时调大 `scripts/site-meta.ts` 并同步 README，
  否则早期季度会被截断、季度总结指纹误报。
- 历史重写前先 `git bundle` 全量备份，推送用 `--force-with-lease`（属高风险操作，先确认）。

CI（`.github/workflows/deploy.yml`）：

1. **check**：CRLF 检查 → `vp check` → `vp test`
2. **build**：`fetch-depth: 0` → `vp run build` → `quarter-summary --ci`（缺总结开 issue，不阻塞）
3. **deploy**：GitHub Pages

## 9. 检查清单

**动手前**

- [ ] 读过 `AGENTS.md` 与本文第 2 节，知道唯一来源在哪
- [ ] 确认这次改动属于哪类（结构 / 视觉 / 内容 / 文档 / 构建），对应矩阵已列出

**提交前**

- [ ] `npx vp check` 通过
- [ ] `npx vp test run` 通过（新增不变量有测试）
- [ ] `npm run build` 通过（不是只跑 `vp build`）
- [ ] 文档已同步：`docs/design.md` 当前段落、`docs/changelog.md` 追加条目、
      README 速查表（只改规则变化的那行）、本文件（标准变化时）
- [ ] 颜色改动跑过 `pnpm color-docs`，`docs/colors.md` 与 404 暗色子集一致
- [ ] 提交标题符合约定式格式

**视觉改动额外**

- [ ] 深浅两套主题都看过
- [ ] 五种页面 × 1440 / 1024 / 769 / 768 / 480 / 390：页脚贴底、坞不遮文字
- [ ] 桌面 hover 分支在真机或注入样式后验证（headless 恒报 `hover: none`）
- [ ] `prefers-reduced-motion` 下动效已停、`prefers-reduced-transparency` 下表面不透明
