import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

/**
 * 卡片头部的回归防线。
 *
 * 2026-11-30 起卡片只有一套结构（`.card` + `data-kind` + `data-surface`，
 * 由 src/lib/card.ts 一处渲染），所以这里也只剩一份断言 —— 早先同样的规则
 * 要在五类卡片上各断言一次，改一处漏四处。
 *
 * 钉四件事：
 *   1. 标题单行省略，左格可压缩（否则 nowrap 的省略号不会出现）；
 *   2. 📌 排在标题文字之前，由渲染器统一拼；
 *   3. 顶部色带的伪元素直接继承圆角（卡片已无 1px 边框）；
 *   4. 标题被截断时能触发浮窗。
 */
const ROOT = join(import.meta.dirname, '..', '..');
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf-8');

/** 取出某个选择器的第一条规则体（这些块都是扁平的，取到第一个 `}` 就够）。 */
function rule(css: string, selector: string): string {
  const start = css.indexOf(`${selector} {`);
  expect(start, `找不到选择器 ${selector}`).toBeGreaterThan(-1);
  return css.slice(start, css.indexOf('}', start));
}

describe('卡片标题：只占一行', () => {
  const css = read('src/style.css');

  it('标题是 nowrap + 省略号，且不带 line-clamp', () => {
    const title = rule(css, '.card-title');
    expect(title).toContain('white-space: nowrap');
    expect(title).toContain('text-overflow: ellipsis');
    // 单行和 line-clamp 互斥：留一条 clamp 就会在窄屏悄悄变回两行
    expect(title).not.toContain('line-clamp');
  });

  it('标题所在的一格可以被压缩（min-width: 0）', () => {
    expect(rule(css, '.card-headtext')).toContain('min-width: 0');
  });

  it('标题行是 flex，角标不跟着标题一起被省略', () => {
    const head = rule(css, '.card-head');
    expect(head).toContain('display: flex');
    expect(head).toContain('align-items: center');
  });
});

describe('置顶标记：emoji，排在标题最前面', () => {
  it('渲染器把 pin 拼进标题文字之前', () => {
    const card = read('src/lib/card.ts');
    expect(card).toContain('<div class="card-title">${pin}${esc(model.title)}</div>');
  });

  it('三种卡片都通过同一个渲染器出 pin，没有各写一份', () => {
    for (const file of ['src/main.ts', 'blog/build.ts', 'nook/build.ts']) {
      const source = read(file);
      expect(source, file).toContain('renderCard(');
      expect(source, file).not.toContain('${pinMark}');
    }
  });

  it('详情页标题也复用同一个标记', () => {
    expect(read('nook/build.ts')).toContain(
      "replace('{{titleHtml}}', pinMark + escapeXml(r.title))"
    );
  });

  it('置顶卡带 is-pinned 类，顶部色带 / 青缘 / 辉光才吃得到', () => {
    expect(read('src/lib/card.ts')).toContain("class=\"card${model.pinned ? ' is-pinned' : ''}\"");
    const css = read('src/style.css');
    expect(css).toMatch(/\.card\.is-pinned::before \{[^}]*opacity: 0\.72/);
    expect(css).toMatch(/\.card\.is-pinned \{[^}]*--card-rim: var\(--line-accent\)/);
    expect(css).toMatch(
      /\.card\.is-pinned \{[^}]*--card-glow: 0 0 26px -14px var\(--glow-accent\)/
    );
  });
});

describe('顶部色带的圆角与卡片同心', () => {
  /* 卡片去掉 1px 边框、改成「受光 + rim」之后，伪元素以 padding box 定位
     这一前提消失了 —— `inset: 0` 现在就是边框盒，半径必须 `inherit`。 */
  it('::before 直接继承卡片半径（卡片已无边框）', () => {
    const css = read('src/style.css');
    const before = rule(css, '.card::before');
    expect(before).toContain('border-radius: inherit');
    expect(before).toContain('inset: 0');
  });
});

describe('标题被截断时触发浮窗', () => {
  it('浮窗判据同时看摘要高度与标题宽度', () => {
    const source = read('src/client/card-popover.ts');
    expect(source).toContain('scrollHeight - body.clientHeight');
    expect(source).toContain('title.scrollWidth - title.clientWidth');
    expect(source).toContain('descCut || titleCut');
  });

  it('浮窗只认卡片自己的省略状态（不逐类列举卡片）', () => {
    const css = read('src/style.css');
    expect(css).toContain('[data-card].is-clamped:hover .card-popover');
    // 五类卡片的类名不该再出现
    for (const legacy of [
      '.blog-page-card',
      '.nook-card',
      '.blog-preview-card',
      '.nook-preview-card',
      '.project-card',
    ]) {
      expect(css, legacy).not.toContain(legacy);
    }
  });
});
