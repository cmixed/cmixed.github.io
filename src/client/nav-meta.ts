/**
 * 导航「本页信息」的标签区：只在真的放不下时给右侧渐隐。
 *
 * 之前把 `mask-image` 写死在 `.nav-meta-tags` 上，即使 6 颗标签全部放得下，
 * 最后 20px 也会被永久压暗 —— 读者看到的是「最后一个标签右边缺了一块」。
 * 现在由脚本量一次 scrollWidth / clientWidth，只有溢出才挂 `.is-clipped`；
 * 窗口缩放、字体加载导致宽度变化时重算。
 */
(() => {
  const tags = document.querySelector<HTMLElement>('.nav-meta-tags');
  if (!tags) return;

  let raf = 0;
  function sync(): void {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      // +1 吸收亚像素取整：刚好放下时不要误判成溢出
      tags!.classList.toggle('is-clipped', tags!.scrollWidth > tags!.clientWidth + 1);
    });
  }

  sync();
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(sync).observe(tags);
  } else {
    window.addEventListener('resize', sync, { passive: true });
  }
  // 等宽字体到货后标签宽度会变：字体加载完成再量一次
  document.fonts?.ready.then(sync).catch(() => {});
})();
