import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

/**
 * 阅读面板的玻璃材质（2026-11-30 晚，博客文章页与资源详情页共用）。
 *
 * 形制：半透明玻璃底 + 顶部 1px 受光 + 一道从顶边平滑淡到中段、再由底边淡回的
 * 1px 过渡边框；**没有硬描边、没有外发光**（外发光在浅底上读成一圈青雾），
 * 只有一层很淡的落地投影。两主题共用 --glass-* 角色，只换曝光。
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

describe('阅读页的玻璃面板', () => {
  it('两套主题都有玻璃四件套与不透明等效色', () => {
    for (const block of [':root', '[data-theme="light"]']) {
      for (const name of ['--glass-fill', '--glass-rim', '--glass-sheen', '--glass-glow']) {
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

  it('资源详情页复用同一套面板，整盒贴合不外扩', () => {
    expect(rule(HOST)).toContain('--panel-inset: 0');
    const detail = readFileSync(join(ROOT, 'nook', 'template', 'detail.html'), 'utf-8');
    expect(detail, '详情页要进阅读作用域').toContain('<body class="reading">');
    expect(detail, '面板伪元素要定位上下文').toContain('isolation: isolate');
  });

  it('过渡边框：1px 环平滑淡出，无等亮灯带、无外发光', () => {
    const rim = rule(`${HOST}::after`);
    expect(rim).toContain('padding: 1px');
    expect(rim).toContain('mask-composite: exclude');
    expect(rim).toContain('var(--rim-glass) 0%');
    expect(rim).toContain('transparent 42%');
    expect(rim).toContain('transparent 58%');
    // 上下各一段等亮的平直区间会读成两条灯带
    expect(rim).not.toContain('var(--rim-glass) 6%');
    expect(rim).not.toContain('var(--rim-glass) 94%');
    const paper = rule(`${HOST}::before`);
    expect(paper).toContain('border: 0');
    expect(paper).toContain('inset 0 1px 0 var(--sheen-glass)');
    // 外发光是一圈青雾，只留一层很淡的落地投影
    expect(paper).not.toContain('0 0 20px 0 var(--glow-glass)');
    expect(paper).toContain('0 24px 64px -48px var(--glow-glass)');
    expect(paper).not.toContain('box-shadow: none');
    // 不加常驻 backdrop-filter：长文滚动时漂移层会让大面板每帧重栅格化
    expect(paper).not.toContain('backdrop-filter');
    // 顶部呼吸由文章自身 padding 提供，玻璃顶边 = 目录顶边
    expect(rule('body.reading .blog-article')).toContain('padding-top: 2rem');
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
    const toc = rule('body.reading .blog-toc');
    expect(toc).toContain('background-color: var(--surface-glass)');
    expect(toc).toContain('0 0 16px -4px var(--glow-glass)');
    expect(toc, '浅色下等亮硬边会读成灰圈').not.toContain('0 0 0 1px var(--rim-glass)');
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
