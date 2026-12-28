/**
 * 全站快捷键：主页 / 博客 / 资源小窝共用一套，编译进 ui.js。
 *
 * 帮助面板只有一个（? / F1 / 坞内帮助按钮），按「全站通用 / 本页」两段渲染：
 * 条目由注册表 + 固定项按当前页面实际存在的控件现场生成，文案与绑定同源，
 * 页面级动作不另写一份帮助、也不把特殊说明散进各页 HTML。
 *
 * 键位：
 *   ? / F1   这份帮助面板（? 是通用约定，F1 是不用按 Shift 的那个）
 *   T        切换主题（复用 theme.js 的 window.toggleTheme）
 *   G H/B/N  去主页 / 博客 / 小窝（序列键，1.2s 内按第二键）
 *   /        搜索（search.js 自己处理，这里只在帮助里列出来）
 *   F        开 / 关标签面板（仅列表页，等价于点那颗筛选按钮）
 *   C        清空已选标签（仅列表页有已选标签时）
 *   S        循环排序：默认 → 创建时间 → 更新时间（仅列表页）
 *   Esc      关闭标签面板（仅列表页）
 *   O / D    打开网站资源 / 下载文件资源：详情页按本页动作二选一；
 *            列表页（资源小窝 / 首页资源预览）对聚焦或悬停的资源卡生效
 *
 * 三条硬规则：
 *   1. 焦点在输入框 / 输入法组合中一律不拦 —— 否则中文输入会吞字；
 *   2. 带 Ctrl / ⌘ / Alt 的组合键一律让给浏览器，不抢 Ctrl+K 这类系统习惯；
 *   3. 每个动作都先看页面上有没有对应控件，没有就静默略过，不报错。
 */
