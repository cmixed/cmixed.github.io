/**
 * 卡片：**一套结构**，三种枚举。
 *
 * 站内出现过五类卡片（项目卡 / 博客预览 / 资源预览 / 博客列表 / 资源列表），
 * 每一类都自己拼一份 HTML、自己一套 `-head / -title / -desc / -tags / -meta` 类名，
 * 五份结构只在细节上不同，改一次标签行要改五处，还漏过一次（预览卡与列表卡的
 * 元信息文案不一致）。这里收成一处：
 *
 * ```html
 * <a class="card" data-kind="blog" data-surface="list">
 *   <div class="card-head">     标题（+ 副标题）+ 右上角唯一角标
 *   <div class="card-desc">     摘要，三行 clamp
 *   <div class="card-foot">
 *     <div class="card-tags">   时间戳、数据块、标签…、+N
 *   <span class="card-popover"> 省略内容的全量浮窗
 * ```
 *
 * **`data-kind` 是枚举**：`home`（主页项目）/ `blog` / `nook`，样式按它特化；
 * `data-surface` 区分同一类卡片的两种尺寸（`preview` 首页预览 / `list` 列表页）。
 * 两者合起来决定排版，卡片内部不再出现任何 `-page-` / `-preview-` 的分叉。
 *
 * **右上角角标是独立属性**，且一张卡只有一个：
 *   - 项目卡来自 `language` / `platform`（`C++` + 版本号）；
 *   - 资源卡来自 `category`（文档 / 工具 / 代码 / 网站）；
 *   - 博客卡没有独立字段，只能借用首个标签。
 * 前两种角标不消耗标签，第三种会消耗一条 —— 被角标用掉的那条标签不再出现在
 * 标签行里（`consumedTag`）。这就是「C++ 图标 + C++ 标签」重复的根因：
 * 角标借用了首标签，标签行却从第一条原样开始画。文章页仍显示全部标签，
 * 那里没有角标，不存在重复。
 */

import { cardAttrBadge, pinBadge, type CardAttr } from './icons';

export type CardKind = 'home' | 'blog' | 'nook';
export type CardSurface = 'preview' | 'list';

/** 时间块上挂的动作：点日期直接取文件 / 打开网站（资源卡）。 */
export interface CardAction {
  href: string;
  /** 动作名，用于气泡与读屏：「下载 xxx.zip」/「访问网站」 */
  label: string;
  /** 走下载（`download` 属性 + 临时 a 元素），否则新窗口打开 */
  download?: boolean;
  external?: boolean;
}

export interface CardModel {
  kind: CardKind;
  surface: CardSurface;
  href: string;
  title: string;
  desc: string;
  /** 项目卡的中文副标题；其余卡片没有 */
  subtitle?: string;
  tags: string[];
  /** 右上角角标；`null` 表示这张卡没有角标 */
  attr?: CardAttr | null;
  /** 角标是从哪条标签来的 —— 那条标签在卡片上不再重复 */
  consumedTag?: string | null;
  pinned?: boolean;
  /** 阅读时长（分钟），博客卡 */
  readTime?: number;
  /** 体积文案，资源卡；网站资源传空字符串 */
  size?: string;
  /** 更新时间 `YYYY-MM-DD`，渲染成 `YYMM` */
  updated?: string;
  /** 挂在时间块上的动作（资源卡的下载 / 访问） */
  action?: CardAction;
  /** 根元素上的附加数据属性（已由调用方转义好值） */
  data?: Record<string, string>;
  external?: boolean;
}

/** `2026-11-08` → `2611`。年份两位 + 月份两位，卡片上只需要分辨到月。 */
export function cardDate(updated?: string): string {
  const parts = cardDateParts(updated);
  return parts ? parts.year + parts.month : '';
}

/**
 * 拆成「年 / 月」两段。
 *
 * 卡片上四个数字连排（`2611`）在 12px 下会被读成一个四位数 —— 扫视时它和
 * 旁边的标签一样长、一样密，眼睛得停下来才分辨得出哪两位是年。拆开之后
 * 中间隔一个中点，两段各自成组，「26·11」不用停顿就能读成年月。
 * 用中点而不是斜杠：等宽字里的 `/` 是一道通高的斜线，12px 下比数字本身还抢眼，
 * 而中点只占一个字宽、落在视觉中线上，是「分组」而不是「另一个字符」。
 */
export function cardDateParts(updated?: string): { year: string; month: string } | null {
  if (!updated) return null;
  const m = /^(\d{4})-(\d{2})/.exec(updated);
  if (!m) return null;
  return { year: m[1].slice(2), month: m[2] };
}

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** 卡片上真正要画的标签：去掉被角标借走的那一条。 */
export function visibleTags(model: Pick<CardModel, 'tags' | 'consumedTag'>): string[] {
  const consumed = model.consumedTag;
  if (!consumed) return model.tags;
  const index = model.tags.indexOf(consumed);
  if (index === -1) return model.tags;
  return [...model.tags.slice(0, index), ...model.tags.slice(index + 1)];
}

