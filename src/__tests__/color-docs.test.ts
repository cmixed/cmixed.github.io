import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

/**
 * 色板文档、主站 token、404 独立页三处必须讲同一套颜色。
 *
 * 这里不重复「哪个色好看」，只钉三件事：
 * 1. CSS 里的每个颜色 token 都在 docs/colors.md 里，且两个主题的值逐字一致；
 * 2. 文档里没有 CSS 已删掉的 token（删除要同步删文档）；
 * 3. public/404.html 手抄的暗色子集与 :root 一致（它是独立页，只能抄）。
 *
 * 改色时正确顺序：改 style.css → `pnpm run color-docs` → `pnpm test`。
 */
const ROOT = join(import.meta.dirname, '..', '..');
const css = readFileSync(join(ROOT, 'src/style.css'), 'utf-8');
const doc = readFileSync(join(ROOT, 'docs/colors.md'), 'utf-8');
const p404 = readFileSync(join(ROOT, 'public/404.html'), 'utf-8');

function blockOf(text: string, startPat: string): string {
  const i = text.indexOf(startPat);
  expect(i, `找不到 ${startPat}`).toBeGreaterThan(-1);
  const open = text.indexOf('{', i);
  let depth = 0;
  let k = open;
  for (; k < text.length; k += 1) {
    if (text[k] === '{') depth += 1;
    else if (text[k] === '}') {
      depth -= 1;
      if (depth === 0) break;
    }
  }
  return text.slice(open + 1, k);
}

function parseTokens(text: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const m of text.matchAll(/^\s*(--[a-z0-9-]+)\s*:\s*([^;]+);/gm)) map.set(m[1], m[2].trim());
  return map;
}

const DARK = parseTokens(blockOf(css, ':root {'));
const LIGHT = parseTokens(blockOf(css, '[data-theme="light"] {'));
const isColor = (v: string): boolean =>
  v.includes('#') || v.includes('rgba(') || v.includes('linear-gradient') || v.startsWith('0 1px');

/** 文档表格行：| `--token` | `dark` | `light` | 用途 | */
const rows = [...doc.matchAll(/^\| `(--[a-z0-9-]+)` \| `([^`]+)` \| `([^`]+)` \|/gm)].map((m) => ({
  token: m[1],
  dark: m[2].trim(),
  light: m[3].trim(),
}));

describe('色板文档与 CSS 同步', () => {
  it('CSS 里每个颜色 token 都写进了文档', () => {
    const documented = new Set(rows.map((r) => r.token));
    const missing = [...DARK.keys()].filter(
      (k) => isColor(DARK.get(k) ?? '') && !documented.has(k)
    );
    expect(missing, `未写进 docs/colors.md：${missing.join(', ')}`).toEqual([]);
  });

  it('文档里的每个 token 在 CSS 里仍存在', () => {
    expect(rows.length).toBeGreaterThan(60);
    const extra = rows.filter((r) => !DARK.has(r.token)).map((r) => r.token);
    expect(extra, `CSS 已删除但文档还留着：${extra.join(', ')}`).toEqual([]);
  });

  it('两个主题的色值与文档逐字一致', () => {
    for (const r of rows) {
      expect(DARK.get(r.token), `${r.token} 深色`).toBe(r.dark);
      // `—` 表示浅色沿用 :root，不要求 LIGHT 里有同名定义
      if (r.light !== '—') expect(LIGHT.get(r.token), `${r.token} 浅色`).toBe(r.light);
      else expect(LIGHT.has(r.token), `${r.token} 标了 — 但浅色另有定义`).toBe(false);
    }
  });

  it('浅色的「受光」不再用纯白（wash-2 是刻意的中性层，除外）', () => {
    const pureWhite = /^rgba\(255,\s*255,\s*255/;
    const offenders = [...LIGHT.entries()]
      .filter(([k, v]) => k !== '--mica-wash-2' && pureWhite.test(v))
      .map(([k, v]) => `${k}=${v}`);
    expect(offenders, `浅色仍用纯白：${offenders.join(', ')}`).toEqual([]);
  });

  it('组件区不再手写纯白文字色（压在实心块上一律用 --accent-ink）', () => {
    // 只查「文字色」：mask 的黑、遮罩的 rgba(0,0,0) 与白色柔光属于光影，不是调色板。
    const strayWhite = css.match(/color:\s*(?:#fff\b|#ffffff\b|rgba\(255,\s*255,\s*255)/g) ?? [];
    expect(strayWhite, `组件区仍有纯白文字：${strayWhite.join(', ')}`).toEqual([]);
  });
});

describe('404 独立页的暗色子集', () => {
  const p404Tokens = parseTokens(blockOf(p404, ':root {'));

  it('抄过去的每个 token 都与 :root 一致', () => {
    const drift = [...p404Tokens.entries()]
      .filter(([k, v]) => DARK.has(k) && DARK.get(k) !== v)
      .map(([k, v]) => `${k}: 404=${v} / :root=${DARK.get(k)}`);
    expect(drift, `404 与主站漂移：${drift.join('; ')}`).toEqual([]);
  });

  it('至少覆盖了 404 页真正用到的那批 token', () => {
    // 防止有人把 404 的 :root 整块删掉、页面退回浏览器默认
    expect(p404Tokens.size).toBeGreaterThanOrEqual(20);
    expect(p404Tokens.get('--bg')).toBe(DARK.get('--bg'));
    expect(p404Tokens.get('--primary-text')).toBe(DARK.get('--primary-text'));
  });
});
