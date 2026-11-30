/**
 * 导航「本页信息」的标签区：只在真的放不下时给右侧渐隐；
 * 溢出时鼠标悬停整簇，弹出一块带完整标签 + 元信息的浮窗。
 *
 * 之前把 `mask-image` 写死在 `.nav-meta-tags` 上，即使 6 颗标签全部放得下，
 * 最后 20px 也被永久压暗；同时只有原生 `title` 提示，信息仍读不全。
 * 现在由这里量一次 scrollWidth / clientWidth，只有溢出才挂 `.is-clipped`；
 * 悬停时把 DOM 里的全部标签克隆进浮窗，位置贴在导航下缘、水平居中并夹在视口内。
 */
(() => {
  const meta = document.querySelector<HTMLElement>('.nav-meta');
  const tags = meta?.querySelector<HTMLElement>('.nav-meta-tags');
  const info = meta?.querySelector<HTMLElement>('.nav-meta-info');
  const nav = meta?.closest<HTMLElement>('nav');
  if (!meta || !tags) return;

  let raf = 0;
  let pop: HTMLElement | null = null;
  let hideTimer = 0;

  function syncClip(): void {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      // +1 吸收亚像素取整：刚好放下时不要误判成溢出
      tags!.classList.toggle('is-clipped', tags!.scrollWidth > tags!.clientWidth + 1);
    });
  }

  function ensurePop(): HTMLElement {
    if (pop) return pop;
    pop = document.createElement('div');
    pop.className = 'nav-meta-pop';
    pop.setAttribute('role', 'tooltip');
    pop.hidden = true;
    document.body.appendChild(pop);
    return pop;
  }

  function fill(): void {
    const panel = ensurePop();
    const tagWrap = document.createElement('div');
    tagWrap.className = 'nav-meta-pop-tags';
    tags!.querySelectorAll('span').forEach((tag) => {
      tagWrap.appendChild(tag.cloneNode(true));
    });
    const infoText = info?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    panel.replaceChildren(tagWrap);
    if (infoText) {
      const line = document.createElement('div');
      line.className = 'nav-meta-pop-info';
      line.textContent = infoText;
      panel.appendChild(line);
    }
  }

  function place(): void {
    const panel = ensurePop();
    const r = meta!.getBoundingClientRect();
    const navBottom = nav?.getBoundingClientRect().bottom ?? r.bottom;
    panel.hidden = false;
    panel.style.visibility = 'hidden';
    panel.style.left = '0px';
    panel.style.top = '0px';
    const pr = panel.getBoundingClientRect();
    const left = Math.min(
      Math.max(8, r.left + r.width / 2 - pr.width / 2),
      Math.max(8, innerWidth - pr.width - 8)
    );
    panel.style.left = `${left}px`;
    panel.style.top = `${navBottom + 8}px`;
    panel.style.visibility = '';
  }

  function show(): void {
    if (!tags!.classList.contains('is-clipped')) return;
    clearTimeout(hideTimer);
    fill();
    place();
  }

  function hide(): void {
    if (!pop) return;
    hideTimer = window.setTimeout(() => {
      if (pop) pop.hidden = true;
    }, 80);
  }

  meta.addEventListener('mouseenter', show);
  meta.addEventListener('mouseleave', hide);
  addEventListener(
    'scroll',
    () => {
      if (pop && !pop.hidden) hide();
    },
    { passive: true }
  );
  addEventListener('resize', () => {
    syncClip();
    if (pop && !pop.hidden) place();
  });

  syncClip();
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(syncClip).observe(tags);
  }
  // 等宽字体到货后标签宽度会变：字体加载完成再量一次
  document.fonts?.ready.then(syncClip).catch(() => {});
})();
