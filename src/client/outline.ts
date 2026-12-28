/**
 * 浮动大纲：一条贴正文右缘的短横导轨，一格一个标题。
 *
 * 交互取自 gogoga-outline（Obsidian 插件），搬到 Web 上只保留四件事：
 *   ① 静止：一列等长短横，正在读的那一节是强调色；
 *   ② 悬停：短横按「指针到自己的距离」给高斯衰减的伸长，波峰连续跟着指针走，
 *      不在两格之间跳；
 *   ③ 停留：指针停住 420ms，整份大纲在导轨左侧展开（浮层，不推正文）；
 *   ④ 面板打开时导轨变滚动条：指针扫过只换高亮，点击才跳转并收起
 *      （收不收由设置里的「点完目录就收起」决定，与弹窗导轨同一开关）。
 *
 * 为什么由脚本造 DOM，而不是写进模板：
 *   三个页面（主页 / 博客文章 / 资源详情）各有自己的模板与构建脚本，大纲得从各自
 *   的正文里现读标题。造在 ui.js 里，模板只需要多一个 `[data-outline]` 属性。
 *
 * 它与左侧的目录托盘并存，不互斥：
 *   托盘是「可读的大纲」（层级、展开箭头、可关闭、占一列栅格），导轨是「位置指示器」
 *   （不占地、不提供关闭入口，只用一列短横回答「现在在第几节」）。两者回答的不是同一个
 *   问题，所以文章页托盘默认展开时导轨照样在 —— 托盘关掉也不会让导轨消失。
 *
 * 触屏也出（2026-12-10）：手机上没有 hover，波峰与停留展开都用不上，导轨退化成
 *   「一条可点的刻度」—— 短横加长到 14px、hit 区 18px、格数收到 12 格，点一格跳一节。
 *   桌面 26 格是一簇，触屏 12 格是一条能点的尺。
 *
 * 尺寸全在 style.css（--outline-base / --outline-extra），脚本只写 0–1 的
 * `--grow`；唯一例外是 `--outline-right`（贴正文右缘的像素位置），因为列宽随
 * 视口 / 目录开合变化，CSS 拿不到正文 rect。
 */

/** 导轨上的一格：一条短横，以及它代表的那一节。 */
interface OutlineItem {
  el: HTMLElement;
  label: string;
  level: number;
  /** 这一节开头的几行文字，只给预览卡用（已抹掉标签）。 */
  excerpt: string;
}

/** 少于三个标题不值得出一条导轨 —— 两格短横比「读到底部」还费事。 */
const MIN_ITEMS = 3;
/** 页面至少要有这么多个视口高。导轨是「在长文里定位」的工具，
    一屏就读完的页面（当前五篇资源详情都是 1.0–1.3 屏）用它只是噪音。 */
const MIN_SCREENS = 1.6;
/** 导轨最多几道短横。26 × 16px = 416px，还在「一簇」的尺度内（紧凑档会再压）。 */
const MAX_DASHES = 26;
/** 指针停多久算「停住」。 */
const DWELL_MS = 420;
/** 动多少像素以内仍算停住（手抖不算移动）。 */
const DWELL_TOL = 3;
/** 离开导轨 / 面板后多久收起。这道宽限是「跨过中间那道缝」的唯一通道。 */
const CLOSE_MS = 180;
/** 高斯衰减半径（px）：约三格之内还能看出隆起。 */
const SIGMA = 30;
/** 预览卡里正文的字数上限。 */
const EXCERPT_LEN = 110;

function textOf(node: Element | null): string {
  if (!node) return '';
  return (node.textContent || '').replace(/\s+/g, ' ').trim();
}

/** 标题之后、下一个标题之前的那一段文字（只取第一个块，够预览用了）。 */
function excerptAfter(heading: HTMLElement): string {
  let out = '';
  let node = heading.nextElementSibling;
  while (node && out.length < EXCERPT_LEN) {
    if (/^H[1-6]$/.test(node.tagName)) break;
    // 代码块 / 图表的文字进预览没有意义，跳过去接着找下一段
    if (!node.matches('pre, .code-block, .diagram-block')) out += ` ${textOf(node)}`;
    node = node.nextElementSibling;
  }
  return out.replace(/\s+/g, ' ').trim().slice(0, EXCERPT_LEN);
}

/** 首页每节里还能再点名的小块。卡片网格是运行时渲染的（接口快慢不定），
    不进来 —— 只采模板里写死、load 之后必然在的那些。
    技能分组（语言 / 系统与底层 / AI 与数据 / 工程与工具）由 main.ts 的 renderSkills()
    同步写进 #skillsContainer，早于导轨初始化（load + 滚动/指针/1.2s 之后），可以采。 */
