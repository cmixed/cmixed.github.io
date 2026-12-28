import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';
import { renderFilterPanel } from '../lib/filters';

/**
 * 列表页筛选工作台（2026-12-09 重构）。
 *
 * 旧版博客只筛标签、小窝只筛分类，筛选 HTML / URL 逻辑各写一份，长尾标签
 * 还会把当前项藏进「其他 N 个」。现在：
 *   - 构建期 renderFilterPanel() 输出统一分面；
 *   - 客户端 filters.ts 负责多选 / 实时计数 / URL / active 摘要；
 *   - 博客有标签分面，小窝有分类 + 标签两个分面；
 *   - 当前项永远可见，不再有 is-tail / list-chip-more。
 */
const ROOT = join(import.meta.dirname, '..', '..');
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf-8');
const css = read('src/style.css');

describe('筛选工作台：构建期结构', () => {
  const html = renderFilterPanel({
    facets: [
      {
        key: 'tag',
        label: '标签',
        param: 'tags',
        cardAttr: 'data-tags',
        values: [
          { value: 'hot', label: 'C++', count: 3 },
          { value: 'warm', label: '工具', count: 2 },
          ...Array.from({ length: 10 }, (_, i) => ({
            value: `tag-${i}`,
            label: `标签 ${i}`,
            count: 1,
          })),
          { value: 'large', label: '这是一个非常非常长的标签名称', count: 1 },
        ],
      },
    ],
    total: 8,
    unit: '篇',
    ariaLabel: '标签筛选',
  });

  it('输出分面与计数，已选槽位挂在分面标题右侧', () => {
    expect(html).toContain('id="filterPanel"');
    expect(html).toContain('data-unit="篇"');
    expect(html).toContain('id="filterCount"');
    expect(html).toContain('class="filter-count-num">8');
    expect(html).toContain('class="filter-count-unit">篇');
    // 面板顶部那行已选摘要已删：它选中时才出现，把桌面面板撑高 37.6px
    expect(html).not.toContain('id="filterSelected"');
    expect(html).not.toContain('list-filters-selected');
    expect(html).toContain('data-selected-for="tag"');
    expect(html).toMatch(
      /<div class="filter-facet-head">[\s\S]*?filter-facet-title[\s\S]*?data-selected-for="tag"[\s\S]*?<\/div>/
    );
    expect(html).toContain('id="filterClear"');
    expect(html).toContain('class="filter-facet" data-facet="tag"');
    expect(html).toContain('data-param="tags"');
    expect(html).toContain('data-card-attr="data-tags"');
    expect(html).toContain('data-value="tag-0"');
    expect(html).toContain('data-count="1"');
    expect(html).toMatch(/class="list-chip filter-value[^"]*is-wide[^"]*"[^>]*data-value="large"/);
    expect(html).not.toMatch(
      /class="list-chip filter-value[^"]*is-wide[^"]*"[^>]*data-value="tag-0"/
    );
    // 标签池不再自带搜索：导航搜索已覆盖「按标签找内容」，两个搜索框只会互相干扰
    expect(html).not.toContain('filter-facet-search');
    expect(html).not.toContain('data-facet-search');
    expect(html).not.toContain('placeholder="搜索…"');
    expect(html).toContain('class="filter-facet-head"');
    // 旧结构彻底消失
    expect(html).not.toContain('list-chip-all');
    expect(html).not.toContain('list-chip-more');
    expect(html).not.toContain('is-tail');
  });

  it('只在热度从 ≥2 掉到 1 处标一次分界，长标签不打断两列', () => {
    expect(html.match(/class="filter-facet-split"/g)).toHaveLength(1);
    // 分界线落在长尾第一项之前、热门两项之后
    const splitAt = html.indexOf('class="filter-facet-split"');
    expect(html.indexOf('data-value="hot"')).toBeLessThan(splitAt);
    expect(html.indexOf('data-value="warm"')).toBeLessThan(splitAt);
    expect(html.indexOf('data-value="tag-0"')).toBeGreaterThan(splitAt);
    // 91px 级的标签回到两列，只有真正放不下的才跨行
    const original = renderFilterPanel({
      facets: [
        {
          key: 'tag',
          label: '标签',
          param: 'tags',
          cardAttr: 'data-tags',
          values: [{ value: 'mid', label: '大规模软件开发', count: 1 }],
        },
      ],
      total: 1,
      unit: '篇',
      ariaLabel: '标签筛选',
    });
    expect(original).not.toMatch(/is-wide[^"]*"[^>]*data-value="mid"/);
    expect(read('src/lib/filters.ts')).toContain('const WIDE_LABEL_WIDTH = 112');
  });

  it('列间竖线只在右边还有一枚时出现，三列布局另算一份', () => {
    /* 2 列：左列带 is-left；3 列：前两列带 is-mid。跨整行的元素（长尾分界、
       is-wide）会强制换行，两套列位必须分别重算，不能沿用同一个计数器。 */
    expect(html).toMatch(/class="list-chip filter-value is-left is-mid"[^>]*data-value="hot"/);
    // warm 在 3 列布局里是这一行最后一颗（右边没有第三颗），不该挂线
    expect(html).toMatch(/class="list-chip filter-value"[^>]*data-value="warm"/);
    // 3 列里处在第 3 格的 tag-2 只有 2 列的 is-left，没有 is-mid
    expect(html).toMatch(/class="list-chip filter-value is-left"[^>]*data-value="tag-2"/);
    expect(html).toMatch(/class="list-chip filter-value is-mid"[^>]*data-value="tag-1"/);
    // 长尾最后一项单独占一行之尾：两套列位都不该有线
    expect(html).toMatch(/class="list-chip filter-value"[^>]*data-value="tag-9"/);
    // 跨整行的长标签不挂列线
    expect(html).toMatch(/class="list-chip filter-value is-wide"[^>]*data-value="large"/);

    // 分面只有一项时右侧不能凭空多一条线
    const single = renderFilterPanel({
      facets: [
        {
          key: 'tag',
          label: '标签',
          param: 'tags',
          cardAttr: 'data-tags',
          values: [{ value: 'only', label: '唯一', count: 1 }],
        },
      ],
      total: 1,
      unit: '篇',
      ariaLabel: '标签筛选',
    });
    expect(single).toMatch(/class="list-chip filter-value"[^>]*data-value="only"/);

    // 线的形状：1px、落在 10px 沟正中、两端淡出、随行高缩放
    expect(css).toContain('.filter-value.is-left::after');
    expect(css).toContain('.filter-value.is-mid::after');
    expect(css).toContain('right: -5.5px;');
    expect(css).toContain('height: 46%;');
    expect(css).toContain('pointer-events: none;');
    // 弹出 sheet ≥496px 开三列并切到 is-mid
    expect(css).toMatch(
      /@media \(min-width: 496px\) \{[\s\S]*?repeat\(3, minmax\(0, 1fr\)\)[\s\S]*?is-mid::after \{\s*display: block;/
    );
  });

  it('博客 / 小窝都走同一份渲染器，小窝多一个标签分面', () => {
    const blog = read('blog/build.ts');
    const nook = read('nook/build.ts');
    for (const source of [blog, nook]) {
      expect(source).toContain('renderFilterPanel');
      expect(source).toContain('{{filterPanel}}');
      expect(source).not.toContain('renderAllChip');
      expect(source).not.toContain('list-chip-all');
    }
    expect(blog).toContain("key: 'tag'");
    expect(blog).toContain("cardAttr: 'data-tags'");
    expect(nook).toContain("key: 'category'");
    expect(nook).toContain("key: 'tag'");
    expect(nook).toContain("cardAttr: 'data-category'");
    expect(nook).toContain("cardAttr: 'data-tags'");
  });

  it('两页各传一枚栏目图标，落在滚动时不消失的头部', () => {
    const blog = read('blog/build.ts');
    const nook = read('nook/build.ts');
    expect(blog).toContain("identityIcon: icon('blog')");
    expect(nook).toContain("identityIcon: icon('nook')");
    expect(blog).not.toContain("identityIcon: icon('nook')");
    expect(nook).not.toContain("identityIcon: icon('blog')");
    // 渲染器把图标插在计数行、且 aria-hidden —— 页面身份由导航与标题承担，
    // 读屏不必再听一遍「这是博客」
    expect(read('src/lib/filters.ts')).toContain(
      '<span class="list-filters-mark" aria-hidden="true">${opts.identityIcon}</span>'
    );
    expect(css).toContain('.list-filters-mark svg {');
    expect(css).toContain('width: 14px;');
  });

  it('弹出 sheet 限宽居中，所有宽度共用一套密度', () => {
    /* 全宽抽屉会把两列标签各拉到 500px、计数被推到两端。定宽 560px 居中之后，
       1440 桌面与 1100 平板的标签尺寸一致；<496px 退回两列铺满可用宽度。 */
    expect(css).toContain('width: min(560px, calc(100% - 1rem));');
    expect(css).toContain('transform: translateX(-50%);');
    expect(css).toMatch(/\.list-filters-panel \{[\s\S]*?position: fixed;[\s\S]*?width: min\(560px/);
    expect(css).not.toMatch(/@media \(min-width: 1280px\)[\s\S]*?--filter-rail/);
  });

  it('sheet 悬在坞上方、实色不透明，矮视口先收高度', () => {
    /* 让位读 --dock-h / --dock-gap 两个 token（≤600 与 ≤360 会变），不写死像素：
       bottom = 坞占位 + 一条 0.375rem 的缝，sheet 不压住坞里的筛选开关。 */
    const block =
      [...css.matchAll(/\.list-filters-panel \{([^}]*)\}/g)]
        .map((m) => m[1])
        .find((b) => b.includes('position: fixed;')) ?? '';
    expect(block).toContain(
      '--sheet-bottom: calc(var(--dock-h) + var(--dock-gap) + var(--sheet-gap));'
    );
    expect(block).toContain('bottom: var(--sheet-bottom);');
    // 矮视口（横屏 / 分屏）顶边留 1rem，先收高度、内部滚动
    expect(block).toContain(
      'max-height: min(calc(100dvh - var(--sheet-bottom) - 1rem), 80dvh, 720px);'
    );
    // 实色面：不叠半透明柔光带、不挂 backdrop-filter；底色取 dock 玻璃的等效实色
    expect(block).toContain('background-color: var(--surface-sheet);');
    expect(block).toContain('border: 0;');
    expect(block).not.toMatch(/background-image\s*:/);
    expect(block).not.toMatch(/(?:-webkit-)?backdrop-filter\s*:/);
    // 受光 / rim / 投影沿用 dock 那一套材质
    expect(block).toContain('var(--dock-sheen)');
    expect(block).toContain('var(--chrome-edge)');
    // 底色是 dock 玻璃叠在页面上的等效实色（两套主题都是 hex，不透明）
    expect(css).toContain('--sheet-surface: #1a282d;');
    expect(css).toContain('--sheet-surface: #dfebea;');
    // 坞收起时不再为它让位
    expect(css).toMatch(
      /html\[data-dock-hidden\] \.list-filters-panel \{\s*--sheet-bottom: 0\.5rem;/
    );
    // 面板打开时坞抬到遮罩（210）上、面板（220）下，仍可点
    expect(css).toMatch(/html\.filters-drawer-open \.fab-group \{\s*z-index: 215;/);
  });

  it('列间距与行距分离，数字与下一标签之间留出呼吸', () => {
    /* 默认 gap:2px 时左列数字右边缘到右列标签左边缘只有 22.8px，
       约等于 1.75 个中文字宽，和同一行里的 space-between 大空白对比之下会串读。
       列间拉到 10px 约 30px；行距仍 2px，两列保持连续块。 */
    const block = css.match(/\.filter-values \{([\s\S]*?)\}/)?.[1] ?? '';
    expect(block).toContain('column-gap: 10px');
    expect(block).toContain('row-gap: 2px');
    expect(block).not.toMatch(/(?:^|\n)\s*gap:/);
    // 不靠竖线分组：流式列表不是表格，竖线还会劈开选中态的整行底色
    expect(css).not.toContain('.filter-values::before');
  });

  it('选中标签不改面板高度：头部与标题行锁高，chip 不换行', () => {
    /* 实测：原实现选中后桌面面板 550 → 587.6px。两处来源 ——
       顶部已选行 +33.1px（21.9 高 + 0.7rem 间距）、「清除全部」出现把头部撑高 4.5px。 */
    /* 桌面栏与抽屉态各有一条同名规则，取带 space-between 的那条。 */
    const head =
      [...css.matchAll(/\.list-filters-head \{([\s\S]*?)\}/g)]
        .map((m) => m[1])
        .find((block) => block.includes('space-between')) ?? '';
    expect(head).toContain('min-height: 31px');
    const facetHead = css.match(/\.filter-facet-head \{([\s\S]*?)\}/)?.[1] ?? '';
    expect(facetHead).toContain('min-height: 20px');
    const box = css.match(/\.filter-facet-selected \{([\s\S]*?)\}/)?.[1] ?? '';
    expect(box).toContain('overflow: hidden');
    expect(box).toContain('margin-left: auto');
    const chip = css.match(/\.filter-selected-chip \{([\s\S]*?)\}/)?.[1] ?? '';
    expect(chip).toContain('height: 18px');
    expect(chip).toContain('max-width: 96px');
    expect(css).toContain('.filter-selected-more');

    const script = read('src/client/filters.ts');
    expect(script).toContain('MAX_VISIBLE_CHIPS = 2');
    expect(script).toContain('selectedBoxes');
    expect(script).not.toContain('filterSelected');
    expect(script).toContain("panel.addEventListener('click'");
  });

  it('客户端不再有分面内搜索，找标签与找内容都归导航搜索', () => {
    const script = read('src/client/filters.ts');
    expect(script).not.toContain('.filter-facet-search');
    expect(script).not.toContain('facet.search');
    // 导航搜索仍与筛选联动，这条不能一起删掉
    expect(script).toContain('matchesQuery');
    expect(css).not.toContain('.filter-facet-search');
  });
});

describe('筛选工作台：页面与客户端', () => {
  it('模板只留占位，筛选逻辑不再内联两份', () => {
    for (const file of ['blog/index.html', 'nook/index.html']) {
      const html = read(file);
      expect(html, file).toContain('{{filterPanel}}');
      expect(html, file).toContain('window.initListFilters');
      expect(html, file).not.toContain('applyTagButtons');
      expect(html, file).not.toContain('applyFilterButtons');
      expect(html, file).not.toContain("getAttribute('data-tags')");
      expect(html, file).not.toContain("getAttribute('data-category')");
    }
  });

  it('客户端支持多选、实时计数、URL 与 active 摘要', () => {
    const script = read('src/client/filters.ts');
    expect(script).toContain('matchesFacet');
    expect(script).toContain('matchesOtherFacets');
    expect(script).toContain('data-remove-facet');
    expect(script).toContain('params.set(facet.param');
    expect(script).toContain("params.delete('tag')");
    expect(script).toContain('aria-pressed');
    expect(script).toContain('matchesQuery');
    expect(script).toContain('button.disabled');
    // 搜索模块提供只判断 query 的匹配器，筛选计数不叠加标签
    expect(read('src/client/search.ts')).toContain('matches: (card, queryTokens)');
  });

  it('筛选面板打开 / 关闭仍由 filter-panel.ts 管，但长尾逻辑已删', () => {
    const panel = read('src/client/filter-panel.ts');
    expect(panel).toContain('filters-drawer-open');
    expect(panel).toContain('focusFirst');
    expect(panel).not.toContain('moreBtn');
    expect(panel).not.toContain('applyLimit');
    expect(css).not.toContain('.list-chip-more');
    expect(css).not.toContain('.is-tail');
  });
});

describe('筛选工作台：视觉与响应式', () => {
  it('所有宽度都是同一块底部弹出 sheet，桌面常驻左栏已取消', () => {
    expect(css).toContain('.filter-facets');
    expect(css).toContain('.filter-facet-title');
    expect(css).toContain('.filter-values');
    const sheetBlock =
      [...css.matchAll(/\.list-filters-panel \{([^}]*)\}/g)]
        .map((m) => m[1])
        .find((b) => b.includes('position: fixed;')) ?? '';
    expect(sheetBlock).toContain('display: none;');
    expect(sheetBlock).toContain('position: fixed;');
    expect(css).toMatch(/html\.filters-drawer-open \.list-filters-panel \{[^}]*display: flex/);
    expect(css).toMatch(/html\.filters-drawer-open \.list-filters-overlay \{[^}]*display: block/);
    expect(css).toMatch(/#filterToggle \{\s*display: inline-flex;/);
    // 不再有桌面 240px 栅格 / localStorage 默认展开的首帧脚本
    expect(css).not.toMatch(/html\.filters-open \.list-layout/);
    const panel = read('src/client/filter-panel.ts');
    expect(panel).not.toContain('DESKTOP_QUERY');
    expect(panel).not.toContain('list-filters-open');
    expect(panel).toContain("classList.add('filters-open', 'filters-drawer-open')");
    for (const file of ['blog/index.html', 'nook/index.html']) {
      expect(read(file), file).not.toContain("localStorage.getItem('list-filters-open')");
    }
  });

  it('桌面和窄屏都是两列索引，长标签跨两列', () => {
    expect(css).toMatch(
      /\.filter-values \{[\s\S]*?display: grid;[\s\S]*?grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/
    );
    expect(css).toContain('.filter-value.is-wide');
    expect(css).toContain('grid-column: 1 / -1');
    expect(css).toMatch(
      /\.list-filters-panel \.filter-values \.list-chip-count \{[\s\S]*?flex: 0 0 auto/
    );
    // 窄屏行仍是 44px 触控档，只是从单列变两列
    expect(css).toMatch(/\.list-filters-panel \.filter-values \.list-chip \{[\s\S]*?height: 44px/);
  });

  it('当前行是整行淡青，不再用左侧 2px 线', () => {
    const block = css.slice(
      css.indexOf('.list-filters-panel .filter-values .list-chip.active,'),
      css.indexOf('.list-filters-panel .filter-values .list-chip.active .list-chip-count')
    );
    expect(block).toContain('background: var(--wash-accent)');
    expect(block).not.toContain('inset 2px');
    expect(css).toContain('.list-filters-panel .filter-values .list-chip.active .list-chip-text');
  });

  it('筛选只藏卡片，不改页面 / 卡片宽度', () => {
    for (const file of ['blog/index.html', 'nook/index.html']) {
      expect(read(file)).toContain('max-width: var(--list-max); width: 100%; margin: 0 auto');
    }
    expect(read('nook/index.html')).toContain('repeat(auto-fill, minmax(min(100%, 250px), 1fr))');
  });
});
