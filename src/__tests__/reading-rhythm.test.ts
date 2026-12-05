import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

/**
 * 阅读页只有一条呼吸线：内容（目录托盘 / 正文面板 / 锚点落点）到导航下沿的距离。
 *
 * 2026-12-05 之前这条线被写成了三个数：
 *   - `.blog-article-layout` 的 padding-top = 3rem  → 默认态 48px
 *   - `.blog-toc` 的 sticky top = 80px               → 吸顶后只剩 22px
 *   - `.md-body h2/h3/h4` 的 scroll-margin-top = 90px → 锚点落地 32px
 * 于是滚动一开始，目录托盘就在导航下面上跳 26px；点目录跳转又是第三种间距。
 * 顺带一个副作用：默认态目录顶边在 106px、卡片高 800px，下沿被推出视口 6px。
 *
 * 现在三处都读 `--read-gap`（默认 3rem，1920/2560 上浮，768/480 收紧），
 * 目录粘住的那一刻位置与自然位置完全相同，等于「不动」。
 *
 * 这组断言钉四件：
 *   1. 布局顶边、目录吸顶、标题锚点都必须用同一个 calc，不能有写死的像素；
 *   2. 目录的高度上限必须从吸顶后的顶边算起（否则卡片下沿会出视口）；
 *   3. `--read-gap` 只在 style.css 里定义一次，断点覆盖也在那里；
 *   4. 共享的 90px（首页「关于本站」浮窗在用）不许被顺手改掉。
 */
const ROOT = join(import.meta.dirname, '..', '..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf-8');

const tpl = read('blog/template/post.html');
const css = read('src/style.css');

function block(src: string, selector: string): string {
  const start = src.indexOf(`${selector} {`);
  expect(start, `找不到 ${selector}`).toBeGreaterThan(-1);
  return src.slice(start, src.indexOf('}', start));
}

describe('阅读页的呼吸线只有一条', () => {
  it('布局顶边与目录吸顶读的是同一个值', () => {
    expect(block(tpl, '.blog-article-layout')).toContain('padding: var(--read-gap) 2rem');

    const toc = block(tpl, '.blog-toc');
    expect(toc).toContain('top: calc(var(--nav-h) + var(--read-gap))');
    // 吸顶位置必须等于默认态的自然位置，否则粘住的那一刻会看到位移
    expect(toc, '不许再写死吸顶位置').not.toMatch(/top:\s*(80|106)px/);
  });

  it('目录高度上限从吸顶后的顶边算起，卡片下沿不出视口', () => {
    const toc = block(tpl, '.blog-toc');
    expect(toc).toContain('max-height: calc(100dvh - var(--nav-h) - var(--read-gap) - 1.5rem)');
    // 旧的 `100vh - 100px` 是按 80px 顶边算的；换成 106px 后卡片会低 6px 出界
    expect(toc).not.toContain('calc(100vh - 100px)');
  });

  it('标题锚点落点也是同一条线，且不动共享的 90px', () => {
    expect(tpl).toContain('scroll-margin-top: calc(var(--nav-h) + var(--read-gap))');
    // 首页「关于本站」浮窗与阅读页共用 .md-body 的标题规则，90px 是那边的值
    expect(block(css, '.md-body h2')).toContain('scroll-margin-top: 90px');
  });

  it('--read-gap 只在 style.css 里定义，断点覆盖也在那里', () => {
    expect(tpl, '模板不该自己再定义一份').not.toMatch(/--read-gap:/);

    const base = css.match(/--read-gap:\s*([^;]+);/);
    expect(base, 'style.css 缺少兜底值').not.toBeNull();
    expect(base?.[1].trim()).toBe('3rem');

    // 768 / 480 收紧，1920 / 2560 上浮 —— 四个断点各一处，缺一个就会在那一档错位
    for (const v of ['2rem', '1.5rem', '4rem', '5rem']) {
      expect(css, `缺少 ${v} 的断点覆盖`).toMatch(
        new RegExp(`--read-gap:\\s*${v.replace('.', '\\.')}`)
      );
    }
  });

  it('资源详情页的顶部间距也走同一个值', () => {
    expect(block(css, 'body.reading .nook-detail')).toContain('margin: var(--read-gap) auto');
  });

  it('资源详情页的侧栏托盘同样吸在呼吸线上', () => {
    const nook = read('nook/template/detail.html');
    expect(nook).toContain('top: calc(var(--nav-h) + var(--read-gap))');
    expect(nook, '不许再写死 80px 吸顶').not.toMatch(/top:\s*80px/);
    expect(nook).toContain('max-height: calc(100dvh - var(--nav-h) - var(--read-gap) - 1.5rem)');
  });
});
