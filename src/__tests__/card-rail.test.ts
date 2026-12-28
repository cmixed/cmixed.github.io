import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

/**
 * 列表页的卡片浮动条（2026-12-28）。
 *
 * 博客与资源小窝的主页面没有可采的 h2/h3，但读者一样需要「现在看到第几张、
 * 跳到哪张」的位置指示。card-rail.ts 复用 outline.ts 的短横 / 高斯波峰 / 停留展开
 * 与浮层语言，把「一节」换成「一张卡片」，面板两行右对齐给出标题 + 日期 · 标签。
 *
 * 三条最容易改坏的边界：
 *   1. 列表页只有 1.0–1.2 屏高，不能套 outline.ts 的 1.6 屏门槛；
 *   2. 搜索写卡片 style.display，MutationObserver 必须带 subtree 才看得见；
 *   3. 只在 list.js 里加载，不污染阅读页的 ui.js。
 */
const ROOT = join(import.meta.dirname, '..', '..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf-8');
const script = read('src/client/card-rail.ts');
const css = read('src/style.css');
const bundles = read('scripts/client-scripts.ts');

describe('列表页卡片浮动条', () => {
  it('两个列表网格各标一个作用域，只编进 list.js', () => {
    expect(read('blog/index.html')).toContain('data-card-rail');
    expect(read('nook/index.html')).toContain('data-card-rail');
    expect(bundles).toContain("'card-rail'");
    expect(bundles).toMatch(/list: \[[^\]]*'card-rail'/);
    expect(bundles).not.toMatch(/ui: \[[^\]]*card-rail/);
  });

  it('复用页面大纲的短横 / 面板 / 预览卡，不另造一套视觉', () => {
    for (const cls of [
      'outline-rail',
      'outline-dash',
      'outline-panel',
      'outline-preview',
      'outline-row',
    ]) {
      expect(script, cls).toContain(cls);
    }
    expect(script).toContain("make('div', 'outline-rail list-rail')");
    expect(script).toContain('DWELL_MS = 420');
    expect(script).toContain('SIGMA = 30');
    expect(script).toContain('CLOSE_MS = 180');
  });

  it('从卡片读标题、日期与完整标签表', () => {
    expect(script).toContain("'.card-title'");
    expect(script).toContain("'.pin-mark'");
    expect(script).toContain("'.card-tag-date'");
    expect(script).toContain('el.dataset.tags');
    // 没有 h2/h3 的 1.6 屏门槛：三张卡就出导轨
    expect(script).toContain('const MIN_ITEMS = 3;');
    expect(script).not.toContain('scrollHeight < window.innerHeight * 1.6');
  });

  it('搜索隐藏 / 排序重排时重建导轨，卡片内部浮窗不触发', () => {
    expect(script).toContain('subtree: true');
    expect(script).toContain("attributeFilter: ['style', 'hidden']");
    expect(script).toContain("m.target.matches('.card[data-card]')");
    expect(script).toContain('rebuildTick');
  });

  it('点一格滚到卡片，并给一次 .card.is-target 回执', () => {
    expect(script).toContain("el.classList.add('is-target')");
    expect(script).toContain('TARGET_MS = 900');
    expect(css).toContain('[data-card-rail] .card[data-card]');
    expect(css).toContain('scroll-margin-top: calc(var(--nav-h) + 1.5rem)');
  });

  it('面板两行右对齐：标题 + 日期/标签，与右侧大纲同一基准线', () => {
    expect(script).toContain("make('button', 'outline-row list-rail-row')");
    expect(script).toContain("make('span', 'list-rail-title')");
    expect(script).toContain("make('span', 'list-rail-date')");
    expect(script).toContain("make('span', 'list-rail-tags')");
    const row = css.match(/\.list-rail \.outline-row\.list-rail-row \{([\s\S]*?)\}/)?.[1] ?? '';
    expect(row).toContain('align-items: flex-end');
    expect(row).toContain('white-space: normal');
    expect(css).toContain('.list-rail-meta {');
    expect(css).toContain('.list-rail-date {');
    expect(css).toContain('font-family: var(--font-mono)');
  });

  it('点完收起：与页面大纲 / 弹窗导轨同一开关，焦点回到对应短横', () => {
    /* 列表页的卡片条之前也固定 jump + closePanel(true)：开关关掉照收、焦点掉回 body。
       现在与 outline.ts 一样读 fab.ts 写的 <html data-rail-stay-open>（有属性 = 保持展开），
       收起时把焦点还给这张卡对应的短横；超过 26 张被抽样掉的卡用上面最近的一格
       （dashFor），Esc 同样回到对应的短横。 */
    expect(script).toContain('function dismissAfterPick(at: number): void');
    expect(script).toContain("hasAttribute('data-rail-stay-open')");
    expect(script).toContain('dismissAfterPick(dashFor(index));');
    expect(script).toContain('dismissAfterPick(at);');
    expect(script).toContain('function dashFor(index: number): number');
    expect(script).toContain('function focusDash(at: number, preventScroll = false): void');
    expect(script).toContain('dashNodes[at].focus({ preventScroll });');
    expect(script).toContain('focusDash(dashFor(active < 0 ? 0 : active));');
    expect(script).not.toMatch(
      /row\.addEventListener\('click', \(\) => \{\s*jump\(index\);\s*closePanel\(true\);/
    );
  });
});
