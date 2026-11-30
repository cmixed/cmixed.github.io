# 项目规范

本仓库是嘉哥的个人站点（Vite+ / TypeScript，无运行时框架）。任何 AI 助手在本仓库工作前先读本文件，尤其是提交信息一节。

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

## 常用命令

| 命令 | 用途 |
| --- | --- |
| `npx vp check` | 格式、lint、类型检查 |
| `npx vp test run` | 单元测试 |
| `npm run build` | 全量构建（markdown 检查、图片优化、博客 / 小窝生成） |
| `npx tsx scripts/quarter-summary.ts --ci` | 季度总结缺口检查 |
| `pnpm brand-icons` | 重新生成语言 / 平台的品牌图标（`src/lib/brand-icons.ts`）。加语言 / 平台时改 `scripts/build-brand-icons.ts` 的 `SOURCES` 再跑。生成文件不要手改 |
| `pnpm color-docs` | 从 `src/style.css` 重新生成 `docs/colors.md`。改任何颜色 token 后必跑，新增 token 要先归组 |

交付前依次跑通 `vp check` → `vp test run` → `npm run build`，并按上面的格式分提交（代码一条、`docs:` 一条）。

## 其它约定

- `MAX_COMMITS` 目前 800。仓库总提交接近上限时调大 `scripts/site-meta.ts` 里的常量并同步 README，避免早期季度被截断导致指纹变化。
- 改视觉 / 结构时，除了在 README 末尾追加当轮演进记录，**还要同步修订「设计说明」正文里描述当前状态的段落**（材质 token、断点阈值、入口位置、脚本清单等）。只追加日志会让正文停在旧版本，后来者照旧结论改代码就会踩坑。当前规则以 README 开头的「2026-11-29 统一后的当前规则（速查）」表为准。
- 卡片只有一个渲染入口：`src/lib/card.ts` 的 `renderCard()`。`src/main.ts`、`blog/build.ts`、`nook/build.ts` 三处都调它，差异只用根节点的 `data-kind`（home / blog / nook）× `data-surface`（preview / list），不要再新增卡片 HTML 或根类名。标签行顺序（时间块 → 数据块 → 标签 → `+N`）、日期块（`26·11`，`cardDateParts()` 拆三段）、`+N` 收起、右上角角标（`cardAttribute()` 的 `fromTag`）都在这个文件里定。
- 卡片根是 `<a>`，HTML 不允许链接套链接：卡内任何动作都写成 `role="link"` + `tabindex="0"` + `data-card-action` 的 span，由 `src/client/card-action.ts`（编进 `ui.js`）接管点击与 Enter / Space；`card-preview.ts` 在捕获阶段必须放行 `[data-card-action]`，否则手机预览模式下日期块点不动。
- 颜色只有一个来源：`src/style.css` 的 `:root` / `[data-theme="light"]`。改 token 后跑 `pnpm run color-docs` 重新生成 `docs/colors.md`，再跑 `pnpm test`；`public/404.html` 手抄的暗色子集也必须同步（测试会逐条比对）。新增颜色 token 要先进 `scripts/build-color-docs.ts` 的 `GROUPS`，否则生成脚本会报「未归组」。
- 季度总结（`src/data/quarter-summaries.json`）是一季一次的人工存档，构建期**只读不生成**；指纹变化只提醒人工复核，不要自动改写总结正文。
- 推送前确认工作区干净；本仓库已发布为 GitHub Pages，`main` 的历史重写需要 `git push --force-with-lease` 并事先做 `git bundle` 全量备份。
