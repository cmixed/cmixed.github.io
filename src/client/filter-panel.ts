/**
 * 列表页（博客 / 资源小窝）筛选面板的开关。
 *
 * 所有宽度统一为底部弹出 sheet：遮罩 + Esc + 关闭钮 + 坞内「筛选」开关。
 * 桌面曾经有一根常驻左侧栏（≥1280 展开时把页面加宽），已取消 —— 两页现在
 * 共用同一套弹出样式与同一套标签密度，不再有「桌面一套、手机一套」的分叉。
 *
 * 状态放在 <html> 的 class 上（filters-open + filters-drawer-open）：
 * CSS 用 filters-drawer-open 显示面板与遮罩，fab.ts / keys.ts 仍按 id 找按钮。
 *
 *   window.initFilterPanel(); // 两个列表页都直接调用，ID 用默认值
 */
(() => {
  interface FilterPanelOptions {
    toggleId?: string;
    panelId?: string;
    overlayId?: string;
    closeId?: string;
    scrollId?: string;
    chipSelector?: string;
  }

  function initFilterPanel(opts: FilterPanelOptions = {}): void {
    const toggleEl = document.getElementById(opts.toggleId ?? 'filterToggle');
    const panelEl = document.getElementById(opts.panelId ?? 'filterPanel');
    if (!toggleEl || !panelEl) return;
    /* 单独取非空别名：TS 不会把外层 const 的收窄带进下面的闭包。 */
    const toggle: HTMLElement = toggleEl;
    const panel: HTMLElement = panelEl;

    const overlay = document.getElementById(opts.overlayId ?? 'filterOverlay');
    const closeBtn = document.getElementById(opts.closeId ?? 'filterClose');
    const scrollEl = document.getElementById(opts.scrollId ?? 'filterScroll') ?? panel;
    const chipSelector = opts.chipSelector ?? '.list-chip';

    const isOpen = (): boolean => document.documentElement.classList.contains('filters-open');

    function syncToggle(): void {
      toggle.classList.toggle('active', isOpen());
      toggle.setAttribute('aria-expanded', String(isOpen()));
    }

    function syncFade(): void {
      const max = scrollEl.scrollHeight - scrollEl.clientHeight;
      const scrollable = max > 2;
      scrollEl.classList.toggle('fade-top', scrollable && scrollEl.scrollTop > 2);
      scrollEl.classList.toggle('fade-bottom', scrollable && scrollEl.scrollTop < max - 2);
    }

    /** 只滚面板自身，不把整页带走。 */
    function revealActive(): void {
      const active = panel.querySelector<HTMLElement>(`${chipSelector}.active`);
      if (!active) return;
      const rect = active.getBoundingClientRect();
      const box = scrollEl.getBoundingClientRect();
      if (rect.top < box.top) scrollEl.scrollTop += rect.top - box.top - 8;
      else if (rect.bottom > box.bottom) scrollEl.scrollTop += rect.bottom - box.bottom + 8;
    }

    function focusFirst(): void {
      const target =
        panel.querySelector<HTMLElement>(`${chipSelector}.active`) ??
        panel.querySelector<HTMLElement>(chipSelector) ??
        closeBtn ??
        panel;
      target.focus({ preventScroll: true });
      revealActive();
      requestAnimationFrame(syncFade);
    }

    function open(): void {
      document.documentElement.classList.add('filters-open', 'filters-drawer-open');
      syncToggle();
      focusFirst();
    }

    function close(returnFocus: boolean): void {
      document.documentElement.classList.remove('filters-open', 'filters-drawer-open');
      syncToggle();
      if (returnFocus) toggle.focus({ preventScroll: true });
    }

    toggle.addEventListener('click', () => {
      if (isOpen()) close(true);
      else open();
    });

    overlay?.addEventListener('click', () => close(true));
    closeBtn?.addEventListener('click', () => close(true));

    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !isOpen()) return;
      // 弹出面板是模态层，Esc 一律收起，不再按视口宽度分叉
      close(true);
    });

    scrollEl.addEventListener('scroll', syncFade, { passive: true });
    window.addEventListener('resize', syncFade, { passive: true });

    syncToggle();
    requestAnimationFrame(syncFade);
  }

  window.initFilterPanel = initFilterPanel;
})();

declare global {
  interface Window {
    initFilterPanel: (opts?: {
      toggleId?: string;
      panelId?: string;
      overlayId?: string;
      closeId?: string;
      scrollId?: string;
      chipSelector?: string;
    }) => void;
  }
}

export {};
