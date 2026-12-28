import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';
import { cardDate, cardDateParts, renderCard, visibleTags } from '../lib/card';
import { cardAttribute } from '../lib/icons';

/**
 * 卡片系统的回归防线（2026-11-30 统一之后）。
 *
 * 之前站内有五类卡片：项目卡 / 博客预览 / 资源预览 / 博客列表 / 资源列表。
 * 每类自己拼一份 HTML、自己一套 `-head / -title / -desc / -tags / -meta` 类名，
 * 改一次标签行要改五处，也确实漏过（预览卡与列表卡的元信息文案不一致）。
 * 现在只有 `src/lib/card.ts` 一处渲染，类名只剩 `.card` 一套，
 * 差异化靠两个属性：`data-kind`（home / blog / nook）与 `data-surface`（preview / list）。
 *
 * 这一组断言钉的是**新约定**，不是旧实现的等价物：
 *   1. 三种卡片输出同一套骨架，差异只在枚举属性与内容；
 *   2. 右上角角标唯一，且「借了首标签就必须从标签行里摘掉」；
 *   3. 标签行顺序固定：时间 → 数据块 → 标签 → +N（时间永远在行首，它要靠纵向对齐）；
 *   4. 时间块是 YYMM，且是标签行里唯一实心 accent 的块；
 *   5. 标签统一等宽，宽度量化（--chip-cols）已彻底移除；
 *   6. 资源卡的时间块同时是动作入口（下载 / 访问），其余卡片不是。
 */
const ROOT = join(import.meta.dirname, '..', '..');
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf-8');

function rule(css: string, selector: string): string {
  const start = css.indexOf(`${selector} {`);
  expect(start, `找不到选择器 ${selector}`).toBeGreaterThan(-1);
  return css.slice(start, css.indexOf('}', start));
}

/** `.card-tag` 与浮窗 / 文章页 / 详情页共用一份规则（选择器组），按组头取整块。 */
function tagGroup(css: string): string {
  const start = css.indexOf('.card-tag,');
  expect(start, '找不到标签规则组').toBeGreaterThan(-1);
  return css.slice(start, css.indexOf('}', start));
}

const base = {
  href: 'x.html',
  title: '标题',
  desc: '摘要',
  tags: ['A', 'B'],
};

describe('一套结构，三种枚举', () => {
  it('三种 kind 输出的骨架完全一致，只差 data-kind / data-surface', () => {
    const shapes = (['home', 'blog', 'nook'] as const).map((kind) => {
      const html = renderCard({ ...base, kind, surface: 'list' });
      return html
        .replace(`data-kind="${kind}"`, 'data-kind="X"')
        .replace(/title="[^"]*"/g, '')
        .replace(/>(?:[^<>]*)</g, '><');
    });
    expect(shapes[1]).toBe(shapes[0]);
    expect(shapes[2]).toBe(shapes[0]);
  });

  it('类名只有一套：不再输出 -page- / -preview- 的分叉', () => {
    for (const kind of ['home', 'blog', 'nook'] as const) {
      const html = renderCard({ ...base, kind, surface: 'preview' });
      for (const legacy of ['blog-page-card', 'blog-preview-card', 'nook-card', 'project-card']) {
        expect(html, `${kind} 仍输出了 ${legacy}`).not.toContain(legacy);
      }
      expect(html).toContain('class="card"');
      expect(html).toContain('card-head');
      expect(html).toContain('card-desc');
      expect(html).toContain('card-tags');
    }
  });

  it('三个渲染入口都走 renderCard，且都给了枚举属性', () => {
    for (const [file, kind] of [
      ['src/main.ts', 'home'],
      ['blog/build.ts', 'blog'],
      ['nook/build.ts', 'nook'],
    ] as const) {
      const source = read(file);
      expect(source, file).toContain('renderCard(');
      expect(source, file).toContain(`kind: '${kind}'`);
    }
  });

  it('样式按枚举特化：data-kind / data-surface 是唯一的差异化开关', () => {
    const css = read('src/style.css');
    expect(css).toContain(".card[data-kind='home']");
    expect(css).toContain(".card[data-surface='list']");
  });
});

