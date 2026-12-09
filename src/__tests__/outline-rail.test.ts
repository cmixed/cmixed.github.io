import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

/**
 * 浮动大纲（gogoga-outline 那套导轨）的边界（2026-12-09）。
 *
 * 这一组钉的是「这套交互在本站必须成立的那几条」，不是像素：
 *
 *   1. 导轨的元素不能是 `<nav>`。站点的全局导航规则挂在不带类名的 `nav` 上
 *      （width: 100% / height: var(--nav-h) / sticky / backdrop-filter），
 *      第一版就是 `<nav class="outline-rail">`，实测整条导轨被拉成 1440×58 的
 *      第二条导航栏，短横全跑到左边，鼠标扫右缘一点反应都没有。
 *   2. 浮层必须不透明（--surface-popover）。预览卡与面板压在正文上，
 *      半透明会让下面的字透上来 —— 卡片浮窗当年为同一条理由放弃玻璃。
 *   3. 三个页面各自把「大纲作用域」标出来：主页是 `<main>`（按 section 分节），
 *      两个阅读页是正文容器（按 h2/h3/h4 分节）。模板不再各写一份大纲。
 *   4. 导轨在三种情形下不出现：目录托盘打开（同一屏不开两个入口）、
 *      ≤1023px（正文右缘没有安全带）、打印。
 *   5. 波峰只由 CSS 的 --grow 表达，脚本不写像素；出问题时改一个 token 就能调。
 */
const ROOT = join(import.meta.dirname, '..', '..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf-8');

const script = read('src/client/outline.ts');
const css = read('src/style.css');
const bundles = read('scripts/client-scripts.ts');

/** 取某个选择器在 style.css 里的规则块。 */
function block(selector: string): string {
  const start = css.indexOf(`${selector} {`);
  expect(start, `找不到规则 ${selector}`).toBeGreaterThan(-1);
  return css.slice(start, css.indexOf('}', start));
}

describe('浮动大纲', () => {
  it('导轨不是 <nav>：避开站点的全局导航规则', () => {
    expect(script).toContain("make('div', 'outline-rail')");
    expect(script).not.toContain("make('nav', 'outline-rail')");
    // 语义靠 role 补回来，读屏仍然念成「页内大纲」这个导航区
    expect(script).toContain("rail.setAttribute('role', 'navigation')");
    expect(script).toContain("rail.setAttribute('aria-label', '页内大纲')");
  });

  it('进了 ui.js 的产物，也只进 ui.js', () => {
    expect(bundles).toContain("'outline',");
    // list.js 只服务列表页，那里没有正文，不该带上这条导轨
    expect(bundles).not.toMatch(/list: \[[^\]]*outline/);
  });

  it('三个页面各标一个作用域，不再各写一份大纲', () => {
    expect(read('index.html')).toContain('<main data-outline>');
    expect(read('blog/template/post.html')).toMatch(
      /class="blog-article-content md-body" data-outline/
    );
    expect(read('nook/template/detail.html')).toMatch(/class="nook-detail-content" data-outline/);
  });

  it('浮层不透明：预览卡与面板都读 --surface-popover', () => {
    for (const selector of ['.outline-panel', '.outline-preview']) {
      const body = block(selector);
      expect(body, selector).toContain('background-color: var(--surface-popover)');
      expect(body, selector).not.toContain('backdrop-filter');
    }
  });

  it('波峰只由 --grow 表达，脚本不写像素', () => {
    const dash = block('.outline-dash');
    expect(dash).toContain('--grow: 0');
    expect(dash).toContain('opacity: calc(0.45 + var(--grow) * 0.55)');
    expect(block('.outline-dash::before')).toContain(
      'width: calc(var(--outline-base) + var(--grow) * var(--outline-extra))'
    );
    // 脚本只写 0–1 的 --grow，尺寸留在 CSS
    expect(script).toContain("dash.style.setProperty('--grow', text)");
    expect(script).not.toMatch(/style\.setProperty\('width'/);
  });

  it('与左侧目录托盘并存，不被 toc-open 关掉', () => {
    // 2026-12-09 改：早先两者互斥（托盘开时隐藏导轨），现在并存 ——
    // 托盘是「可读的大纲」（可关闭、占一列），导轨是「位置指示器」（常驻、不占地）。
    expect(css).not.toMatch(/body\.reading\.toc-open[^{]*\.outline-rail/);
    // 只有窄屏与打印让它让位，其它任何 CSS 都不许隐藏它
    const hiding = [...css.matchAll(/[^}]*\.outline-rail[^{]*\{[^}]*display:\s*none/g)].map(
      (m) => m[0]
    );
    expect(hiding.length, '应当只剩窄屏与打印两条隐藏规则').toBe(2);
    for (const rule of hiding) {
      expect(rule).toMatch(/max-width: 1023px|@media print/);
    }
  });

  it('窄屏与打印不出现：正文右缘没有安全带', () => {
    expect(css).toMatch(/@media \(max-width: 1023px\) \{\s*\.outline-rail \{\s*display: none;/);
    expect(css).toMatch(/@media print \{\s*\.outline-rail \{\s*display: none;/);
  });

  it('跳转落点读同一条呼吸线', () => {
    // 资源详情本来没有目录，导轨一上线就有了「跳进来」的落点，补在这里
    expect(block('[data-outline] :is(h2, h3, h4)')).toContain(
      'scroll-margin-top: calc(var(--nav-h) + var(--read-gap))'
    );
  });

  it('触屏不进这套交互（前三拍全靠 hover）', () => {
    expect(script).toContain("matchMedia('(hover: none)').matches");
  });

  it('阈值写在一处：标题数 + 视口高度', () => {
    expect(script).toContain('const MIN_ITEMS = 3;');
    expect(script).toContain('const MIN_SCREENS = 1.6;');
    expect(script).toContain(
      'document.documentElement.scrollHeight < window.innerHeight * MIN_SCREENS'
    );
    // 导轨最多几道短横：CSS 的 8px 间距 × 26 格仍是一簇，不是一整列
    expect(script).toContain('const MAX_DASHES = 26;');
  });

  it('动效尊重系统设置', () => {
    const reduce = css.slice(
      css.indexOf('@media (prefers-reduced-motion: reduce) {\n    .outline-panel')
    );
    expect(reduce).toContain('.outline-row');
    expect(reduce).toContain('transition: none');
  });
});
