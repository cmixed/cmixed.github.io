import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

/**
 * 颜色架构的守卫（2026-11-30）。
 *
 * 分三层：色板（palette，只有色号）→ 角色（role，只有用途）→ 组件（只读角色）。
 * 这里的断言就是这条边界：组件区既不能写色号，也不能越过角色层直接读色板；
 * 否则「改一处、全站跟着变」就不再成立 —— 同一用途会在不同组件里选到不同色号。
 */
const ROOT = join(import.meta.dirname, '..', '..');
const css = readFileSync(join(ROOT, 'src/style.css'), 'utf-8').split('\n');

const ROLE_HEAD = '/* ===== 角色层（role tokens）=====';
const roleStart = css.findIndex((line) => line.startsWith(ROLE_HEAD));
expect(roleStart, '找不到角色层').toBeGreaterThan(-1);

// 角色层结束：角色层 :root 的收尾
const roleEnd = (() => {
  let depth = 0;
  for (let i = roleStart; i < css.length; i += 1) {
    if (css[i].includes('{')) depth += 1;
    if (css[i].trim() === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return css.length;
})();

const roleBlock = css.slice(roleStart, roleEnd + 1).join('\n');

/** 组件区 = 角色层之后，去掉时段柔光那几条 token 定义。 */
const componentLines = css
  .slice(roleEnd + 1)
  .map((line, i) => ({ line, no: roleEnd + 2 + i }))
  .filter(({ line }) => !line.includes('data-daylight'));

const LITERAL = /#[0-9a-fA-F]{3,8}\b|rgba?\(\s*\d|hsla?\(\s*\d/;

/** 光影属性：mask 的黑、阴影的黑、图片压字的渐变都是「光」不是「色」。 */
const LIGHT_PROPS = new Set([
  'box-shadow',
  'text-shadow',
  'filter',
  'backdrop-filter',
  '-webkit-backdrop-filter',
  'mask-image',
  '-webkit-mask-image',
  'mask',
  '-webkit-mask',
  'background-image',
]);

function strayLiterals(): string[] {
  const out: string[] = [];
  let prop = '';
  let inPrint = false;
  let inComment = false;
  let inGradient = false;
  for (const { line, no } of componentLines) {
    if (inComment) {
      if (line.includes('*/')) inComment = false;
      continue;
    }
    const open = line.indexOf('/*');
    if (open >= 0) {
      if (line.indexOf('*/', open) < 0) inComment = true;
      if (line.slice(0, open).trim() === '') continue;
    }
    const code = line.replace(/\/\*[\s\S]*?\*\//g, '');
    if (line.includes('@media print')) inPrint = true;
    if (inPrint) {
      if (line.trim() === '}') inPrint = false;
      continue;
    }
    const decl = /^\s*([a-z-]+)\s*:/.exec(line);
    if (decl) prop = decl[1];
    if (code.includes('gradient(')) inGradient = true;
    if (!LITERAL.test(code)) {
      if (code.includes(';')) {
        prop = '';
        inGradient = false;
      }
      continue;
    }
    const light = LIGHT_PROPS.has(prop) || inGradient;
    if (!light) out.push(`style.css:${no}: ${line.trim().slice(0, 110)}`);
    if (code.includes(';')) {
      prop = '';
      inGradient = false;
    }
  }
  return out;
}

/** 组件区不允许直接读的「纯色板」：文字 / 线 / 面 / 强调色号。 */
const PALETTE_ONLY = [
  '--text',
  '--text-dim',
  '--text-muted',
  '--primary',
  '--primary-text',
  '--primary-dim',
  '--primary-dim-hover',
  '--primary-glow',
  '--border',
  '--cool-text',
  '--cool-dim',
  '--cool-solid',
  '--cool-top',
  '--mica-surface',
  '--mica-raised',
  '--mica-chrome',
  '--popover-surface',
  '--code-surface',
  '--glass-fill-toc',
  '--bg',
  '--bg-card',
  '--toc-surface',
  '--photo-ink',
  '--page-scrim',
  '--page-wash',
];

/** 角色名 → 值必须来自色板（var）或本层显式常量（scrim 黑）。 */
const ROLE_NAMES = [
  '--ink-1',
  '--ink-2',
  '--ink-3',
  '--ink-accent',
  '--ink-cool',
  '--wash-cool',
  '--wash-cool-hover',
  '--ink-on-solid',
  '--ink-on-photo',
  '--line',
  '--line-accent',
  '--surface-page',
  '--surface-card',
  '--surface-card-solid',
  '--surface-raised',
  '--surface-chrome',
  '--surface-popover',
  '--surface-code',
  '--surface-glass',
  '--surface-glass-toc',
  '--rim-glass',
  '--sheen-glass',
  '--glow-glass',
  '--wash-accent',
  '--wash-accent-hover',
  '--glow-accent',
  '--fill-accent',
  '--scrim',
  '--scrim-page',
  '--wash-page',
  '--stamp-fill',
  '--stamp-ink',
  '--stamp-sheen',
  '--stamp-solid',
  '--stamp-top',
  '--stamp-soft-fill',
  '--stamp-soft-ink',
  '--stamp-soft-sheen',
  '--sheen-matte',
  '--hash-body',
  '--badge-body',
  '--badge-ink',
  '--badge-sheen',
];

describe('颜色架构：色板 → 角色 → 组件', () => {
  it('组件区不再写颜色字面量（光影与打印除外）', () => {
    expect(strayLiterals(), '组件区出现了裸色值').toEqual([]);
  });

  it('组件区不直接读纯色板，只读角色 / 材质 token', () => {
    const hits: string[] = [];
    for (const { line, no } of componentLines) {
      // 域接线行（--stamp-*: var(--cool-*) 这类映射）是角色层的延伸，不是组件直读
      if (/^\s*--[a-z-]+\s*:/.test(line)) continue;
      for (const name of PALETTE_ONLY) {
        if (line.includes(`var(${name})`)) hits.push(`style.css:${no}: var(${name})`);
      }
    }
    expect(hits, '组件区绕过了角色层').toEqual([]);
  });

  it('角色层每个角色都有定义，且值只来自色板', () => {
    for (const name of ROLE_NAMES) {
      expect(roleBlock, `角色层缺少 ${name}`).toContain(`${name}:`);
    }
    const decls = [...roleBlock.matchAll(/^\s*(--[a-z0-9-]+)\s*:\s*([^;]+);/gm)];
    const bad = decls
      .filter(([, name]) => ROLE_NAMES.includes(name))
      .filter(
        ([, , value]) =>
          !/^var\(--[a-z0-9-]+\)$/.test(value.trim()) && value.trim() !== 'rgba(0, 0, 0, 0.5)'
      )
      .map(([, name, value]) => `${name}: ${value}`);
    expect(bad, '角色层出现了直接色号（应指向色板）').toEqual([]);
  });

  it('组件引用的角色 token 都在角色层里定义', () => {
    const component = componentLines.map(({ line }) => line).join('\n');
    const used = new Set(
      [
        ...component.matchAll(
          /var\((--(?:ink|line|surface|wash|glow|fill|scrim|stamp|badge)[a-z0-9-]*)\)/g
        ),
      ].map((m) => m[1])
    );
    const missing = [...used].filter((name) => !ROLE_NAMES.includes(name));
    expect(missing, `组件用了未定义的角色：${missing.join(', ')}`).toEqual([]);
  });

  it('指针特效的颜色来自 CSS token，脚本里不再有双主题常量表', () => {
    const cursor = readFileSync(join(ROOT, 'src/client/cursor.ts'), 'utf-8');
    for (const name of ['--fx-halo-rgb', '--fx-trail-rgb', '--fx-ring-rgb']) {
      expect(cursor, `脚本没有读 ${name}`).toContain(name);
    }
    // 旧实现按 data-theme 分支返回两套常量；现在只允许「读不到 token 时」的兜底
    expect(cursor).not.toContain("getAttribute('data-theme')");
    expect(cursor).toContain('getComputedStyle');
    expect(cursor).toContain('MutationObserver');
  });

  it('模板与 404 不再手写颜色（打印样式除外）', () => {
    const post = readFileSync(join(ROOT, 'blog/template/post.html'), 'utf-8');
    expect(post).not.toMatch(/background:\s*rgba\(0,\s*0,\s*0/);
    expect(post).toContain('var(--scrim)');

    const detail = readFileSync(join(ROOT, 'nook/template/detail.html'), 'utf-8');
    const print = detail.slice(detail.indexOf('@media print'), detail.indexOf('</style>'));
    expect(print.replace(/1px solid #ccc/, ''), '打印块之外又出现了色号').not.toMatch(
      /#[0-9a-f]{3,8}\b/i
    );
  });
});
