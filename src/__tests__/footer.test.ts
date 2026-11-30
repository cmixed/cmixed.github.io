import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

/**
 * 页脚的两件事：**样式对得起站内语言**，以及**不被浮坞压住**。
 *
 * 后者是实测出来的真问题：坞是 `position: fixed`，窄屏上 `RSS 订阅` 会落在坞下面。
 * 修法不是给坞加 JS 让路，而是**只在窄屏**让页脚把坞的实际占位（按钮高 + 内边距 +
 * 离屏幕底的距离）算进 padding —— 宽屏坞在正中、文字在左右两端，横向已经让开，
 * 再预留反而会在页脚下空出一条带。这组断言钉住四点：
 *   1. 宽屏不预留坞的占位，≤768 才按 --dock-h / --dock-gap 让位；
 *   2. 分隔线是两端淡出的 hairline，不再有 1px 通栏 border-top；
 *   3. 五个页面的页脚结构一致（版权左、入口右），模板不写页脚尺寸；
 *   4. 短页面也贴视口底：body 纵向 flex + footer margin-top: auto；
 *   5. 坞收起时收回底部留白 —— 否则窄屏那段占位变成页脚下一条坞高的空带。
 */
const ROOT = join(import.meta.dirname, '..', '..');
const css = readFileSync(join(ROOT, 'src', 'style.css'), 'utf-8');
const read = (f: string): string => readFileSync(join(ROOT, f), 'utf-8');

