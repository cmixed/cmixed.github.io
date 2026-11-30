import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

/**
 * 2026-11-29 这一轮的导航 / 列表页回归防线：
 *   - RSS 从四个导航撤掉，只在页脚出现一次；
 *   - 文章与资源详情页宽屏导航里各有一簇「标签 + 元信息」速览；
 *   - 坞开关与主题钮合成一枚双格胶囊，资源详情页的返回入口收进坞；
 *   - 移动端筛选片改成光影材质，统计行不再画横线；
 *   - 首帧就把长尾标签藏掉，不再等 list.js 展开再收起闪一下。
 */
const ROOT = join(import.meta.dirname, '..', '..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf-8');
const css = read('src/style.css');

describe('导航里的本页信息与 RSS 位置', () => {
  const templates = [
    'blog/template/post.html',
    'nook/template/detail.html',
    'blog/index.html',
    'nook/index.html',
  ];

  it('四页导航里都没有 RSS 图标', () => {
    for (const f of templates) {
      const s = read(f);
      expect(s, f).not.toContain('blog-nav-rss');
      expect(s, f).not.toContain('nook-nav-rss');
    }
  });

  it('每页页脚都有且只有一条 RSS 文字入口', () => {
    for (const f of ['index.html', ...templates]) {
      const s = read(f);
      expect(s, f).toMatch(/<a href="[^"]*feed\.xml" class="footer-link">RSS 订阅<\/a>/);
      expect(s.match(/class="footer-link">RSS 订阅/g)?.length).toBe(1);
    }
  });

  it('文章 / 详情导航有标签与元信息速览，窄屏撤掉', () => {
    for (const f of templates.slice(0, 2)) {
      expect(read(f), f).toContain('<div class="nav-meta"');
      expect(read(f), f).toContain('nav-meta-tags');
      expect(read(f), f).toContain('nav-meta-info');
    }
    expect(read('blog/template/post.html')).toContain('{{navTags}}');
    expect(read('blog/template/post.html')).toContain('{{articleMeta}}');
    expect(read('blog/template/post.html')).toContain('aria-label="本页信息：{{navTitle}}"');
    // 宽屏导航这份与正文头部二选一：≥768 正文撤掉，≤767 导航收起、正文接回
    expect(read('blog/template/post.html')).toMatch(
      /@media \(min-width: 768px\) \{\s*\.blog-article-meta \{\s*display: none/
    );
    expect(read('nook/template/detail.html')).toContain('{{navMeta}}');
    expect(read('nook/template/detail.html')).toContain('aria-label="本页信息：{{navTitle}}"');
    expect(read('blog/build.ts')).toContain('navTags:');
    expect(read('nook/build.ts')).toContain("'{{navMeta}}'");
    // 正文头部在宽屏撤掉，导航这簇必须连分类一起带上
    expect(read('nook/build.ts')).toContain('nav-meta-category');
    // 标签全量输出：不再固定前三颗 + 余数；宽度交给容器自由伸缩
    expect(read('blog/build.ts')).not.toContain('post.tags.slice(0, 3)');
    expect(read('nook/build.ts')).not.toContain('r.tags.slice(0, 3)');
    expect(read('blog/build.ts')).toContain('navTitle:');
    const block = css.slice(css.indexOf('.nav-meta {'), css.indexOf('.nav-meta-tags {'));
    expect(block).toContain('display: flex');
    expect(block).toContain('background: var(--surface-nav-meta)');
    expect(block).toContain('flex: 0 1 auto');
    // 与搜索框同一档：34px 高、999px 胶囊、左右留足内边距
    expect(block).toContain('height: 34px');
    expect(block).toContain('border-radius: 999px');
    expect(block).toContain('padding: 0 clamp(0.7rem, 1vw, 0.95rem)');
    expect(block).toContain('font-size: 0.75rem');
    const tagsStart = css.indexOf('.nav-meta-tags {');
    const tagsBlock = css.slice(tagsStart, css.indexOf('}', tagsStart));
    expect(tagsBlock).toContain('overflow: hidden');
    // 只在溢出时渐隐；否则最后一颗标签的右缘会被永久压暗
    expect(tagsBlock).not.toContain('mask-image: linear-gradient');
    const clipped = css.slice(css.indexOf('.nav-meta-tags.is-clipped {'));
    expect(clipped.slice(0, clipped.indexOf('}'))).toContain('mask-image: linear-gradient');
    const script = read('src/client/nav-meta.ts');
    expect(script).toContain('scrollWidth > tags!.clientWidth + 1');
    expect(script).toContain('is-clipped');
    // 溢出时悬停弹浮窗：克隆全部标签 + 元信息，位置贴在导航下缘
    expect(script).toContain("className = 'nav-meta-pop'");
    expect(script).toContain("querySelectorAll('span')");
    expect(script).toContain('nav?.getBoundingClientRect().bottom');
    expect(css).toContain('.nav-meta-pop {');
    expect(read('scripts/client-scripts.ts')).toContain("'nav-meta'");
    // 手机端回到正文：博客 ≤767、资源详情 ≤639 收起
    expect(css).toMatch(
      /@media \(max-width: 767px\) \{\s*\.blog-nav \.nav-meta \{\s*display: none/
    );
    expect(css).toMatch(
      /@media \(max-width: 639px\) \{\s*\.nook-detail-nav \.nav-meta \{\s*display: none/
    );
  });
});

describe('坞开关与主题钮是一枚双格胶囊', () => {
  const fab = read('src/client/fab.ts');

  it('运行时把两颗按钮装进同一个容器，id 保持原位', () => {
    expect(fab).toContain("navTools.className = 'nav-tools'");
    expect(fab).toContain('navTools.appendChild(toggle)');
    expect(fab).toContain('navTools.appendChild(themeToggle)');
    const block = css.slice(css.indexOf('.nav-tools {'), css.indexOf('.nav-tools .dock-toggle {'));
    expect(block).toContain('display: inline-flex');
    expect(block).toContain('background: var(--chip-veil)');
    expect(block).toContain('inset 0 1px 0 var(--chip-veil-sheen)');
  });

  it('资源详情页的返回入口与下载动作都在坞里', () => {
    expect(fab).toContain("svg('back')");
    expect(fab).toContain('返回资源列表');
    const detail = read('nook/template/detail.html');
    expect(detail).not.toContain('nook-detail-back');
    // ≥1280 导航已带分类 / 标签 / 大小日期，正文头部不再重复
    expect(detail).toMatch(
      /@media \(min-width: 640px\) \{\s*\.nook-detail-meta \{ display: none; \}/
    );
    // 下载按钮是「搬」进坞，不是复制：原 <a> 改 class 后连父容器一起删
    expect(fab).toContain("'.nook-detail-actions a[href]'");
    expect(fab).toContain("resourceAction.className = 'fab-dock-btn'");
    expect(fab).toContain('actionsBox?.remove()');
  });

  it('坞内按钮静止透明，只有 hover / 当前态浮出光影键', () => {
    const block = css.slice(
      css.indexOf('.fab-dock-btn {'),
      css.indexOf('.fab-dock-page-end::before')
    );
    expect(block).toContain('background: transparent');
    expect(block).toContain('box-shadow: none');
    // 2026-11-30：坞内浅键单独一档受光；浅色的 0.60 纯白在 38px 键上是白胶带
    expect(css).toMatch(
      /\.fab-dock-btn\.is-current \{[^}]*box-shadow: inset 0 1px 0 var\(--dock-key-sheen\)/
    );
    // hover 用 hover 档的体：5% 的 --chip-veil 在浅色坞上几乎读不出变化
    expect(css).toMatch(/\.fab-dock-btn:hover,[^}]*background: var\(--chip-veil-hover\)/);
    // 分区缝只有一条，画在最后一颗跨页按钮后面；不再每两颗之间都画线
    expect(css).not.toContain('.fab-dock-btn + .fab-dock-btn::before');
    expect(read('src/client/fab.ts')).toContain("classList.add('fab-dock-page-end')");
    expect(css).toContain('.fab-dock-page-end::before');
  });
});

describe('移动端筛选片与首帧折叠', () => {
  it('长尾在脚本跑之前就由 nth-child 收起，断点与 --filters-visible 对齐', () => {
    expect(css).toContain('.list-filters > .list-chip:nth-child(n + 13)');
    const tabletRule = css.indexOf('.list-filters > .list-chip:nth-child(n + 9)');
    const tabletScope = css.lastIndexOf('@media (max-width: 1279px)', tabletRule);
    expect(tabletScope).toBeGreaterThan(-1);
    expect(css.slice(tabletScope, tabletRule)).not.toContain('@media (min-width:');
    expect(css).toContain('.list-filters > .list-chip:nth-child(n + 7)');
    expect(css).toMatch(
      /\.list-filters\.expanded \.list-chip\.is-tail \{[^}]*display: inline-flex/
    );
  });

  it('移动端胶囊是体 + 受光，视觉 36px、热区仍 44px', () => {
    const block = css.slice(
      css.indexOf('@media (max-width: 1279px) {\n    .list-filters-panel .list-chip:not(.active)')
    );
    expect(block).toContain('background: var(--chip-plate)');
    expect(block).toContain('box-shadow: inset 0 1px 0 var(--chip-plate-sheen)');
    expect(block).toContain('min-height: 36px');
    expect(block).toContain('inset: -4px 0');
    // 统计牌不再用两侧压线：它和胶囊一样是「体 + 受光」
    expect(css).not.toContain('.list-chip.list-chip-all::before');
  });

  it('展开键停在可见标签之后，长尾在它下面，展开区限高', () => {
    const script = read('src/client/filter-panel.ts');
    expect(script).toContain('frag.appendChild(moreBtn)');
    expect(script.indexOf('frag.appendChild(moreBtn)')).toBeLessThan(
      script.indexOf('tail.forEach((chip) => frag.appendChild(chip))')
    );
    expect(css).toContain('.list-filters-panel .list-filters.expanded');
    expect(css).toMatch(/\.list-filters\.expanded \{[^}]*max-height: 52vh/);
  });

  it('排序与标语在手机上压回一行，选中格是实心重点', () => {
    const mobile = css.slice(
      css.indexOf(
        '@media (max-width: 640px) {\n    .list-meta {\n        --list-row: 2.25rem;\n        flex-wrap: nowrap'
      )
    );
    expect(mobile).toContain('flex-wrap: nowrap');
    expect(mobile).toContain('.sort-time');
    expect(mobile).toContain('display: none');
    expect(css).toMatch(/\.list-sort \{[^}]*background: var\(--chip-veil\)/);
    expect(css).toMatch(/\.list-sort-thumb \{[^}]*background: var\(--accent-fill\)/);
    expect(css).toMatch(/\.list-sort-btn\[aria-pressed='true'\] \{[^}]*color: var\(--accent-ink\)/);
    // 平涂 accent + 32% 白顶光是「塑料糖片」的来源，已全局收成渐变 + 弱受光
    expect(css).not.toContain('rgba(255, 255, 255, 0.32)');
    expect(css).toContain(
      '--accent-fill: linear-gradient(180deg, var(--accent-top), var(--accent-solid))'
    );
    for (const f of ['blog/index.html', 'nook/index.html']) {
      expect(read(f), f).toContain('<span class="sort-time">时间</span>');
    }
  });

  it('关于 / 更新日志的胶囊与标签同一套光影重点', () => {
    const metaChip = css.slice(css.indexOf('.meta-chip {'), css.indexOf('.meta-chip[data-target]'));
    expect(metaChip).toContain('background: var(--chip-plate)');
    expect(metaChip).toContain('box-shadow: inset 0 1px 0 var(--sheen-matte)');
    expect(css).toMatch(/\.meta-chip\.active \{[^}]*background: var\(--accent-fill\)/);
    expect(css).toMatch(/\.changelog-quarter-chip \{[^}]*box-shadow: inset 0 1px 0/);
    const type = css.slice(css.indexOf('.changelog-type {'), css.indexOf('.changelog-hash'));
    // 分类是淡青芯 + accent 字：实心留给标题栏里真正选中的季度
    expect(type).toContain('background: var(--wash-accent)');
    expect(type).toContain('box-shadow: inset 0 1px 0');
    expect(type).not.toContain('border: 1px solid');
  });
});
