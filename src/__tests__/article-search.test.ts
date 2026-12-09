import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

/**
 * 文章阅读页的搜索入口（2026-12-09）。
 *
 * 不再把搜索塞进浮动大纲面板：dock 里新增 #tocSearchToggle，点开左侧目录并把
 * 焦点送进 #tocSearchInput；输入只按标题过滤成结果列表，不改目录的展开状态。
 */
const ROOT = join(import.meta.dirname, '..', '..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf-8');
const template = read('blog/template/post.html');
const fab = read('src/client/fab.ts');

describe('文章标题搜索', () => {
  it('模板里有 dock 搜索键、目录搜索框和结果区', () => {
    expect(template).toContain('id="tocSearchToggle"');
    expect(template).toContain('aria-label="搜索本文标题"');
    expect(template).toContain('id="tocSearchInput"');
    expect(template).toContain('placeholder="搜索标题"');
    expect(template).toContain('id="tocSearchResults"');
    expect(template).toContain('renderTocSearch');
  });

  it('搜索键被 fab 借进坞，打开目录并聚焦输入框', () => {
    expect(fab).toContain("document.getElementById('tocSearchToggle')");
    expect(fab).toContain("borrow(tocSearchToggle, '搜索', 'fab-btn')");
    expect(template).toContain("tocSearchBtn.addEventListener('click'");
    expect(template).toContain('tocSearchInput.focus({ preventScroll: true })');
  });

  it('输入过滤结果，不回改目录的展开 / 收起状态', () => {
    expect(template).toContain("tocSearchInput.addEventListener('input', renderTocSearch)");
    expect(template).toContain('tocLinks.hidden = !!query');
    expect(template).toContain('tocSearchResults.appendChild(link)');
  });

  it('清空 / 关闭目录时恢复完整目录', () => {
    expect(template).toContain("tocSearchInput.value = ''");
    expect(template).toContain('renderTocSearch();');
    expect(template).toContain('.toc-search-results[hidden]');
  });
});
