/**
 * 卡片浮窗的开关（全站五类卡片共用：项目卡 / 博客列表 / 资源列表 / 两个首页预览卡）。
 *
 * 卡片标题只有一行、摘要用 `-webkit-line-clamp: 3` 截断、标签只占一行，**只有真的
 * 被省略时才允许显示浮窗** —— 否则每张卡悬停都弹一层，反而比省略本身更吵。
 * 三种省略的判据不同：
 *   摘要被 clamp 后内容仍算在 scrollHeight 里（scrollHeight > clientHeight）；
 *   标题是 nowrap + ellipsis，横向溢出体现在 scrollWidth > clientWidth；
 *   标签行是「挤不下就藏起来，行尾补 +N」，由 clampTags() 记在 data-more 上。
 *
 * 「有没有省略」这个状态挂在卡片自己身上（.is-clamped），浮窗只认它 —— 页面里不写
 * 任何「这张卡要不要浮窗」的逻辑，新加一类卡片只要补 data-card 与三个内容选择器。
 *
 * 另外两件事：
 *   - 下方放不下就翻到上方（.popover-up）；
 *   - 只有浮窗内容真的超出 --popover-max-h 时，才把 data-scrollable 打开让它可以接指针，
 *     否则浮窗压住下一张卡会把鼠标「挡」在那里（CSS 里默认 pointer-events: none）。
 *
 * 编译进 dist/list.js（和 search / sort / filter-panel 同组，只有列表页需要）。
 */
