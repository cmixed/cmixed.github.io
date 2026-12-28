import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

/**
 * 关于本站 / 更新日志的右侧浮动导轨（2026-12-09）。
 *
 * 原来的标题栏横排胶囊在 README 增加一节时要回头改白名单；改成竖向导轨后
 * 收全部 h2，结构与页面大纲同源（.outline-dash + .outline-panel）。
 * 三条容易改坏的边界：导轨在 DOM 里必须排在关闭钮之后（否则 showModal 的
 * 初始焦点落在第一道短横、面板一打开就是展开态）；桌面默认收起、移动端
 * 退化成横向胶囊条；正文要给导轨让出右侧安全带。
 */
const ROOT = join(import.meta.dirname, '..', '..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf-8');
const html = read('index.html');
const css = read('src/style.css');
const main = read('src/main.ts');

describe('弹窗右侧浮动导轨', () => {
  it('DOM 顺序：关闭钮在前，导轨在后', () => {
    const close = html.indexOf('id="siteModalClose"');
    const actions = html.indexOf('id="siteModalActions"');
    expect(close).toBeGreaterThan(-1);
    expect(actions).toBeGreaterThan(close);
    expect(html).not.toContain('class="meta-chip"');
  });

  it('结构与页面大纲同源：短横 + 完整目录，两边都带 data 属性', () => {
    expect(main).toContain('function modalRail');
    expect(main).toContain('class="outline-dash"');
    expect(main).toContain('class="outline-row"');
    expect(main).toContain('data-quarter');
    expect(main).toContain('data-target');
    // 点击 / 高亮不再依赖旧的 .meta-chip
    expect(main).not.toContain('.meta-chip');
    expect(main).toContain("querySelectorAll<HTMLElement>('[data-quarter]')");
    expect(main).toContain("querySelectorAll<HTMLElement>('[data-target]')");
  });

  it('桌面默认收起，悬停 / 聚焦才展开', () => {
    const panel = css.slice(
      css.indexOf('.site-modal-actions .outline-panel {'),
      css.indexOf('.site-modal-actions .outline-row {')
    );
    expect(panel).toContain('visibility: hidden');
    expect(panel).toContain('opacity: 0');
    expect(panel).toContain('pointer-events: none');
    expect(css).toContain('.site-modal-actions:not(.is-dismissed):hover .outline-panel');
    expect(css).toContain('.site-modal-actions:not(.is-dismissed):focus-within .outline-panel');
    expect(css).toContain('background-color: var(--surface-popover)');
  });

  it('面板与短横之间没有 hover 死区', () => {
    /* 指针穿过面板与短横之间那道 margin 时，父级 :hover 已经断了，面板立刻
       visibility: hidden —— 比指针快一步。表现就是「有时候能移到面板上，
       有时候还没到就消失」。页面大纲用 JS 的 180ms 宽限计时器补这座桥
       （outline.ts 的 CLOSE_MS），弹窗这套是纯 CSS 悬停，只能靠一块透明命中区。 */
    const start = css.indexOf('.site-modal-actions::before {');
    expect(start, '缺了这块桥，面板就永远够不着').toBeGreaterThan(-1);
    const bridge = css.slice(start, css.indexOf('}', start));
    expect(bridge).toContain('position: absolute');
    expect(bridge).toContain('right: 100%');
    expect(bridge).toContain('pointer-events: auto');
    expect(bridge).toContain('width: 12px');
  });

  it('正文给导轨让出安全带，窄屏收回', () => {
    expect(css).toContain('.site-modal.has-rail .site-modal-body');
    expect(css).toMatch(/\.site-modal\.has-rail \.site-modal-body \{\s*padding-right: 3\.1rem/);
    expect(main).toContain("metaDialog?.classList.toggle('has-rail',");
    expect(main).toContain("metaDialog?.classList.remove('has-rail')");
    // ≤600 导轨变横向胶囊条，不再占右侧
    const narrow = css.slice(
      css.indexOf('@media (max-width: 600px)', css.indexOf('.site-modal-actions'))
    );
    expect(narrow).toContain('.site-modal-actions .outline-dash::after');
    expect(narrow).toContain('content: attr(aria-label)');
    expect(narrow).toContain('.site-modal-actions .outline-panel');
    expect(narrow).toContain('display: none');
  });

  it('标题栏：标题居左，小字贴关闭钮左侧右对齐', () => {
    const heading = css.slice(
      css.indexOf('.site-modal-heading {'),
      css.indexOf('.site-modal-actions {')
    );
    expect(heading).toContain('display: flex');
    expect(heading).toContain('align-items: baseline');
    const sub = css.slice(css.indexOf('.site-modal-sub {'), css.indexOf('.site-modal-close {'));
    expect(sub).toContain('margin: 0 0 0 auto');
    expect(sub).toContain('text-align: right');
    expect(sub).toContain('text-overflow: ellipsis');
  });

  it('窄屏横排胶囊条：高亮那颗要自己滚进可见区', () => {
    /* ≤600px 时导轨变成 overflow-x: auto 的胶囊条，十几条章节名一千多像素宽。
       只换 active 底色、条子不动的话，读到后面的节时高亮在屏幕右缘之外 ——
       看起来就是「只有高亮逻辑、没有高亮」。 */
    expect(main).toContain('function revealChip');
    expect(main).toContain('metaActions.scrollLeft');
    // 用 scrollLeft 自己算，不用 scrollIntoView：后者会连带滚动弹窗正文
    expect(main).not.toContain('chip.scrollIntoView');
    // 两个弹窗（章节 / 季度）都要跟随
    const calls = [...main.matchAll(/if \(on\) revealChip\(chip\);/g)].length;
    expect(calls, '章节与季度两处同步各调一次').toBe(2);
    // 竖向（overflows: visible）导轨的可滚距离是 0，桌面不受影响
    expect(main).toContain('if (max <= 0) return;');
  });

  it('键盘：短横 / 行方向键移动，Esc 真的收起', () => {
    expect(main).toContain("event.key === 'ArrowDown'");
    expect(main).toContain("'ArrowUp'");
    expect(main).toContain("event.key === 'ArrowRight'");
    expect(main).toContain("event.key === 'Escape'");
    // 纯 CSS 的 :focus-within 收不起面板（焦点退回短横后仍算「在导轨里」），
    // Esc 必须走 dismissRail 才收得掉
    expect(main).toContain('function dismissRail');
    expect(main).toContain("classList.add('is-dismissed')");
    expect(main).toContain('dismissRail();');
  });

  it('鼠标点完一行：面板收起，焦点还给短横', () => {
    // 焦点还给短横之后 :focus-within 依然成立，所以要用 is-dismissed 抑制
    expect(main).toContain('focus({ preventScroll: true })');
    expect(main).toContain('.outline-dash.active');
    // 指针重新进入导轨就摘掉抑制，回到「悬停即展开」
    expect(main).toContain("metaActions?.addEventListener('pointerenter'");
    // 键盘方向键同样摘掉，面板照旧跟着焦点走
    expect(main).toContain(
      "if (event.key !== 'Escape') metaActions.classList.remove('is-dismissed')"
    );
  });

  it('点完收起可关掉：开关放行鼠标点击，但 Esc 照收', () => {
    /* 设置里新增的「点完目录就收起」关掉时，点一条只跳转、面板留着，
       用户能接着点下一节。但 Esc 是明确的收起意图，不能被开关堵死 ——
       否则面板在键盘上就没有出口了，所以 dismissRail 必须带 force 分支。 */
    expect(main).toContain('function dismissRail(force = false): void');
    expect(main).toContain(
      "if (!force && document.documentElement.hasAttribute('data-rail-stay-open')) return;"
    );
    expect(main).toContain('dismissRail(true);');
    // 鼠标路径保持不带参：受开关约束
    expect(main).toContain('dismissRail();');
  });

  it('更新日志：季度下挂总结标题与时间线，树形折叠与同步只亮当前季度', () => {
    /* 导轨不再只有 26Q2 / 26Q3 一串季度号：数据本来就在 site-commits.json 里
       （summaries / inProgressNotice + liveStats），直接挂成季度的子行。
       有真实父子关系才用 .outline-tree（chevron + 缩进 + 导引线）；
       同步高亮只给短横与季度父行 .active，子行只挂 .is-branch。 */
    expect(main).toContain('interface ModalRailItem');
    expect(main).toContain('children?: ModalRailChild[]');
    expect(main).toContain('meta.summaries?.[quarter]');
    expect(main).toContain('summary.headline');
    expect(main).toContain('stats.from');
    // 父行自带月日区间（季度号已写明年份），子级只剩两行：标题 / 统计
    expect(main).toContain('const monthDay = (iso: string): string =>');
    expect(main).toContain('label: `${quarter} ${monthDay(stats.from)} — ${monthDay(stats.to)}`');
    expect(main).toContain(
      'label: live ? `${quarter} ${monthDay(live.from)} — ${monthDay(live.to)}` : quarter'
    );
    expect(main).toContain('`${stats.commits} 次提交 · ${stats.days} 个活跃日`');
    expect(main).toContain('`${live.commits} 次提交 · ${live.days} 个活跃日`');
    expect(main).toContain('inProgressNotice');
    expect(main).toContain('meta.liveStats?.[quarter]');
    expect(main).toContain('data-rail-child');
    expect(main).toContain('toggleRailNode');
    expect(main).toContain("chip.hasAttribute('data-rail-child')");
    expect(main).toContain("chip.classList.toggle('is-branch', on)");
    expect(main).toContain("outline-panel${tree ? ' outline-tree' : ''}");
    // 短横 / 窄屏胶囊条的说明带标题，限宽省略
    expect(main).toContain('aria: `${quarter} · ${summary.headline}`');
    expect(css).toContain('max-width: 9rem;');
    expect(css).toContain('.outline-tree .outline-row-meta');
  });
});
