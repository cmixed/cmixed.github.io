/**
 * 列表页的卡片浮动条：与正文浮动大纲（outline.ts）同一套短横 / 波峰 / 浮层语言，
 * 只是「一节」换成「一张卡片」，浮层里同时给出标题、日期与标签。
 *
 * 博客与资源小窝的主页面是卡片网格，没有 h2/h3 可采；但读者一样需要「现在看到
 * 第几张、跳到某张」的位置指示。这里从可见卡片里现读三件事：
 *   - 标题：.card-title（去掉置顶 📌）
 *   - 日期：.card-tag-date（26·11）
 *   - 标签：卡片根的 data-tags（完整标签表，不受行尾 +N 折叠影响）
 * 一句话放进悬停预览卡，两行（标题 + 日期 · 标签）放进展开面板，右对齐贴着
 * 右缘的短横 —— 与全站右侧大纲的视觉坐标一致。
 *
 * 卡片会被搜索与筛选隐藏、被排序改顺序，所以可见集合变化时重建整条导轨；
 * 不进入卡片内部细节的 MutationObserver，避免浮窗开合触发无谓重建。
 *
 * 编进 list.js：只有两个列表页加载，不污染 ui.js / 阅读页。
 */
(() => {
  interface CardEntry {
    el: HTMLElement;
    title: string;
    date: string;
    tags: string[];
  }

  /** 少于三张卡不值得出一条导轨。 */
  const MIN_ITEMS = 3;
  /** 桌面最多几道短横；触屏收到 12 格（与 outline.ts 同一条手指尺寸约束）。 */
  const MAX_DASHES = 26;
  const TOUCH_DASHES = 12;
  const DWELL_MS = 420;
  const DWELL_TOL = 3;
  const CLOSE_MS = 180;
  const SIGMA = 30;
  const PITCH = { desk: 16, touch: 22 } as const;
  /** 卡片跳转后的一次性回执时长，与 .card.is-target 配合。 */
  const TARGET_MS = 900;

  function textOf(node: Element | null): string {
    if (!node) return '';
    return (node.textContent || '').replace(/\s+/g, ' ').trim();
  }

  function make<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    className: string
  ): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    node.className = className;
    return node;
  }

  /** 只采当前可见的卡片（搜索写 style.display，筛选不隐藏卡片本体）。 */
  function collect(scope: HTMLElement): CardEntry[] {
    const entries: CardEntry[] = [];
    scope.querySelectorAll<HTMLElement>('.card[data-card]').forEach((el) => {
      if (el.hidden || el.style.display === 'none') return;
      const titleNode = el.querySelector('.card-title')?.cloneNode(true) as HTMLElement | undefined;
      titleNode?.querySelector('.pin-mark')?.remove();
      entries.push({
        el,
        title: textOf(titleNode ?? null) || '未命名',
        date: textOf(el.querySelector('.card-tag-date')),
        tags: (el.dataset.tags || '').split(/\s+/).filter(Boolean).slice(0, 3),
      });
    });
    return entries;
  }

  /** 全文放得下就全放；放不下时等距抽样，保证首尾两张都在。 */
  function pickDashes(count: number, limit: number): number[] {
    if (count <= limit) return Array.from({ length: count }, (_, i) => i);
    const step = Math.ceil(count / limit);
    return Array.from({ length: count }, (_, i) => i).filter((i) => i % step === 0);
  }

  function build(scope: HTMLElement, items: CardEntry[]): () => void {
    const touch = window.matchMedia('(hover: none) and (pointer: coarse)').matches;
    const dashIdx = pickDashes(items.length, touch ? TOUCH_DASHES : MAX_DASHES);

    const rail = make('div', 'outline-rail list-rail');
    rail.setAttribute('role', 'navigation');
    rail.setAttribute('aria-label', '卡片导航');

    const dashes = make('div', 'outline-dashes');
    const panel = make('div', 'outline-panel');
    panel.hidden = true;
    panel.setAttribute('role', 'group');
    panel.setAttribute('aria-label', '卡片列表');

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
      dash.setAttribute('aria-label', item.title);
      dash.setAttribute('aria-expanded', 'false');
      dash.tabIndex = at === 0 ? 0 : -1;
      dash.addEventListener('click', () => {
        jump(itemIndex);
        dismissAfterPick(at);
      });
      dashes.append(dash);
      return dash;
    });

    const rows = items.map((item, index) => {
      const row = make('button', 'outline-row list-rail-row');
      row.type = 'button';
      row.tabIndex = -1;
      row.style.setProperty('--lvl', '0');
      row.style.setProperty('--i', String(index));
      const title = make('span', 'list-rail-title');
      title.textContent = item.title;
      const meta = make('span', 'list-rail-meta');
      if (item.date) {
        const date = make('span', 'list-rail-date');
        date.textContent = item.date;
        meta.append(date);
      }
      if (item.tags.length) {
        const tags = make('span', 'list-rail-tags');
        tags.textContent = item.tags.join(' · ');
        meta.append(tags);
      }
      row.append(title, meta);
      row.addEventListener('click', () => {
        jump(index);
        dismissAfterPick(dashFor(index));
      });
      panel.append(row);
      return row;
    });

    document.body.append(rail);

    let centers: number[] = [];
    let itemTops: number[] = [];
    let containerTop = 0;
    let railHeight = 0;
    let railVisible = false;
    let measuredDocHeight = 0;

    /** 导轨贴卡片网格右缘，与正文大纲同一条 10px 安全带公式。 */
    function position(): void {
      const box = scope.getBoundingClientRect();
      const rightSpace = Math.max(0, window.innerWidth - box.right);
      rail.classList.toggle('is-narrow', rightSpace < 50);
      const width = Math.round(dashes.getBoundingClientRect().width);
      rail.style.setProperty(
        '--outline-right',
        `${Math.max(4, Math.round(rightSpace - 10 - width))}px`
      );
    }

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
      const top = window.scrollY;
      itemTops = items.map((item) => item.el.getBoundingClientRect().top + top);
      measuredDocHeight = document.documentElement.scrollHeight;
    }

    let active = -1;
    function setActive(index: number): void {
      if (index === active) return;
      active = index;
      const at = dashIdx.indexOf(index);
      dashNodes.forEach((dash, i) => {
        dash.classList.toggle('is-active', i === at);
        dash.classList.toggle('is-read', i < at);
        dash.tabIndex = i === at ? 0 : -1;
      });
      rows.forEach((row, i) => row.classList.toggle('is-active', i === index));
    }

    function currentItem(): number {
      const line = window.scrollY + window.innerHeight * 0.32;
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
    let pinned = -1;
    let pinTimer = 0;

    function syncActive(): void {
      if (scrollTick || !railVisible) return;
      scrollTick = requestAnimationFrame(() => {
        scrollTick = 0;
        const docHeight = document.documentElement.scrollHeight;
        if (docHeight !== measuredDocHeight) {
          measuredDocHeight = docHeight;
          measure();
        }
        setActive(pinned >= 0 ? pinned : currentItem());
      });
    }

    function unpin(): void {
      if (pinned < 0) return;
      pinned = -1;
      syncActive();
    }

    function jump(index: number): void {
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const el = items[index].el;
      el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
      el.classList.add('is-target');
      window.setTimeout(() => el.classList.remove('is-target'), TARGET_MS);
      pinned = index;
      window.clearTimeout(pinTimer);
      pinTimer = window.setTimeout(unpin, 3000);
      setActive(index);
    }

    let open = false;
    let dwellTimer = 0;
    let closeTimer = 0;
    let pendingY = 0;
    let lastY = Number.NEGATIVE_INFINITY;
    let frame = 0;
    let crestDash = -1;
    let crestRow = -1;

    function setGrow(dash: HTMLElement, grow: number): void {
      const text = String(Math.round(grow * 100) / 100);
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

    function showPreview(at: number): void {
      if (crestDash === at && !preview.hidden) return;
      crestDash = at;
      const item = items[dashIdx[at]];
      previewTitle.textContent = item.title;
      const meta = [item.date, item.tags.join(' · ')].filter(Boolean).join(' · ');
      previewText.textContent = meta;
      previewText.hidden = !meta;
      preview.hidden = false;
      const height = preview.offsetHeight;
      preview.style.top = `${Math.round(Math.max(0, Math.min(centers[at] - height / 2, railHeight - height)))}px`;
    }

    function highlightRow(at: number): void {
      const index = dashIdx[at];
      if (crestRow === index) return;
      crestRow = index;
      rows.forEach((row, i) => row.classList.toggle('is-crest', i === index));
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

    function openPanel(): void {
      if (open || !items.length) return;
      open = true;
      preview.hidden = true;
      crestDash = -1;
      crestRow = -1;
      dashNodes.forEach((dash) => dash.setAttribute('aria-expanded', 'true'));
      panel.hidden = false;
      const row = rows[active < 0 ? 0 : active];
      panel.scrollTop = Math.max(0, row.offsetTop - panel.clientHeight / 2);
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
      closeTimer = window.setTimeout(() => {
        if (!open) panel.hidden = true;
      }, 180);
    }

    /** 这张卡对应哪道短横：自己不在导轨上（抽掉的那些）就算在上面最近的一格。 */
    function dashFor(index: number): number {
      let at = 0;
      for (let i = 0; i < dashIdx.length; i += 1) {
        if (dashIdx[i] <= index) at = i;
        else break;
      }
      return at;
    }

    /** 点完一张卡 / 一道短横的收尾，听设置里的「点完目录就收起」。
     *  开关由 fab.ts 取反写在 `<html data-rail-stay-open>` 上（有属性 = 保持展开）；
     *  与页面大纲（outline.ts）、弹窗导轨（main.ts）同一语义：展开时收起并把焦点还给
     *  对应短横，关掉时只跳转、面板留着。Esc 不受开关约束。 */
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
      if (open && event.target instanceof Node && panel.contains(event.target)) return;
      pendingY = event.clientY;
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
      window.clearTimeout(closeTimer);
      closeTimer = window.setTimeout(() => closePanel(), CLOSE_MS);
    });

    rail.addEventListener('pointercancel', () => {
      resetWave();
      closePanel(true);
    });

    function focusDash(at: number, preventScroll = false): void {
      dashNodes.forEach((dash, i) => {
        dash.tabIndex = i === at ? 0 : -1;
      });
      dashNodes[at].focus({ preventScroll });
    }

    function focusRow(index: number): void {
      rows[index].focus({ preventScroll: true });
      const row = rows[index];
      if (row.offsetTop < panel.scrollTop) panel.scrollTop = row.offsetTop - 8;
      else if (row.offsetTop + row.offsetHeight > panel.scrollTop + panel.clientHeight) {
        panel.scrollTop = row.offsetTop + row.offsetHeight - panel.clientHeight + 8;
      }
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
        if (row) focusDash(dashFor(active < 0 ? 0 : active));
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
      if (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowRight') {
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

    const onPointerDown = (event: PointerEvent): void => {
      if (!open) return;
      const target = event.target;
      if (target instanceof Node && rail.contains(target)) return;
      closePanel();
    };
    const onResize = (): void => {
      measure();
      syncActive();
    };
    const onWheel = (): void => unpin();
    const onKey = (event: KeyboardEvent): void => {
      if (/^(Arrow|Page|Home|End| )/.test(event.key)) unpin();
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('resize', onResize, { passive: true });
    window.visualViewport?.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('scroll', syncActive, { passive: true });
    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('touchmove', onWheel, { passive: true });
    window.addEventListener('keydown', onKey);

    const railObserver = new ResizeObserver(onResize);
    railObserver.observe(rail);
    const scopeObserver = new ResizeObserver(onResize);
    scopeObserver.observe(scope);

    measure();
    setActive(currentItem());

    return () => {
      window.clearTimeout(dwellTimer);
      window.clearTimeout(closeTimer);
      window.clearTimeout(pinTimer);
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('resize', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', syncActive);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('touchmove', onWheel);
      window.removeEventListener('keydown', onKey);
      railObserver.disconnect();
      scopeObserver.disconnect();
      rail.remove();
    };
  }

  function init(): void {
    const found = document.querySelector<HTMLElement>('[data-card-rail]');
    if (!found) return;
    const scope: HTMLElement = found;
    /* 列表页是一屏就能看过的卡片索引，不是长文，不能套 outline.ts 的 1.6 屏门槛：
       1440×900 下博客 1.21 屏、小窝 1.0 屏，照样需要「第几张 / 跳到哪张」。
       只按可见卡片数决定出不出导轨。 */

    let destroy: (() => void) | null = null;
    let signature = '';
    let rebuildTick = 0;

    /** 搜索隐藏卡片 / 排序改顺序时重建；只认可见集合的变化，不跟卡片内部浮窗。 */
    function rebuild(): void {
      const items = collect(scope);
      const next = items.map((item) => item.title).join('\u0000');
      if (next === signature) return;
      signature = next;
      destroy?.();
      destroy = items.length >= MIN_ITEMS ? build(scope, items) : null;
    }

    rebuild();

    const listObserver = new MutationObserver((mutations) => {
      // 只看卡片本身的显隐与网格的增删/重排；卡片内部浮窗开合不触发重建
      const relevant = mutations.some(
        (m) =>
          m.type === 'childList' ||
          (m.target instanceof HTMLElement && m.target.matches('.card[data-card]'))
      );
      if (!relevant || rebuildTick) return;
      rebuildTick = requestAnimationFrame(() => {
        rebuildTick = 0;
        rebuild();
      });
    });
    listObserver.observe(scope, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'hidden'],
    });
  }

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
  if (document.readyState === 'complete') arm();
  else window.addEventListener('load', arm, { once: true });
})();