/**
 * 标签行的**前导块**：时间戳 → 度量。
 *
 * 顺序固定为 **时间 → 数据 → 标签… → +N**（2026-11-30 调整）。
 *
 * 时间从行尾挪到行首，是因为它是唯一**跨卡片纵向对齐**的一列：
 * 卡片在网格里左缘对齐，行尾会随标签数量左右浮动，同月的卡显示同一个 `2611`
 * 却排在不同横坐标上，扫视时读不成一列。放到最左之后，时间戳在每张卡的
 * 同一位置，形成一条可以竖着读的时间轴 —— 这也是它用实心 accent 的理由：
 * 那一列是「这张卡什么时候更新的」，不是内容，越显眼越好找。
 *
 * 数据块（阅读时长 / 体积）紧跟时间：两者都是这张卡的**度量**，不是它的内容，
 * 所以整组放在标签之前，读者先看到「什么时候 / 多大」，再看「讲了什么」。
 *
 * **资源卡的时间块同时是动作按钮**（2026-11-30）。列表卡原来有一颗独立的
 * 「下载 / 访问」按钮，塞在标签行里会打断「时间 → 数据 → 标签」的收口规律，
 * 所以撤掉之后把功能挂到了日期上：点 `2611` 直接取文件（`download`）或开新窗
 * （网站型资源）。卡片整体仍然是去详情页的链接 —— 日期块是它内部的一个
 * 「第二动作」，靠 `data-card-action` + `card-action.ts` 接管点击并阻止冒泡。
 *
 * 为什么不是嵌一个 `<a>`：卡片根就是 `<a>`，HTML 不允许链接套链接。所以这里用
 * `role="link"` + `tabindex="0"` 的 span，键盘可达、读屏可读，标记本身仍然合法；
 * 脚本没跑时点击会退回「进详情页」，是能接受的降级。
 */
function leadChips(model: CardModel): string {
  const chips: string[] = [];
  const parts = cardDateParts(model.updated);
  if (parts) {
    const stamp =
      `<span class="card-tag-date">` +
      `<span class="card-tag-y">${parts.year}</span>` +
      `<span class="card-tag-s">·</span>` +
      `<span class="card-tag-m">${parts.month}</span>` +
      `</span>`;
    const action = model.action;
    const attrs = action
      ? ` data-card-action data-href="${esc(action.href)}"` +
        ` data-download="${action.download ? '1' : '0'}"` +
        ` data-external="${action.external ? '1' : '0'}"` +
        ` role="link" tabindex="0" aria-label="${esc(action.label)}"`
      : '';
    const cls = action ? 'card-tag card-tag--time card-tag--action' : 'card-tag card-tag--time';
    const title = action ? action.label : `更新于 ${esc(model.updated ?? '')}`;
    chips.push(`<span class="${cls}" title="${title}"${attrs}>${stamp}</span>`);
  }
  if (model.readTime !== undefined) {
    chips.push(
      `<span class="card-tag card-tag--data" title="阅读约 ${model.readTime} 分钟">${model.readTime} 分钟</span>`
    );
  }
  if (model.size) {
    chips.push(
      `<span class="card-tag card-tag--data" title="体积 ${esc(model.size)}">${esc(model.size)}</span>`
    );
  }
  return chips.join('');
}

export function renderCard(model: CardModel): string {
  const badge = model.attr ? cardAttrBadge(model.attr) : '';
  const pin = model.pinned ? pinBadge() : '';
  const tags = visibleTags(model)
    .map((tag) => `<span class="card-tag">${esc(tag)}</span>`)
    .join('');
  const allTags = model.tags.map((tag) => `<span class="card-tag">${esc(tag)}</span>`).join('');
  const subtitle = model.subtitle ? `<div class="card-subtitle">${esc(model.subtitle)}</div>` : '';
  const dataAttrs = Object.entries(model.data ?? {})
    .map(([key, value]) => ` ${key}="${esc(value)}"`)
    .join('');
  /* 完整标签表挂一份在卡片根上：标签行会为了排版收起若干颗（`+N`），
     被角标借走的那颗也不在行里 —— 列表页按标签筛选时必须以这里为准，
     否则「按 C++ 筛选」会漏掉右上角画着 C++ 图标的那张卡。 */
  const tagList = model.tags.length ? ` data-tags="${esc(model.tags.join(' '))}"` : '';
  const linkTarget = model.external ? ' target="_blank" rel="noopener noreferrer"' : '';

  return `<a href="${esc(model.href)}" class="card${model.pinned ? ' is-pinned' : ''}" data-card data-kind="${model.kind}" data-surface="${model.surface}"${tagList}${dataAttrs}${linkTarget}>
    <span class="card-glare" aria-hidden="true"><span class="card-glare-dot"></span></span>
    <div class="card-head">
        <div class="card-headtext">
            <div class="card-title">${pin}${esc(model.title)}</div>
            ${subtitle}
        </div>
        ${badge}
    </div>
    <div class="card-desc">${esc(model.desc)}</div>
    <div class="card-foot">
        <div class="card-tags">${leadChips(model)}${tags}<span class="card-tag card-tag--more" hidden></span></div>
    </div>
    <span class="card-popover" aria-hidden="true">
        <span class="card-popover-body">
            <span class="card-popover-title">${pin}${esc(model.title)}</span>
            ${model.subtitle ? `<span class="card-popover-sub">${esc(model.subtitle)}</span>` : ''}
            <span class="card-popover-desc">${esc(model.desc)}</span>
            <span class="card-popover-tags">${allTags}</span>
            <span class="card-popover-meta">${popoverMeta(model)}</span>
        </span>
    </span>
</a>`;
}

/** 浮窗底部那份纯文字元信息：卡片标签行已经把它们做成了块，浮窗里改回一句话。 */
function popoverMeta(model: CardModel): string {
  const parts: string[] = [];
  if (model.readTime !== undefined) parts.push(`阅读约 ${model.readTime} 分钟`);
  if (model.size) parts.push(esc(model.size));
  if (model.updated) parts.push(`更新于 ${esc(model.updated)}`);
  return parts.join(' · ');
}
