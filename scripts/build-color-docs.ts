/**
 * 从 src/style.css 读取两套主题的颜色 token，生成 docs/colors.md。
 *
 * 色值自动取、用途手写；CSS 里出现但没归组的颜色 token 直接抛错，
 * 避免以后新增 token 忘了写进文档。`color-docs.test.ts` 会再比一次
 * 文档与 CSS，防止有人只改文档或只改 token。
 *
 * 用法：`pnpm run color-docs`；加 `--check` 只验证是否与 CSS 同步，不写盘。
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const css = readFileSync(join(ROOT, 'src/style.css'), 'utf-8');

/** 取某个选择器起始的整块（按花括号深度配对）。 */
function blockOf(startPat: string): string {
  const i = css.indexOf(startPat);
  if (i < 0) throw new Error(`找不到 ${startPat}`);
  const open = css.indexOf('{', i);
  let depth = 0;
  let k = open;
  for (; k < css.length; k += 1) {
    if (css[k] === '{') depth += 1;
    else if (css[k] === '}') {
      depth -= 1;
      if (depth === 0) break;
    }
  }
  return css.slice(open + 1, k);
}

function parseTokens(text: string): Map<string, string> {
  const map = new Map<string, string>();
  const re = /^\s*(--[a-z0-9-]+)\s*:\s*([^;]+);/gm;
  for (const m of text.matchAll(re)) map.set(m[1], m[2].trim());
  return map;
}

const DARK = parseTokens(blockOf(':root {'));
const LIGHT = parseTokens(blockOf('[data-theme="light"] {'));

interface Group {
  name: string;
  desc: string;
  items: Array<[token: string, use: string]>;
}

