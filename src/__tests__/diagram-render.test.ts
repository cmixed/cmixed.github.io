import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

/**
 * 图表的渲染链护栏（2026-12-09，Mermaid 代码块改由 pele 出内联 SVG）。
 *
 * 这条链上踩过 / 差点踩到的四个坑，都能在源码层静态识别：
 *
 *   1. 又跑回 mmdc 那套：每张图起一次 Chromium、浅深各出一张 AVIF，
 *      换来 173 个传递依赖和「两张图里有一张永远不会显示」；
 *   2. 内联 SVG 的 id 是全局的 —— 同一页两张图共用 `defs` / `marker`，
 *      后渲染的那张会把前一张的箭头改掉；
 *   3. SVG 不带 width / height 就退回 0 高占位，正文往下跳（CLS）；
 *   4. 配色从 token 跑掉：图里写死一个色号，浅色主题下就再也读不清。
 *
 * 图本身长什么样只能靠眼睛（构建后用 `pnpm blog` 的产物逐主题截图核对），
 * 这里钉的是**结构**。
 */
const ROOT = join(import.meta.dirname, '..', '..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf-8');
const stripComments = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, '');

const buildTs = read('blog/build.ts');
const postHtml = read('blog/template/post.html');
const pkg = JSON.parse(read('package.json')) as {
  devDependencies: Record<string, string>;
};

describe('图表：构建期渲染链', () => {
  it('用 pele，不再有 mmdc / mermaid-cache 那套', () => {
    expect(buildTs).toMatch(/from 'pele'/);
    const clean = stripComments(buildTs);
    expect(clean).not.toMatch(/\bmmdc\b/);
    expect(clean).not.toMatch(/mermaid-cache/);
    expect(clean).not.toMatch(/puppeteer-config/);
    expect(clean).not.toMatch(/renderMermaid/);
  });

  it('依赖里没有 mermaid / mermaid-cli，pele 是直接依赖', () => {
    expect(Object.keys(pkg.devDependencies)).not.toContain('mermaid');
    expect(Object.keys(pkg.devDependencies)).not.toContain('@mermaid-js/mermaid-cli');
    expect(pkg.devDependencies.pele).toBeTruthy();
  });

  it('每一张图都带独立 idPrefix，同页两张图不会互相覆盖 defs', () => {
    // 前缀取自源码 hash：同一段源码重复出现时仍共用同一前缀（渲染结果也完全一致）
    expect(buildTs).toMatch(/idPrefix:\s*`dg-\$\{hash\}`/);
  });

  it('渲染失败退回源码块，而不是空占位', () => {
    expect(buildTs).toMatch(/instanceof PeleError/);
    expect(buildTs).toMatch(/<pre><code class="language-mermaid">/);
  });
});

describe('图表：样式与主题', () => {
  const cleanPost = stripComments(postHtml);

  it('角标内容取渲染器报出的图种，而不是写死 mermaid', () => {
    expect(cleanPost).toMatch(/\.diagram-block::before\s*\{[^}]*content:\s*attr\(data-type\)/);
  });

  it('浅深两套主题的 switch-img 写法已撤', () => {
    expect(cleanPost).not.toMatch(/mermaid-img/);
    expect(cleanPost).not.toMatch(/mermaid-diagram/);
  });

  it('--pele-* 全部指向站点 token，图里不许出现写死的颜色', () => {
    const rule = cleanPost.match(/\.diagram-block \.pele\s*\{([^}]*)\}/);
    expect(rule).not.toBeNull();
    const body = rule![1];
    const vars = [...body.matchAll(/(--pele-[a-z-]+):\s*([^;]+);/g)];
    expect(vars.length).toBeGreaterThanOrEqual(6);
    for (const [, name, value] of vars) {
      expect(value.trim(), `${name} 必须是 var(--…)`).toMatch(/^var\(--[a-z-]+\)$/);
    }
    // 字体不写死：不设 --pele-font 时 pele 沿用容器字体，图里的字与正文同栈
    expect(body).not.toMatch(/--pele-font/);
  });
});

describe('图表：构建产物', () => {
  const blogDir = join(ROOT, 'dist', 'blog');
  const hasDist = existsSync(blogDir);
  const articles = hasDist
    ? readdirSync(blogDir).filter(
        (f) => f.endsWith('.html') && f !== 'index.html' && f !== '404.html'
      )
    : [];

  it.skipIf(!hasDist)('每张图都是带尺寸的内联 SVG（不撑高文档、不产生图片请求）', () => {
    let diagrams = 0;
    for (const file of articles) {
      const html = readFileSync(join(blogDir, file), 'utf-8');
      for (const block of html.matchAll(/<div class="diagram-block"[^>]*>([\s\S]*?)<\/div>/g)) {
        diagrams++;
        const svg = block[1];
        expect(svg, `${file} 的图表块里不是 SVG`).toMatch(/^<svg[^>]*class="pele/);
        expect(svg, `${file} 的 SVG 缺 width`).toMatch(/\swidth="\d+"/);
        expect(svg, `${file} 的 SVG 缺 height`).toMatch(/\sheight="\d+"/);
        expect(svg, `${file} 的 SVG 缺 viewBox`).toMatch(/viewBox="0 0 \d+ \d+"/);
        expect(svg, `${file} 仍在引用 AVIF 位图`).not.toMatch(/mermaid\//);
      }
    }
    expect(diagrams).toBeGreaterThan(0);
  });

  it.skipIf(!hasDist)('内联 SVG 的 id 在整页内唯一', () => {
    for (const file of articles) {
      const html = readFileSync(join(blogDir, file), 'utf-8');
      const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
      const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
      expect(dupes, `${file} 有重复 id`).toEqual([]);
    }
  });
});