const HOME_SUB = '.about-facts dt, .about-skills-label, .skill-group-title, .contact-row-label';

/** 首页二级项的一句话摘要：资质取值、技能取技能组、技能分组取组内技能、渠道取地址。 */
function homeDetail(node: HTMLElement): string {
  if (node.matches('.about-skills-label')) {
    return textOf(node.parentElement?.querySelector('.skill-groups') ?? null);
  }
  if (node.matches('.skill-group-title')) {
    const chips = node.parentElement?.querySelectorAll('.skill-group-items .skill-chip') ?? [];
    return [...chips]
      .map((chip) => textOf(chip))
      .filter(Boolean)
      .join(' · ');
  }
  const row = node.closest('.contact-row');
  if (row) return textOf(row.querySelector('.contact-row-value'));
  // dt 的值在紧邻的 dd 上
  return textOf(node.nextElementSibling ?? null);
}

/**
 * 从作用域里读标题。
 *
 * 首页是 `<main data-outline>`：一层一个 `section`，名字取区块标题（图标是 svg，
 * 没有文字，textContent 拿到的就是「关于」这类词）；节内再采一小层（`HOME_SUB`）。
 * 阅读页是正文容器：一格一个 h2/h3/h4，层级直接拿来缩进。
 */
function collect(scope: HTMLElement): OutlineItem[] {
  const items: OutlineItem[] = [];
  if (scope.tagName === 'MAIN') {
    scope.querySelectorAll<HTMLElement>(':scope > section').forEach((section) => {
      // 首屏 hero 只有一个 <img> 字标，没有可念的名字 —— 它不是「一节」，跳过
      const label = textOf(section.querySelector('.section-heading'));
      if (!label) return;
      const lede = textOf(section.querySelector('.section-lede'));
      items.push({
        el: section,
        label,
        level: 2,
        // 不是每节都有导语（关于 / 联系没有），退回正文第一段，别让预览卡空着
        excerpt: (lede || textOf(section.querySelector('.about-text, p'))).slice(0, EXCERPT_LEN),
      });
      /* 首页只有五个大节。全给一级时，导轨是屏幕正中一簇 50px 的短线、面板是
         五行两个字的词 —— 看起来像装饰而不是大纲。往下再采一层，节内那些
         「有名字、跳得过去」的小块（技能、资质三行、三个联系渠道）成为二级格：
         导轨有 12 格，面板有两级缩进，预览卡也有话可说。 */
      section.querySelectorAll<HTMLElement>(HOME_SUB).forEach((node) => {
        const name = textOf(node);
        if (!name) return;
        items.push({
          el: node,
          label: name,
          // 技能分组挂在「技能」下：第三层再往下采一层，树里才会多出一根内层导引线
          level: node.matches('.skill-group-title') ? 4 : 3,
          excerpt: homeDetail(node).slice(0, EXCERPT_LEN),
        });
      });
    });
    return items;
  }
  scope.querySelectorAll<HTMLElement>('h2, h3, h4').forEach((heading) => {
    items.push({
      el: heading,
      label: textOf(heading) || '未命名',
      level: Number(heading.tagName.slice(1)) || 2,
      excerpt: excerptAfter(heading),
    });
  });
  return items;
}

/**
 * 挑出导轨上留哪几格（返回 items 的下标）。
 *
 * 全文放得下就全放。放不下时先削层级 —— 隐藏的子标题算在它上面那道短横里，
 * 这也是 gogoga 的做法：读者在导轨上认的是「第几章」，不是「第几小节」。
 * 连最浅的一级都放不下（一篇文章 30 个 h2）才退到等距抽样。
 */
function pickDashes(items: OutlineItem[], limit: number): number[] {
  const all = items.map((_, i) => i);
  if (items.length <= limit) return all;

  const levels = [...new Set(items.map((item) => item.level))].sort((a, b) => a - b);
  for (const cap of levels) {
    const kept = all.filter((i) => items[i].level <= cap);
    if (kept.length <= limit) return kept;
  }
  const step = Math.ceil(items.length / limit);
  return all.filter((i) => i % step === 0);
}

/** 面板里的树节点：按标题级别兜成父子，折叠箭头与层级导引线都挂在它上面。 */
interface OutlineNode {
  /** 对应 items 的下标（也等于 rows 的下标）。 */
  index: number;
  level: number;
  parent: OutlineNode | null;
  children: OutlineNode[];
  node: HTMLElement;
  chev: HTMLButtonElement | null;
}

const CHEVRON_SVG =
  '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2.4 3.6 5 6.2 7.6 3.6"/></svg>';

