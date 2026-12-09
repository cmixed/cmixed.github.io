import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

/**
 * 底部居中导航坞的回归防线。
 *
 * 关键约束一：.fab-btn 还挂在文章 / 列表页导航的「缩进 / 搜索 / 筛选」上，
 * 坞内按钮必须用独立 class，否则改尺寸会把导航一起改掉。
 * 关键约束二：坞常驻显示，显隐交给导航栏的设置面板（.is-off），不再滚动淡入。
 * 关键约束三：坞装跨页三颗（主页 / 个人博客 / 资源小窝）+ 本页工具。
 *   坞里的标签写中文全称、导航栏左组写 URL slug（blog / nook）—— 两层分工，
 *   前者只在 hover 气泡与 aria-label 上出现，没有宽度压力。
 * 关键约束四：主题钮留在导航栏最右端，帮助调 window.siteKeys.toggleHelp。
 */
const ROOT = join(import.meta.dirname, '..', '..');
const css = readFileSync(join(ROOT, 'src', 'style.css'), 'utf-8');
const fab = readFileSync(join(ROOT, 'src', 'client', 'fab.ts'), 'utf-8');
const icons = readFileSync(join(ROOT, 'src', 'lib', 'icons.ts'), 'utf-8');
const preview = readFileSync(join(ROOT, 'src', 'client', 'card-preview.ts'), 'utf-8');

