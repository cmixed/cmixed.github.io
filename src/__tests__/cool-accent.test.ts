import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

/**
 * 第二强调（冷蓝）的回归防线（2026-11-30）。
 *
 * 冷蓝只表达「取走」：文件型资源下载、复制邮箱。分类是属性，保持中性。
 * 选中、导航当前页、网站型与非下载的时间块必须仍是青绿 —— 这条边界一破，
 * 用户就失去「看到青绿 = 可操作 / 已选中」的直觉。颜色值本身也要过 AA：
 * 冷蓝字压在底色 / 面板上 ≥ 4.5，近白字压在冷蓝实心上 ≥ 4.5。
 */
const ROOT = join(import.meta.dirname, '..', '..');
const css = readFileSync(join(ROOT, 'src', 'style.css'), 'utf-8').replace(/\/\*[\s\S]*?\*\//g, '');
/** 压平空白后再找选择器：组合选择器在源文件里是换行写的。 */
const flat = css.replace(/\s+/g, ' ');

function rule(selector: string): string {
  const start = flat.indexOf(`${selector} {`);
  expect(start, `找不到选择器 ${selector}`).toBeGreaterThan(-1);
  return flat.slice(start, flat.indexOf('}', start));
}

function token(selector: string, name: string): string {
  const start = flat.indexOf(`${selector} {`);
  const block = flat.slice(start, flat.indexOf('}', start));
  const match = new RegExp(`${name}:\\s*([^;]+);`).exec(block);
  expect(match, `${selector} 缺少 ${name}`).not.toBeNull();
  return (match as RegExpExecArray)[1].trim();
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

describe('第二强调（冷蓝）的 token', () => {
  it('两套主题各有一套完整的冷蓝，且使用不透明前景 / 实心', () => {
    for (const block of [':root', '[data-theme="light"]']) {
      for (const name of ['--cool-text', '--cool-solid', '--cool-top', '--cool-ink']) {
        expect(token(block, name), `${block} ${name}`).toMatch(/^#[0-9a-f]{6}$/i);
      }
      expect(token(block, '--cool-dim')).toMatch(/^rgba\(/);
      expect(token(block, '--cool-fill')).toContain('linear-gradient');
    }
  });

  it('冷蓝字对底色 / 面板、近白字对冷蓝实心都过 AA（≥ 4.5）', () => {
    const pairs = [
      [':root', '--cool-text', '--bg'],
      [':root', '--cool-text', '--bg-card'],
      [':root', '--cool-ink', '--cool-solid'],
      [':root', '--cool-ink', '--cool-top'],
      ['[data-theme="light"]', '--cool-text', '--bg'],
      ['[data-theme="light"]', '--cool-text', '--bg-card'],
      ['[data-theme="light"]', '--cool-ink', '--cool-solid'],
      ['[data-theme="light"]', '--cool-ink', '--cool-top'],
    ] as const;
    for (const [block, fg, bg] of pairs) {
      const ratio = contrast(token(block, fg), token(block, bg));
      expect(ratio, `${block} ${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('冷蓝的使用边界', () => {
  it('日期不换色相：信息型淡青、动作型实心青，下载/网站同一支', () => {
    // 日期是时间轴，不再做第二强调：两档深度都由青绿系承担
    expect(rule('.card-tag--time')).toContain('background: var(--stamp-soft-fill)');
    expect(rule('.card-tag--time')).toContain('color: var(--stamp-soft-ink)');
    expect(rule('.card-tag--time.card-tag--action')).toContain('background: var(--stamp-fill)');
    // 旧的「下载日期换冷蓝」覆盖块已删除
    expect(flat).not.toContain(".card-tag--action[data-download='1']");
    expect(flat).not.toContain(".card[data-kind='nook']");
  });

  it('角标与详情页分类标签都中性；冷蓝只给「取走」', () => {
    expect(rule('.card-attr')).toContain('var(--badge-body)');
    expect(rule('.card-attr')).toContain('var(--badge-ink)');
    expect(flat).toContain('--badge-body: var(--chip-plate)');
    expect(flat).toContain('--badge-ink: var(--text-muted)');
    // 分类是「属性」，不单独上第二强调：不再有 .nook-detail-category 的冷蓝覆盖块
    expect(flat).not.toContain('.nook-detail-category {');
    // 分类标签与文章标签共用同一份中性材质
    expect(
      rule(
        '.card-tag, .card-popover-tags span, .nook-detail-category, .blog-article-tags .tag, .tag'
      )
    ).toContain('var(--chip-plate)');
  });

  it('单一来源：组件只读角色 token，冷蓝只在动作映射处接线', () => {
    for (const selector of ['.card-tag--time', '.card-attr']) {
      const body = rule(selector);
      expect(body, selector).not.toContain('var(--cool-');
      expect(body, selector).not.toContain('var(--accent-');
    }
    expect(rule('.card-tag--time.card-tag--action')).toContain('background: var(--stamp-fill)');
  });

  it('复制按钮用冷蓝，「打开」仍走青绿 hover', () => {
    expect(rule('.contact-action[data-copy]')).toContain('var(--ink-cool)');
    expect(rule('.contact-action[data-copy]:hover')).toContain('var(--wash-cool)');
    expect(rule('.contact-action:hover')).toContain('var(--ink-accent)');
  });

  it('资源详情的下载坞键用冷蓝，当前页 / 普通坞键仍是青绿', () => {
    expect(rule('.fab-dock-btn[download]')).toContain('var(--ink-cool)');
    expect(rule('.fab-dock-btn.is-current')).toContain('var(--ink-accent)');
    expect(rule('.fab-dock-btn:hover, .fab-dock-btn:focus-visible')).toContain('var(--ink-accent)');
  });
});