/** 扁平标题表 → 父子树。同级或更浅的标题把栈顶弹掉，最近一个更浅的就是父级。 */
function buildTree(items: OutlineItem[]): { roots: OutlineNode[]; nodes: OutlineNode[] } {
  const nodes: OutlineNode[] = [];
  const roots: OutlineNode[] = [];
  const stack: OutlineNode[] = [];
  items.forEach((item, index) => {
    const node: OutlineNode = {
      index,
      level: item.level,
      parent: null,
      children: [],
      node: null!,
      chev: null,
    };
    while (stack.length && stack[stack.length - 1].level >= item.level) stack.pop();
    const parent = stack[stack.length - 1] ?? null;
    node.parent = parent;
    if (parent) parent.children.push(node);
    else roots.push(node);
    stack.push(node);
    nodes[index] = node;
  });
  return { roots, nodes };
}

function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  return node;
}

function createRail(items: OutlineItem[], scope: HTMLElement): void {
  /* 触屏只留 12 格。一格在触屏上是 18px 高的 hit 区 + 4px 间距，24 格就是 528px ——
     667px 的屏上正好顶进导航与底部坞，手指也够不准。桌面 26 格是一簇，触屏 12 格
     是一条能点的刻度。 */
  const touch = window.matchMedia('(hover: none) and (pointer: coarse)').matches;
  const dashIdx = pickDashes(items, touch ? 12 : MAX_DASHES);

  /* 每个 item 归到哪道短横：自己不在导轨上时，算在上面最近的那一格。
     这样「正在读第 3.4 小节」时，第 3 章那道短横照样亮。 */
  const owner: number[] = [];
  let cursor = 0;
  for (let i = 0; i < items.length; i += 1) {
    const at = dashIdx.indexOf(i);
    if (at >= 0) cursor = at;
    owner[i] = cursor;
  }

  /* 是 <div> 不是 <nav>：站点的全局规则直接挂在不带类名的 `nav` 上
     （width:100%、height:58px、sticky、backdrop-filter），rail 会被当成第二条导航栏。
     语义靠 role 补，样式靠自己的类。 */
  const rail = make('div', 'outline-rail');
  rail.setAttribute('role', 'navigation');
  rail.setAttribute('aria-label', '页内大纲');

  const dashes = make('div', 'outline-dashes');
  /* 面板是一棵可折叠的树（.outline-tree）；弹窗导轨与卡片浮动条是扁平列表，
     不带这个类，也就不出多余的箭头。 */
  const panel = make('div', 'outline-panel outline-tree');
  panel.hidden = true;
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-label', '大纲');

  const preview = make('div', 'outline-preview');
  preview.hidden = true;
  preview.setAttribute('aria-hidden', 'true');
  const previewTitle = make('span', 'outline-preview-title');
  const previewText = make('span', 'outline-preview-text');
  preview.append(previewTitle, previewText);

  rail.append(dashes, preview, panel);

  const dashNodes = dashIdx.map((itemIndex, at) => {
    const item = items[itemIndex];
    const dash = make('button', 'outline-dash');
    dash.type = 'button';
    dash.setAttribute('aria-label', item.label);
    dash.setAttribute('aria-expanded', 'false');
    // 只有当前那一格在 Tab 序列里，其余靠方向键 —— 否则一篇长文光大纲就要按 20 下
    dash.tabIndex = at === 0 ? 0 : -1;
    dash.addEventListener('click', () => {
      jump(itemIndex);
      dismissAfterPick(at);
    });
    dashes.append(dash);
    return dash;
  });

  /* --- 树：按标题级别兜成父子，再按文档顺序建 DOM ---
     右侧是文章左侧目录的镜像 —— 子级往左缩进（CSS 里每层 16px），箭头在行尾
     贴导轨一侧。rows 仍按 items 下标存好，高亮、聚焦、滚动都查同一张表。 */
  const tree = buildTree(items);
  const nodes = tree.nodes;
  const rows: HTMLButtonElement[] = [];

  function buildPanelNode(node: OutlineNode): HTMLElement {
    const item = items[node.index];
    const wrap = make('div', 'outline-node');
    const head = make('div', 'outline-head');
    let chev: HTMLButtonElement | null = null;
    if (node.children.length > 0) {
      chev = make('button', 'outline-chev');
      chev.type = 'button';
      chev.tabIndex = -1;
      chev.setAttribute('aria-expanded', 'true');
      chev.setAttribute('aria-label', `折叠 ${item.label}`);
      chev.innerHTML = CHEVRON_SVG;
      chev.addEventListener('click', (event) => {
        event.stopPropagation();
        setCollapsed(node, !wrap.classList.contains('is-collapsed'));
      });
      head.append(chev);
    } else {
      // 叶子也占一格箭头列，同级标签的右缘才对得齐
      const leaf = make('span', 'outline-chev is-leaf');
      leaf.setAttribute('aria-hidden', 'true');
      head.append(leaf);
    }
    const row = make('button', 'outline-row');
    row.type = 'button';
    row.tabIndex = -1;
    row.style.setProperty('--i', String(node.index));
    row.textContent = item.label;
    row.addEventListener('click', () => {
      jump(node.index);
      dismissAfterPick(owner[node.index]);
    });
    rows[node.index] = row;
    node.node = wrap;
    node.chev = chev;
    head.append(row);
    wrap.append(head);
    if (node.children.length > 0) {
      const children = make('div', 'outline-children');
      for (const child of node.children) children.append(buildPanelNode(child));
      wrap.append(children);
    }
    return wrap;
  }

  for (const root of tree.roots) panel.append(buildPanelNode(root));

  function setCollapsed(node: OutlineNode, collapsed: boolean): void {
    if (!node.chev) return;
    node.node.classList.toggle('is-collapsed', collapsed);
    node.chev.setAttribute('aria-expanded', String(!collapsed));
    node.chev.setAttribute(
      'aria-label',
      `${collapsed ? '展开' : '折叠'} ${items[node.index].label}`
    );
  }

  /** 祖先里有折叠着的节点，这一行就在面板里不可见（键盘上下与滚动都要跳过它）。 */
  function isVisibleNode(node: OutlineNode): boolean {
    for (let parent = node.parent; parent; parent = parent.parent) {
      if (parent.node.classList.contains('is-collapsed')) return false;
    }
    return true;
  }

  function visibleIndices(): number[] {
    const out: number[] = [];
    for (const node of nodes) if (isVisibleNode(node)) out.push(node.index);
    return out;
  }

  document.body.append(rail);

  /* --- 几何：短横中心相对容器顶的距离 ---
     容器是 fixed 并且只装短横，滚动不改变它的位置，所以只在尺寸变化时重量。
     一次读一批 rect 算完，别在 pointermove 里做布局查询。 */
  let centers: number[] = [];
  let itemTops: number[] = [];
  let containerTop = 0;
  let railHeight = 0;
  /** 整条导轨是否真的有布局尺寸（≤1023 / 打印时是 display: none）。 */
  let railVisible = false;

  /* 导轨贴在哪：读正文右缘，把短横放在它外侧 10px。
     - 阅读页读 `[data-outline]` 自身（正文列）；
     - 首页读 `.section-header`（section 的内容框，正文列在它里面）。
     只在尺寸变化时量一次，滚动中不读布局。 */
  function position(): void {
    const ref =
      scope.tagName === 'MAIN'
        ? scope.querySelector<HTMLElement>('.section-header') || scope
        : scope;
    const box = ref.getBoundingClientRect();
    const rightSpace = Math.max(0, window.innerWidth - box.right);
    /* 窄了就收成 16px 短横，别把正文挤走 */
    const narrow = rightSpace < 50;
    rail.classList.toggle('is-narrow', narrow);
    /* 导轨的宽由 CSS 决定（桌面 26 / 窄桌面 16 / 触屏 20），这里直接读它 ——
       脚本里再写一份常量，触屏加宽之后就会悄悄算错、把短横推进正文。 */
    const width = Math.round(dashes.getBoundingClientRect().width);
    const gap = 10;
    /* 4px 是下限：短横右缘离滚动条（10px）还有 6px，仍点得到。 */
    rail.style.setProperty(
      '--outline-right',
      `${Math.max(4, Math.round(rightSpace - gap - width))}px`
    );
  }

  /* 导轨只占视口中间七成。手机上 24 格 × 22px（触屏档的行高）已经是 528px，
     在 667px 的屏上会顶进导航与底部坞里，溢出视口的那半截连着高亮一起看不见 ——
     这才是「胶囊不在当前页」。用数学推算而不是实测：`fit()` 改档会改变导轨高度，
     以高度为判据会跟 ResizeObserver 打成来回。每格占高与 style.css 保持同步，
     由 outline-rail.test.ts 钉住。 */
  const PITCH = { desk: 16, touch: 22 } as const;

  function fit(): void {
    const pitch = touch ? PITCH.touch : PITCH.desk;
    rail.classList.toggle('is-compact', dashNodes.length * pitch > window.innerHeight * 0.7);
  }

  function measure(): void {
    position();
    fit();
    const box = rail.getBoundingClientRect();
    containerTop = box.top;
    railHeight = box.height;
    railVisible = box.width > 0;
    centers = dashNodes.map((dash) => {
      const rect = dash.getBoundingClientRect();
      return rect.top + rect.height / 2 - box.top;
    });
    /* 标题的文档坐标只量一次：滚动时用 scrollY 比较，不再逐项读 rect。
       图片 / 字体 / 目录开合改变高度时由 ResizeObserver 重新量。 */
    const top = window.scrollY;
    itemTops = items.map((item) => item.el.getBoundingClientRect().top + top);
    measuredDocHeight = document.documentElement.scrollHeight;
  }

  let active = -1;
  function setActive(itemIndex: number): void {
    if (itemIndex === active) return;
    active = itemIndex;
    const at = owner[itemIndex];
    dashNodes.forEach((dash, i) => {
      dash.classList.toggle('is-active', i === at);
      /* 已读那一段比未读亮一档（明度不同、色相不动）：滚动时这道分界一路往上走，
         比「一格青 + 一列灰」更能读出进度。 */
      dash.classList.toggle('is-read', i < at);
      dash.tabIndex = i === at ? 0 : -1;
    });
    rows.forEach((row, i) => row.classList.toggle('is-active', i === itemIndex));
    /* 当前分支：祖先节点的导引线与箭头提亮；折叠着的祖先顺手展开 ——
       否则滚进一个被收起的小节，面板里根本看不到当前行在哪。 */
    const ancestors = new Set<OutlineNode>();
    for (let node = nodes[itemIndex]?.parent ?? null; node; node = node.parent) {
      ancestors.add(node);
      if (node.node.classList.contains('is-collapsed')) setCollapsed(node, false);
    }
    for (const node of nodes) node.node.classList.toggle('is-branch', ancestors.has(node));
  }

  function currentItem(): number {
    /* 判定线取视口 32% 处：比导航下沿低一档，读者目光落在正文上部时，
       指示的正是「正在读」的那一节，而不是刚滚过去的那一节。
       用缓存的文档坐标 + scrollY，滚动时不再逐项 getBoundingClientRect。 */
    const line = window.scrollY + window.innerHeight * 0.32;
    /* 滚到底时最后几节永远越不过判定线（它们在文档底部，撑不到 32% 那么高），
       高亮会一直停在倒数第几节 —— 手机短屏上尤其明显。到底就认最后一节。 */
    if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 4) {
      return itemTops.length - 1;
    }
    let index = 0;
    for (let i = 0; i < itemTops.length; i += 1) {
      if (itemTops[i] <= line) index = i;
    }
    return index;
  }

  let scrollTick = 0;
  /** 上次 measure 时的文档高度。首页的 section 带着 `content-visibility: auto`
     与 500px 占位：滚到哪一节、那一节才撑到真实高度，文档总高一路在长，
       `itemTops` 里靠后的那些坐标全是旧值 —— 高亮于是「跑后面」，指的不是当前这节。
       文档高度一变就重量一次，代价是 12 / 163 次 rect 读。 */
  let measuredDocHeight = 0;
  /** 刚点完的那一格：滚动落定之前由它顶着高亮（见 jump）。 */
  let pinned = -1;
  let pinTimer = 0;

  function syncActive(): void {
    // 整条被 CSS 藏起来时（窄屏 / 手动关闭）不做无用功
    if (scrollTick || !railVisible) return;
    scrollTick = requestAnimationFrame(() => {
      scrollTick = 0;
      const docHeight = document.documentElement.scrollHeight;
      if (docHeight !== measuredDocHeight) {
        measuredDocHeight = docHeight;
        measure();
      }
      // 刚点完那一格：落点在滚动中会一路「路过」下一节，别让它把高亮抢走
      setActive(pinned >= 0 ? pinned : currentItem());
    });
  }

  /* 点完一格之后把那格"钉住"，直到用户自己滚动。
     不加锁的话，smooth scroll 的每一帧都会走 syncActive → currentItem，而判定线
     在视口 32% 处 —— 落点刚停在 106px，32% 那条线（≈288px）已经把下一节也划进来，
     于是「点第 4 章、亮第 5 章」。钉住之后点哪亮哪，滚了才回到跟随。
     解锁不靠定时器：定时器会在用户什么都没做的时候把高亮挪走，等于白钉。
     只认真正的滚动意图（滚轮 / 手指 / 滚动键），程序滚动不触发它们；
     另留一条 3s 兜底，免得异常情况下永远钉着。 */
  function unpin(): void {
    if (pinned < 0) return;
    pinned = -1;
    syncActive();
  }

  function jump(itemIndex: number): void {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    items[itemIndex].el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    pinned = itemIndex;
    window.clearTimeout(pinTimer);
    pinTimer = window.setTimeout(unpin, 3000);
    setActive(itemIndex);
  }

  /* --- 状态（开合与波峰都要读，声明放在最前面） --- */
  let open = false;
  let dwellTimer = 0;
  let closeTimer = 0;
  let pendingY = 0;
  let lastY = Number.NEGATIVE_INFINITY;
  let frame = 0;
  /** 预览卡当前贴着的短横下标；-1 = 没有卡片。 */
  let crestDash = -1;
  /** 面板当前高亮的行下标；-1 = 没有高亮。 */
  let crestRow = -1;

  function setGrow(dash: HTMLElement, grow: number): void {
    const value = Math.round(grow * 100) / 100;
    const text = String(value);
    if (dash.dataset.grow !== text) {
      dash.dataset.grow = text;
      dash.style.setProperty('--grow', text);
    }
  }

  function resetWave(): void {
    dashNodes.forEach((dash) => setGrow(dash, 0));
    crestDash = -1;
    preview.hidden = true;
  }

  /** 预览卡贴着当前那道短横，上下夹在容器里 —— 别让卡片滑出屏幕。 */
  function showPreview(at: number): void {
    if (crestDash === at && !preview.hidden) return;
    crestDash = at;
    const item = items[dashIdx[at]];
    previewTitle.textContent = item.label;
    previewText.textContent = item.excerpt;
    previewText.hidden = !item.excerpt;
    preview.hidden = false;
    const height = preview.offsetHeight;
    preview.style.top = `${Math.round(Math.max(0, Math.min(centers[at] - height / 2, railHeight - height)))}px`;
  }

  /** 面板打开时，波峰不叠一张预览卡，改成选中面板里对应的那一行。 */
  function highlightRow(at: number): void {
    const index = dashIdx[at];
    if (crestRow === index) return;
    crestRow = index;
    rows.forEach((row, i) => row.classList.toggle('is-crest', i === index));
    // 被折叠藏起来的行没有几何，别去滚它
    if (!isVisibleNode(nodes[index])) return;
    // 手动滚动面板，不用 scrollIntoView：后者会连带滚动文档
    scrollRowIntoPanel(rows[index]);
  }

  function paint(): void {
    frame = 0;
    let best = 0;
    let bestDy = Number.POSITIVE_INFINITY;
    for (let i = 0; i < dashNodes.length; i += 1) {
      const dy = pendingY - (containerTop + centers[i]);
      setGrow(dashNodes[i], Math.exp(-((dy / SIGMA) ** 2)));
      const distance = Math.abs(dy);
      if (distance < bestDy) {
        bestDy = distance;
        best = i;
      }
    }
    if (open) highlightRow(best);
    else showPreview(best);
  }

  /** 行顶相对面板内容顶的距离。树是嵌套容器，offsetTop 会随 offsetParent 变，
      统一用 rect 换算（只在打开面板 / 指向某一行时调用，不在滚动里跑）。 */
  function panelTopOf(row: HTMLElement): number {
    return row.getBoundingClientRect().top - panel.getBoundingClientRect().top + panel.scrollTop;
  }

  function scrollRowIntoPanel(row: HTMLElement): void {
    const top = panelTopOf(row);
    if (top < panel.scrollTop) panel.scrollTop = top - 8;
    else if (top + row.offsetHeight > panel.scrollTop + panel.clientHeight) {
      panel.scrollTop = top + row.offsetHeight - panel.clientHeight + 8;
    }
  }

  function openPanel(): void {
    if (open || !items.length) return;
    open = true;
    preview.hidden = true;
    crestDash = -1;
    crestRow = -1;
    dashNodes.forEach((dash) => dash.setAttribute('aria-expanded', 'true'));
    panel.hidden = false;
    // 当前章节先滚进面板视野，长文打开时才不会停在第 1 章
    const row = rows[active < 0 ? 0 : active];
    panel.scrollTop = Math.max(0, panelTopOf(row) - panel.clientHeight / 2);
    // 逐行入场要等面板有尺寸之后再挂类，否则第一次过渡会被 display 的变化吃掉
    requestAnimationFrame(() => rail.classList.add('is-open'));
  }

  function closePanel(immediate?: boolean): void {
    window.clearTimeout(closeTimer);
    window.clearTimeout(dwellTimer);
    dwellTimer = 0;
    if (!open) return;
    open = false;
    rail.classList.remove('is-open');
    dashNodes.forEach((dash) => dash.setAttribute('aria-expanded', 'false'));
    if (immediate) {
      panel.hidden = true;
      return;
    }
    // 留一档退场：面板直接消失会像被切掉
    closeTimer = window.setTimeout(() => {
      if (!open) panel.hidden = true;
    }, 180);
  }

  /** 点完一条短横 / 一行之后的收尾，听设置里的「点完目录就收起」。
   *
   *  开关状态由 fab.ts 取反写在 `<html data-rail-stay-open>` 上（bundle 间只靠这个属性
   *  通信，默认没有属性 = 收起）：关掉时（有属性）只跳转、面板留着，方便接着点下一节、
   *  键盘 ↓ 能继续走；打开时收起并把焦点还给代表那一节的短横 —— 不还给短横的话焦点会
   *  随面板隐藏掉回 body，键盘要从头 Tab 回来。与弹窗导轨的 `dismissRail()` 同一语义；
   *  Esc 不受开关约束，始终能收起（见 keydown 的 Escape 分支）。 */
  function dismissAfterPick(at: number): void {
    if (document.documentElement.hasAttribute('data-rail-stay-open')) return;
    closePanel(true);
    focusDash(at, true);
  }

  function armDwell(): void {
    window.clearTimeout(dwellTimer);
    dwellTimer = window.setTimeout(() => {
      dwellTimer = 0;
      if (!open) openPanel();
    }, DWELL_MS);
  }

  rail.addEventListener('pointerenter', () => {
    window.clearTimeout(closeTimer);
    window.clearTimeout(dwellTimer);
    dwellTimer = 0;
  });

  rail.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse') return;
    /* 面板打开后，指针一旦进到面板里就不再重算波峰。
       paint() 会按「离指针最近的那道短横」把面板滚过去（面板打开时它是滚动条），
       而指针在面板里移动时，这个「最近的短横」跟着 clientY 一路变 —— 面板自己往上
       滚，行从指针底下溜走，松手点到的就是邻居那一行。这就是「点不中中间那几行」
       的成因：越靠面板中部，被滚走的距离越大。 */
    if (open && event.target instanceof Node && panel.contains(event.target)) return;
    pendingY = event.clientY;
    /* 只有「真的动了」才重置停留计时。反过来，扫动时每次移动都把计时推后，
       所以扫过导轨永远不会展开面板 —— 停住才展开，这是它唯一的意义。 */
    if (Math.abs(pendingY - lastY) > DWELL_TOL) {
      lastY = pendingY;
      armDwell();
    } else if (!dwellTimer && !open) {
      armDwell();
    }
    if (!frame) frame = requestAnimationFrame(paint);
  });

  rail.addEventListener('pointerleave', () => {
    window.clearTimeout(dwellTimer);
    dwellTimer = 0;
    resetWave();
    if (!open) return;
    // 指针跨过导轨与面板之间那 8px 时会先 leave、再 enter：这道宽限就是那座桥
    window.clearTimeout(closeTimer);
    closeTimer = window.setTimeout(() => closePanel(), CLOSE_MS);
  });

  rail.addEventListener('pointercancel', () => {
    resetWave();
    closePanel(true);
  });

  /* --- 键盘：导轨是一个 Tab 停靠点，方向键在格间走，回车展开完整大纲 --- */
  function focusDash(at: number, preventScroll = false): void {
    dashNodes.forEach((dash, i) => {
      dash.tabIndex = i === at ? 0 : -1;
    });
    dashNodes[at].focus({ preventScroll });
  }

  function focusRow(index: number): void {
    // 被折叠藏着的行 display: none，聚焦不上 —— 先把祖先展开
    for (let node = nodes[index].parent; node; node = node.parent) {
      if (node.node.classList.contains('is-collapsed')) setCollapsed(node, false);
    }
    rows[index].focus({ preventScroll: true });
    scrollRowIntoPanel(rows[index]);
  }

  rail.addEventListener('keydown', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const dash = target.closest<HTMLElement>('.outline-dash');
    const row = target.closest<HTMLElement>('.outline-row');

    if (event.key === 'Escape') {
      if (!open) return;
      event.preventDefault();
      closePanel(true);
      if (row) focusDash(owner[active < 0 ? 0 : active]);
      return;
    }

    if (row) {
      const index = rows.indexOf(row as HTMLButtonElement);
      const node = nodes[index];
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        // 上下只在看得见的行之间走：折叠起来的小节整棵跳过
        const visible = visibleIndices();
        const at = visible.indexOf(index);
        const next = visible[at + (event.key === 'ArrowDown' ? 1 : -1)];
        if (next !== undefined) focusRow(next);
        return;
      }
      /* 右侧大纲是左侧目录的镜像：子级在左。所以 ← 展开 / 进首个子级，
         → 折叠 / 回父级 —— 与左侧目录的 ←→ 正好相反，方向跟着缩进走。 */
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        if (node.children.length === 0) return;
        if (node.node.classList.contains('is-collapsed')) setCollapsed(node, false);
        else focusRow(node.children[0].index);
        return;
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        if (node.children.length > 0 && !node.node.classList.contains('is-collapsed')) {
          setCollapsed(node, true);
        } else if (node.parent) {
          focusRow(node.parent.index);
        }
        return;
      }
      return;
    }

    if (!dash) return;
    const at = dashNodes.indexOf(dash as HTMLButtonElement);

    // 回车不是「跳过去」，是「展开完整大纲」—— 导轨上的大纲是按层级削过的
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openPanel();
      focusRow(active < 0 ? 0 : active);
      return;
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      openPanel();
      focusRow(active < 0 ? 0 : active);
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const next = at + (event.key === 'ArrowDown' ? 1 : -1);
    if (next < 0 || next >= dashNodes.length) return;
    focusDash(next);
    setActive(dashIdx[next]);
  });

  // 焦点 / 指针落到导轨外（点了别处）就收起：面板是浮层，不该挂在屏幕上
  document.addEventListener('pointerdown', (event) => {
    if (!open) return;
    const target = event.target;
    if (target instanceof Node && rail.contains(target)) return;
    closePanel();
  });

  window.addEventListener(
    'resize',
    () => {
      measure();
      syncActive();
    },
    { passive: true }
  );
  /* 手机地址栏收起 / 展开只动 visualViewport，不触发 window.resize。
     视口高了 60px，紧凑档与判定线都得跟着重算，否则滚动一段之后高亮会整体偏。 */
  window.visualViewport?.addEventListener(
    'resize',
    () => {
      measure();
      syncActive();
    },
    { passive: true }
  );
  /* 导轨会整条 display: none（目录托盘打开 / 窄屏），而它一露出来尺寸就变了。
     用 ResizeObserver 而不是在 pointerenter 里补一次量：显隐、断点、字号变化
     都走同一条路径，也不会在每次进导轨时多做一次布局查询。 */
  new ResizeObserver(() => {
    measure();
    syncActive();
  }).observe(rail);
  /* 正文列宽 / 高度变化（目录托盘开合、图片解码、窗口缩放）都重新量一次：
     导轨的位置跟着正文右缘走，标题的文档坐标也会随高度变。 */
  new ResizeObserver(() => {
    measure();
    syncActive();
  }).observe(scope);
  /* 目录托盘开合 / 首行缩进 / 阅读宽度切换只改 body 的 class，正文列宽本身
     未必变（托盘占的是栅格另一列），ResizeObserver 因此收不到 —— 监听 class
     变化重新量一次，导轨才会跟着正文右缘移动。 */
  new MutationObserver(() => {
    measure();
    syncActive();
  }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  void document.fonts?.ready.then(() => {
    measure();
    syncActive();
  });
  window.addEventListener('scroll', syncActive, { passive: true });
  /* 用户真正的滚动意图才解除 jump 的钉住（见 unpin）：滚轮 / 手指滑动 / 滚动键。
     程序化的 smooth scroll 不触发这三类事件，落点期间不会被误解锁；
     触屏 tap 只发 touchstart 不发 touchmove，点完也不会立刻掉回跟随。 */
  window.addEventListener('wheel', unpin, { passive: true });
  window.addEventListener('touchmove', unpin, { passive: true });
  window.addEventListener('keydown', (event) => {
    if (/^(Arrow|Page|Home|End| )/.test(event.key)) unpin();
  });

  measure();
  setActive(currentItem());
}

