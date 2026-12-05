import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

/**
 * 加载态占位的回归防线（2026-12-05）。
 *
 * 全站只有博客预览与资源预览要等接口：那两份 `data.json` 由 `blog/build.ts` /
 * `nook/build.ts` 在 `vp build` 之后才生成，主页构建时读不到。其余区块
 * （关于 / 项目 / 技能、两个列表页）的数据是构建期内联或直出的，模块一执行
 * 就有内容 —— 给它们加骨架等于凭空造出一段假加载。
 *
 * 这组断言钉四件事：
 *   1. 骨架只出现在那两个 grid 里，别处一条都没有；
 *   2. 骨架走角色层（`--surface-card` / `--mica-panel-rim`），不写死颜色；
 *   3. 骨架延迟 400ms 才淡入 —— 快网下 `data.json` 7ms 就回，立刻可见会闪一帧；
 *   4. 拉取失败不清空网格，否则等于把刚修好的布局偏移重新做一遍。
 */
const ROOT = join(import.meta.dirname, '..', '..');
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf-8');

const html = read('index.html');
const css = read('src/style.css');
const main = read('src/main.ts');

function rule(selector: string): string {
  const start = css.indexOf(`${selector} {`);
  expect(start, `找不到选择器 ${selector}`).toBeGreaterThan(-1);
  return css.slice(start, css.indexOf('}', start));
}

/** 取某个 id 对应元素的内部 HTML（到下一个闭合的 section 为止）。 */
function blockOf(id: string): string {
  const start = html.indexOf(`id="${id}"`);
  expect(start, `找不到 #${id}`).toBeGreaterThan(-1);
  return html.slice(start, html.indexOf('</section>', start));
}

describe('加载态：骨架只给两处异步区', () => {
  it('两个预览网格都带骨架，且数量与真实行数对齐', () => {
    const blog = blockOf('blogPreviewGrid');
    const nook = blockOf('nookPreviewGrid');
    // 博客固定取 6 篇（main.ts 的 slice(0, 6)）；资源按当前 5 条。
    // 多放一行会让数据到达时内容整体上收 —— 那也是布局偏移。
    expect(blog.match(/class="sk-card"/g)?.length, '博客骨架应为 6 张').toBe(6);
    expect(nook.match(/class="sk-card"/g)?.length, '资源骨架应为 5 张').toBe(5);
  });

  it('关于 / 项目 / 技能等同步区块没有骨架', () => {
    // 这些数据是 import 内联的，模块执行即渲染，没有一帧等待。
    for (const id of ['about', 'projects', 'skills']) {
      const start = html.indexOf(`id="${id}"`);
      if (start < 0) continue;
      const seg = html.slice(start, html.indexOf('</section>', start));
      expect(seg.includes('sk-card'), `#${id} 不该有骨架`).toBe(false);
    }
  });

  it('骨架卡走角色层取色，不写死颜色', () => {
    const r = rule('.sk-card');
    expect(r).toContain('var(--surface-card)');
    expect(r).toContain('var(--mica-panel-rim)');
    expect(r).toContain('var(--card-rim-rest)');
    // 直接写 #hex / rgba( 就等于绕过了两套主题
    expect(/#[0-9a-f]{3,8}\b|rgba?\(/i.test(r), '骨架卡不该出现裸色值').toBe(false);

    const bar = rule('.sk-bar');
    expect(bar).toContain('var(--sk-fill)');
  });

  it('骨架延迟 400ms 才淡入，快网下不会被看到', () => {
    const r = rule('.sk-card');
    // 延迟写在 animation 的简写里：sk-appear 0.24s ease 400ms forwards
    const m = /animation:[^;]*?(\d+)ms\s+forwards/.exec(r);
    expect(m, '找不到 animation 的延迟').not.toBeNull();
    expect(Number(m?.[1]), '延迟应 ≥400ms').toBeGreaterThanOrEqual(400);
    // 起始不可见：否则延迟没有意义
    expect(r).toContain('opacity: 0');
  });

  it('减少动效时保留延迟，只去掉过渡', () => {
    // 全站有多处 prefers-reduced-motion 块，取含 .sk-card 的那一条：
    // 只收时长、不动延迟 —— 减动效不该等于「永远看不见的空白」。
    const seg = /@media \(prefers-reduced-motion: reduce\) \{[^}]*\.sk-card[^}]*\}/.exec(css)?.[0];
    expect(seg, '找不到骨架的减少动效块').toBeDefined();
    expect(seg).toContain('animation-duration: 1ms');
  });

  it('拉取失败不清空网格，改用一行说明', () => {
    // 原来两个 catch 都是 innerHTML = ''，会把区块塌回去
    expect(main).not.toMatch(/getElementById\('(blog|nook)PreviewGrid'\)[^;]*\.innerHTML = ''/);
    expect(main.match(/class="sk-fail"/g)?.length, '两个失败分支各一条').toBe(2);
  });

  it('骨架卡不参与卡片的淡入观察器', () => {
    // 观察器按 .card[data-kind="home"] / .skill-chip 选，骨架用了独立的 .sk-card，
    // 因此不会被加上 .fade-in-item 再压成 opacity: 0
    expect(css).not.toMatch(/\.fade-in-item[^{]*\.sk-card/);
    expect(main).not.toContain('.sk-card');
  });
});