describe('底部居中导航坞', () => {
  it('跨页三颗 + 本页工具：主页 / 个人博客 / 资源小窝 / 回顶 / 回底 / 缩进 / 目录 / 筛选 / 帮助', () => {
    for (const label of ['主页', '个人博客', '资源小窝']) {
      expect(fab, `缺少入口 ${label}`).toContain(`label: '${label}'`);
    }
    // 当前页高亮：aria-current 同步标给辅助技术
    expect(fab).toContain("aria-current', 'page'");
    expect(css).toContain('.fab-dock-btn.is-current');
    // href 按当前目录推算，不写死站点根
    expect(fab).toContain("new URL('.', location.href).pathname");
    expect(fab).toContain("dir === '/blog/' ? 'blog'");
    // 回顶 / 回底 / 帮助是按钮不是链接，走 actionButton 的 label 参数
    expect(fab).toContain("actionButton('回到顶部', 'up'");
    expect(fab).toContain("actionButton('直达底部', 'down'");
    expect(fab).toContain("actionButton('帮助', 'help'");
    // 两枚跳转图标是「终点线 + 指向它的箭头」，且严格上下镜像
    const up = fab.match(/\n\s*up: '([^']+)'/)?.[1] ?? '';
    const down = fab.match(/\n\s*down: '([^']+)'/)?.[1] ?? '';
    expect(up).toContain('M4.6 4.6h14.8'); // 线在上方，长边占满统一网格
    expect(down).toContain('M4.6 19.4h14.8'); // 线在下方，长边占满统一网格
    expect(up).toContain('M12 19.4V8.4'); // 杆从底部升到尖（尖 y=8.4，距线 3.8）
    expect(down).toContain('M12 4.6v11'); // 杆从顶部降到尖（尖 y=15.6，距线 3.8）
    expect(up).toContain('m6.4 14 5.6-5.6 5.6 5.6'); // 两翼向上收尖
    expect(down).toContain('m6.4 10 5.6 5.6 5.6-5.6'); // 两翼向下收尖
    // 回底要现算目标高度：页面还会变长（图片 / 预览卡），必须校准
    expect(fab).toContain('scrollHeight - window.innerHeight');
    expect(fab).toContain('function scrollToBottom');
    /* 连点回底再回顶时，回底那次 1s 后的补滚会抢写 scrollTo ——
       必须有「新跳转中止旧动画 + 校准按序号作废」这条，否则回顶会没反应。 */
    expect(fab).toContain('let navSeq = 0');
    expect(fab).toContain('if (runningStop) runningStop()');
    expect(fab).toContain('if (seq !== navSeq || passes >= 2) return');
    expect(fab).toContain('stop(false)');
    // 缩进 / 目录 / 搜索 / 筛选都是「借」现成节点，不是另造一颗
    expect(fab).toContain("getElementById('indentToggle')");
    expect(fab).toContain("borrow(indentToggle, '首行缩进', 'fab-btn')");
    expect(fab).toContain("getElementById('tocToggle')");
    expect(fab).toContain("getElementById('searchToggle')");
    expect(fab).toContain("borrow(searchToggle, '搜索', 'fab-btn')");
    expect(fab).toContain("getElementById('filterToggle')");
    // 筛选的标签文案取按钮自己的 title（博客「标签」/ 小窝「分类」）
    expect(fab).toContain("borrow(filterToggle, filterToggle.title || '筛选', 'fab-btn')");
    // 顺序照抄导航里的书写顺序：缩进 → 目录 → 搜索 → 筛选
    expect(fab.indexOf('borrow(indentToggle')).toBeLessThan(fab.indexOf('borrow(tocToggle'));
    expect(fab.indexOf('borrow(tocToggle')).toBeLessThan(fab.indexOf('borrow(searchToggle'));
    expect(fab.indexOf('borrow(searchToggle')).toBeLessThan(fab.indexOf('borrow(filterToggle'));
    /* 坞内的搜索钮必须始终显示：导航里那条 `#searchToggle { display: none }` 是按
       id 命中的，搬进坞照样生效，不放开的话这颗按钮在坞里会「有元素、看不见」。
       桌面搜索框虽常驻，这颗仍有用 —— 点一下把光标直接送进输入框。 */
    expect(css).toContain('.fab-group #searchToggle { display: flex; }');
    // 深浅模式不进坞：只取节点用于定位坞开关，不 borrow
    expect(fab).toContain("getElementById('themeToggle')");
    expect(fab).not.toContain('borrow(themeToggle');
    // 搬进坞时统一摘 .fab-btn 挂 .fab-dock-btn（目录原先是 40px，会和导航的 26px 打架）
    expect(fab).toContain("item.el.classList.remove('fab-btn')");
    expect(fab).toContain("item.el.classList.add('fab-dock-btn')");
    // 帮助复用快捷键面板
    expect(fab).toContain('window.siteKeys?.toggleHelp()');
    // 回上级与旧的虚拟化量高机制已彻底删掉
    expect(fab).not.toContain('fab-measuring');
    expect(css).not.toContain('html.fab-measuring');
    // 目录 / 缩进面板开着时 .active 由内联脚本切，坞里要有同色规则
    expect(css).toContain('.fab-dock-btn.active');
  });

  it('坞居中显示，两态都保留 -50%', () => {
    const group = css.slice(css.indexOf('.fab-group {'), css.indexOf('.fab-group.is-off'));
    expect(group).toContain('left: 50%');
    expect(group).toContain('translate(-50%, 0)');
    const off = css.slice(css.indexOf('.fab-group.is-off'), css.indexOf('.fab-group.is-off') + 200);
    expect(off).toContain('translate(-50%, 8px)');
    // 质感三层：受光顶边 / 内侧暗线 / 贴地阴影
    expect(group).toContain('inset 0 1px 0');
    expect(group).toContain('inset 0 -1px 0');
  });

  it('坞内按钮用独立 class，不复用导航的 .fab-btn', () => {
    // 注入的每颗按钮都走 .fab-dock-btn（跨页链接已撤，只剩 actionButton 这一处）
    expect(fab).toContain("el.className = 'fab-dock-btn'");
    expect(fab).not.toContain("el.className = 'fab-btn'");
    // 借来的缩进 / 目录 / 筛选也是搬入摘 .fab-btn、搬出补回
    expect(fab).toContain("item.el.classList.remove('fab-btn')");
    // 导航页的 .fab-btn 仍在 HTML 里，CSS 里也仍给它留着样式
    expect(css).toContain('.fab-btn:hover,');
    expect(css).toContain('.fab-btn.active');
  });

  it('坞是一条浅托盘，整条只做一次 backdrop-filter，按钮不再是一串圆珠', () => {
    const group = css.slice(css.indexOf('.fab-group {'), css.indexOf('.fab-group.visible'));
    expect(group).toContain('flex-direction: row');
    // 16px 圆角的托盘 + 10px 圆角的格子：静止时是「一条面上的刻度」，
    // 999px + 每颗自带底色时会读成一串糖葫芦，2026-11-29 改掉。
    expect(group).toContain('border-radius: 16px');
    expect(group).toContain('backdrop-filter: var(--mica-nav-glass)');
    const dock = css.slice(
      css.indexOf('.fab-dock-btn {'),
      css.indexOf('.fab-dock-page-end::before')
    );
    expect(dock).toContain('width: 38px');
    expect(dock).toContain('border-radius: 10px');
    expect(dock).toContain('background: transparent');
    expect(dock).toContain('box-shadow: none');
    expect(css).not.toContain('.fab-group .fab-btn');
  });

  it('每颗按钮都有文字标签，hover 与键盘聚焦都可读', () => {
    expect(fab).toContain('fab-dock-label');
    expect(css).toContain('.fab-dock-btn:hover .fab-dock-label,');
    expect(css).toContain('.fab-dock-btn:focus-visible .fab-dock-label');
    // 键盘焦点环向胶囊内收，不撞相邻按钮
    expect(css).toMatch(/\.fab-dock-btn:focus-visible\s*\{[^}]*outline-offset: -2px/);
  });

  it('极窄屏收一档尺寸：文章页八颗不能顶出 320px', () => {
    // 文章页 = 跨页 3 + 上下 2 + 缩进 + 目录 + 帮助 = 8 颗；
    // 38px × 8 + 间隙已超过 320，必须有 ≤360px 的更小一档
    const narrow = css.slice(css.lastIndexOf('@media (max-width: 360px)'));
    expect(narrow).toContain('.fab-dock-btn');
    expect(narrow).toMatch(/\.fab-dock-btn \{\s*width: 32px;\s*height: 32px;/);
    expect(narrow).toContain('gap: 0.1rem');
  });

  it('关掉坞时把借来的按钮回填导航栏原位', () => {
    // 借 = 原位插注释锚点，回填插到锚点后面
    expect(fab).toContain("document.createComment('dock-home')");
    expect(fab).toContain('parent.insertBefore(anchor, el)');
    expect(fab).toContain('item.anchor.parentNode?.insertBefore(item.el, item.anchor.nextSibling)');
    // 回填要还原类名与外观：目录补回 .fab-btn、气泡标签收起
    expect(fab).toContain('if (item.restoreClass) item.el.classList.add(item.restoreClass)');
    expect(fab).toContain('item.label.hidden = true');
    expect(fab).toContain('item.label.hidden = false');
    expect(css).toContain('.fab-dock-label[hidden]');
    // 坞初始就是关的：元素没离开过原位，锚点后面就是它自己，必须跳过
    expect(fab).toContain('if (item.el.previousSibling === item.anchor) continue');
    // 开关驱动搬入 / 回填
    expect(fab).toMatch(/if \(on\) moveToDock\(\);\s*\n\s*else moveHome\(\);/);
    // 只有缩进与目录走 borrow；主题钮不入坞
    expect(fab).toContain("borrow(indentToggle, '首行缩进', 'fab-btn')");
    expect(fab).toContain("borrow(tocToggle, '目录', 'fab-btn')");
    expect(fab).not.toContain('borrow(themeToggle');
  });

  it('深浅模式留在导航栏最右端，设置钮插在它前面', () => {
    // 设置钮以主题钮为参照插到前面 → 主题钮仍是最右
    expect(fab).toContain('navRight?.insertBefore(settingsToggle, themeToggle)');
    // 不依赖模板书写顺序：不在末尾时显式挪到末尾
    expect(fab).toContain('navRight.lastElementChild !== themeToggle');
    expect(fab).toContain('navRight.appendChild(themeToggle)');
    // 主题钮不该被挂上坞内类名 / 气泡标签
    expect(fab).not.toContain("themeToggle.classList.add('fab-dock-btn')");
    expect(css).not.toContain('.fab-group .theme-toggle');
  });

  it('坞常驻显示，显隐 / 置顶 / 页面入口都收进设置面板并持久化', () => {
    expect(fab).not.toContain('showAfter');
    expect(fab).not.toContain("classList.toggle('visible'");
    expect(fab).toContain("classList.toggle('is-off', !on)");
    expect(fab).toContain("toggleAttribute('inert', !on)");
    expect(fab).toContain("className = 'settings-toggle'");
    expect(fab).toContain('aria-expanded');
    expect(fab).toContain('localStorage.getItem(DOCK_KEY)');
    expect(fab).toContain('localStorage.getItem(PIN_KEY)');
    expect(fab).toContain('localStorage.getItem(DOCK_PAGES_KEY)');
    expect(fab).toContain("toggleAttribute('data-dock-pages-hidden', !show)");
    expect(css).toContain('.settings-toggle');
    expect(css).toContain('.nav-settings');
    expect(css).toContain('html[data-dock-pages-hidden] .fab-dock-page');
    // 三行 switch：坞 / 置顶 / 坞内页面入口
    for (const key of ['dock', 'pins', 'dockPages']) {
      expect(fab).toContain(`data-setting="${key}"`);
    }
    // 置顶标记仍只藏图钉，卡片顶部色带不受影响
    expect(fab).toContain("toggleAttribute('data-pin-hidden', !show)");
    expect(css).toContain('html[data-pin-hidden] .pin-mark');
    // 页面入口被设置隐藏时，详情页的返回键也归入同一组
    expect(fab).toContain("className = 'fab-dock-btn fab-dock-page'");
  });

  it('图标语言统一：线宽一致，四枚跨文件副本逐字相同', () => {
    // 客户端脚本是字符串拼接产物、不能 import，所以只能靠测试阻止两份漂移
    expect(fab).toContain('stroke-width="1.7"');
    expect(icons).toContain('stroke-width="1.7"');
    expect(fab).not.toContain('stroke-width="1.8"');
    for (const name of ['home', 'blog', 'nook', 'pin', 'settings', 'pages']) {
      const inFab = fab.match(new RegExp(`\\n\\s*${name}:\\s*'([^']+)'`))?.[1];
      const inIcons = icons.match(new RegExp(`\\n\\s*${name}:\\s*'([^']+)'`))?.[1];
      expect(inFab, `${name} 在 fab.ts 里找不到`).toBeTruthy();
      expect(inIcons, `${name} 在 icons.ts 里找不到`).toBeTruthy();
      expect(inFab, `${name} 两份副本不一致 —— 改一处必须同步另一处`).toBe(inIcons);
    }
    // 筛选是借进坞的，tag 走 Lucide 原始几何 —— 只在坞内把容器缩到 18px，
    // 墨迹才与按 14.8 网格画的邻座齐平；不改 path（卡片属性还要用原尺寸）
    expect(css).toMatch(/\.fab-group #filterToggle svg \{[^}]*width: 18px/m);
    // 卡片预览的 eye 是第三份硬编码（client-scripts 字符串拼接、不能复用 icons.ts）
    expect(preview).toContain('stroke-width="1.7"');
    expect(preview).toContain(
      'M4.6 12S7.7 6.4 12 6.4 19.4 12 19.4 12 16.3 17.6 12 17.6 4.6 12 4.6 12Z'
    );
    expect(preview).not.toContain('M2.6 12S');
  });
});
