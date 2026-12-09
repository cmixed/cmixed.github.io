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
          ...Array.from({ length: 12 }, (_, i) => ({
            value: `tag-${i}`,
            label: `标签 ${i}`,
            count: i + 1,
          })),
          { value: 'large', label: '大规模软件开发', count: 2 },
        ],
      },
    ],
    total: 8,
    unit: '篇',
    ariaLabel: '标签筛选',
  });

  it('输出分面、计数、已选摘要与搜索框', () => {
    expect(html).toContain('id="filterPanel"');
    expect(html).toContain('data-unit="篇"');
    expect(html).toContain('id="filterCount"');
    expect(html).toContain('class="filter-count-num">8');
    expect(html).toContain('class="filter-count-unit">篇');
    expect(html).toContain('id="filterSelected"');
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
    expect(html).toContain('class="filter-facet-search"');
    expect(html).toContain('placeholder="搜索…"');
    // 标题与搜索框同一行，不再把「标签 / 搜索标签」上下重复一遍
    expect(html).toContain('class="filter-facet-head"');
    expect(html).not.toContain('placeholder="搜索标签"');
    // 旧结构彻底消失
    expect(html).not.toContain('list-chip-all');
    expect(html).not.toContain('list-chip-more');
    expect(html).not.toContain('is-tail');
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
  it('桌面是左侧栏，窄屏是底部 sheet', () => {
    expect(css).toContain('.filter-facets');
    expect(css).toContain('.filter-facet-title');
    expect(css).toContain('.filter-values');
    expect(css).toMatch(/html\.filters-open \.list-layout \{[^}]*grid-template-columns/);
    expect(css).toMatch(/html\.filters-drawer-open \.list-filters-panel \{[^}]*display: flex/);
    expect(css).toMatch(/html\.filters-drawer-open \.list-filters-overlay \{[^}]*display: block/);
    // 窄屏不再把整片标签铺在列表上方
    expect(css).toMatch(
      /@media \(max-width: 1279px\) \{[\s\S]*?\.list-filters-panel \{\s*display: none;/
    );
    expect(css).toMatch(/#filterToggle \{\s*display: inline-flex;/);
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