const GROUPS: Group[] = [
  {
    name: '主题色与强调',
    desc: '两个主题的「强调青」是同一个填充值，只换前景亮度；实心块单列一套，叠成磨砂青石。',
    items: [
      ['--primary', '填充 / 描边基准青（两主题同值）'],
      ['--primary-text', '文字 / 图标前景青'],
      ['--primary-dim', '淡青底（hover 填充、当前页键）'],
      ['--primary-dim-hover', '淡青底 hover 档'],
      ['--primary-glow', '小圆点 / 光斑的辉光'],
      ['--accent-solid', '实心块渐变终点（底部）'],
      ['--accent-top', '实心块渐变起点（顶部）'],
      ['--accent-ink', '压在实心块上的米白字'],
      ['--accent-sheen', '实心块顶部 1px 受光'],
      ['--accent-fill', '实心块整条渐变（选中 / 高亮）'],
    ],
  },
  {
    name: '底色与面板',
    desc: '两个主题色：底色更绿（hue≈164）、面板更青（hue≈198）；半透明面板压在底色上，不透明值只作回落。',
    items: [
      ['--bg', '页面底色（主题色 1）'],
      ['--bg-rgb', '底色的 RGB 分量（遮罩用）'],
      ['--bg-card', '面板不透明回落（主题色 2）'],
      ['--bg-secondary', '抬升层不透明回落'],
      ['--code-surface', '代码块 / 行内代码底'],
      ['--popover-surface', '卡片浮窗实色底（不透光）'],
      ['--sheet-surface', '筛选 sheet 实色底（dock 玻璃叠在页面底色上的等效色）'],
      ['--mica-chrome', '导航 / 抽屉半透明底（标题栏层）'],
      ['--mica-surface', '卡片半透明底（正文层）'],
      ['--mica-surface-glass', '卡片 hover 真玻璃底'],
      ['--toc-surface', '文章目录浮层底'],
    ],
  },
  {
    name: '文字',
    desc: '三档正文只差明度、同一色相；阅读模式另有一对「墨色」，与青色系解耦。',
    items: [
      ['--text', '正文 / 标题主色'],
      ['--text-dim', '次级正文'],
      ['--text-muted', '弱化信息（日期、计数）'],
      ['--mica-chip-text', '只读标签文字'],
      ['--read-ink', '阅读模式标题 / 加粗'],
      ['--read-ink-dim', '阅读模式正文'],
      ['--read-muted', '阅读模式弱化信息（meta / 上下篇标签）'],
      ['--photo-ink', '压在照片上的固定亮青（两主题同值）'],
    ],
  },
  {
    name: '阅读页与玻璃面板',
    desc: '半透明玻璃 + 顶部受光；阅读正文与 404 面板共用一套材质，两主题只是曝光不同。正文取更暗的一档，目录取更浅的一档，靠明度分层而不是边框。--read-paper 是不透明等效色（对比度核算用）。',
    items: [
      ['--read-paper', '正文玻璃的不透明等效色（核算用）'],
      ['--glass-fill', '正文玻璃填充（半透明，比目录深）'],
      ['--glass-fill-toc', '目录玻璃填充（半透明，比正文浅）'],
      ['--glass-rim', '渐变边框 / 内缘'],
      ['--glass-sheen', '顶部 1px 受光与左上光池'],
      ['--glass-glow', '四周向外淡出的柔光'],
      ['--read-raised', '纸内抬升面（表头）'],
      ['--read-code-surface', '纸内代码底（含 hljs）'],
      ['--read-zebra', '纸内表格斑马行'],
    ],
  },
  {
    name: '边界、阴影与分隔',
    desc: '没有「描边语言」之后，边界只剩 rim、接缝与投影三类。',
    items: [
      ['--border', '面板 / 输入框描边'],
      ['--shadow', '通用阴影色'],
      ['--mica-chip-border', '渠道卡 / 项目卡边框'],
      ['--card-rim-rest', '卡片静止 rim'],
      ['--chrome-edge', '导航 / 浮坞接缝（1px 光的衰减）'],
      ['--read-rule', '阅读区分隔线'],
      ['--mica-elev-1', '一级抬升投影（卡片）'],
      ['--mica-elev-2', '二级抬升投影（浮坞 / 弹窗）'],
    ],
  },
  {
    name: '骨架占位',
    desc: '只在博客 / 资源预览的加载期出现，占位条不画 shimmer —— 快网络下它根本不会被看到。',
    items: [['--sk-fill', '骨架卡的标题条 / 正文条 / 胶囊填充']],
  },
  {
    name: '控件材质：体 + 受光',
    desc: '所有控件共用一套语法：一层体 + 顶部 1px 受光，不描边。按面积分档：plate（只读）、veil（可点）、btn（大面积）、skill（技能）、dock（浮坞）。',
    items: [
      ['--mica-raised', '抬升层填充（大按钮 / 图标底座）'],
      ['--mica-chip', '只读标签底'],
      ['--chip-plate', '只读小片体（标签 / 统计 / 状态）'],
      ['--chip-plate-sheen', '只读小片顶受光'],
      ['--matte-sheen', '哑光受光（更新日志的 hash / 分类 / 季度小牌）'],
      ['--hash-chip', '提交 hash 的中性薄芯（更新日志行首）'],
      ['--chip-veil', '可点控件体（5%）'],
      ['--chip-veil-sheen', '可点控件顶受光'],
      ['--chip-veil-hover', '可点控件 hover 体'],
      ['--btn-sheen', '大面积按钮顶受光'],
      ['--btn-sheen-hover', '大面积按钮 hover 顶受光'],
      ['--skill-fill', '技能胶囊体'],
      ['--skill-fill-hover', '技能胶囊 hover 体'],
      ['--skill-sheen', '技能胶囊顶受光'],
      ['--skill-sheen-hover', '技能胶囊 hover 顶受光'],
      ['--chrome-sheen', '导航顶受光'],
      ['--dock-sheen', '浮坞托盘顶受光'],
      ['--dock-key-sheen', '浮坞浅键顶受光'],
      ['--nav-meta-bg', '导航本页信息速览底（暗色深 / 浅色近白，半透明）'],
      ['--chip-fill', '遗留：列表筛选旧基线（新组件不用）'],
      ['--chip-fill-hover', '遗留：列表筛选 hover'],
      ['--chip-border', '遗留：列表筛选旧描边'],
    ],
  },
  {
    name: '面板受光六层',
    desc: '面板像「一块玻璃板」靠这几层：顶边光、柔光带、压线、顶亮边、镜面池、内侧厚边、底边反光、下缘厚度。',
    items: [
      ['--mica-panel-rim', '顶边框：面板被照亮的主来源'],
      ['--mica-panel-top', '顶部柔光带（向下衰减）'],
      ['--mica-panel-bevel', '亮边下方的 1px 压线'],
      ['--mica-panel-edge', '顶部 1px 亮边'],
      ['--mica-panel-sheen', '上半受光（导航沿用）'],
      ['--mica-panel-spec', '左上镜面光池'],
      ['--mica-panel-inner', '内侧玻璃厚边'],
      ['--mica-panel-edge-b', '底边 1px 反光'],
      ['--mica-panel-shade', '下缘厚度（暗色为 0）'],
    ],
  },
  {
    name: '页面背景层',
    desc: '满屏薄纱 + 四向洗色 + 漂移光斑 + 暗角 + 点阵 + 时段柔光；全部静态合成或只动 transform。',
    items: [
      ['--mica-wash-0', '满屏薄纱'],
      ['--mica-wash-1', '亮青洗色（左上）'],
      ['--mica-wash-2', '中性洗色（右下，刻意纯白）'],
      ['--mica-wash-3', '深青洗色（右上）'],
      ['--mica-light-top', '顶部受光'],
      ['--mica-vignette', '四周暗角'],
      ['--mica-glow-1', '漂移光斑 · 主'],
      ['--mica-glow-2', '漂移光斑 · 冷'],
      ['--mica-glow-3', '漂移光斑 · 青'],
      ['--mica-sheen', '主题切换掠光'],
      ['--dot', '柔边点阵'],
      ['--mica-daylight', '时段柔光（按 data-daylight）'],
      ['--page-wash', '页面级洗色（斑马行等半透明底）'],
    ],
  },
  {
    name: '卡片装饰',
    desc: '四类卡片共用：顶部 4px 色带 + 向下薄雾；置顶卡另有一套同色顶边，避免在浅色下漏白线。受光 / 暗压层由 `--card-glow-*` 提供，暗色靠加亮、浅色靠压暗与接触阴影（见第 5 节）。',
    items: [
      ['--card-top-band', '顶部 4px accent 带'],
      ['--card-top-glow', '色带向下的薄雾'],
      ['--card-rim-pin', '置顶卡顶边'],
      ['--card-edge-pin', '置顶卡 1px 亮边'],
      ['--card-top-pin', '置顶卡柔光带'],
      ['--card-glow-top', '卡片顶部柔光带'],
      ['--card-glow-spec', '卡片左上镜面光池'],
      ['--card-glow-rim', '卡片顶边受光'],
      ['--card-glow-edge', '卡片顶部 1px 亮边'],
      ['--card-glow-bevel', '卡片亮边下方 1px 压线'],
      ['--card-glow-edge-b', '卡片底边 1px 反光'],
      ['--card-glow-shade', '卡片下缘暗纱'],
      ['--card-hover-surface', '卡片 hover 真玻璃底'],
      ['--card-elev-1', '卡片静止投影（接触阴影）'],
    ],
  },
  {
    name: '滚动条',
    desc: '只服务块内滚动（整页滚动条是 JS 浮层）；拇指取同族青，不用加白。',
    items: [
      ['--scrollbar-thumb', '拇指'],
      ['--scrollbar-thumb-hover', '拇指 hover'],
      ['--scrollbar-thumb-active', '拇指拖动'],
    ],
  },
  {
    name: '浮层遮罩',
    desc: '目录面板上下两端「还有内容」的提示；页面级遮罩用主题底色压暗（不是纯黑，浅色下不发灰）。',
    items: [
      ['--toc-fade', '目录上下渐隐'],
      ['--page-scrim', '弹窗 / 抽屉遮罩（主题底色半透明）'],
    ],
  },
  {
    name: '指针特效',
    desc: '光核 / 余晖 / 尾迹 / 点击脉冲的 RGB 分量与透明度；暗色是「光」，浅色是「墨」，脚本不按 data-theme 分支。',
    items: [
      ['--fx-core-rgb', '光核 RGB'],
      ['--fx-core-a', '光核透明度'],
      ['--fx-after-rgb', '余晖 RGB'],
      ['--fx-after-a', '余晖透明度'],
      ['--fx-pulse-rgb', '点击脉冲 RGB'],
      ['--fx-pulse-a', '点击脉冲透明度'],
      ['--fx-streak-rgb', '速度尾迹 RGB'],
      ['--fx-streak-a', '速度尾迹透明度'],
      ['--fx-surface-rgb', '卡片受光 RGB'],
      ['--fx-surface-a', '卡片受光透明度'],
    ],
  },
];

