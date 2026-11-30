import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

/**
 * 卡片的「同一套规格」：标题一行、正文三行、标签一行（多的收成 +N），
 * 被省略的内容全部由同一份浮窗补全。
 *
 * 2026-11-30 之前这里有五类卡片、五套浮窗模板；现在只有 `src/lib/card.ts` 一处渲染，
 * 所以断言也跟着收敛成一份：卡片根上打 `data-card`，省略状态由 card-popover.ts
 * 算出来并加到卡片自己身上（`.is-clamped`），CSS 只认 `[data-card].is-clamped`。
 * 新增一类卡片只需要给 `data-kind` 一个新值，不碰样式、不碰浮窗。
 */
const ROOT = join(import.meta.dirname, '..', '..');
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf-8');

/** 取出某个选择器的第一条规则体（这些块都是扁平的，取到第一个 `}` 就够）。 */
function rule(css: string, selector: string): string {
  const start = css.indexOf(`${selector} {`);
  expect(start, `找不到选择器 ${selector}`).toBeGreaterThan(-1);
  return css.slice(start, css.indexOf('}', start));
}

const css = read('src/style.css');
const card = read('src/lib/card.ts');
const popoverScript = read('src/client/card-popover.ts');

describe('卡片只有一个渲染入口', () => {
  it('三个入口都用 renderCard，浮窗内容是渲染器给的', () => {
    for (const [name, source] of [
      ['blog/build.ts', read('blog/build.ts')],
      ['nook/build.ts', read('nook/build.ts')],
      ['src/main.ts', read('src/main.ts')],
    ] as Array<[string, string]>) {
      expect(source, name).toContain('renderCard(');
      // 浮窗模板只剩渲染器里那一份
      expect(source, name).not.toContain('card-popover-title');
    }
    expect(card).toContain("class=\"card${model.pinned ? ' is-pinned' : ''}\" data-card");
    expect(card).toContain('card-popover-title');
    expect(card).toContain('card-popover-desc');
    expect(card).toContain('card-popover-tags');
  });

  it('浮窗里的标签是完整一份（卡片上被角标借走的不算）', () => {
    expect(card).toContain('const allTags = model.tags.map');
    expect(card).toContain('<span class="card-popover-tags">${allTags}</span>');
  });
});

describe('标题一行、正文三行', () => {
  it('正文 clamp 到三行并给足最小高度', () => {
    const desc = rule(css, '.card-desc');
    expect(desc).toContain('-webkit-line-clamp: 3');
    expect(desc).toContain('min-height');
  });

  it('列表页的正文比预览卡大一档，但仍 clamp 三行', () => {
    const list = rule(css, ".card[data-surface='list'] .card-desc");
    expect(list).toContain('min-height');
    expect(list).toContain('font-size: 0.9rem');
  });
});

describe('标签一行、多的收成 +N', () => {
  it('标签行只认一套选择器', () => {
    expect(popoverScript).toContain("const TAGS = '.card-tags'");
  });

  it('收起多少个记在标签行的 data-more 上（省略是卡片自己的属性）', () => {
    expect(popoverScript).toContain('box.dataset.more = String(tags.length - fit)');
    expect(popoverScript).toContain('const tagsCut = Number(tagRow?.dataset.more ?? 0) > 0');
    expect(popoverScript).toContain(
      "card.classList.toggle('is-clamped', descCut || titleCut || tagsCut)"
    );
  });
});

describe('浮窗是全站同一份', () => {
  it('卡片根上有 data-card 才触发，不再逐类列举', () => {
    expect(css).toContain('[data-card].is-clamped:hover .card-popover');
    expect(css).toContain('[data-card].is-clamped:focus-visible .card-popover');
    expect(css).toContain('[data-card].popover-up .card-popover');
  });

  it('高度封顶，溢出交给内部滚动区', () => {
    expect(css).toContain('--popover-max-h: min(56vh, 360px)');
    const panel = rule(css, '.card-popover-body');
    expect(panel).toContain('max-height: var(--popover-max-h)');
    expect(panel).toContain('overflow: auto');
  });

  it('只有内容溢出时才接指针，否则浮窗不挡下面那张卡', () => {
    expect(css).toContain(".card-popover[data-scrollable='true']");
    expect(rule(css, '.card-popover')).toContain('pointer-events: none');
    expect(popoverScript).toContain('pop.dataset.scrollable = String(');
  });

  it('收起时不参与布局：隐藏的浮窗不能把页面撑高（页脚才贴得住底）', () => {
    const pop = rule(css, '.card-popover');
    expect(pop).toContain('display: none');
    // allow-discrete 必须在简写里：单写 transition-behavior 会被简写重置
    expect(pop).toContain('display 0.18s allow-discrete');
    const shown = css.slice(css.indexOf('[data-card].is-clamped:hover .card-popover,'));
    expect(shown.slice(0, shown.indexOf('}'))).toContain('display: block');
    // 触屏没有 hover：同样不显示、不占布局
    const touch = css.slice(css.indexOf('@media (hover: none) {'));
    expect(touch.slice(0, touch.indexOf('}'))).toContain('display: none');
    // display: none 时量不到尺寸，悬停 / 聚焦后补量一次
    expect(popoverScript).toContain('function refreshPopover(');
    expect(popoverScript).toContain("addEventListener('focusin'");
  });

  it('浮窗是实色面：压在卡片上不能像导航那样透', () => {
    const pop = rule(css, '.card-popover');
    expect(pop).toContain('background-color: var(--surface-popover)');
    expect(pop).not.toContain('backdrop-filter');
    expect(css).toMatch(/--popover-surface: #[0-9a-f]{6};/g);
    expect(css).not.toMatch(/--popover-surface: rgba\(/);
  });
});

describe('卡片不能被裁切', () => {
  it('卡片本体不用 overflow: hidden（会裁掉浮窗）', () => {
    expect(rule(css, '.card')).toContain('overflow: visible');
  });

  it('有卡片的区块不再虚拟化', () => {
    const block = css.slice(css.indexOf('#projects,'));
    expect(block).toContain('#blog-preview');
    expect(block).toContain('#nook-preview');
    expect(block).toContain('content-visibility: visible');
  });
});
