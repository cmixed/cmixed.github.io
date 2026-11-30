import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

/**
 * 强调色收成一套（2026-11-30）。
 *
 * 冷蓝当时只服务「取走」（下载 / 复制），但日期块统一青绿之后，冷蓝只剩
 * 复制与坞里的一颗下载键 —— 为了两个小动作维护一整套色板 + 角色 + 对比度
 * 测试，收益已经小于成本。现在全站只有青绿一套强调：动作靠图标、文字和
 * hover 表达，不再靠第二种色相。
 *
 * 这里钉的是「删干净」：色板与角色层不能再出现 --cool-*，组件也不能再
 * 用第二强调；日期 / 标签仍只读角色 token。
 */
const ROOT = join(import.meta.dirname, '..', '..');
const css = readFileSync(join(ROOT, 'src/style.css'), 'utf-8');
const flat = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ');

function rule(selector: string): string {
  const start = flat.indexOf(`${selector} {`);
  expect(start, `找不到选择器 ${selector}`).toBeGreaterThan(-1);
  return flat.slice(start, flat.indexOf('}', start));
}

describe('强调色只有一套', () => {
  it('色板、角色层、组件区都不再有第二强调 token', () => {
    expect(css).not.toMatch(/--cool-/);
    expect(css).not.toMatch(/--ink-cool|--wash-cool/);
  });

  it('复制与下载不再换色相：动作交给图标 / 文案 / hover', () => {
    expect(flat).not.toContain('.contact-action[data-copy] {');
    expect(flat).not.toContain('.fab-dock-btn[download] {');
    // 复制、打开、已复制都走同一套青绿反馈
    expect(rule('.contact-action:hover')).toContain('var(--ink-accent)');
    expect(rule('.contact-action.is-copied')).toContain('var(--ink-accent)');
  });

  it('日期与标签仍只读角色 token，不绕过角色层', () => {
    for (const selector of ['.card-tag--time', '.card-attr']) {
      const body = rule(selector);
      expect(body, selector).not.toContain('var(--cool-');
      expect(body, selector).not.toContain('var(--accent-');
    }
  });
});