const wanted = GROUPS.flatMap((g) => g.items.map(([t]) => t));
const isColor = (v: string): boolean =>
  v.includes('#') || v.includes('rgba(') || v.includes('linear-gradient') || v.startsWith('0 1px');
const colorLike = [...DARK.keys()].filter((k) => isColor(DARK.get(k) ?? ''));
const missing = colorLike.filter((k) => !wanted.includes(k));
const extra = wanted.filter((k) => !DARK.has(k));
if (missing.length) throw new Error(`未归组的颜色 token: ${missing.join(', ')}`);
if (extra.length) throw new Error(`文档里有但 CSS 没有: ${extra.join(', ')}`);

const L: string[] = [];
L.push('# 色板（Color tokens）', '');
L.push(
  '全站颜色只有一个来源：`src/style.css` 的 `:root`（深色）与 `[data-theme="light"]`（浅色）。',
  '本页由 `scripts/build-color-docs.ts` 从该文件读取色值生成，**不要手改表格里的色号**；',
  '新增 token 时先在脚本的 `GROUPS` 里给它分组和用途，否则 `pnpm test` 会报「未归组」。',
  ''
);
L.push('## 两套主题', '');
L.push('| | 深色（默认） | 浅色 |', '| --- | --- | --- |');
L.push(`| 底色 | \`${DARK.get('--bg')}\` | \`${LIGHT.get('--bg')}\` |`);
L.push(`| 面板 | \`${DARK.get('--bg-card')}\` | \`${LIGHT.get('--bg-card')}\` |`);
L.push(`| 正文 | \`${DARK.get('--text')}\` | \`${LIGHT.get('--text')}\` |`);
L.push(`| 强调（填充） | \`${DARK.get('--primary')}\` | \`${LIGHT.get('--primary')}\` |`);
L.push(`| 强调（前景） | \`${DARK.get('--primary-text')}\` | \`${LIGHT.get('--primary-text')}\` |`);
L.push(`| 阅读纸面 | \`${DARK.get('--read-paper')}\` | \`${LIGHT.get('--read-paper')}\` |`);
L.push(
  '',
  '底色与面板刻意不同色相（≈164° vs ≈198°），色相差 ≈35°；浅色是同一关系的「高曝光档」，',
  '面板封顶 L\\*96，不用纯白。切主题时强调色的形制不变，只换曝光。',
  ''
);

