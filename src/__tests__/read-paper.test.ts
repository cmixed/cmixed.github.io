import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

/**
 * 阅读面板的玻璃材质（2026-11-30 晚，博客文章页与资源详情页共用）。
 *
 * 形制：半透明玻璃底 + 顶部受光，边缘**不发光、不画边框**，只靠纵向明暗过渡
 * 收口。正文取更暗的一档（--glass-fill），目录取更浅的一档（--glass-fill-toc），
 * 同一屏里靠明度分出「纸面」与「搁板」。两主题共用 --glass-* 角色，只换曝光。
 * 域只覆盖角色（--ink-* / --line / --surface-code），不改色板；
 * 导航 / 坞 / 页脚仍在玻璃之外，正文列宽 64 / 80 字不变。
 */
const ROOT = join(import.meta.dirname, '..', '..');
const css = readFileSync(join(ROOT, 'src', 'style.css'), 'utf-8').replace(/\/\*[\s\S]*?\*\//g, '');
const flat = css.replace(/\s+/g, ' ');
const HOST = 'body.reading :is(.blog-article, .nook-detail)';

function token(selector: string, name: string): string {
  const start = flat.indexOf(`${selector} {`);
  expect(start, `找不到 ${selector}`).toBeGreaterThan(-1);
  const block = flat.slice(start, flat.indexOf('}', start));
  const match = new RegExp(`${name}:\\s*([^;]+);`).exec(block);
  expect(match, `${selector} 缺少 ${name}`).not.toBeNull();
  return (match as RegExpExecArray)[1].trim();
}

function rule(selector: string): string {
  const start = flat.indexOf(`${selector} {`);
  expect(start, `找不到选择器 ${selector}`).toBeGreaterThan(-1);
  return flat.slice(start, flat.indexOf('}', start));
}

function luminance(hex: string): number {
  const [r, g, b] = hex
    .replace('#', '')
    .match(/../g)!
    .map((part) => parseInt(part, 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function hexRgb(hex: string): [number, number, number] {
  return hex
    .replace('#', '')
    .match(/../g)!
    .map((part) => parseInt(part, 16)) as [number, number, number];
}

function rgba(value: string): [number, number, number, number] {
  const parts = value
    .replace(/rgba?\(|\)/g, '')
    .split(',')
    .map((part) => parseFloat(part.trim()));
  return [parts[0], parts[1], parts[2], parts[3] ?? 1];
}

/** 半透明玻璃压在页面底色上的实际颜色，用来比较「目录比正文浅」。 */
function composite(value: string, base: string): [number, number, number] {
  const [r, g, b, a] = rgba(value);
  const bg = hexRgb(base);
  return [
    Math.round(r * a + bg[0] * (1 - a)),
    Math.round(g * a + bg[1] * (1 - a)),
    Math.round(b * a + bg[2] * (1 - a)),
  ];
}

function rgbLuminance(rgb: [number, number, number]): number {
  const [r, g, b] = rgb
    .map((value) => value / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

describe('阅读页的玻璃面板', () => {
  it('两套主题都有玻璃四件套与不透明等效色', () => {
    for (const block of [':root', '[data-theme="light"]']) {
      for (const name of [
        '--glass-fill',
        '--glass-fill-toc',
        '--glass-rim',
        '--glass-sheen',
        '--glass-glow',
      ]) {
        expect(token(block, name), `${block} ${name}`).toMatch(/^rgba\(/);
      }
      for (const name of [
        '--read-paper',
        '--read-ink',
        '--read-ink-dim',
        '--read-muted',
        '--read-code-surface',
        '--read-raised',
      ]) {
        expect(token(block, name), `${block} ${name}`).toMatch(/^#[0-9a-f]{6}$/i);
      }
    }
  });

  it('玻璃上的三档文字对不透明等效色都过 AA（≥ 4.5）', () => {
    const pairs = [
      [':root', '--read-ink', '--read-paper'],
      [':root', '--read-ink-dim', '--read-paper'],
      [':root', '--read-muted', '--read-paper'],
      [':root', '--read-muted', '--read-raised'],
      ['[data-theme="light"]', '--read-ink', '--read-paper'],
      ['[data-theme="light"]', '--read-ink-dim', '--read-paper'],
      ['[data-theme="light"]', '--read-muted', '--read-paper'],
      ['[data-theme="light"]', '--read-muted', '--read-raised'],
    ] as const;
    for (const [block, fg, bg] of pairs) {
      expect(
        contrast(token(block, fg), token(block, bg)),
        `${block} ${fg} on ${bg}`
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('博客面板只包住 .blog-article：伪元素外扩，列宽不变', () => {
    const paper = rule(`${HOST}::before`);
    expect(paper).toContain('position: absolute');
    expect(paper).toContain('inset: var(--panel-inset, 0)');
    expect(paper).toContain('background-color: var(--surface-glass)');
    // 外扩量只在博客这一支出现，详情页贴盒子
    const blog = rule('body.reading .blog-article');
    expect(blog).toContain('--panel-inset: 0 -1.5rem -2rem');
    expect(flat).not.toMatch(/(?<!body\.reading )\.blog-article::before \{/);
  });

  it('资源详情页复用同一套面板，整盒贴合不外扩，并让出导航间距', () => {
    expect(rule(HOST)).toContain('--panel-inset: 0');
    const detail = readFileSync(join(ROOT, 'nook', 'template', 'detail.html'), 'utf-8');
    expect(detail, '详情页要进阅读作用域').toContain('<body class="reading">');
    expect(detail, '面板伪元素要定位上下文').toContain('isolation: isolate');
    // 详情页整盒就是面板：博客的 3rem 由 .blog-article-layout 给，这里必须自己给，
    // 否则面板顶边会贴着 sticky 导航（实测 top: 58 = 导航底边）。
    // 现在两处都读同一个呼吸线 --read-gap（默认 3rem），不再各自写死一个数。
    const nook = rule('body.reading .nook-detail');
    expect(nook).toContain('margin: var(--read-gap) auto');
    expect(nook).toContain('padding-top: 2rem');
    expect(flat, '呼吸线要有兜底定义').toMatch(/--read-gap:\s*3rem/);
  });

  it('边缘不发光、不画边框，只有顶部受光向下的明暗过渡', () => {
    const paper = rule(`${HOST}::before`);
    expect(paper).toContain('background-color: var(--surface-glass)');
    expect(paper).toContain('linear-gradient(180deg, var(--sheen-glass), transparent 140px)');
    expect(paper).toContain('border: 0');
    expect(paper).toContain('box-shadow: none');
    // 外发光和 1px 渐变环都已撤掉
    expect(paper).not.toContain('var(--glow-glass)');
    expect(flat).not.toContain(`${HOST}::after {`);
    // 不加常驻 backdrop-filter：长文滚动时漂移层会让大面板每帧重栅格化
    expect(paper).not.toContain('backdrop-filter');
    // 顶部呼吸由文章自身 padding 提供，玻璃顶边 = 目录顶边
    expect(rule('body.reading .blog-article')).toContain('padding-top: 2rem');
  });

  it('目录比正文浅：两套主题实际压到底色上都更亮', () => {
    for (const block of [':root', '[data-theme="light"]']) {
      const bg = token(block, '--bg');
      const body = composite(token(block, '--glass-fill'), bg);
      const toc = composite(token(block, '--glass-fill-toc'), bg);
      expect(
        rgbLuminance(toc),
        `${block} 的目录玻璃应比正文浅（正文 ${body.join(',')} / 目录 ${toc.join(',')}）`
      ).toBeGreaterThan(rgbLuminance(body));
    }
  });

  it('玻璃保持通透：正文 alpha 暗 ≤ 0.66、浅 ≤ 0.50，且不再叠径向光池', () => {
    expect(rgba(token(':root', '--glass-fill'))[3]).toBeLessThanOrEqual(0.66);
    expect(rgba(token('[data-theme="light"]', '--glass-fill'))[3]).toBeLessThanOrEqual(0.5);
    // 顶部受光只留一条纵向渐变，避免再叠一层把面板糊回「脏」
    const paper = rule(`${HOST}::before`);
    expect(paper).toContain('linear-gradient(180deg, var(--sheen-glass), transparent 140px)');
    expect(paper).not.toContain('radial-gradient(120% 80%');
  });

  it('域只覆盖角色，不改色板；链接 / 当前项仍青绿指路', () => {
    const host = rule(HOST);
    for (const name of ['--ink-1', '--ink-2', '--ink-3', '--line', '--surface-code']) {
      expect(host, `缺少角色 ${name}`).toContain(`${name}: var(--read-`);
    }
    for (const stale of ['--text:', '--chip-plate:', '--border:', '--code-surface:']) {
      expect(host, `域仍在覆盖色板 ${stale}`).not.toContain(stale);
    }
    // 详情页正文仍读角色，不直读色板
    const content = rule('body.reading .nook-detail-content');
    expect(content).toContain('var(--ink-2)');
    const toc = rule('body.reading :is(.blog-toc, .nook-related)');
    expect(toc).toContain('background-color: var(--surface-glass-toc)');
    expect(toc).toContain('box-shadow: none');
    expect(toc, '目录不再发光').not.toContain('var(--glow-glass)');
    expect(toc, '浅色下等亮硬边会读成灰圈').not.toContain('var(--rim-glass) 0 0 0 1px');
    expect(toc, '模板内联的整圈 border 要用透明色抵消').toContain('border-color: transparent');
    expect(toc, '目录不该把主强调也换掉').not.toContain('--primary:');
    expect(rule('body.reading .md-body blockquote')).toContain('var(--ink-accent)');
  });

  it('纸内组件读角色：代码底、斑马行、引用线', () => {
    expect(rule('body.reading .md-body .hljs')).toContain('var(--surface-code)');
    expect(rule('body.reading .md-body tr:nth-child(even)')).toContain('var(--wash-page)');
    expect(rule('body.reading .md-body hr')).toContain('var(--line)');
    expect(rule('body.reading .md-body')).toContain('var(--ink-2)');
  });
});