describe('右上角角标：唯一，且不重复标签', () => {
  it('一张卡只有一个 .card-attr', () => {
    const html = renderCard({
      ...base,
      kind: 'nook',
      surface: 'list',
      attr: cardAttribute({ category: 'tool', categoryName: '工具', withLabel: false }),
    });
    expect(html.split('class="card-attr').length - 1).toBe(1);
  });

  it('博客借首标签当角标时，那条标签从标签行里消失', () => {
    const attr = cardAttribute({ tags: ['C++', 'API设计'], withLabel: false });
    expect(attr?.fromTag).toBe(true);
    const html = renderCard({
      ...base,
      kind: 'blog',
      surface: 'list',
      tags: ['C++', 'API设计'],
      attr,
      consumedTag: 'C++',
    });
    const row = html.slice(html.indexOf('card-tags'), html.indexOf('card-popover'));
    expect(row).not.toContain('>C++<');
    expect(row).toContain('>API设计<');
    // 浮窗里仍是完整一份（那里没有角标，不存在重复）
    const popover = html.slice(html.indexOf('card-popover-tags'));
    expect(popover).toContain('>C++<');
  });

  it('项目卡 / 资源卡的角标来自独立字段，不消耗标签', () => {
    const project = cardAttribute({ language: 'C++20', tags: ['Graph'], withLabel: true });
    expect(project?.fromTag).toBeUndefined();
    expect(visibleTags({ tags: ['Graph'], consumedTag: undefined })).toEqual(['Graph']);

    const nook = cardAttribute({ category: 'doc', categoryName: '文档', withLabel: false });
    expect(nook?.fromTag).toBeUndefined();
    expect(nook?.kind).toBe('category');
  });

  it('完整标签表挂在卡片根上，筛选不被「收起的 +N」和角标影响', () => {
    const attr = cardAttribute({ tags: ['C++', 'API设计'], withLabel: false });
    const html = renderCard({
      ...base,
      kind: 'blog',
      surface: 'list',
      tags: ['C++', 'API设计'],
      attr,
      consumedTag: 'C++',
    });
    expect(html).toContain('data-tags="C++ API设计"');
    // 列表页筛选读的是这份数据，不是标签行里的 DOM
    expect(read('blog/build.ts')).toContain("cardAttr: 'data-tags'");
    expect(read('src/client/filters.ts')).toContain('card.getAttribute(facet.cardAttr)');
  });

  it('资源卡的角标只画分类，不再并排语言 / 平台', () => {
    for (const file of ['nook/build.ts', 'src/main.ts']) {
      const source = read(file);
      expect(source, file).toContain('category: r.category');
      // 资源卡不再手搓第二枚角标（语言 / 平台那枚）
      expect(source, file).not.toContain('card-attr--category');
    }
  });
});