GROUPS.forEach((g, i) => {
  L.push(`## ${i + 1}. ${g.name}`, '', g.desc, '');
  L.push('| Token | 深色 | 浅色 | 用途 |', '| --- | --- | --- | --- |');
  for (const [tok, use] of g.items) {
    const d = (DARK.get(tok) ?? '—').replace(/\|/g, '\\|');
    const l = (LIGHT.get(tok) ?? '—').replace(/\|/g, '\\|');
    L.push(`| \`${tok}\` | \`${d}\` | \`${l}\` | ${use} |`);
  }
  L.push('');
});

L.push(
  '## 使用规则',
  '',
  '1. **不在组件里写裸色值。** 颜色一律取上面的 token；`rgba(255, 255, 255, …)` / `#fff` 只允许',
  '   出现在「压在实心块上的字」这一种场景（一律用 `--accent-ink`）。',
  '2. **选 token 看面积与语义**：只读小片 → `--chip-plate`；可点小控件 → `--chip-veil`；',
  '   大面积按钮 → `--mica-raised` + `--btn-sheen`；实心高亮 → `--accent-fill` + `--accent-ink`。',
  '3. **顶受光永远比体淡**。同一主题内 hover 只能比静止「实一档」，不允许出现反转。',
  '4. **两套主题都要验证**。改任何一个 token，必须在 `data-theme="dark"` 与 `"light"` 下各看一次；',
  '   浅色的受光强度与深色不是同一个数量级（见第 5 节），不要照抄百分比。',
  '   表格里的 `—` 表示浅色沿用 `:root` 的同名值（目前只有 `--mica-daylight` 的默认档）。',
  '5. **纯白的两个合法位置**：`--mica-wash-2`（刻意中性的洗色层）与实心块上的 `--accent-ink`。',
  '   其余「白」都应带青（`rgba(246, 255, 252, …)` 或 `rgba(210, 255, 245, …)`）。',
  '6. **强调色只有一套青绿**：动作靠图标 / 文案 / hover 区分，不再有第二强调色。',
  '7. **文章阅读页是玻璃 scope**：`body.reading` 内正文取更暗的 `--glass-fill`，',
  '   目录取更浅的 `--glass-fill-toc`；边缘不发光、不描边，只靠明度与顶部受光滑开。',
  '   纸外的导航 / 坞 / 页脚仍是青绿。链接保持 `--primary-text`（可操作）。',
  '',
  '## 刻意例外（不走 token）',
  '',
  '- **打印样式**：`blog/index.html` / `nook/index.html` / `nook/template/detail.html` 的 `@media print`',
  '  用 `#ccc` 画分隔线 —— 打印不跟随屏幕主题，用中性与纸张一致。',
  '- **图片灯箱遮罩**：`blog/template/post.html` 的 `rgba(0, 0, 0, 0.5)`，压在图片上，需要中性黑。',
  '- **404 独立页**：`public/404.html` 自带内联样式，构建期由 `scripts/inline-tokens.ts`',
  '  注入同一份暗色 token；`color-docs.test.ts` 会逐条比对注入结果与 `:root`。',
  '- **选中态计数**：`rgba(255, 255, 255, 0.9)` 压在 `--accent-fill` 实心上，不随主题变。',
  '',
  '## 维护流程',
  '',
  '```bash',
  'pnpm run color-docs   # 重新生成本页（色值来自 src/style.css）',
  'pnpm test             # 比对文档与 CSS、404 子集与 :root',
  '```',
  ''
);

const outPath = join(ROOT, 'docs/colors.md');
const next = L.join('\n');
let current = '';
try {
  current = readFileSync(outPath, 'utf-8');
} catch {
  // 首次生成
}
const check = process.argv.includes('--check');
if (next === current) {
  console.log(`docs/colors.md 已是最新（${L.length} 行 / ${wanted.length} 个 token）`);
} else if (check) {
  console.error('✗ docs/colors.md 与 style.css 不一致；跑 `pnpm color-docs` 重新生成。');
  process.exitCode = 1;
} else {
  writeFileSync(outPath, next, 'utf-8');
  console.log(`wrote docs/colors.md (${L.length} lines, ${wanted.length} tokens)`);
}
