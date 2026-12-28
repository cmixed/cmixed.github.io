import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

/**
 * 快捷键帮助面板的回归防线：
 *
 * 1. 帮助键不能只有 `?` —— 中文键盘上是 Shift+/，输入法开着还会发成全角「？」。
 *    现在 `?` / `？` / `F1` 都能开，全角字符在 normalizeKey 里折回半角。
 * 2. 面板必须**真的**复用 .site-modal 的皮。早先 .keys-help 里写过
 *    `background: var(--surface-chrome)`，简写会把共享组那七层受光整组重置，
 *    于是它和更新日志 / 关于本站不是一个画风（平色板 vs 玻璃板）。
 * 3. 全站只有一个帮助弹窗，按「全站通用 / 本页」两段渲染；页面级特殊说明
 *    按实际绑定条件显示，不硬塞给所有页面，也不散落到各页 HTML。
 */
const ROOT = join(import.meta.dirname, '..', '..');
const keys = readFileSync(join(ROOT, 'src', 'client', 'keys.ts'), 'utf-8');
const css = readFileSync(join(ROOT, 'src', 'style.css'), 'utf-8');

function declarations(selector: string): string {
  const start = css.indexOf(`${selector} {`);
  expect(start, `找不到选择器 ${selector}`).toBeGreaterThan(-1);
  return css.slice(start, css.indexOf('}', start)).replace(/\/\*[\s\S]*?\*\//g, '');
}

describe('快捷键帮助面板', () => {
  it('帮助键是 ? 与 F1 两个，且全角「？」也能触发', () => {
    expect(keys).toContain("keys: ['?', 'F1']");
    // 全角 ASCII 折回半角（FF01–FF5E − FEE0）
    expect(keys).toContain('0xff01');
    expect(keys).toContain('0xfee0');
    expect(keys).toContain('normalizeKey(event.key)');
  });

  it('面板复用 .site-modal 的材质：不自己铺底色，也不另写标题 / 关闭钮', () => {
    expect(keys).toContain("className = 'site-modal keys-help'");
    expect(keys).toContain('site-modal-title');
    expect(keys).toContain('site-modal-close');

    const panel = declarations('.keys-help');
    expect(panel).not.toContain('background');
    expect(panel).not.toContain('backdrop-filter');
    expect(panel).toContain('width: min(440px');

    // 曾经另写过的两套皮肤必须彻底消失
    expect(css).not.toContain('.keys-help-title');
    expect(css).not.toContain('.keys-help-close');
  });

  it('键位表支持「或」与「然后」两种连接', () => {
    expect(keys).toContain("split('|')");
    expect(keys).toContain('keys-help-then');
  });

  it('帮助按「全站通用 / 本页」两段渲染，副标题与分组一致', () => {
    expect(keys).toContain('全站通用 + 本页 · Esc 关闭');
    expect(keys).toContain('data-keys-group="global"');
    expect(keys).toContain('data-keys-group="page"');
    expect(keys).toContain('keys-help-group-title');
    expect(keys).toContain('>全站通用</h3>');
    expect(keys).toContain('>本页</h3>');
    expect(keys).toContain('groups.page.length === 0');
    expect(css).toContain('.keys-help-group + .keys-help-group');
  });

  it('统一文案：标签面板、打开 / 关闭帮助、切换深浅主题', () => {
    expect(keys).toContain("label: '打开 / 关闭标签面板'");
    expect(keys).toContain("label: '打开 / 关闭帮助'");
    expect(keys).toContain("label: '切换深浅主题'");
    expect(keys).toContain("label: '切换排序（默认 / 创建时间 / 更新时间）'");
    expect(keys).not.toContain('开 / 关筛选面板');
    expect(keys).not.toContain('显示 / 关闭这份帮助');
  });

  it('博客 / 资源小窝主页：F 标签面板、C 清空、S 排序、Esc 关闭', () => {
    expect(keys).toContain("keys: ['f']");
    expect(keys).toContain("keys: ['c']");
    expect(keys).toContain("label: '清空已选标签'");
    expect(keys).toContain('visible: () => !clearEl.hidden');
    expect(keys).toContain("clearEl.setAttribute('aria-keyshortcuts', 'C')");
    expect(keys).toContain("keys: ['s']");
    expect(keys).toContain("['Esc', '关闭标签面板']");
    // 按钮仍叫「筛选」，只有帮助文案统一到「标签面板」
    for (const file of ['blog/index.html', 'nook/index.html']) {
      expect(readFileSync(join(ROOT, file), 'utf-8'), file).toContain('title="筛选"');
    }
  });

  it('页面级附注按绑定条件显示，不再无条件串页', () => {
    expect(keys).toContain('data-keys-card');
    expect(keys).toContain('data-keys-detail');
    expect(keys).toContain("toggleAttribute('hidden', !nookCardKeys)");
    expect(keys).toContain("toggleAttribute('hidden', !hasResourceDetailAction)");
    expect(keys).not.toContain('data-keys-nook');
    expect(keys).not.toContain('资源小窝列表页：');
  });

  it('资源详情页把本页动作绑到 O / D：网站打开、文件下载', () => {
    // 动作 <a> 已被 fab.ts 搬进坞，按键直接点同一颗，不再另存 URL
    expect(keys).toContain('.fab-group a[download], .fab-group a[target="_blank"]');
    expect(keys).toContain("keys: [isDownload ? 'd' : 'o']");
    expect(keys).toContain("label: isDownload ? '下载本页资源' : '打开本页网站'");
    expect(keys).toContain("resourceAction.setAttribute('aria-keyshortcuts'");
  });

  it('资源小窝列表页：聚焦 / 悬停卡片后 O 开网站、D 下文件', () => {
    expect(keys).toContain('.card[data-kind="nook"] [data-card-action]');
    expect(keys).toContain("keys: ['o']");
    expect(keys).toContain("keys: ['d']");
    expect(keys).toContain('打开聚焦或悬停卡片的资源网站');
    expect(keys).toContain('下载聚焦或悬停卡片的资源文件');
    expect(keys).toContain("action.dataset.download === '1' ? 'D' : 'O'");
  });
});