(() => {
  const CARD = '[data-card]';
  /* 2026-11-30：五类卡片收成一套结构（见 src/lib/card.ts），这里从「五种选择器各写一遍」
     变成一条。CSS 侧同理，卡片只看 data-kind / data-surface。 */
  const BODY = '.card-desc';
  const TITLE = '.card-title';
  const TAGS = '.card-tags';

  /* 标签行里只有「内容标签」会被收起：时间块与数据块（阅读 / 体积）是这张卡的
     固定前导块（2026-11-30 从行尾挪到行首），一张卡少了它们就读不懂了，
     所以它们不参与压缩，反而要先把宽度留出来。 */
  const isTag = (el: Element): boolean =>
    el.classList.contains('card-tag') &&
    !el.classList.contains('card-tag--more') &&
    !el.classList.contains('card-tag--data') &&
    !el.classList.contains('card-tag--time');

  /* 标签只占一行：能放几个放几个，剩下的隐藏，行尾补「+N」。
     容器是 nowrap，换行检测（offsetTop）在这里没意义，所以逐项累加宽度。
     卡片高度因此与标签数量无关；被收起来的个数记在 data-more 上，供 measure 判断「有省略」。 */
  function clampTags(): void {
    document.querySelectorAll<HTMLElement>(TAGS).forEach((box) => {
      const more = box.querySelector<HTMLElement>('.card-tag--more');
      if (!more) return;
      const children = Array.from(box.children).filter(
        (el): el is HTMLElement => el instanceof HTMLElement
      );
      const tags = children.filter((el) => isTag(el));
      const tail = children.filter((el) => el !== more && !isTag(el));
      delete box.dataset.more;
      if (tags.length === 0) return;

      tags.forEach((tag) => {
        tag.hidden = false;
      });
      more.hidden = true;
      /* 上一次测量可能为了让标签有位置而把数据块收起来，重排前先恢复 */
      const dataChip = box.querySelector<HTMLElement>('.card-tag--data');
      if (dataChip) dataChip.hidden = false;

      const gap = parseFloat(getComputedStyle(box).columnGap) || 0;
      /* 固定前导块（时间 / 数据）始终可见，先把它们连同间距从可用宽度里扣掉。
         `+N` 也算在「必须留出来」的那一侧：它一旦出现就要占位，
         否则量出来的 `limit` 是「没有 +N 时」的宽度，最后会被挤出去 ——
         250px 的资源卡上正是因此连一颗标签都放不下。 */
      const fitTags = (): { fit: number; used: number; tailWidth: number } => {
        const tailWidth = tail.reduce(
          (width, el) =>
            width + (el.hidden ? 0 : (width ? gap : 0) + el.getBoundingClientRect().width),
          0
        );
        more.hidden = false;
        more.textContent = `+${tags.length}`;
        const moreWidth = more.getBoundingClientRect().width;
        more.hidden = true;
        const limit = box.clientWidth - (tailWidth + (tailWidth ? gap : 0) + moreWidth + gap);
        let used = 0;
        let fit = 0;
        for (const tag of tags) {
          const next = used + (fit ? gap : 0) + tag.getBoundingClientRect().width;
          if (next > limit) break;
          used = next;
          fit += 1;
        }
        return { fit, used, tailWidth };
      };

      let { fit, used, tailWidth } = fitTags();
      /* 一颗标签都放不下时，先让数据块（体积 / 阅读时长）退场，再量一次：
         标签是内容、数据块是度量，挤到只剩度量而内容为零，卡片就读不懂了。
         时间块不退 —— 它是这张卡的时间戳，也是全列唯一会对齐的一格。 */
      if (fit === 0 && dataChip) {
        dataChip.hidden = true;
        ({ fit, used, tailWidth } = fitTags());
      }
      if (fit >= tags.length) return;

      /* 剩下的收进「+N」。计数文字变长（9 → 10 个）时宽度会略变，
         所以还要再校一次，直到标签 + 计数 + 尾巴确实不超宽。 */
      more.hidden = false;
      more.textContent = `+${tags.length - fit}`;
      let countWidth = more.getBoundingClientRect().width;
      while (
        fit > 0 &&
        used + gap + countWidth > box.clientWidth - tailWidth - (tailWidth ? gap : 0)
      ) {
        fit -= 1;
        used -= tags[fit].getBoundingClientRect().width + (fit ? gap : 0);
        more.textContent = `+${tags.length - fit}`;
        countWidth = more.getBoundingClientRect().width;
      }
      tags.forEach((tag, index) => {
        tag.hidden = index >= fit;
      });
      box.dataset.more = String(tags.length - fit);
    });
  }

  function measure(): void {
    clampTags();
    document.querySelectorAll<HTMLElement>(CARD).forEach((card) => {
      const body = card.querySelector<HTMLElement>(BODY);
      const title = card.querySelector<HTMLElement>(TITLE);
      const tagRow = card.querySelector<HTMLElement>(TAGS);
      const descCut = body ? body.scrollHeight - body.clientHeight > 2 : false;
      /* 标题的省略号是 text-overflow 画的，没有「隐藏内容」可量，只能比宽度。
         +1 容差：小数宽度在缩放 / 子像素排版下会自己差一点，差 1px 不算截断。 */
      const titleCut = title ? title.scrollWidth - title.clientWidth > 1 : false;
      const tagsCut = Number(tagRow?.dataset.more ?? 0) > 0;
      card.classList.toggle('is-clamped', descCut || titleCut || tagsCut);

      markScrollable(card);
    });
  }

  /* 浮窗内容超出最大高度时才允许指针进入（能滚才有意义）；
     量的是滚动区，不是外框 —— 外框不滚。
     收起时浮窗是 display: none，这里量到的是 0，先记 false；
     悬停 / 聚焦时浮窗已显示，再由 refreshPopover() 量一次真实值。 */
  function markScrollable(card: HTMLElement): void {
    const pop = card.querySelector<HTMLElement>('.card-popover');
    const panel = pop?.querySelector<HTMLElement>('.card-popover-body');
    if (pop && panel) {
      pop.dataset.scrollable = String(panel.scrollHeight - panel.clientHeight > 2);
    }
  }

  function flipUp(card: HTMLElement): void {
    const pop = card.querySelector<HTMLElement>('.card-popover');
    if (!pop) return;
    card.classList.remove('popover-up');
    if (pop.getBoundingClientRect().bottom > window.innerHeight - 8) {
      card.classList.add('popover-up');
    }
  }

  /* 指针进入 / 键盘聚焦时才量浮窗：收起时它是 display: none，布局不存在，
     量不到位置与滚动高度。推到下一帧再量，确保 :hover / :focus-visible
     已经把浮窗显示出来；入场有 180ms 淡入，晚一帧看不出来。 */
  function refreshPopover(card: HTMLElement): void {
    requestAnimationFrame(() => {
      if (!card.isConnected) return;
      markScrollable(card);
      flipUp(card);
    });
  }

  document.addEventListener('pointerover', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const card = target.closest<HTMLElement>(CARD);
    if (card?.classList.contains('is-clamped')) refreshPopover(card);
  });

  document.addEventListener('focusin', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const card = target.closest<HTMLElement>(CARD);
    if (card?.classList.contains('is-clamped')) refreshPopover(card);
  });

  let queued = false;
  function schedule(): void {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      measure();
    });
  }

  window.addEventListener('load', measure);
  window.addEventListener('resize', schedule, { passive: true });
  schedule();

  /* 首页的博客 / 资源预览是 fetch 之后才插进来的，脚本执行时那批卡还不存在。
     盯住两个网格的 childList，卡片一落地就重新量一次。 */
  if ('MutationObserver' in window) {
    const observer = new MutationObserver(schedule);
    document
      .querySelectorAll('.blog-preview-grid, .nook-preview-grid')
      .forEach((grid) => observer.observe(grid, { childList: true }));
  }

  window.initCardPopover = measure;
})();

declare global {
  interface Window {
    initCardPopover: () => void;
  }
}

export {};
