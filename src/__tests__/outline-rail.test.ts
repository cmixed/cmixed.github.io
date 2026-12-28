import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

/**
 * 浮动大纲（gogoga-outline 那套导轨）的边界（2026-12-09）。
 *
 * 这一组钉的是「这套交互在本站必须成立的那几条」，不是像素：
 *
 *   1. 导轨的元素不能是 `<nav>`。站点的全局导航规则挂在不带类名的 `nav` 上
 *      （width: 100% / height: var(--nav-h) / sticky / backdrop-filter），
 *      第一版就是 `<nav class="outline-rail">`，实测整条导轨被拉成 1440×58 的
 *      第二条导航栏，短横全跑到左边，鼠标扫右缘一点反应都没有。
 *   2. 浮层必须不透明（--surface-popover）。预览卡与面板压在正文上，
 *      半透明会让下面的字透上来 —— 卡片浮窗当年为同一条理由放弃玻璃。
 *   3. 三个页面各自把「大纲作用域」标出来：主页是 `<main>`（按 section 分节），
 *      两个阅读页是正文容器（按 h2/h3/h4 分节）。模板不再各写一份大纲。
 *   4. 只有打印让 CSS 隐藏；≤1023px 收成 16px 短横，仍贴着正文右缘，
 *      不再整条消失。触屏也保留短横列表，点短横直接跳转。
 *   5. 波峰只由 CSS 的 --grow 表达，脚本不写像素；出问题时改一个 token 就能调。
 */
const ROOT = join(import.meta.dirname, '..', '..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf-8');

const script = read('src/client/outline.ts');
const css = read('src/style.css');
const bundles = read('scripts/client-scripts.ts');

/** 取某个选择器在 style.css 里的规则块。 */
function block(selector: string, marker?: string): string {
  /* 2026-12-09 起同名选择器在弹窗 / 减少动效里也有覆盖（.site-modal-actions
     会覆盖 .outline-panel 等人），按 marker 找声明最全的那一块。 */
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const starts = [...css.matchAll(new RegExp(`${escaped} \\{`, 'g'))].map((m) => m.index ?? -1);
  for (const start of starts) {
    const body = css.slice(start, css.indexOf('}', start));
    if (!marker || body.includes(marker)) return body;
  }
  throw new Error(`找不到规则 ${selector}${marker ? `（含 ${marker}）` : ''}`);
}