(() => {
  type Group = 'global' | 'page';

  interface Binding {
    /** 多个键互为「或」；单个字符串里带空格的是「G 然后 H」这种序列 */
    keys: string[];
    label: string;
    run: () => void;
    /** 全站通用 / 本页，默认 global；帮助面板按这两段分列 */
    group?: Group;
    /** 是否在当前状态下列入帮助（绑定常驻、但仅在有已选标签时才列 C） */
    visible?: () => boolean;
  }

  const bindings: Binding[] = [];
  const routes: Record<string, { url: string; label: string }> = {
    h: { url: '/', label: '主页' },
    b: { url: '/blog/', label: '个人博客' },
    n: { url: '/nook/', label: '资源小窝' },
  };

  let waitingRoute = false;
  let routeTimer = 0;

  /**
   * 中文输入法开着的时候，Shift+/ 发出的是全角「？」，全角字母也一样。
   * 不折回半角的话，`?` / `/` 这些键在中文用户机器上直接失效 ——
   * 全角 ASCII 是连续区间 FF01–FF5E，减去 FEE0 就是对应的半角字符。
   */
  function normalizeKey(raw: string): string {
    if (raw.length !== 1) return raw;
    const code = raw.charCodeAt(0);
    if (code >= 0xff01 && code <= 0xff5e) return String.fromCharCode(code - 0xfee0).toLowerCase();
    return raw.toLowerCase();
  }

  function isTyping(): boolean {
    const el = document.activeElement as HTMLElement | null;
    if (!el) return false;
    return (
      el.tagName === 'INPUT' ||
      el.tagName === 'TEXTAREA' ||
      el.tagName === 'SELECT' ||
      el.isContentEditable === true
    );
  }

  function go(url: string): void {
    if (location.pathname === url) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    location.href = url;
  }

  function bind(binding: Binding): void {
    bindings.push(binding);
  }

  /* --- 帮助面板：复用 .site-modal 的皮，条目从注册表 + 固定项现场生成 --- */
  let help: HTMLDialogElement | null = null;
  /* 有资源卡片动作时 hover / 聚焦卡片的 O / D 才生效，也才显示卡片附注。 */
  let nookCardKeys = false;
  /* 资源详情页有本页动作时，才显示「按钮已收进坞」的附注。 */
  let hasResourceDetailAction = false;

  function rows(): Record<Group, Array<[string, string]>> {
    const result: Record<Group, Array<[string, string]>> = { global: [], page: [] };
    for (const item of bindings) {
      if (item.visible && !item.visible()) continue;
      result[item.group ?? 'global'].push([item.keys.join('|'), item.label]);
    }
    // 全站路由是固定项：三个站点永远可去
    result.global.push(
      ['G H', `去${routes.h.label}`],
      ['G B', `去${routes.b.label}`],
      ['G N', `去${routes.n.label}`]
    );
    // 搜索由 search.js 处理；Esc 由原生 dialog / filter-panel.ts 处理，
    // 两者都只在对应控件存在时列入，避免重复绑一套监听。
    if (document.querySelector('.nav-search')) {
      result.page.unshift(['/', '聚焦搜索（手机展开搜索行）']);
    }
    if (document.getElementById('filterToggle')) {
      // 标签页的 Esc 紧挨 F / C / S，不和后面的资源动作 O / D 混在一起
      const escRow: [string, string] = ['Esc', '关闭标签面板'];
      const sortIdx = result.page.findIndex(([spec]) => spec === 's');
      if (sortIdx >= 0) result.page.splice(sortIdx + 1, 0, escRow);
      else result.page.push(escRow);
    }
    return result;
  }

  /** `?|F1` → 两颗键中间一个「或」；`G H` → 两颗键中间一个「然后」。 */
  function keyCell(spec: string): string {
    return spec
      .split('|')
      .map((alt) =>
        alt
          .split(' ')
          .map((part) => `<kbd>${part.length === 1 ? part.toUpperCase() : part}</kbd>`)
          .join('<span class="keys-help-then">然后</span>')
      )
      .join('<span class="keys-help-then">或</span>');
  }

  function renderRows(list: HTMLElement | null, items: Array<[string, string]>): void {
    if (!list) return;
    list.innerHTML = items
      .map(
        ([spec, label]) =>
          `<div class="keys-help-row"><dt>${keyCell(spec)}</dt><dd>${label}</dd></div>`
      )
      .join('');
  }

  function toggleHelp(): void {
    if (!help) {
      const dialog = document.createElement('dialog');
      dialog.className = 'site-modal keys-help';
      dialog.setAttribute('aria-label', '快捷键');
      /* 结构和 #siteModal 完全一致（标题 / 副标题 / 关闭钮 / 正文区），
         材质与圆角全部由 .site-modal 那套共享规则给，这里不另写皮肤。
         关闭钮的路径和 index.html 里那颗是同一个 Material close；客户端脚本
         是经典脚本、不能 import，所以只能复制这一段 path。 */
      dialog.innerHTML = `
        <div class="site-modal-head">
          <div class="site-modal-heading">
            <h2 class="site-modal-title">快捷键</h2>
            <p class="site-modal-sub">全站通用 + 本页 · Esc 关闭</p>
          </div>
          <button type="button" class="site-modal-close" aria-label="关闭">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>
          </button>
        </div>
        <div class="site-modal-body">
          <div class="keys-help-group" data-keys-group="global">
            <h3 class="keys-help-group-title">全站通用</h3>
            <dl class="keys-help-list" data-keys-list="global"></dl>
          </div>
          <div class="keys-help-group" data-keys-group="page">
            <h3 class="keys-help-group-title">本页</h3>
            <dl class="keys-help-list" data-keys-list="page"></dl>
          </div>
          <p class="keys-help-note" data-keys-card hidden>
            先 Tab 聚焦或鼠标悬停一张资源卡，再按 <strong>O</strong> / <strong>D</strong>；
            资源卡上的<strong>日期块</strong>就是动作入口 —— 文件型直接下载，网站型在新窗口打开，
            点卡片其余部分仍是进详情页。没有聚焦 / 悬停时不动作，避免误下载。
          </p>
          <p class="keys-help-note" data-keys-detail hidden>
            本页的动作按钮已收进底部坞，按上表快捷键与直接点它等价。
          </p>
        </div>`;
      dialog.querySelector('.site-modal-close')?.addEventListener('click', () => dialog.close());
      // 点遮罩关闭：dialog 自身的点击里 target 是 dialog 时才算点在遮罩上
      dialog.addEventListener('click', (event) => {
        if (event.target === dialog) dialog.close();
      });
      document.body.appendChild(dialog);
      help = dialog;
    }
    const groups = rows();
    renderRows(help.querySelector('[data-keys-list="global"]'), groups.global);
    renderRows(help.querySelector('[data-keys-list="page"]'), groups.page);
    help
      .querySelector<HTMLElement>('[data-keys-group="page"]')
      ?.toggleAttribute('hidden', groups.page.length === 0);
    help.querySelector<HTMLElement>('[data-keys-card]')?.toggleAttribute('hidden', !nookCardKeys);
    help
      .querySelector<HTMLElement>('[data-keys-detail]')
      ?.toggleAttribute('hidden', !hasResourceDetailAction);
    if (help.open) help.close();
    else help.showModal();
  }

  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.isComposing || isTyping()) return;

    const key = normalizeKey(event.key);

    if (waitingRoute) {
      waitingRoute = false;
      clearTimeout(routeTimer);
      const route = routes[key];
      if (route) {
        event.preventDefault();
        go(route.url);
        return;
      }
    }

    if (key === 'g') {
      waitingRoute = true;
      clearTimeout(routeTimer);
      routeTimer = window.setTimeout(() => {
        waitingRoute = false;
      }, 1200);
      return;
    }

    const hit = bindings.find((item) => item.keys.includes(key));
    if (!hit) return;
    event.preventDefault();
    hit.run();
  });

  // 主题：theme.js 已经把所有页面都装上了 window.toggleTheme
  const toggleTheme = (window as unknown as { toggleTheme?: () => string }).toggleTheme;
  if (typeof toggleTheme === 'function') {
    bind({ keys: ['t'], label: '切换深浅主题', run: () => toggleTheme() });
  }
  /* ? 是通用约定，但中文键盘要按 Shift+/，开输入法还会发成全角；F1 是「帮助」的本职键，
     一个键就能按出来。两个都收，帮助面板里也并排列出来。 */
  bind({ keys: ['?', 'F1'], label: '打开 / 关闭帮助', run: toggleHelp });

  /* 列表页才有：标签面板与排序都直接点页面上的那颗按钮，不另存一份状态。
     文案统一叫「标签面板」，按钮本身仍叫「筛选」。 */
  if (document.getElementById('filterToggle')) {
    bind({
      keys: ['f'],
      label: '打开 / 关闭标签面板',
      group: 'page',
      run: () => document.getElementById('filterToggle')?.click(),
    });
  }
  const clearEl = document.getElementById('filterClear') as HTMLButtonElement | null;
  if (clearEl) {
    bind({
      keys: ['c'],
      label: '清空已选标签',
      group: 'page',
      visible: () => !clearEl.hidden,
      run: () => {
        if (!clearEl.hidden) clearEl.click();
      },
    });
    clearEl.setAttribute('aria-keyshortcuts', 'C');
  }
  const sortButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.list-sort-btn'));
  if (sortButtons.length > 1) {
    bind({
      keys: ['s'],
      label: '切换排序（默认 / 创建时间 / 更新时间）',
      group: 'page',
      run: () => {
        const current = sortButtons.findIndex((btn) => btn.getAttribute('aria-pressed') === 'true');
        sortButtons[(current + 1) % sortButtons.length]?.click();
      },
    });
  }

  /* 资源详情页：fab.ts 已经把正文里那颗动作 <a> 搬进坞（href / target / download
     原样保留），这里直接点同一颗，不另存一份 URL。网站型给 O，文件型给 D；
     两种都只在本页有动作时出现，帮助面板按实际绑定列出。 */
  const resourceAction = document.querySelector<HTMLAnchorElement>(
    '.fab-group a[download], .fab-group a[target="_blank"]'
  );
  if (resourceAction) {
    hasResourceDetailAction = true;
    const isDownload = resourceAction.hasAttribute('download');
    bind({
      keys: [isDownload ? 'd' : 'o'],
      label: isDownload ? '下载本页资源' : '打开本页网站',
      group: 'page',
      run: () => resourceAction.click(),
    });
    resourceAction.setAttribute('aria-keyshortcuts', isDownload ? 'D' : 'O');
  }

  /* 资源小窝 / 首页资源预览：卡片里的日期块才是动作入口（进详情页的是卡片本身）。
     Tab 聚焦或鼠标悬停一张资源卡后，O 只开网站、D 只下文件 —— 与详情页同一套语义。
     不凭空挑「第一张卡」：没有聚焦 / 悬停就不动作，免得按一下键下载了没在看的文件。 */
  const cardActions = Array.from(
    document.querySelectorAll<HTMLElement>('.card[data-kind="nook"] [data-card-action]')
  );
  if (cardActions.length > 0) {
    nookCardKeys = true;
    const hasAction = (download: boolean): boolean =>
      cardActions.some((el) => (el.dataset.download === '1') === download);
    const runCardAction = (download: boolean): void => {
      const active = document.activeElement;
      const focused =
        active instanceof Element ? active.closest<HTMLElement>('.card[data-kind="nook"]') : null;
      const card = focused ?? document.querySelector<HTMLElement>('.card[data-kind="nook"]:hover');
      const action = card?.querySelector<HTMLElement>('[data-card-action]');
      if (!action || (action.dataset.download === '1') !== download) return;
      // 交给 card-action.ts 统一处理下载 / 新窗口，不在这里复制第二套行为
      action.click();
    };
    if (hasAction(false)) {
      bind({
        keys: ['o'],
        label: '打开聚焦或悬停卡片的资源网站',
        group: 'page',
        run: () => runCardAction(false),
      });
    }
    if (hasAction(true)) {
      bind({
        keys: ['d'],
        label: '下载聚焦或悬停卡片的资源文件',
        group: 'page',
        run: () => runCardAction(true),
      });
    }
    for (const action of cardActions) {
      action.setAttribute('aria-keyshortcuts', action.dataset.download === '1' ? 'D' : 'O');
    }
  }

  /* 把键位标注写回控件，读屏和「悬停提示」都能看到，不用另存一张表 */
  for (const [selector, keys] of [
    ['#themeToggle', 'T'],
    ['#filterToggle', 'F'],
    ['#searchToggle', '/'],
  ] as const) {
    document.querySelector(selector)?.setAttribute('aria-keyshortcuts', keys);
  }

  (window as unknown as { siteKeys: unknown }).siteKeys = {
    bind,
    list: () => bindings.slice(),
    toggleHelp,
  };
})();

declare global {
  interface Window {
    siteKeys?: {
      bind: (binding: {
        keys: string[];
        label: string;
        run: () => void;
        group?: 'global' | 'page';
        visible?: () => boolean;
      }) => void;
      list: () => Array<{ keys: string[]; label: string }>;
      toggleHelp: () => void;
    };
  }
}

export {};
