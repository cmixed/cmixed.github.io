/**
 * 资源卡「日期即动作」的点击接管（编译进 ui.js，主页 / 博客 / 资源小窝共用）。
 *
 * 卡片根是 `<a href="…html">`（进详情页），日期块是它内部的第二动作。HTML 不允许
 * 链接套链接，所以日期块是 `role="link"` + `tabindex="0"` 的 span（见 src/lib/card.ts），
 * 真正的跳转由这里做：
 *   - 下载：临时造一个带 `download` 的 `<a>` 点一下 —— 直接落到下载，不离开页面。
 *     用 `location.href = url` 也行，但那样是否下载取决于服务的 Content-Disposition，
 *     页面上写了 `download` 就该按 `download` 走。
 *   - 网站型资源：新窗口打开，`noopener` 拿不到 window.opener。
 *
 * 两件事必须同时做：`preventDefault` 拦掉外层卡片的导航，`stopPropagation` 拦掉
 * 卡片的浮窗 / 预览开关 —— 否则点日期会同时触发「进详情页」。
 *
 * 顺序上不担心「默认动作已经跑了」：默认动作在事件派发完成后才执行，
 * 在 document 这一层 preventDefault 依然有效。
 */
(() => {
  const ACTION = '[data-card-action]';

  function fire(el: HTMLElement, event: Event): void {
    const href = el.dataset.href;
    if (!href) return;
    event.preventDefault();
    event.stopPropagation();

    if (el.dataset.download === '1') {
      const link = document.createElement('a');
      link.href = href;
      // 空字符串的 download 表示「用服务端给的文件名」
      link.download = '';
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      link.remove();
      return;
    }
    window.open(href, '_blank', 'noopener');
  }

  function target(event: Event): HTMLElement | null {
    const node = event.target;
    if (!(node instanceof Element)) return null;
    const el = node.closest<HTMLElement>(ACTION);
    return el;
  }

  document.addEventListener('click', (event) => {
    const el = target(event);
    if (el) fire(el, event);
  });

  /* 键盘可达性：`role="link"` 的 span 不会自己响应 Enter / Space。
     Space 还要 preventDefault，否则会滚动页面。 */
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const el = target(event);
    if (el) fire(el, event);
  });
})();