describe('浮动大纲', () => {
  it('导轨不是 <nav>：避开站点的全局导航规则', () => {
    expect(script).toContain("make('div', 'outline-rail')");
    expect(script).not.toContain("make('nav', 'outline-rail')");
    // 语义靠 role 补回来，读屏仍然念成「页内大纲」这个导航区
    expect(script).toContain("rail.setAttribute('role', 'navigation')");
    expect(script).toContain("rail.setAttribute('aria-label', '页内大纲')");
  });

  it('进了 ui.js 的产物，也只进 ui.js', () => {
    expect(bundles).toContain("'outline',");
    // list.js 只服务列表页，那里没有正文，不该带上这条导轨
    expect(bundles).not.toMatch(/list: \[[^\]]*outline/);
  });

  it('三个页面各标一个作用域，不再各写一份大纲', () => {
    expect(read('index.html')).toContain('<main data-outline>');
    expect(read('blog/template/post.html')).toMatch(
      /class="blog-article-content md-body" data-outline/
    );
    expect(read('nook/template/detail.html')).toMatch(/class="nook-detail-content" data-outline/);
  });

  it('浮层不透明：预览卡与面板都读 --surface-popover', () => {
    for (const selector of ['.outline-panel', '.outline-preview']) {
      const body = block(selector, 'background-color');
      expect(body, selector).toContain('background-color: var(--surface-popover)');
      expect(body, selector).not.toContain('backdrop-filter');
    }
  });

  it('波峰只由 --grow 表达，脚本不写像素', () => {
    const dash = block('.outline-dash', '--grow');
    expect(dash).toContain('--grow: 0');
    expect(dash).toContain('opacity: calc(0.5 + var(--grow) * 0.5)');
    expect(block('.outline-dash::before', 'width: calc')).toContain(
      'width: calc(var(--outline-base) + var(--grow) * var(--outline-extra))'
    );
    // 脚本只写 0–1 的 --grow 和导轨的右偏移，尺寸留在 CSS
    expect(script).toContain("dash.style.setProperty('--grow', text)");
    expect(script).toContain("'--outline-right',");
    expect(script).not.toMatch(/style\.setProperty\('width'/);
  });

  it('导轨贴正文右缘、避开右侧滚动条', () => {
    // 位置由脚本按正文 / 区块内容框的右缘算，CSS 只给默认值
    expect(css).toContain('right: var(--outline-right, 14px)');
    expect(css).toContain('.outline-rail.is-narrow');
    // 16px 短横是窄桌面档；面板滚动条与弹窗 / 代码块共用一套皮肤
    expect(css).toContain('.outline-panel::-webkit-scrollbar');
    expect(css).toMatch(/\.outline-panel,[\s\S]{0,80}?scrollbar-width: thin/);
  });

  it('滚动时不再逐项读布局', () => {
    expect(script).toContain('itemTops');
    expect(script).toContain('window.scrollY + window.innerHeight * 0.32');
    expect(script).not.toContain('items[i].el.getBoundingClientRect()');
  });

  it('当前行是整块淡青，不靠左侧 2px 线；当前短横是一枚偏长的键', () => {
    const active = block('.outline-row.is-active', 'background');
    expect(active).toContain('background: var(--wash-accent)');
    expect(active).not.toContain('inset 2px 0 0');
    const dash = block('.outline-dash.is-active::before', 'width: calc');
    // 「四分之三档」而不是「半档」：半档的 18px 与波峰最宽的 26px 太接近，
    // 一眼分不出「当前」和「指针下」
    expect(dash).toContain('var(--outline-extra) * 0.75');
    expect(dash).toContain('--glow-accent');
    // 厚度是胶囊的另一半：2px 只读成一根线，3px 起两端才立得住圆头
    expect(block('.outline-dash::before', 'border-radius')).toContain(
      'height: calc(3px + var(--grow) * 1.5px)'
    );
    expect(dash).toContain('height: 4px');
  });

  it('非关键路径：首次滚动 / 指针移动才建，最多等 1.2s', () => {
    expect(script).toContain("window.addEventListener('scroll', start");
    expect(script).toContain("window.addEventListener('pointermove', start");
    expect(script).toContain('window.setTimeout(start, 1200)');
  });

  it('与左侧目录托盘并存，不被 toc-open 关掉', () => {
    // 2026-12-09 改：早先两者互斥（托盘开时隐藏导轨），现在并存 ——
    // 托盘是「可读的大纲」（可关闭、占一列），导轨是「位置指示器」（常驻、不占地）。
    expect(css).not.toMatch(/body\.reading\.toc-open[^{]*\.outline-rail/);
    // 只有打印与设置手动关闭让它让位，其它任何 CSS 都不许隐藏它
    const hiding = [...css.matchAll(/[^}]*\.outline-rail\s*\{[^}]*display:\s*none/g)].map(
      (m) => m[0]
    );
    expect(hiding.length, '应当只剩打印与手动关闭两条隐藏规则').toBe(2);
    for (const rule of hiding) {
      expect(rule).toMatch(/@media print|data-outline-hidden/);
    }
  });

  it('触屏保留短横列表，末尾不挂伪元素点', () => {
    expect(script).not.toContain("matchMedia('(hover: none)').matches");
    expect(script).not.toContain('outline-trigger');
    expect(css).not.toContain('.outline-trigger');
    expect(css).not.toContain('.outline-search');
    expect(css).toMatch(/\.outline-dashes::after \{\s*content: none;/);
  });

  it('打印 / 手动关闭不出现；≤1023px 保留 16px 短横', () => {
    expect(css).toMatch(/@media print \{\s*\.outline-rail \{\s*display: none;/);
    expect(css).toContain('html[data-outline-hidden] .outline-rail');
    expect(css).toMatch(
      /@media \(max-width: 1023px\) \{\s*\.outline-rail \{[\s\S]*?--outline-base: 8px;[\s\S]*?--outline-extra: 8px;/
    );
    // 不再有按宽度直接 display:none 的整条隐藏（打印规则除外）
  });

  it('跳转落点读同一条呼吸线', () => {
    // 资源详情本来没有目录，导轨一上线就有了「跳进来」的落点，补在这里
    expect(block('[data-outline] :is(h2, h3, h4)')).toContain(
      'scroll-margin-top: calc(var(--nav-h) + var(--read-gap))'
    );
  });

  it('阈值写在一处：标题数 + 视口高度', () => {
    expect(script).toContain('const MIN_ITEMS = 3;');
    expect(script).toContain('const MIN_SCREENS = 1.6;');
    expect(script).toContain(
      'document.documentElement.scrollHeight < window.innerHeight * MIN_SCREENS'
    );
    // 导轨最多几道短横：CSS 的 8px 间距 × 26 格仍是一簇，不是一整列
    expect(script).toContain('const MAX_DASHES = 26;');
  });

  it('动效尊重系统设置', () => {
    const reduce = css.slice(
      css.indexOf('@media (prefers-reduced-motion: reduce) {\n    .outline-panel')
    );
    expect(reduce).toContain('.outline-row');
    expect(reduce).toContain('transition: none');
  });

  it('首页再采一层：五个大节之外还有节内的小块，技能分组再往下采一层', () => {
    /* 只有五格时导轨是屏幕正中一簇 50px 的短线、面板是五行两个字的词，
       看起来像装饰而不是大纲。节内那些「有名字、跳得过去」的小块
       （资质三行 / 技能 / 三个联系渠道）成为二级格；技能分组（语言 / 系统与底层 /
       AI 与数据 / 工程与工具）再往下成为第三层，树里才会多出一根内层导引线。 */
    expect(script).toContain('const HOME_SUB =');
    expect(script).toContain(
      "'.about-facts dt, .about-skills-label, .skill-group-title, .contact-row-label'"
    );
    expect(script).toContain("node.matches('.skill-group-title') ? 4 : 3");
    expect(script).toContain("querySelectorAll('.skill-group-items .skill-chip')");
    // 二 / 三级格也要有落点：跳过去不能顶在导航底下
    expect(css).toContain(
      ':is(.about-facts dt, .about-skills-label, .skill-group-title, .contact-row-label)'
    );
  });

  it('触屏也出导轨：12 格，短横加长到能看见', () => {
    // 触屏没有 hover，导轨退化成一条可点的刻度：24 格 × 22px 在 667px 的屏上
    // 会顶进导航与底部坞，所以收到 12 格
    expect(script).toContain("window.matchMedia('(hover: none) and (pointer: coarse)').matches");
    expect(script).toContain('touch ? 12 : MAX_DASHES');
    const touch = css.slice(
      css.indexOf('@media (hover: none) and (pointer: coarse) {\n    /* 触屏没有 hover 波峰')
    );
    expect(touch).toContain('--outline-base: 14px');
    expect(touch).toContain('height: 22px');
    // 手机一定是窄档，`.is-narrow` 的 8 + 8 特异性更高，必须一并点名
    expect(touch).toContain('.outline-rail.is-narrow {');
    // 紧凑档在触屏上只能收间距，hit 高度不能跌到点不中
    expect(touch).toContain('height: 15px');
  });

  it('面板里移动不重算波峰，到底认最后一节，文档长高就重量', () => {
    /* 面板打开时 paint 会按「离指针最近的短横」把面板滚过去。指针在面板里移动时
       那个「最近」一路在变，面板自己往上滚，行从指针底下溜走 —— 点到的就是邻居。
       这三条是「点不中中间那几行」「高亮跑后面」的成因与修法。 */
    expect(script).toContain('panel.contains(event.target)');
    expect(script).toContain('document.documentElement.scrollHeight - 4');
    expect(script).toContain('measuredDocHeight');
  });

  it('紧凑档：格数 × 单格高超过视口七成才挂上', () => {
    // 用数学推算而不是实测：改档会改变导轨高度，以高度为判据会跟 ResizeObserver 来回
    expect(script).toContain('const PITCH = { desk: 16, touch: 22 }');
    expect(script).toContain('window.innerHeight * 0.7');
    expect(css).toContain('.outline-rail.is-compact .outline-dash');
  });

  it('整列连续命中：短横之间没有缝，pointermove 才不会断', () => {
    /* 早先是「8px 线 + 8px 缝」：缝不吃指针，指针落在缝里时 pointermove
       根本不触发 —— 波峰断在缝上、停留计时也不启动，面板扫到一半不展开。
       现在格距全部交给短横自己的 hit 区，gap 必须是 0。 */
    const dashes = block('.outline-dashes', 'width: calc');
    expect(dashes).toContain('gap: 0');
    expect(block('.outline-dash', '--grow')).toContain('height: 16px');
    // 脚本的 PITCH.desk 与这里的 16px 是同一个数
    expect(script).toContain('desk: 16');
  });

  it('长文逐行入场封顶，面板不会只剩空框；退场面板不吃指针', () => {
    /* C++ API设计.html 有 374 个标题：原 delay = --i * 12ms，面板滚到当前章
       （--i ≈ 150）后 160ms 就出现、可见行却要 1.8s 才开始淡入；鼠标移进面板 /
       内容区时反复开合还会重置动画，表现成「只剩框」。 */
    const float = css.slice(css.indexOf('/* ===== 浮动大纲'));
    const rowOpen = float.match(/\.outline-rail\.is-open \.outline-row \{([\s\S]*?)\}/)?.[1] ?? '';
    expect(rowOpen).toContain('min(var(--i, 0), 10) * 12ms');
    expect(rowOpen).not.toContain('calc(var(--i, 0) * 12ms)');
    // 退场 180ms 内面板已透明但还没 hidden，不能再挡住正文点击
    const panel = float.match(/\.outline-panel \{([\s\S]*?)\}/)?.[1] ?? '';
    expect(panel).toContain('pointer-events: none');
    const panelOpen =
      float.match(/\.outline-rail\.is-open \.outline-panel \{([\s\S]*?)\}/)?.[1] ?? '';
    expect(panelOpen).toContain('pointer-events: auto');
  });

  it('右侧大纲：行与预览卡都右对齐，层级缩进从右侧往里', () => {
    /* 主页、关于本站 / 更新日志弹窗、博客文章、资源详情的面板都坐在导轨左侧。
       原来文字左对齐，面板左缘贴着一排字、右缘却空出一大截，和紧贴右缘的短横
       读起来是两套坐标。现在文字贴导轨这一侧，树面板用嵌套容器缩进，面板按最长
       一行收宽，不再在左侧留出大片空白。 */
    const row = block('.outline-row', 'text-align: right');
    expect(row).toContain('text-align: right');
    expect(block('.outline-preview', 'text-align: right')).toContain('text-align: right');
    const panel = block('.outline-panel', 'width: max-content');
    expect(panel).toContain('width: max-content');
    expect(panel).toContain('max-width: min(250px, 42vw)');
    // 弹窗导轨与页面大纲同源，不另写左对齐覆盖
    expect(css).not.toMatch(/\.site-modal-actions \.outline-row \{[^}]*text-align: left/);
  });

  it('树形面板：折叠箭头 + 每层 16px 缩进 + 导引线（与左侧目录同一规格）', () => {
    /* 方案 A（2026-12-28）：两侧都是可折叠树。
       - 右侧是左侧目录的镜像：子级往左缩进，每层 16px（左侧 .toc-item 的 1rem 同一档）；
       - 导引线不用逐层伪元素：每个 .outline-children 右边那条 1px 内阴影就是
         父级箭头中心垂下的线，嵌套一层多一根；用 inset box-shadow 而不是 border，
         线不占宽度，缩进正好 16px；
       - 折叠键是独立 <button>（aria-expanded / aria-label 由 setCollapsed 同步），
         叶子用等宽占位槽保持标签右缘对齐；
       - 当前分支：祖先节点挂 .is-branch，导引线与箭头提亮。 */
    expect(script).toContain('function buildTree(');
    expect(script).toContain("make('div', 'outline-node')");
    expect(script).toContain("make('button', 'outline-chev')");
    expect(script).toContain("make('span', 'outline-chev is-leaf')");
    expect(script).toContain("chev.setAttribute('aria-expanded', 'true')");
    expect(script).toContain("node.chev.setAttribute('aria-expanded', String(!collapsed))");
    expect(script).toContain("make('div', 'outline-panel outline-tree')");
    expect(script).toContain("node.node.classList.toggle('is-branch', ancestors.has(node))");
    // 树面板的键盘：镜像树里子级在左，← 展开 / 进子级，→ 折叠 / 回父级；上下跳过折叠子树
    expect(script).toContain('const visible = visibleIndices();');
    expect(script).toContain("if (event.key === 'ArrowLeft')");
    expect(script).toContain("if (event.key === 'ArrowRight')");
    expect(script).toContain('node.children[0].index');
    expect(script).toContain('node.parent.index');

    const children = block('.outline-tree .outline-node > .outline-children', 'margin-right');
    expect(children).toContain('margin-right: 16px;');
    expect(children).toContain('box-shadow: inset -1px 0 0 var(--line);');
    expect(block('.outline-node.is-branch > .outline-children', 'box-shadow')).toContain(
      'color-mix(in srgb, var(--line-accent) 55%, transparent)'
    );
    expect(block('.outline-node.is-collapsed > .outline-children', 'display')).toContain(
      'display: none;'
    );
    // 行内顺序：标签 + 箭头（row-reverse 把箭头放到贴导轨的右侧）
    expect(block('.outline-tree .outline-head', 'row-reverse')).toContain(
      'flex-direction: row-reverse;'
    );
    expect(block('.outline-tree .outline-row', 'flex: 1 1 auto')).toContain(
      'padding: 4px 2px 4px 8px;'
    );
    expect(block('.outline-chev svg', 'stroke')).toContain('transform: rotate(0deg);');
    expect(
      block('.outline-node.is-collapsed > .outline-head > .outline-chev svg', 'rotate(90deg)')
    ).toContain('transform: rotate(90deg);');
    expect(block('.outline-chev', 'flex: 0 0 18px')).toContain('flex: 0 0 18px;');
    // 触屏：箭头列加宽到 32px、行高 40px，行仍保持 44px 触控高度
    const touch = css.slice(css.indexOf('@media (hover: none) and (pointer: coarse)'));
    expect(touch).toContain('.outline-tree .outline-row {');
    expect(touch).toContain('padding: 10px 2px 10px 8px;');
    expect(touch).toContain('flex-basis: 32px;');
    // 扁平列表（弹窗导轨 / 卡片浮动条）不进树，不靠 --lvl 缩进
    expect(script).not.toContain("setProperty('--lvl'");
    expect(block('.outline-row', 'text-align: right')).toContain('padding: 4px 8px;');
  });

  it('胶囊分三段明度：已读 / 未读 / 当前，只有当前带色相', () => {
    // 已读段亮一档但不换色相 —— 整条导轨仍只有一处带色相
    const read = block('.outline-dash.is-read', 'color');
    expect(read).toContain('color: var(--ink-2)');
    expect(read).toContain('max(0.72');
    // 波峰扫过已读段照样要提亮到 1
    expect(read).toContain('0.5 + var(--grow) * 0.5');
    expect(script).toContain("dash.classList.toggle('is-read', i < at)");
    // 当前段是唯一的色相
    expect(block('.outline-dash.is-active', 'color')).toContain('color: var(--ink-accent)');
  });

  it('点完收起：听设置里的「点完目录就收起」，关掉时只跳转不关面板', () => {
    /* 设置第五行 railDismiss 由 fab.ts 取反写在 <html data-rail-stay-open> 上
       （有属性 = 保持展开；没有 = 收起，与脚本没跑起来时一致）。
       之前页面导轨的 row 点击固定 jump + closePanel(true)：开关关掉也照收，
       收起后焦点还掉回 body（键盘要从头 Tab 回来）。现在统一走 dismissAfterPick：
       展开时收起 + 焦点还给代表那一节的短横（preventScroll，正文不跟着挪），
       关掉时只跳转、面板留着、焦点留在那一行上；Esc 不受开关约束。 */
    expect(script).toContain('function dismissAfterPick(at: number): void');
    expect(script).toContain("hasAttribute('data-rail-stay-open')");
    expect(script).toContain('dismissAfterPick(owner[node.index]);');
    expect(script).toContain('dismissAfterPick(at);');
    expect(script).toMatch(
      /function dismissAfterPick[\s\S]{0,260}closePanel\(true\);[\s\S]{0,80}focusDash\(at, true\);/
    );
    expect(script).toContain('function focusDash(at: number, preventScroll = false): void');
    expect(script).toContain('dashNodes[at].focus({ preventScroll });');
    // 不再有绕开开关的固定收起
    expect(script).not.toMatch(
      /row\.addEventListener\('click', \(\) => \{\s*jump\(node\.index\);\s*closePanel\(true\);/
    );
  });
});
