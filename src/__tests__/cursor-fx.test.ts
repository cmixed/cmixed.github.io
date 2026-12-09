import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

/**
 * 指针特效的回归防线（2026-12-09 从零重写）。
 *
 * 新方案不再用 canvas：光核 / 余晖 / 速度尾迹 / 点击脉冲都是 fixed DOM 小元素，
 * 只写 transform / opacity；卡片受光也改成独立覆盖层，不再写 --mx/--my 重绘整卡背景。
 * 这组断言钉住「没有退回 canvas」「深浅只靠 token」「触屏 / 减少动效降级」三条。
 */
const ROOT = join(import.meta.dirname, '..', '..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf-8');
const cursor = read('src/client/cursor.ts');
const cursorCode = cursor.replace(/\/\*[\s\S]*?\*\//g, '');
const css = read('src/style.css');
const card = read('src/lib/card.ts');
const page404 = read('public/404.html');

describe('指针特效', () => {
  it('不再创建 canvas：四层都是 DOM 元素', () => {
    expect(cursorCode).not.toContain("createElement('canvas')");
    expect(cursorCode).not.toContain('getContext');
    expect(cursorCode).not.toContain('clearRect');
    for (const name of ['fx-core', 'fx-afterglow', 'fx-streak', 'fx-pulse']) {
      expect(cursor, `缺少 ${name}`).toContain(name);
    }
    expect(css).toContain('.fx-core');
    expect(css).toContain('.fx-afterglow');
    expect(css).toContain('.fx-streak');
    expect(css).toContain('.fx-pulse');
    expect(page404).toContain('.fx-core');
    // 旧 canvas 层彻底删除
    expect(css).not.toContain('.fx-layer');
    expect(page404).not.toContain('.fx-layer');
  });

  it('只写 transform / opacity，不读 data-theme、不每帧读 computed style', () => {
    expect(cursor).not.toContain("getAttribute('data-theme')");
    expect(cursor).not.toContain('getComputedStyle');
    expect(cursor).toContain('style.transform');
    expect(cursor).toContain('style.opacity');
    // 颜色由 CSS 从 --fx-* 消费；深浅各一套 token
    for (const name of ['--fx-core-rgb', '--fx-after-rgb', '--fx-pulse-rgb', '--fx-surface-rgb']) {
      expect(css, `缺少 ${name}`).toContain(name);
    }
    expect(css).toMatch(/:root \{[\s\S]*?--fx-core-rgb:/);
    expect(css).toMatch(/\[data-theme="light"\][\s\S]*?--fx-core-rgb:/);
  });

  it('速度尾迹只在快速移动时出现，点击脉冲播完即删', () => {
    expect(cursor).toContain('STREAK_MIN_SPEED');
    expect(cursor).toContain('STREAK_LEN');
    expect(cursor).toContain('STREAK_LEN / 2');
    expect(cursor).toContain('setTimeout(hideStreak, 80)');
    // 元素中心先被 margin 移到原点，JS 再把中心放到指针后方半条尾迹 → 右端正好在指针上
    expect(css).toContain('margin-left: calc(var(--fx-streak-len) / -2)');
    expect(cursor).toContain("anim.addEventListener('finish', done)");
    expect(cursor).toContain('PULSE_MAX = 3');
  });

  it('卡片受光走独立覆盖层，渲染器统一输出 .card-glare', () => {
    expect(card).toContain('card-glare');
    expect(card).toContain('card-glare-dot');
    expect(css).toContain('.card-glare');
    expect(css).toContain('.card-glare-dot');
    expect(cursorCode).not.toContain('--mx');
    expect(cursorCode).not.toContain('--glare');
    // 旧背景图追光层已删
    expect(css).not.toContain('--mica-glare');
    expect(css).not.toContain('@property --glare');
  });

  it('触屏只留点击脉冲，减少动效时整层不出现', () => {
    expect(cursor).toContain("matchMedia('(hover: hover) and (pointer: fine)')");
    expect(css).toContain('@media (hover: none), (pointer: coarse)');
    expect(css).toContain(
      '.fx-core,\n    .fx-afterglow,\n    .fx-streak {\n        display: none;'
    );
    expect(css).toMatch(/prefers-reduced-motion: reduce[\s\S]*?\.fx \{ display: none; \}/);
    expect(page404).toContain('.fx { display: none; }');
  });
});
