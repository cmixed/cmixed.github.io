/**
 * 浮动大纲：一条贴正文右缘的短横导轨，一格一个标题。
 *
 * 交互取自 gogoga-outline（Obsidian 插件），搬到 Web 上只保留四件事：
 *   ① 静止：一列等长短横，正在读的那一节是强调色；
 *   ② 悬停：短横按「指针到自己的距离」给高斯衰减的伸长，波峰连续跟着指针走，
 *      不在两格之间跳；
 *   ③ 停留：指针停住 420ms，整份大纲在导轨左侧展开（浮层，不推正文）；
 *   ④ 面板打开时导轨变滚动条：指针扫过只换高亮，点击才跳转并收起。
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
/** 导轨最多几道短横。26 × 10px 间距 = 260px，还在「一簇」的尺度内。 */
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
/** 触屏没有 hover：导轨不铺短横，只留一颗右侧「大纲」手柄，点开完整面板。 */
const TOUCH = window.matchMedia('(hover: none), (pointer: coarse)').matches;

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

/**
 * 从作用域里读标题。
 *
 * 首页是 `<main data-outline>`：一格一个 `section`，名字取区块标题（图标是 svg，
 * 没有文字，textContent 拿到的就是「关于」这类词）。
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
function pickDashes(items: OutlineItem[]): number[] {
  const all = items.map((_, i) => i);
  if (items.length <= MAX_DASHES) return all;

  const levels = [...new Set(items.map((item) => item.level))].sort((a, b) => a - b);
  for (const cap of levels) {
    const kept = all.filter((i) => items[i].level <= cap);
    if (kept.length <= MAX_DASHES) return kept;
  }
  const step = Math.ceil(items.length / MAX_DASHES);
  return all.filter((i) => i % step === 0);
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
  const dashIdx = pickDashes(items);
  const baseLevel = Math.min(...items.map((item) => item.level));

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
  if (TOUCH) rail.classList.add('is-touch');

  const dashes = make('div', 'outline-dashes');
  const panel = make('div', 'outline-panel');
  panel.hidden = true;
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-label', '大纲');

  const searchBar = make('div', 'outline-search');
  const searchInput = document.createElement('input');
  searchInput.type = 'search';
  searchInput.className = 'outline-search-input';
  searchInput.placeholder = '搜索标题';
  searchInput.setAttribute('aria-label', '搜索大纲标题');
  searchInput.autocomplete = 'off';
  searchInput.spellcheck = false;
  searchBar.append(searchInput);
  const searchEmpty = make('p', 'outline-empty');
  searchEmpty.textContent = '没有匹配的标题';
  searchEmpty.hidden = true;
  panel.append(searchBar, searchEmpty);

  const preview = make('div', 'outline-preview');
  preview.hidden = true;
  preview.setAttribute('aria-hidden', 'true');
  const previewTitle = make('span', 'outline-preview-title');
  const previewText = make('span', 'outline-preview-text');
  preview.append(previewTitle, previewText);

  rail.append(dashes, preview, panel);

  /** 触屏唯一的入口：三条短横组成的手柄，点开后是完整大纲面板。 */
  const touchTrigger = TOUCH ? make('button', 'outline-trigger') : null;
  if (touchTrigger) {
    touchTrigger.type = 'button';
    touchTrigger.setAttribute('aria-label', '打开页内大纲');
    touchTrigger.setAttribute('aria-expanded', 'false');
    for (let i = 0; i < 3; i += 1) {
      touchTrigger.append(make('span', 'outline-trigger-line'));
    }
    rail.append(touchTrigger);
  }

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
      closePanel(true);
    });
    dashes.append(dash);
    return dash;
  });

  const rows = items.map((item, index) => {
    const row = make('button', 'outline-row');
    row.type = 'button';
    row.tabIndex = -1;
    row.style.setProperty('--lvl', String(item.level - baseLevel));
    row.style.setProperty('--i', String(index));
    row.textContent = item.label;
    row.addEventListener('click', () => {
      jump(index);
      closePanel(true);
    });
    panel.append(row);
    return row;
  });

  function filterRows(): void {
    const query = searchInput.value.trim().toLowerCase();
    let visible = 0;
    rows.forEach((row, index) => {
      const hit = !query || items[index].label.toLowerCase().includes(query);
      row.hidden = !hit;
      if (hit) visible += 1;
    });
    searchEmpty.hidden = !query || visible > 0;
    panel.scrollTop = 0;
  }

  function resetSearch(): void {
    if (!searchInput.value && !searchEmpty.hidden) return;
    searchInput.value = '';
    rows.forEach((row) => {
      row.hidden = false;
    });
    searchEmpty.hidden = true;
  }

  searchInput.addEventListener('input', filterRows);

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
    /* 正常档：26px 短横 + 10px 间距 + 至少 14px 离屏边。
       放不下就收成 16px 短横 / 4px 间距，导轨仍留在滚动条之外（≥14px）。 */
    const narrow = rightSpace < 50;
    rail.classList.toggle('is-narrow', narrow);
    const width = narrow ? 16 : 26;
    const gap = narrow ? 4 : 10;
    const right = Math.max(14, Math.round(rightSpace - gap - width));
    rail.style.setProperty('--outline-right', `${right}px`);
    /* 短横右缘离滚动条（10px）至少 4px：14px 这一档是下限。 */
  }

  function measure(): void {
    position();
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
  }

  let active = -1;
  function setActive(itemIndex: number): void {
    if (itemIndex === active) return;
    active = itemIndex;
    const at = owner[itemIndex];
    dashNodes.forEach((dash, i) => {
      dash.classList.toggle('is-active', i === at);
      dash.tabIndex = i === at ? 0 : -1;
    });
    rows.forEach((row, i) => row.classList.toggle('is-active', i === itemIndex));
  }

  function currentItem(): number {
    /* 判定线取视口 32% 处：比导航下沿低一档，读者目光落在正文上部时，
       指示的正是「正在读」的那一节，而不是刚滚过去的那一节。
       用缓存的文档坐标 + scrollY，滚动时不再逐项 getBoundingClientRect。 */
    const line = window.scrollY + window.innerHeight * 0.32;
    let index = 0;
    for (let i = 0; i < itemTops.length; i += 1) {
      if (itemTops[i] <= line) index = i;
    }
    return index;
  }

  let scrollTick = 0;
  function syncActive(): void {
    // 整条被 CSS 藏起来时（目录托盘打开 / 窄屏）不做无用功
    if (scrollTick || !railVisible) return;
    scrollTick = requestAnimationFrame(() => {
      scrollTick = 0;
      setActive(currentItem());
    });
  }

  function jump(itemIndex: number): void {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    items[itemIndex].el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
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
    // 手动滚动面板，不用 scrollIntoView：后者会连带滚动文档
    const row = rows[index];
    if (row.offsetTop < panel.scrollTop) panel.scrollTop = row.offsetTop - 8;
    else if (row.offsetTop + row.offsetHeight > panel.scrollTop + panel.clientHeight) {
      panel.scrollTop = row.offsetTop + row.offsetHeight - panel.clientHeight + 8;
    }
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

  function scrollRowIntoPanel(row: HTMLElement): void {
    if (row.offsetTop < panel.scrollTop) panel.scrollTop = row.offsetTop - 8;
    else if (row.offsetTop + row.offsetHeight > panel.scrollTop + panel.clientHeight) {
      panel.scrollTop = row.offsetTop + row.offsetHeight - panel.clientHeight + 8;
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
    touchTrigger?.setAttribute('aria-expanded', 'true');
    // 当前章节先滚进面板视野，长文打开时才不会停在第 1 章
    const row = rows[active < 0 ? 0 : active];
    panel.scrollTop = Math.max(0, row.offsetTop - panel.clientHeight / 2);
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
    resetSearch();
    dashNodes.forEach((dash) => dash.setAttribute('aria-expanded', 'false'));
    touchTrigger?.setAttribute('aria-expanded', 'false');
    if (immediate) {
      panel.hidden = true;
      return;
    }
    // 留一档退场：面板直接消失会像被切掉
    closeTimer = window.setTimeout(() => {
      if (!open) panel.hidden = true;
    }, 180);
  }

  touchTrigger?.addEventListener('click', () => {
    if (open) {
      closePanel(true);
      touchTrigger.focus({ preventScroll: true });
      return;
    }
    openPanel();
    focusRow(active < 0 ? 0 : active);
  });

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
  function focusDash(at: number): void {
    dashNodes.forEach((dash, i) => {
      dash.tabIndex = i === at ? 0 : -1;
    });
    dashNodes[at].focus();
  }

  function focusRow(index: number): void {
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
      if (TOUCH) touchTrigger?.focus({ preventScroll: true });
      else if (row) focusDash(owner[active < 0 ? 0 : active]);
      return;
    }

    if (row) {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      event.preventDefault();
      const next = rows.indexOf(row as HTMLButtonElement) + (event.key === 'ArrowDown' ? 1 : -1);
      if (next >= 0 && next < rows.length) focusRow(next);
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