/** 找「包含某个选择器」的媒体查询块：同名断点在文件里出现多次，按第一个匹配会取错。 */
function mediaBlock(query: string, needle: string): string {
  let from = 0;
  for (;;) {
    const start = css.indexOf(query, from);
    expect(start, `找不到包含 ${needle} 的 ${query}`).toBeGreaterThan(-1);
    const open = css.indexOf('{', start);
    let depth = 0;
    let end = open;
    for (; end < css.length; end += 1) {
      if (css[end] === '{') depth += 1;
      else if (css[end] === '}') {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    const block = css.slice(start, end + 1);
    if (block.includes(needle)) return block;
    from = end;
  }
}

/** 取某条规则块（选择器到它的 `}`）。先剥注释：注释里的 `}` 会提前截断规则。 */
function rule(selector: string): string {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const start = clean.indexOf(`${selector} {`);
  expect(start, `找不到选择器 ${selector}`).toBeGreaterThan(-1);
  return clean.slice(start, clean.indexOf('}', start)).replace(/\s+/g, ' ');
}

const PAGES = [
  'index.html',
  'blog/index.html',
  'nook/index.html',
  'blog/template/post.html',
  'nook/template/detail.html',
];

describe('页脚让位浮坞', () => {
  it('坞的占位尺寸有独立 token，且与坞自身的尺寸同源', () => {
    expect(rule(':root')).toContain('--dock-h: 49px');
    expect(rule(':root')).toContain('--dock-gap: 1.75rem');
    // 49 = 38px 按钮 + 上下各 0.35rem 内边距（16px 根字号下 11.2px）
    const dock = rule('.fab-group');
    expect(dock).toContain('bottom: 1.75rem');
    const btn = rule('.fab-dock-btn');
    expect(btn).toContain('height: 38px');
  });

  it('宽屏页脚不为坞预留：坞在正中，文字在两侧', () => {
    const footer = rule('footer');
    expect(footer).toContain('padding: 1.15rem 2rem 1.15rem');
    expect(footer).not.toContain('var(--dock-h)');
    // 之前是 border-top: 1px solid + 2rem 内边距，正是「被压住」的那一版
    expect(footer).not.toContain('border-top');
  });

  it('最后一段的下内边距收一档，别在页脚前叠出两道 padding 的死空', () => {
    // section 默认上下各 4rem；页面最后一段下面是页脚，不是下一段
    expect(rule('section')).toContain('padding: 4rem 2rem');
    expect(rule('main > section:last-child')).toContain('padding-bottom: 2.25rem');
  });

  it('窄屏跟着坞一起缩：两处覆盖值都在 dock 的媒体查询里', () => {
    const narrow = mediaBlock('@media (max-width: 600px)', '.fab-group');
    expect(narrow).toContain('--dock-gap: 1rem');
    const tiny = mediaBlock('@media (max-width: 360px)', '.fab-dock-btn');
    expect(tiny).toContain('--dock-h: 42px');
  });

  it('≤768 才按坞高让位：两侧收窄后坞会碰到中间的文字', () => {
    const narrow = mediaBlock('@media (max-width: 768px)', 'footer {');
    expect(narrow).toMatch(/footer \{[^}]*var\(--dock-h\)[^}]*var\(--dock-gap\)/);
    const tiny = mediaBlock('@media (max-width: 480px)', 'footer {');
    expect(tiny).toMatch(/footer \{[^}]*var\(--dock-h\)[^}]*var\(--dock-gap\)/);
  });

  it('窄屏两档的让位余量统一为 1rem（只有坞高 / 间隙随屏幕缩）', () => {
    const narrow = mediaBlock('@media (max-width: 768px)', 'footer {');
    expect(narrow).toContain('calc(var(--dock-h) + var(--dock-gap) + 1rem)');
    const tiny = mediaBlock('@media (max-width: 480px)', 'footer {');
    expect(tiny).toContain('calc(var(--dock-h) + var(--dock-gap) + 1rem)');
  });

  it('五个页面的页脚尺寸只来自 style.css，模板不各写一份', () => {
    for (const file of PAGES) {
      // 允许 .footer-line / .footer-link 之类的子元素样式，只禁整块 footer 尺寸
      expect(read(file), file).not.toMatch(/(^|[^.\w-])footer\s*\{/);
    }
  });

  it('短页面也贴视口底：body 纵向 flex + footer margin-top: auto', () => {
    // 列表页只有几张卡时内容不足一屏，页脚不能停在内容末尾、把 body 底色露在下面
    const body = rule('body');
    expect(body).toContain('display: flex');
    expect(body).toContain('flex-direction: column');
    expect(rule('footer')).toContain('margin-top: auto');
  });

  it('坞收起时页脚收回底部留白，不再留一条坞高的空带', () => {
    // 坞被开关收起后没有东西填那段占位，页脚底边会浮在半空（实测 93px 空白）
    const hidden = rule('html[data-dock-hidden] footer');
    expect(hidden).toContain('padding-bottom: 1.15rem');
    expect(hidden).not.toContain('var(--dock-h)');
    // 属性由坞开关同步，否则 CSS 收不到
    const fab = read('src/client/fab.ts');
    expect(fab).toContain("toggleAttribute('data-dock-hidden', !on)");
  });
});

describe('页脚的分隔与排布', () => {
  it('分隔是两端淡出的 hairline，不再是通栏实线', () => {
    const before = rule('footer::before');
    expect(before).toContain('linear-gradient');
    expect(before).toContain('transparent');
    // 色带只实着中段：18% 起、82% 收
    expect(before).toContain('var(--border) 18%');
    expect(before).toContain('var(--border) 82%');
  });

  it('版权左、入口右，宽度对齐 section 的内容框', () => {
    const line = rule('.footer-line');
    expect(line).toContain('justify-content: space-between');
    expect(line).toContain('max-width: 896px');
    // section 的三档 max-width 各减掉两侧 2rem 内边距
    expect(css).toMatch(/@media \(min-width: 1280px\) \{\s*\.footer-line \{\s*max-width: 1056px/);
    expect(css).toMatch(/@media \(min-width: 1536px\) \{\s*\.footer-line \{\s*max-width: 1216px/);
  });

  it('小屏回到居中堆叠', () => {
    const tiny = mediaBlock('@media (max-width: 480px)', '.footer-line');
    expect(tiny).toContain('justify-content: center');
    expect(tiny).toContain('text-align: center');
  });
});

describe('五个页面的页脚结构一致', () => {
  it('每页都有版权与入口两组，且只有一处 RSS', () => {
    for (const file of PAGES) {
      const s = read(file);
      expect(s, file).toContain('class="footer-status"');
      expect(s, file).toContain('class="footer-links"');
      expect(s.match(/class="footer-link">RSS 订阅/g)?.length, file).toBe(1);
      // 首尾点分隔已随「版权左 / 入口右」取消
      expect(s, file).not.toContain('footer-dot');
    }
  });

  it('分隔点的类名已从 footer-dot 改成 dot-sep（它其实用在速览条与联系卡）', () => {
    const main = read('src/main.ts');
    expect(main).toContain('class="dot-sep"');
    expect(rule('.dot-sep')).toContain('opacity');
    // 规则块本身已不存在（注释里仍会提到旧名，所以查的是选择器而不是字符串）
    expect(css.indexOf('.footer-dot {')).toBe(-1);
  });
});
