import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

/**
 * 资源详情页的左侧「相关资源」（2026-11-30）。
 *
 * 资源详情页原先只有一块居中的正文纸面，四周全是空白，比博客文章页单调。
 * 现在把博客阅读页的目录托盘搬到左侧，但条目从「标题」换成「资源小窝里的
 * 其它资源」：当前页排最前并标成当前，随后同分类，最后按更新时间倒序。
 * 窄屏整块收起，详情仍是原来的单栏。
 */
const ROOT = join(import.meta.dirname, '..', '..');
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf-8');

describe('资源详情页的相关资源侧栏', () => {
  const tpl = read('nook/template/detail.html');
  const build = read('nook/build.ts');
  const css = read('src/style.css');

  it('详情页多了一块与博客目录同构的左侧托盘', () => {
    expect(tpl).toContain('<div class="nook-detail-layout">');
    expect(tpl).toContain('<aside class="nook-related" aria-label="相关资源">');
    expect(tpl).toContain('{{related}}');
    expect(tpl).toContain('<a class="nook-related-all" href="./">全部资源 →</a>');
    expect(tpl).toMatch(/@media \(min-width: 1180px\)[\s\S]*grid-template-columns: 200px/);
    expect(tpl).toContain('position: sticky');
    // metaStr 已经含日期，模板里不能再补一个 `· {{date}}`（会留下尾点）
    expect(tpl).not.toContain('{{date}}');
  });

  it('构建期按「当前页 → 同分类 → 更新时间」排序，并标出当前页', () => {
    expect(build).toContain('function renderDetailPage(r: ResourceData, all: ResourceData[])');
    expect(build).toContain('item.id === r.id ? 0 : item.category === r.category ? 1 : 2');
    expect(build).toContain('is-current');
    expect(build).toContain('aria-current="page"');
    expect(build).toContain('renderDetailPage(r, resources)');
  });

  it('玻璃与博客目录共用同一条域规则，阅读角色一起继承', () => {
    expect(css).toContain('body.reading :is(.blog-toc, .nook-related)');
    // 窄屏不进两栏：详情的自动居中与最大宽度只在 ≥1180 让给栅格
    expect(css).toMatch(
      /@media \(min-width: 1180px\) \{\s*body\.reading \.nook-detail-layout \.nook-detail \{/
    );
  });
});