describe('标签行：时间 → 数据块 → 标签 → +N', () => {
  const html = renderCard({
    ...base,
    kind: 'blog',
    surface: 'list',
    readTime: 87,
    updated: '2026-11-08',
  });

  it('时间块在行首、数据块紧跟其后，计数收在行尾', () => {
    const row = html.slice(
      html.indexOf('card-tags'),
      html.indexOf('</div>', html.indexOf('card-tags'))
    );
    const order = ['card-tag--time', 'card-tag--data', 'card-tag--more'].map((cls) =>
      row.indexOf(cls)
    );
    expect(order[0]).toBeGreaterThan(-1);
    expect(order[0]).toBeLessThan(order[1]);
    expect(order[1]).toBeLessThan(order[2]);
    // 时间必须在第一颗内容标签之前：跨卡片的 2611 要落在同一横坐标上
    const firstTag = row.indexOf('card-tag"');
    expect(order[0]).toBeLessThan(firstTag);
  });

  it('时间是 YYMM：两位年 + 两位月', () => {
    expect(cardDate('2026-11-08')).toBe('2611');
    expect(cardDate('2026-01-03')).toBe('2601');
    expect(cardDate('')).toBe('');
    // 完整日期留在 title 里，卡片上不展开
    expect(html).toContain('title="更新于 2026-11-08"');
  });

  it('日期在块内再分三段（年 / 中点 / 月），避免四个数字读成一个四位数', () => {
    expect(cardDateParts('2026-11-08')).toEqual({ year: '26', month: '11' });
    expect(cardDateParts('bad')).toBeNull();
    expect(html).toContain('<span class="card-tag-date">');
    expect(html).toContain('<span class="card-tag-y">26</span>');
    // 分隔用中点：等宽字里的 `/` 通高、墨量比数字还重
    expect(html).toContain('<span class="card-tag-s">·</span>');
    expect(html).toContain('<span class="card-tag-m">11</span>');
    // 三段都不带 margin —— 等宽字自带字距，日期列要等宽对齐
    const css = read('src/style.css');
    expect(rule(css, '.card-tag-date')).toContain('inline-flex');
    expect(rule(css, '.card-tag-s')).not.toContain('margin');
    // 年与月同等重要：两段都 600，只让中点退一档；字号跟标签同档
    expect(rule(css, '.card-tag-y')).toContain('font-weight: 600');
    expect(rule(css, '.card-tag-y')).not.toContain('opacity');
    expect(rule(css, '.card-tag-m')).toContain('font-weight: 600');
    expect(rule(css, '.card-tag--time')).toContain('font-size: var(--chip-font)');
  });

  it('时间块只有一个色相：信息型淡青、动作型实心青', () => {
    const css = read('src/style.css');
    expect(rule(css, '.card-tag--time')).toContain('background: var(--stamp-soft-fill)');
    expect(rule(css, '.card-tag--time.card-tag--action')).toContain(
      'background: var(--stamp-fill)'
    );
    expect(css).toContain('--stamp-fill: var(--accent-fill)');
    expect(rule(css, '.card-tag--data')).toContain('background: var(--surface-raised)');
    expect(tagGroup(css)).toContain('background: var(--chip-plate)');
  });

  it('博客有时间 + 阅读时长；资源有体积（链接型没有）；项目两者都没有', () => {
    const blogRow = renderCard({
      ...base,
      kind: 'blog',
      surface: 'list',
      readTime: 87,
      updated: '2026-11-08',
    });
    expect(blogRow).toContain('card-tag--data');
    expect(blogRow).toContain('87 分钟');

    const file = renderCard({
      ...base,
      kind: 'nook',
      surface: 'list',
      size: '1.4 KB',
      updated: '2026-11-08',
    });
    expect(file).toContain('1.4 KB');

    const project = renderCard({ ...base, kind: 'home', surface: 'preview' });
    expect(project).not.toContain('card-tag--time');
    expect(project).not.toContain('card-tag--data');
  });

  it('链接型资源不画体积块（数据里 size 是「外部链接」占位）', () => {
    expect(read('nook/build.ts')).toContain("size: r.url || r.size === '外部链接' ? '' : r.size");
    expect(read('src/main.ts')).toContain("size: r.url || r.size === '外部链接' ? '' : r.size");
  });
});

describe('标签：等宽、无最小步长', () => {
  const css = read('src/style.css');

  it('所有标签都用等宽字体', () => {
    const group = tagGroup(css);
    expect(group).toContain('font-family: var(--font-mono)');
    for (const member of [
      '.card-tag',
      '.card-popover-tags span',
      '.nook-detail-category',
      '.blog-article-tags .tag',
    ]) {
      expect(group, member).toContain(member);
    }
  });

  it('--chip-cols 量化已从样式与构建里全部撤掉', () => {
    // 注释里还留着这段历史说明，所以断言的是「不再被使用」而不是「不存在这个词」
    expect(css).not.toContain('var(--chip-cols');
    for (const file of ['blog/build.ts', 'nook/build.ts', 'src/main.ts']) {
      expect(read(file), file).not.toContain('chipCols');
    }
  });

  it('标签行里固定尾巴不参与收缩（+N 只收标签）', () => {
    const script = read('src/client/card-popover.ts');
    expect(script).toContain("el.classList.contains('card-tag--more')");
    expect(script).toContain("el.classList.contains('card-tag--data')");
    expect(script).toContain("el.classList.contains('card-tag--time')");
    // 尾巴的宽度要先从可用宽度里扣掉，否则最后会被挤出可视区
    expect(script).toContain('const tailWidth = tail.reduce');
  });

  it('浮窗脚本只认一套选择器', () => {
    const script = read('src/client/card-popover.ts');
    expect(script).toContain("const BODY = '.card-desc'");
    expect(script).toContain("const TITLE = '.card-title'");
    expect(script).toContain("const TAGS = '.card-tags'");
  });
});

