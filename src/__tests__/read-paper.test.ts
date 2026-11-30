import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

/**
 * 文章阅读页的玻璃面板（2026-11-30 晚）。
 *
 * 形制：半透明玻璃底 + 顶部 1px 受光 + 上下亮、中段淡出的渐变边框 + 向外柔光，
 * 没有硬描边也没有硬投影；两主题共用 --glass-* 角色，只换曝光。
 * 域只覆盖角色（--ink-* / --line / --surface-code），不改色板；
 * 导航 / 坞 / 页脚仍在玻璃之外，正文列宽 64 / 80 字不变。
 */
const ROOT = join(import.meta.dirname, '..', '..');
const css = readFileSync(join(ROOT, 'src', 'style.css'), 'utf-8').replace(/\/\*[\s\S]*?\*\//g, '');
const flat = css.replace(/\s+/g, ' ');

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

describe('文章阅读页的玻璃面板', () => {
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

  it('面板只包住 .blog-article：伪元素外扩，列宽不变', () => {
    const paper = rule('body.reading .blog-article::before');
    expect(paper).toContain('position: absolute');
    expect(paper).toContain('inset: 0 -1.5rem -2rem');
    expect(paper).toContain('background-color: var(--surface-glass)');
    expect(flat).not.toMatch(/(?<!body\.reading )\.blog-article::before \{/);
  });

  it('光影过渡边框：2px 环用 mask 挖出来，上下亮中段淡出，无硬边 / 硬影', () => {
    const rim = rule('body.reading .blog-article::after');
    expect(rim).toContain('padding: 2px');
    expect(rim).toContain('mask-composite: exclude');
    expect(rim).toContain('linear-gradient(');
    expect(rim).toContain('var(--rim-glass)');
    const paper = rule('body.reading .blog-article::before');
    expect(paper).toContain('border: 0');
    expect(paper).toContain('inset 0 1px 0 var(--sheen-glass)');
    expect(paper).toContain('0 0 20px 0 var(--glow-glass)');
    expect(paper).not.toContain('box-shadow: none');
    // 不加常驻 backdrop-filter：长文滚动时漂移层会让大面板每帧重栅格化
    expect(paper).not.toContain('backdrop-filter');
    // 顶部呼吸由文章自身 padding 提供，玻璃顶边 = 目录顶边
    expect(rule('body.reading .blog-article')).toContain('padding-top: 2rem');
  });

  it('域只覆盖角色，不改色板；链接 / 当前项仍青绿指路', () => {
    const article = rule('body.reading .blog-article');
    for (const name of ['--ink-1', '--ink-2', '--ink-3', '--line', '--surface-code']) {
      expect(article, `缺少角色 ${name}`).toContain(`${name}: var(--read-`);
    }
    for (const stale of ['--text:', '--chip-plate:', '--border:', '--code-surface:']) {
      expect(article, `域仍在覆盖色板 ${stale}`).not.toContain(stale);
    }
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
