# 项目规范（AI 必读）

本仓库是嘉哥的个人站点（Vite+ / TypeScript，零运行时框架），构建产物直接部署到 GitHub Pages。
任何 AI 在本仓库工作前按下面的顺序读，不要跳：

1. **本文件** —— 硬规则、命令、提交格式。
2. **[`docs/standards.md`](docs/standards.md)** —— 工程、视觉、内容、文档与交付标准。
3. **[README 的「设计说明」速查表](README.md#设计说明)** 与 **[`docs/design.md`](docs/design.md)** —— 当前设计决策。
4. **[`docs/changelog.md`](docs/changelog.md)** —— 只用于查历史，**不作当前依据**。

## 文档地图

| 文件 | 提供什么 | 更新时机 |
| --- | --- | --- |
| `AGENTS.md` | AI / 协作者的硬规则与入口 | 规则本身变化时 |
| [`docs/standards.md`](docs/standards.md) | 工程标准：单一来源、代码 / 视觉 / 内容 / 文档 / 交付 | 标准变化时 |
| `README.md` | 仓库首页 + 站点「关于本站」内容源；当前规则速查表 | 项目介绍 / 命令 / 速查表变化时 |
| [`docs/design.md`](docs/design.md) | 当前设计说明：每条规则的现状、理由、实测 | 视觉 / 交互行为变化时 |
| [`docs/changelog.md`](docs/changelog.md) | 按时间追加的演进记录（历史） | 每轮改动追加，不改旧条目 |
| [`docs/project-card.md`](docs/project-card.md) | 项目卡片说明约束，可直接复制给项目仓库 AI | 字段 / 写法约束变化时 |
| [`docs/colors.md`](docs/colors.md) | 颜色 token 色板（脚本生成，勿手改） | 改颜色后由 `pnpm color-docs` 生成 |
| `docs/compose/**` | 一次性计划与报告（归档） | 不再更新 |

**优先级**：`AGENTS.md` > `docs/standards.md` > `docs/design.md` > `docs/changelog.md` > `docs/compose/**`。

## 提交信息（强制）

所有提交必须使用约定式提交（Conventional Commits）：

`<type>[(<scope>)][!]: <description>`

- `type` **只能**取以下 11 个值，全部小写：`feat`、`fix`、`docs`、`style`、`refactor`、`perf`、`test`、`build`、`ci`、`chore`、`revert`。
- `scope` 可选，小写，只含 `a-z 0-9 . _ / -`，例如 `fix(blog)`、`docs(about)`。
- `!` 可选，放在 `:` 前表示破坏性变更。
- `: ` 冒号后**必须恰好一个空格**；`description` 非空、用祈使语气、首字母小写。
- 英文专名与缩写按原本拼写保留大小写，不要为了「统一」改小写：`TOC`、`Vite`、`TypeScript`、`VS Code`、`C++ API`、`JSON-LD`、`GitHub`。中文描述照常写。

正确示例：

- `feat(cards): one clamp spec for five card kinds and one popover`
- `fix: TOC arrow syncs state on collapse`
- `docs: note commit title normalisation`
- `revert: add chest resource page and optimize blog`

错误示例（这些会让构建直接失败）：

- `Fix TOC arrow: ...` —— 缺 type，动词大写开头
- `feat:(blog) update blog` —— 冒号后缺空格、scope 位置错
- `fear:`、`chorn:`、`seo:`、`redesign:`、`copy:`、`merge:` —— type 不在词表
- `Revert "fix: ..."` —— git 自动生成的格式，改写成 `revert: ...`
- `My Homepage`、纯中文标题 —— 缺 type

### 校验方式

`scripts/site-meta.ts` 里的 `COMMIT_TITLE` 是**唯一**判定规则。`parseCommitLine()` 遇到不合规标题直接抛错，会中断 `vp build` 与 `vp dev`，报错里会指向本文件。提交前自检：

```bash
git log -1 --format=%s
npm run build
```

**不要**为不合规标题加兜底、白名单、覆盖表、豁免基线或展示层归一化。历史已于 2026-11-15 全量重写为合规；新提交不合规就改提交信息（未推送时用 `git commit --amend`），不要改解析规则。

## 交付流程（强制）

1. **改在单一来源上**（见 `docs/standards.md` 第 2 节）：卡片走 `src/lib/card.ts`、图标走
   `src/lib/icons.ts`、颜色 / 尺寸走 `src/style.css`、客户端逻辑走 `src/client/*.ts`。
2. **同步文档**（矩阵见 `docs/standards.md` 第 6 节）：
   - 视觉 / 交互行为 → 修订 `docs/design.md` 当前段落 + 在 `docs/changelog.md` 追加一条；
     README 速查表只在规则本身变化时改。
   - 工程规则 → 本文件与/或 `docs/standards.md`。
   - 新增长期文档 → 更新 `docs/standards.md` 文档地图，并加进 `.markdownlint-cli2.jsonc` 的 `globs`。
3. **补测试**：每个不变量至少一条源码级断言（`src/__tests__/`），与实现同一次提交。
4. **跑通交付链**：

   ```bash
   npx vp check
   npx vp test run
   npm run build
   ```

   `npm run build` 是全量构建；`vp build` 只建主站，**会清空 `dist/` 里的博客 / 小窝**，不要当全量用。
5. **分提交**：代码一条、`docs:` 一条；不要跳过钩子或 `--no-verify`。

## 不可破坏的约束

- **单一来源**：卡片 `renderCard()`、图标 `icons.ts`、颜色 / 材质 `style.css`、提交解析
  `COMMIT_TITLE`、站点「关于本站」`README.md`。不要新增第二套 HTML / 类名 / 色值。
- **项目卡片说明只认各仓库的 `.github/project-card.json`**：由 `scripts/sync-projects.ts` 同步进
  `src/data/projects.toml`（保留 `id` / `title` / `url` / `priority` 与 `priority` 排序）；`projects.toml` 里的展示字段是保底值；字段约束和可直接复制给项目仓库 AI 的文档在 [`docs/project-card.md`](docs/project-card.md)，不要新增第二份手写来源。
- **卡片根是 `<a>`**，卡内动作只能是 `role="link"` + `tabindex="0"` + `data-card-action` 的
  span，由 `card-action.ts` 接管；`card-preview.ts` 捕获阶段必须放行 `[data-card-action]`。
- **按钮不画整圈颜色边框**：统一「体 + 顶部 1px 受光」，层级靠体实度 + 字亮 + 尺寸，
  hover 只加深体；颜色边框只留给输入框 / 焦点环 / 代码语言角标。见 `docs/design.md`「按钮」一节。
- **页脚 / 坞 / 卡片浮窗**：`body` 纵向 flex + 页脚 `margin-top: auto` 保证短页面也贴底；
  宽屏（≥769）不预留坞的占位，≤768 才按 `--dock-h` / `--dock-gap` + 1rem 让位；坞收起时
  `html[data-dock-hidden]` 收回。五个页面模板不写页脚尺寸。隐藏的卡片浮窗必须是
  `display: none`（`transition` 带 `allow-discrete`），不能改回 `visibility: hidden`。
- **颜色只有一个来源，且分三层**：色板在 `src/style.css` 的 `:root` / `[data-theme="light"]`，
  角色在紧随其后的「角色层」块（`--ink-*` / `--line` / `--surface-*` / `--stamp-*` / `--badge-*`
  / `--scrim*`），组件只读角色。改色板后跑 `pnpm color-docs` 重新生成 `docs/colors.md`，再跑
  `pnpm test`；新增 token 要先进 `scripts/build-color-docs.ts` 的 `GROUPS`。
  `public/404.html` 不再手抄色号 —— 它由 `scripts/inline-tokens.ts` 在构建期注入同一份暗色 token；
  `cursor.ts` 的颜色也改成读 `--fx-*`。`color-architecture.test.ts` 会拒绝组件区的裸色值
  与对纯色板的直接引用。
  强调色只有一套青绿：选中、导航、日期动作、复制、下载都走青绿 / 中性，不再有第二强调色；
  分类是属性用中性；文章阅读页是 `body.reading` 的玻璃 scope：`--surface-glass` 半透明底 + 顶部受光向下淡出，
  正文比目录深一档（`--surface-glass-toc`），边缘不发光、不描边；
  域只覆盖角色（`--ink-*` / `--line` / `--surface-code`），不改色板；
  顶边与目录对齐，scope 外导航 / 坞 / 页脚与链接、目录当前项仍青绿。
- **客户端脚本不能有顶层 `import` / `export`**：`src/client/*.ts` 由 `scripts/client-scripts.ts`
  编成固定文件名的经典脚本（`theme.js` / `cursor.js` / `ui.js` / `list.js`）。
- **生成物不手改**：`docs/colors.md`、`src/lib/brand-icons.ts`、`dist/**`、
  `blog/vendor/highlight.min.js`。改源头再重新生成。
- **README 是站点内容**：它会被渲染进页脚的「关于本站」弹窗，按 h1/h2 分节；所有 `##`
  标题自动进弹窗右侧的浮动导轨（`wrapSections()`），`#` 只作整篇标题。不要再维护标题白名单；
  改标题层级仍要保证一个 h1 + 若干 h2，`site-meta.test.ts` 会检查锚点。
- **历史只追加**：`docs/changelog.md` 不改写旧条目；旧结论被取代时，在新条目里写明，
  当前状态以 `docs/design.md` 与 README 速查表为准。
- `MAX_COMMITS` 目前 800。仓库总提交接近上限时调大 `scripts/site-meta.ts` 的常量并同步 README，
  避免早期季度被截断导致指纹变化。
- 季度总结（`src/data/quarter-summaries.toml`）是一季一次的人工存档，构建期**只读不生成**；
  指纹变化只提醒人工复核，不要自动改写总结正文。
- 推送前确认工作区干净；已发布为 GitHub Pages，`main` 的历史重写需要
  `git push --force-with-lease` 并事先做 `git bundle` 全量备份（高风险操作，先确认）。

## 常用命令

| 命令 | 用途 |
| --- | --- |
| `npx vp check` | 格式、lint、类型检查 |
| `npx vp test run` | 单元测试 |
| `npm run build` | 全量构建（markdown 检查、图片优化、博客 / 小窝生成） |
| `npx tsx scripts/quarter-summary.ts --ci` | 季度总结缺口检查 |
| `pnpm brand-icons` | 重新生成语言 / 平台的品牌图标（`src/lib/brand-icons.ts`）。加语言 / 平台时改 `scripts/build-brand-icons.ts` 的 `SOURCES` 再跑。生成文件不要手改 |
| `pnpm sync:projects` | 拉取各项目仓库 `.github/project-card.json` 同步到 `src/data/projects.toml`（`--check` 只检查） |
| `pnpm color-docs` | 从 `src/style.css` 重新生成 `docs/colors.md`。改任何颜色 token 后必跑，新增 token 要先归组 |
| `pnpm check:cls` | **构建后**用 headless Chromium 滚完全页，量真实 CLS 与「滚动中文档高度的变化」。改布局、加区块、动 `content-visibility` / 图片渲染后必跑 |

交付前依次跑通 `npx vp check` → `npx vp test run` → `npm run build`，并按上面的格式分提交（代码一条、`docs:` 一条）。