describe('底部节奏仍由 token 统一', () => {
  const css = read('src/style.css');

  it('三个间距 token 定义在 :root', () => {
    expect(css).toContain('--card-foot-gap:');
    expect(css).toContain('--card-tags-gap:');
    expect(css).toContain('--card-tags-gap-y:');
  });

  it('footer 用 --card-foot-gap 推开正文，并靠 margin-top: auto 贴底', () => {
    const foot = rule(css, '.card-foot');
    expect(foot).toContain('padding-top: var(--card-foot-gap)');
    expect(foot).toContain('margin-top: auto');
  });

  it('标签行只占一行，gap 取自 token', () => {
    const tags = rule(css, '.card-tags');
    expect(tags).toContain('gap: var(--card-tags-gap)');
    expect(tags).toContain('flex-wrap: nowrap');
    expect(tags).toContain('overflow: hidden');
  });

  it('正文不再自带 margin-bottom，否则和 footer 叠成双倍空隙', () => {
    expect(rule(css, '.card-desc')).not.toContain('margin-bottom');
  });
});

/**
 * 资源卡的「日期即动作」。
 *
 * 列表卡上原来有一颗独立的「下载 / 访问」按钮，塞在标签行里会打断
 * 「时间 → 数据 → 标签」的收口规律，所以撤掉之后功能挂到了日期块上。
 * 结构上有个硬约束：卡片根就是 `<a>`，HTML 不允许链接套链接，所以日期块只能是
 * `role="link"` + `tabindex="0"` 的 span，真正的跳转由 ui.js 里的 card-action 接管。
 * 这组断言钉住的正是「标记合法 + 键盘可达 + 点击真的会拦掉外层导航」。
 */
describe('资源卡的时间块兼作动作入口', () => {
  const css = read('src/style.css');
  const action = { href: 'file/a.zip', label: '下载 a.zip', download: true };
  const withAction = renderCard({
    ...base,
    kind: 'nook',
    surface: 'list',
    updated: '2026-11-08',
    action,
  });

  it('带动作的时间块是可聚焦的第二链接，且不是嵌套的 <a>', () => {
    expect(withAction).toContain('card-tag--action');
    expect(withAction).toContain('data-card-action');
    expect(withAction).toContain('data-href="file/a.zip"');
    expect(withAction).toContain('data-download="1"');
    expect(withAction).toContain('data-external="0"');
    expect(withAction).toContain('role="link"');
    expect(withAction).toContain('tabindex="0"');
    expect(withAction).toContain('aria-label="下载 a.zip"');
    // 链接套链接是非法 HTML：动作块必须是 span
    expect(withAction).not.toMatch(/<a[^>]*card-tag--action/);
  });

  it('网站型资源走新窗口，标签文案是「访问网站」', () => {
    const site = renderCard({
      ...base,
      kind: 'nook',
      surface: 'list',
      updated: '2026-11-08',
      action: { href: 'https://x.dev', label: '访问网站：X', external: true },
    });
    expect(site).toContain('data-external="1"');
    expect(site).toContain('data-download="0"');
    expect(site).toContain('aria-label="访问网站：X"');
  });

  it('博客卡与项目卡的时间块不带动作', () => {
    for (const kind of ['blog', 'home'] as const) {
      const html = renderCard({ ...base, kind, surface: 'list', updated: '2026-11-08' });
      expect(html, kind).toContain('card-tag--time');
      expect(html, kind).not.toContain('card-tag--action');
      expect(html, kind).not.toContain('data-card-action');
    }
  });

  it('动作只挂在时间块上，不额外多出一颗按钮', () => {
    const row = withAction.slice(
      withAction.indexOf('card-tags'),
      withAction.indexOf('card-popover')
    );
    expect(row.match(/data-card-action/g)?.length).toBe(1);
  });

  it('card-action 编进 ui.js（主页预览卡与两个列表页都要它）', () => {
    const bundles = read('scripts/client-scripts.ts');
    const ui = bundles.slice(bundles.indexOf('ui: ['), bundles.indexOf('list: ['));
    expect(ui).toContain("'card-action'");
  });

  it('点击接管：拦掉外层卡片的导航，并区分下载 / 新窗口', () => {
    const script = read('src/client/card-action.ts');
    expect(script).toContain('preventDefault');
    expect(script).toContain('stopPropagation');
    expect(script).toContain("link.download = ''");
    expect(script).toContain("window.open(href, '_blank', 'noopener')");
    // 键盘可达：Enter / Space 都要响应（Space 不拦会滚页）
    expect(script).toContain("event.key !== 'Enter' && event.key !== ' '");
    expect(script).toContain("addEventListener('keydown'");
  });

  it('按下位只反转渐变、不换色相，也不加图标（列要等宽对齐）', () => {
    // 注意取独立的 `.card-tag--action {`（行首），不要命中 `.card-tag--time.card-tag--action`
    const actionStart = css.indexOf('\n.card-tag--action {');
    expect(actionStart).toBeGreaterThan(-1);
    expect(css.slice(actionStart, css.indexOf('}', actionStart))).toContain('cursor: pointer');
    const hover = css.slice(css.indexOf('.card-tag--action:hover'));
    expect(hover.slice(0, 220)).toContain(
      'linear-gradient(180deg, var(--stamp-solid), var(--stamp-top))'
    );
    // 不加伪元素图标：那会改变宽度
    expect(css).not.toContain('.card-tag--action::after');
  });

  it('构建侧：有 url 走新窗口，有 file 走下载', () => {
    for (const file of ['nook/build.ts', 'src/main.ts']) {
      const source = read(file);
      expect(source, file).toContain('label: `访问网站：${r.title}`, external: true');
      // 这两行被 prettier 换行过，分开断言
      expect(source, file).toContain('label: `下载 ${r.file}`,');
      expect(source, file).toMatch(/label: `下载 \$\{r\.file\}`,?\s*download: true/);
    }
  });

  it('帮助面板里有一条「日期块就是动作入口」的说明，且只在有资源卡动作时出现', () => {
    const keys = read('src/client/keys.ts');
    expect(keys).toContain('keys-help-note');
    expect(keys).toContain('data-keys-card');
    expect(keys).toContain('资源卡上的<strong>日期块</strong>');
    expect(keys).toContain("toggleAttribute('hidden', !nookCardKeys)");
    expect(rule(css, '.keys-help-note')).toContain('border-left');
  });
});

