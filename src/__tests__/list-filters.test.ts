import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

/**
 * 列表页筛选栏顶部那一行：统计说明 + 「全部」复位，两个列表页同构。
 *
 * 这一版之前是「—— 全部 ——」横线标题压在栏顶，统计（共 N 篇 · X 个标签）挂在
 * 页头副标题前面 —— 一个描述着标签栏的数字，离标签栏隔着半个屏幕；而栏顶那颗
 * 复位按钮反倒什么信息都不带。现在统计搬进栏顶，页头只剩标语。
 *
 * 这里钉四件事：
 *   1. 栏顶是统计文案，不再是「全部」；
 *   2. 复位语义没丢（空 data-* + .list-chip 类，脚本靠它们同步「是否全选」）；
 *   3. 页头副标题里不再有统计，旧的 .list-sub-stat / .list-sub-sep 也没了；
 *   4. 栏顶居中压线、与底部「其他 N 个」同字号，下划线只给真正的标签。
 */
const ROOT = join(import.meta.dirname, '..', '..');
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf-8');

describe('列表页栏顶：统计说明兼复位', () => {
  const css = read('src/style.css');
  const blogBuild = read('blog/build.ts');
  const nookBuild = read('nook/build.ts');
  const blogList = read('blog/index.html');
  const nookList = read('nook/index.html');

  it('两页的栏顶都是统计文案，单位各自成句', () => {
    expect(blogBuild).toContain('共 ${posts.length} 篇 · ${tagStats.length} 个标签');
    expect(nookBuild).toContain('共 ${resourceCount} 个 · ${categoryCount} 个分类');
    expect(blogBuild).not.toContain('>全部<');
    expect(nookBuild).not.toContain('>全部<');
  });

  it('统计行仍然是「全部」复位：空 data-* 与 .list-chip 类都在', () => {
    expect(blogBuild).toContain('class="list-chip list-chip-all active" data-tag=""');
    expect(nookBuild).toContain('class="list-chip list-chip-all active" data-category=""');
    // 只看文字读不出它是个链接 / 按钮，aria-label 补一句动作
    expect(blogBuild).toContain('aria-label="显示全部：');
    expect(nookBuild).toContain('aria-label="显示全部：');
  });

  it('页头副标题只留标语，不再拼统计', () => {
    for (const html of [blogList, nookList]) {
      expect(html).not.toContain('{{listStat}}');
      expect(html).not.toContain('list-sub-stat');
      expect(html).toMatch(/<p class="list-sub">[^<{]/);
    }
  });

  it('旧的统计样式已清除，不再有人引用', () => {
    expect(css).not.toContain('.list-sub-stat');
    expect(css).not.toContain('.list-sub-sep');
    expect(blogBuild).not.toContain('listStat');
    expect(nookBuild).not.toContain('listStat');
  });

  it('栏顶是一颗统计小牌：居中、与胶囊同字号、不再压线', () => {
    const block = css.slice(
      css.indexOf('.list-chip.list-chip-all {'),
      css.indexOf('.list-chip.list-chip-all:hover')
    );
    expect(block).toContain('justify-content: center');
    // 字号不写死：栏顶这行和胶囊里的标签是同一号字（--chip-font = 13px）
    expect(block).toContain('font-size: var(--chip-font)');
    // 容器本身已经收口，里面不再画两条线把说明包成标题
    expect(block).toContain('min-height: 30px');
    expect(block).toContain('border-radius: 8px');
    expect(css).not.toContain('.list-chip.list-chip-all::before');
    expect(css).not.toContain('.list-chip.list-chip-all::after');
  });

  it('底部「其他 N 个」与胶囊里的标签字同号', () => {
    const block = css.slice(css.indexOf('.list-chip-more {'), css.indexOf('.list-chip-more:hover'));
    expect(block).toContain('font-size: var(--chip-font)');
    // 字小了，触屏 44px 的热区要靠 min-height 撑住
    expect(block).toContain('min-height: 44px');
    // 两颗压线标题都改读 --chip-font 之后，这档 15px 的字号没人用了
    expect(css).not.toContain('--filter-action-font');
  });

  it('下划线只给真正的标签，不再画到栏顶那行统计上', () => {
    expect(css).toContain('.list-chip.active:not(.list-chip-all) .list-chip-text');
    expect(css).not.toContain('.list-chip-all.active .list-chip-text');
  });

  it('≥1280 的标签栏是一列行，不再是 12 颗胶囊', () => {
    const block = css.slice(
      css.indexOf('@media (min-width: 1280px) {\n    .list-filters-panel .list-filters {'),
      css.indexOf('.list-chip-label {')
    );
    expect(block).toContain('flex-direction: column');
    expect(block).toContain('width: 100%');
    expect(block).toContain('background: transparent');
    // 选中是淡青底 + 左侧 2px 青条，不再铺实心胶囊
    expect(block).toContain('background: var(--wash-accent)');
    expect(block).toContain('box-shadow: inset 2px 0 0 var(--ink-accent)');
  });

  it('展开键停在可见标签之后，长尾从它下面长出来（键不挪位）', () => {
    const script = read('src/client/filter-panel.ts');
    const more = script.indexOf('frag.appendChild(moreBtn)');
    const tail = script.indexOf('tail.forEach((chip) => frag.appendChild(chip))');
    expect(more).toBeGreaterThan(-1);
    expect(tail).toBeGreaterThan(more);
    expect(script).toContain('visible.forEach((chip) => frag.appendChild(chip))');
  });

  it('筛选只藏卡片，不改页面 / 卡片宽度：页容器显式 width:100%', () => {
    // body 是纵向 flex；只写 margin:0 auto 时子项会退化成内容宽，
    // 筛到只剩一张卡时整页跟着缩成一团。页容器必须显式撑满。
    expect(blogList).toContain('max-width: var(--list-max); width: 100%; margin: 0 auto');
    expect(nookList).toContain('max-width: var(--list-max); width: 100%; margin: 0 auto');
    expect(read('blog/template/post.html')).toContain(
      'width: 100%;\n            max-width: 1100px;'
    );
    expect(read('nook/template/detail.html')).toContain(
      '.nook-detail-layout { display: block; width: 100%; }'
    );
    // 资源列表用 auto-fill：筛到一个分类时保留空轨道，卡片不被 1fr 拉宽
    expect(read('nook/index.html')).toContain('repeat(auto-fill, minmax(min(100%, 250px), 1fr))');
  });
});
