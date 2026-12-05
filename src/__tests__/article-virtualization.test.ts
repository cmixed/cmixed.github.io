import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

/**
 * 文章页不做区块虚拟化（2026-12-05 撤）。
 *
 * 最初给 `.blog-section` 写的是 `content-visibility: auto` + 占位 1000px，
 * 理由听起来成立：省掉屏外区块的渲染。实际问题不在渲染速度，而在**高度估算**：
 * 一篇长文的章节实测 7k–80k px，1000px 的占位小了 8–80 倍，于是文档高度在滚动中
 * 一路长高 —— 最长那篇从 43264 涨到 158716（2.7 倍），滚到第 4 章时一次跳
 * +80592px，滚动条跟着跑。实测滚动全程 CLS 0.6555。
 *
 * 撤掉之后高度全程恒定，CLS 0.3539 →（这一篇剩下的全部来自目录自动展开），
 * 带图那篇直接降到 0.0006；性能不吃亏，domInteractive 反而更早。
 *
 * 这组断言钉三件：
 *   1. `.blog-section` 必须显式 `content-visibility: visible` —— 不写就落回全局
 *      `section { auto }`，等于没撤；
 *   2. 不再出现按常量占位的 contain-intrinsic-size（1000px 那种）；
 *   3. 全局 `section` 仍保留虚拟化（首页的分带区块靠它省渲染，改它要另做验证）。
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

describe('文章页区块：不虚拟化', () => {
  it('.blog-section 显式声明 content-visibility: visible', () => {
    const r = block(tpl, '.blog-section');
    expect(r, '必须写在 .blog-section 里，删掉会落回全局 section 的 auto').toContain(
      'content-visibility: visible'
    );
  });

  it('不再用常量占位撑虚拟化区块', () => {
    // 1000px / 500px 这类常量对 7k–80k 的章节一律偏小，占位越小跳得越狠。
    // 断言前先去掉注释 —— 注释里会引用 `content-visibility: auto` 解释来龙去脉。
    const strip = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(tpl).not.toMatch(/contain-intrinsic-size:\s*auto\s+\d{3,4}px/);
    expect(strip(block(tpl, '.blog-section'))).not.toMatch(/content-visibility:\s*auto/);
  });

  it('全局 section 也不再虚拟化', () => {
    // 2026-12-05 一并撤掉：`#contact` 的真实高度与 600px 的估算差 240px，
    // 滚动过去文档就长高 240px（`pnpm check:cls` 抓出来的）。首页 6 个区块里
    // 4 个早已逐个 opt-out、`.hero` 在首屏必然渲染 —— 全局 auto 只剩副作用。
    const r = block(css, 'section');
    expect(r).not.toContain('content-visibility: auto');
    expect(r).not.toContain('contain-intrinsic-size');
    // 各区块的显式 visible 留着：有人把 auto 加回来时，这些是最后一道兜底
    expect(css).toContain('#about { content-visibility: visible; }');
  });
});