function init(): void {
  const scope = document.querySelector<HTMLElement>('[data-outline]');
  if (!scope) return;
  const items = collect(scope);
  if (items.length < MIN_ITEMS) return;
  /* 高度判据必须等资源就位再量：DOMContentLoaded 时字体和图片还没撑开，
     同一个小窝详情页能差出半屏，判据会随加载时机变。导轨是 fixed 的，
     晚一步出现不引起布局偏移，所以宁可等到 load。 */
  if (document.documentElement.scrollHeight < window.innerHeight * MIN_SCREENS) return;
  createRail(items, scope);
}

/** 导轨是非关键路径：等用户第一次滚动 / 移动指针时再建，最多等 1.2s。
 *
 *  之前是 load 之后立刻建：一篇文章要造 30 多个按钮并量一遍正文几何，
 *  4× CPU 下在 load 后紧跟一个 ~25ms 的长任务。导轨只在滚动定位时才有用，
 *  所以把这段工作挪到「用户真的要读」的那一刻；不滚动的用户 1.2s 后也会看到它。
 */
let started = false;

function start(): void {
  if (started) return;
  started = true;
  init();
}

function arm(): void {
  window.addEventListener('scroll', start, { once: true, passive: true });
  window.addEventListener('pointermove', start, { once: true, passive: true });
  window.setTimeout(start, 1200);
}

if (document.readyState === 'complete') {
  arm();
} else {
  window.addEventListener('load', arm, { once: true });
}
