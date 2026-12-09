/**
 * 列表页筛选面板的构建期渲染（博客 / 资源小窝共用）。
 *
 * 之前两个 build.ts 各自拼「全部」统计牌 + 一排 .list-chip；博客只拼标签、
 * 小窝只拼分类，资源卡上的 tags 明明存在却不可筛。这里把结构收成一份：
 *
 *   - facet 是数据：标签 / 分类 / 以后加的年份、语言都同构；
 *   - 每个 facet 自带 URL 参数名和卡片属性名；
 *   - 客户端 filters.ts 只读 DOM（data-facet / data-value / data-count），
 *     不关心博客还是小窝；
 *   - 计数只是构建期初值，客户端会按当前搜索和其他分面实时重算。
 */
import { escapeXml } from './build-utils';

export interface FilterValue {
  value: string;
  label: string;
  count: number;
  /** 可信的构建期内联 SVG（分类图标）；标签不传。 */
  icon?: string;
}

export interface FilterFacet {
  /** 客户端 state 的键，如 tag / category。 */
  key: string;
  /** 分组标题，如「标签」「分类」。 */
  label: string;
  /** URL 参数名；tag 用 tags（兼容旧的 tag），category 用 category。 */
  param: string;
  /** 卡片上的属性名；tag 是 data-tags，category 是 data-category。 */
  cardAttr: string;
  /** 已按热度 / 名称排好序，渲染不再排序。 */
  values: FilterValue[];
}

export interface FilterPanelOptions {
  facets: FilterFacet[];
  total: number;
  /** 数量单位：篇 / 个。 */
  unit: string;
  ariaLabel: string;
}

/* 按粗估的渲染宽度判断是否要跨两列：中文字宽约 13px，ASCII 约 7.4px。
   阈值 80px 留出计数和左右内边距；真正的断行仍由 CSS grid 决定。 */
function displayWidth(label: string): number {
  let width = 0;
  for (const char of label) {
    width += /[\u2e80-\u9fff\uf900-\ufaff]/.test(char) ? 13 : 7.4;
  }
  return width;
}

const WIDE_LABEL_WIDTH = 80;

function renderFacet(facet: FilterFacet): string {
  const searchable = facet.values.length > 10;
  const id = `facet-${escapeXml(facet.key)}`;
  const search = searchable
    ? `<input class="filter-facet-search" type="search" data-facet-search="${escapeXml(
        facet.key
      )}" placeholder="搜索…" aria-label="搜索${escapeXml(facet.label)}" />`
    : '';
  const values = facet.values
    .map((item) => {
      const icon = item.icon
        ? `<span class="filter-value-icon" aria-hidden="true">${item.icon}</span>`
        : '';
      const wide = displayWidth(item.label) > WIDE_LABEL_WIDTH ? ' is-wide' : '';
      return `<button type="button" class="list-chip filter-value${wide}" data-facet="${escapeXml(
        facet.key
      )}" data-value="${escapeXml(item.value)}" data-count="${item.count}" aria-pressed="false">
        <span class="list-chip-label">${icon}<span class="list-chip-text">${escapeXml(
          item.label
        )}</span></span>
        <span class="list-chip-count">${item.count}</span>
      </button>`;
    })
    .join('');

  return `<section class="filter-facet" data-facet="${escapeXml(
    facet.key
  )}" data-param="${escapeXml(facet.param)}" data-card-attr="${escapeXml(
    facet.cardAttr
  )}" aria-labelledby="${id}">
    <div class="filter-facet-head">
        <h3 class="filter-facet-title" id="${id}">${escapeXml(facet.label)}</h3>
        ${search}
    </div>
    <div class="filter-values">${values}</div>
  </section>`;
}

/**
 * 整个 aside 由这里输出，模板只留一个 `{{filterPanel}}` 占位。
 * 初始状态是「全部」：客户端按 URL 再点亮 active。
 */
export function renderFilterPanel(opts: FilterPanelOptions): string {
  return `<aside class="list-filters-panel" id="filterPanel" aria-label="${escapeXml(
    opts.ariaLabel
  )}" data-unit="${escapeXml(opts.unit)}">
    <div class="list-filters-head">
        <div class="list-filters-status">
            <span class="list-filters-count" id="filterCount" role="status" aria-live="polite"><span class="filter-count-num">${opts.total}</span><span class="filter-count-unit">${escapeXml(
              opts.unit
            )}</span></span>
            <button type="button" class="list-filters-clear" id="filterClear" hidden>清除全部</button>
        </div>
        <button type="button" class="list-filters-close" id="filterClose" aria-label="关闭筛选">&times;</button>
    </div>
    <div class="list-filters-selected" id="filterSelected" hidden></div>
    <div class="list-filters-scroll" id="filterScroll">
        <div class="filter-facets" id="filterFacets">${opts.facets
          .map((facet) => renderFacet(facet))
          .join('')}</div>
    </div>
</aside>`;
}
