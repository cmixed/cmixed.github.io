import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

/**
 * 文章阅读页的暖纸面（2026-11-30）。
 *
 * 纸面只包住 `.blog-article`（标题 → 正文 → 上下篇）：用伪元素向外扩一圈，
 * **正文列宽不变**；导航 / 目录 / 坞 / 页脚仍在纸外，保持青绿 Mica。
 * 纸内文字用暖墨，链接仍是 `--primary-text`（青绿 = 可操作）。
 * 这里钉住：token 两套主题齐备、纸内文字过 AA、纸面 glass 组件使用暖变量、
 * 纸内代码 / 表格 / 引用不再露出冷色底。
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

describe('文章阅读页的暖纸面', () => {
  it('两套主题都有纸面、暖墨与纸内控件面', () => {
    for (const block of [':root', '[data-theme="light"]']) {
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
      expect(token(block, '--read-paper-rim')).toMatch(/^rgba\(/);
      expect(token(block, '--read-zebra')).toMatch(/^rgba\(/);
    }
  });

  it('纸内暖墨对纸面 / 抬升面都过 AA（≥ 4.5）', () => {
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

  it('纸面只包住 .blog-article：伪元素外扩，列宽不变', () => {
    const paper = rule('body.reading .blog-article::before');
    expect(paper).toContain('content:');
    expect(paper).toContain('position: absolute');
    expect(paper).toContain('inset:');
    expect(paper).toContain('background-color: var(--read-paper)');
    // 没有不带 body.reading 的全局纸面
    expect(flat).not.toMatch(/(?<!body\.reading )\.blog-article::before \{/);
  });

  it('纸面柔和且与目录顶边对齐：不画边框 / 硬影，顶部不外扩', () => {
    const paper = rule('body.reading .blog-article::before');
    expect(paper).toContain('border: 0');
    expect(paper).toContain('box-shadow: none');
    expect(paper).toContain('inset: 0 -1.5rem -2rem');
    // 顶部呼吸改由文章自身 padding 提供，纸面顶边 = 目录顶边
    expect(rule('body.reading .blog-article')).toContain('padding-top: 2rem');
  });

  it('森林木质：文内标签是木片，目录是木搁板，当前项仍青绿指路', () => {
    const article = rule('body.reading .blog-article');
    expect(article).toContain('--chip-plate: var(--warm-dim)');
    expect(article).toContain('--mica-chip-text: var(--read-ink-dim)');
    const toc = rule('body.reading .blog-toc');
    expect(toc).toContain('background-color: var(--read-raised)');
    expect(toc).toContain('--text-dim: var(--read-ink-dim)');
    // 目录不覆盖 --primary：当前项 / 链接仍走青绿（路标），不随木面变暖
    expect(toc).not.toContain('--primary:');
  });

  it('纸内组件换暖：代码底（含 hljs）、表头、斑马行、引用线', () => {
    expect(rule('body.reading .blog-article')).toContain(
      '--code-surface: var(--read-code-surface)'
    );
    expect(rule('body.reading .blog-article')).toContain('--bg-secondary: var(--read-raised)');
    expect(rule('body.reading .md-body .hljs')).toContain('var(--read-code-surface)');
    expect(rule('body.reading .md-body tr:nth-child(even)')).toContain('var(--read-zebra)');
    expect(rule('body.reading .md-body blockquote')).toContain('var(--warm-text)');
  });

  it('链接仍是青绿：纸内可操作项不跟着暖', () => {
    expect(rule('.md-body a')).toContain('var(--primary-text)');
  });
});
