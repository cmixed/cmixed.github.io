import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

/**
 * 文章页目录抽屉的关闭路径防线（2026-11-20 修复）。
 *
 * 实测到的缺陷：手机上点目录里的「文章标题」那项（回到顶部的跳转）或点链接内部的
 * 内层元素，抽屉不会收起，于是只能靠再点一次坞里的目录按钮退出 —— 用户感受就是
 * 「跳转完点空白处取消不掉」。
 *
 * 三条约束：
 *   1. 所有关闭路径走同一个 setTocOpen(false)，不要再出现「各写一遍移除逻辑」；
 *   2. 委托判据用 closest('a, .toc-title')，不用 e.target.tagName === 'A'；
 *   3. 手机端不从 localStorage 恢复展开态（全屏抽屉一进来就盖住正文没人想要）。
 */
const ROOT = join(import.meta.dirname, '..', '..');
const post = readFileSync(join(ROOT, 'blog', 'template', 'post.html'), 'utf-8');
const build = readFileSync(join(ROOT, 'blog', 'build.ts'), 'utf-8');

describe('文章页目录抽屉', () => {
  it('关闭只有一条路径：setTocOpen(false)', () => {
    expect(post).toContain('function setTocOpen(open, transient)');
    // 遮罩点击 → 同一个函数
    expect(post).toMatch(
      /tocOverlay\.addEventListener\('click', function \(\) \{\s*setTocOpen\(false\);/
    );
    // 目录内点击 → 同一个收尾函数（不是又抄一遍 classList.remove）；它内部仍走 setTocOpen
    expect(post).toMatch(/if \(target\.closest\('a, \.toc-title'\)\) dismissTocOnPick\(\);/);
    expect(post).toMatch(/function dismissTocOnPick\(\)[\s\S]{0,400}setTocOpen\(false, true\);/);
    // 旧写法必须消失：三处各写一遍，漏掉一处就卡住
    expect(post).not.toContain("if (window.innerWidth < 1024 && e.target.tagName === 'A'");
  });

  it('委托判据能覆盖内层元素与标题项', () => {
    // 链接文字里可能嵌 <strong>/<code>，target 不是 A 本身
    expect(post).toContain("target.closest('a, .toc-title')");
    // 箭头只负责展开子目录，不算跳转
    expect(post).toContain("if (target.closest('.toc-arrow')) return;");
  });

  it('标题项是真链接，不是 onclick 的 div', () => {
    // href="#top" 是规范里的魔法片段：页面没有 id="top" 时滚到文档顶部
    expect(build).toContain('<div class="toc-item toc-title"><a href="#top">');
    expect(build).not.toContain('onclick="window.scrollTo({top:0,behavior:');
    // 配套样式：抹掉链接默认外观，保留 hover / 焦点反馈
    expect(post).toContain('.toc-item.toc-title a {');
    expect(post).toContain('.toc-item.toc-title a:focus-visible');
  });

  it('手机端不恢复展开态，只有桌面记住', () => {
    expect(post).toContain('var desktopToc = window.matchMedia');
    expect(post).toMatch(/if \(desktopToc\.matches && savedToc !== 'false'\) setTocOpen\(true\);/);
    expect(post).toMatch(/else setTocOpen\(false\);/);
    // 记忆只在桌面写，手机顺手把旧值清掉
    expect(post).toMatch(
      /if \(desktopToc\.matches\) \{[\s\S]{0,260}localStorage\.setItem\('toc-open'/
    );
    expect(post).toContain("localStorage.removeItem('toc-open')");
  });

  it('Esc 能退出抽屉（外接键盘 / 折叠屏）', () => {
    expect(post).toMatch(/e\.key === 'Escape'[\s\S]{0,160}setTocOpen\(false\)/);
  });

  it('「点完目录就收起」：桌面托盘与手机抽屉同一判据，且不覆盖展开记忆', () => {
    /* 设置面板第五行 railDismiss 由 fab.ts 取反写在 <html data-rail-stay-open> 上
       （有属性 = 保持展开）。打开时点一条跳转后收起、焦点回到坞里的目录钮；关掉时
       只跳转、目录留着接着点。桌面这次收起是瞬时行为，不该把 localStorage 的
       展开记忆改写成「收起」—— 否则下次进文章页一上来就没有目录了。 */
    expect(post).toContain("hasAttribute('data-rail-stay-open')");
    expect(post).toContain('tocBtn.focus({ preventScroll: true })');
    // 跳转判据不再只照顾手机：桌面同样进 dismissTocOnPick
    expect(post).not.toMatch(
      /tocLinks\.addEventListener\('click', function \(e\) \{\s*if \(desktopToc\.matches\) return;/
    );
    // transient 参数让 setTocOpen 跳过 localStorage
    expect(post).toContain('function setTocOpen(open, transient)');
    expect(post).toMatch(/if \(desktopToc\.matches\) \{\s*if \(!transient\) \{/);
  });

  it('目录树：折叠箭头、16px 缩进、导引线与右侧大纲同一规格', () => {
    /* 2026-12-28 方案 A：左侧目录与右侧浮动大纲都变成可折叠树 + 导引线。
       - 箭头换成与 .outline-chev 同一笔触的描边 chevron（真 <button>，带
         aria-expanded / aria-label，脚本随 collapsed 类同步）；
       - 层级靠 .toc-item 的 data-level 缩进：原来 data-level 只写在 <a> 上，
         `.toc-item[data-level="3"]` 一条都没匹配上，h3/h4 实际没有缩进；
       - 导引线是 .toc-children::before 的 1px 竖线，落在父级箭头中心（10px，
         h3 组 1rem + 10px）；当前分支组挂 .is-branch 提亮； */
    // build.ts：层级与箭头按钮
    expect(build).toContain('<div class="toc-item" data-level="2">');
    expect(build).toContain('<div class="toc-item" data-level="3">');
    expect(build).toContain('<div class="toc-item" data-level="4">');
    expect(build).toContain('class="toc-arrow" aria-expanded=');
    expect(build).toContain('<svg viewBox="0 0 10 10" aria-hidden="true">');
    expect(build).toContain('class="toc-spacer" aria-hidden="true"');
    expect(build).not.toContain('<span class="toc-arrow"></span>');
    // post.html：箭头样式与导引线
    expect(post).toContain('.toc-arrow svg {');
    expect(post).toContain('.toc-group:not(.collapsed)>.toc-item>.toc-arrow svg {');
    expect(post).toContain('transform: rotate(-90deg);');
    expect(post).toContain('.toc-children::before {');
    expect(post).toContain('left: 10px;');
    expect(post).toContain('.toc-group>.toc-item[data-level="3"]+.toc-children::before {');
    expect(post).toContain('left: calc(1rem + 10px);');
    expect(post).toContain('.toc-group.is-branch>.toc-children::before {');
    expect(post).toContain('.toc-group.is-branch>.toc-item>.toc-arrow {');
    // 旧的 CSS 三角形彻底退场
    expect(post).not.toContain('border-left: 5px solid currentColor');
    expect(post).not.toContain('.toc-arrow::after');
    // 脚本：aria 同步、分支类、→/← 树导航（左侧子级在右）
    expect(post).toContain('function syncTocArrow(group)');
    expect(post).toContain("g.classList.toggle('is-branch', ancestors.has(g))");
    expect(post).toContain("tocLinks.addEventListener('keydown'");
    expect(post).toContain("if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;");
  });
});
