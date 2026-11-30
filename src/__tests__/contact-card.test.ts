import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

/**
 * 联系卡的三条不变量。
 *
 * 这块以前是「一行说明 + 纯文本邮箱 + 两颗无标签图标」，看着空、而且邮箱既不能
 * 点也不能复制（想联系得手动拖选），语义还反了 —— mailto 挂在图标上而不是邮箱上。
 * 现在是双栏名片：左栏定位与合作方向，右栏渠道行，底部一条元信息。
 */
const ROOT = join(import.meta.dirname, '..', '..');
const html = readFileSync(join(ROOT, 'index.html'), 'utf-8');
const css = readFileSync(join(ROOT, 'src', 'style.css'), 'utf-8');
const main = readFileSync(join(ROOT, 'src', 'main.ts'), 'utf-8');

const section = html.slice(
  html.indexOf('<section id="contact">'),
  html.indexOf('</section>', html.indexOf('<section id="contact">'))
);
const flatCss = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ');

function rule(selector: string): string {
  const start = flatCss.indexOf(`${selector} {`);
  expect(start, `找不到 ${selector}`).toBeGreaterThan(-1);
  return flatCss.slice(start, flatCss.indexOf('}', start));
}

describe('联系卡', () => {
  it('邮箱是 mailto 链接，且有一键复制按钮', () => {
    expect(section).toMatch(/<a class="contact-row-value" href="mailto:cmixed@foxmail\.com">/);
    // 「复制」把 data-copy 里的值写进剪贴板；没有 data-copy 的按钮不该存在
    expect(section).toMatch(/data-copy="cmixed@foxmail\.com"/);
    expect(main).toContain('clipboard.writeText');
    // 剪贴板被拒时的兜底：值本身仍可手动选中（allowlist 里有 .contact-row-value）
    expect(css).toContain('.contact-row-value');
    expect(main).toContain('execCommand');
  });

  it('每条渠道都有标签与动作，三颗按钮共用同一枚「图标 + 文字」胶囊', () => {
    for (const label of ['邮箱', 'GitHub', 'Gitee']) {
      expect(section, `缺少渠道标签 ${label}`).toContain(`>${label}</span>`);
    }
    // 复制与打开都有图标 + 独立的文字节点（复制成功后只改 text，不抹掉 svg）
    expect(section).toContain('{{icon:copy}}<span class="contact-action-text">复制</span>');
    expect(
      section.match(/\{\{icon:external\}\}<span class="contact-action-text">打开<\/span>/g)
    ).toHaveLength(2);
    expect(section).toContain('aria-label="复制邮箱 cmixed@foxmail.com"');
    expect(section).toContain('aria-label="打开 GitHub（新窗口）"');
    expect(section).toContain('aria-label="打开 Gitee（新窗口）"');
    expect(main).toContain("querySelector<HTMLElement>('.contact-action-text')");
    expect(main).not.toContain("button.textContent = ok ? '已复制'");
    expect(section).toContain('https://gitee.com/cmixed');
    // 旧的纯文本邮箱与无标签图标按钮都已退役
    expect(section).not.toContain('email-display');
    expect(section).not.toContain('social-link');
  });

  it('三颗动作统一尺寸与静息薄芯，冷蓝只在 hover / 已复制时上底', () => {
    expect(rule('.contact-action')).toContain('display: inline-flex');
    expect(rule('.contact-action')).toContain('min-height: 30px');
    expect(rule('.contact-action')).toContain('gap: 0.32em');
    // 静息的复制键只有冷蓝字 / 冷蓝图标，底仍是共用薄芯
    expect(rule('.contact-action[data-copy]')).toContain('color: var(--ink-cool)');
    expect(rule('.contact-action[data-copy]')).not.toContain('background:');
    expect(rule('.contact-action[data-copy]:hover')).toContain('background: var(--wash-cool)');
    // 打开键 hover 仍是青绿
    expect(rule('.contact-action:hover')).toContain('var(--ink-accent)');
  });

  it('渠道卡用光影而不是描边强调：体 + 顶受光 + 抬升投影，hover 只加深光', () => {
    const row = rule('.contact-row');
    expect(row).toContain('border: 0');
    expect(row).toContain('background: var(--mica-chip)');
    expect(row).toContain('box-shadow: var(--mica-elev-1)');
    expect(row).toContain('inset 0 1px 0 var(--chip-plate-sheen)');
    const hover = rule('.contact-row:hover');
    expect(hover).toContain('var(--mica-elev-2)');
    expect(hover).toContain('var(--glow-accent)');
    // 旧的整圈描边反馈已撤：不再靠 border-color 提亮
    expect(hover).not.toContain('border-color');
  });

  it('没有内联样式，元信息一行把「何时找、找得到吗」说清', () => {
    expect(section).not.toContain('style="');
    for (const item of ['UTC+8', '邮件为主', '欢迎工作机会']) {
      expect(section, `元信息缺少 ${item}`).toContain(item);
    }
    // 「来信索取」那行已按要求撤掉，别再回来
    expect(section).not.toContain('contact-note');
    expect(section).not.toContain('来信索取');
  });
});