describe('卡片光影：深浅各按本主题的受光逻辑', () => {
  const css = read('src/style.css');

  it('卡片专属档独立于共享面板，绑在 .card 上', () => {
    /* 共享面板（.about-card / .site-modal 等）继续读全局 --mica-panel-*；
       卡片在 .card 上重绑到 --card-glow-*，浅色才不会被白光洗白。 */
    expect(css).toContain('--mica-panel-top: var(--card-glow-top);');
    expect(css).toContain('--mica-panel-top-fade: var(--card-glow-fade);');
    expect(css).toContain('--mica-panel-spec: var(--card-glow-spec);');
    expect(css).toContain('--mica-panel-rim: var(--card-glow-rim);');
    expect(css).toContain('--mica-panel-edge-b: var(--card-glow-edge-b);');
    expect(css).toContain('--mica-panel-shade: var(--card-glow-shade);');
    expect(css).toContain('--mica-surface-glass: var(--card-hover-surface);');
    expect(css).toContain('--mica-panel-glass: var(--card-hover-glass);');
    expect(css).toContain('--card-elev: var(--card-elev-1);');
  });

  it('暗色基本不动，只把镜面光池收到 0.10', () => {
    expect(css).toContain('--card-glow-spec: rgba(95, 209, 181, 0.10);');
    expect(css).toContain('--card-glow-fade: 56px;');
    expect(css).toContain('--card-hover-surface: rgba(28, 42, 48, 0.62);');
    expect(css).toContain('--card-hover-glass: blur(12px) saturate(142%);');
  });

  it('浅色收掉白光、改用接触阴影与冷调压线', () => {
    expect(css).toContain('--card-glow-top: rgba(246, 255, 252, 0.18);');
    expect(css).toContain('--card-glow-fade: 10px;');
    expect(css).toContain('--card-glow-spec: rgba(246, 255, 252, 0.20);');
    expect(css).toContain('--card-glow-rim: rgba(246, 255, 252, 0.55);');
    expect(css).toContain('--card-glow-bevel: rgba(60, 110, 105, 0.08);');
    expect(css).toContain('--card-glow-edge-b: rgba(246, 255, 252, 0.20);');
    expect(css).toContain('--card-glow-shade: rgba(70, 110, 105, 0.10);');
    expect(css).toContain(
      '--card-elev-1: 0 1px 2px rgba(30, 60, 55, 0.10), 0 6px 14px -8px rgba(30, 60, 55, 0.18);'
    );
    // hover 不再靠大幅降透明度装玻璃：.72 + blur 8px
    expect(css).toContain('--card-hover-surface: rgba(242, 248, 249, 0.72);');
    expect(css).toContain('--card-hover-glass: blur(8px) saturate(128%);');
  });
});
