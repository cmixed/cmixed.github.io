import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

/**
 * 布局偏移（CLS）的结构性护栏（2026-12-05）。
 *
 * 真实 CLS 要浏览器排版才量得出来，构建期测不到 —— 但这几轮踩到的三次偏移
 * 全部是**结构诱因**，都能在源码层静态识别：
 *
 *   1. 异步内容没有占位 → 插入时把整页推开（首页两处 data.json，CLS 0.2271）；
 *   2. `content-visibility: auto` 加一个远小于真实高度的 `contain-intrinsic-size`
 *      → 文档高度在滚动中一路长高（文章页，43264 → 158716，CLS 0.6555）；
 *   3. 图片没有 width/height → 懒加载完成时按真实比例撑开。
 *
 * 第 1 条由 `skeleton.test.ts` 钉，第 3 条由 `blog/build.ts` 的尺寸后处理保证，
 * 这一组钉第 2 条 —— **谁能虚拟化、必须配多大的占位**。
 *
 * 量真实值请跑 `pnpm cls`（构建后，用 headless Chromium 滚动全程取 layout-shift）。
 */
const ROOT = join(import.meta.dirname, '..', '..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf-8');

/** 注释里会引用 `content-visibility: auto` 解释来龙去脉，断言前一律剥掉。 */
const stripComments = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, '');

interface Rule {
  selector: string;
  body: string;
}

/** 取出所有声明了 `content-visibility: auto` 的规则（含 @media 内的）。 */
function autoRules(css: string): Rule[] {
  const clean = stripComments(css);
  return clean
    .split('}')
    .filter((chunk) => /content-visibility:\s*auto/.test(chunk))
    .map((chunk) => {
      const open = chunk.lastIndexOf('{');
      return {
        selector: chunk.slice(0, open).trim(),
        body: chunk.slice(open + 1),
      };
    });
}

/**
 * 允许虚拟化的选择器。只剩一个，且有兜底：
 *   `.site-modal-body .readme-sec`：README 浮窗按 h1/h2 分节，1.2 万像素的一篇切成十几节、
 *   550px 是短节均值，跳转前还有 `.is-measuring` 临时展开量高。
 *
 * `section` 曾经也在这里（首页整屏分带）：实测 `#contact` 的真实高度与 600px 的估算
 * 差 240px，滚动过去文档就长高 240px、滚动条自己跑 —— 收益（首页只有 6 块，省不了多少）
 * 远小于风险，已整体撤掉。首页各区块仍保留显式 `visible`，作为有人加回全局 auto 时的兜底。
 */
const ALLOWED_AUTO = new Set(['.site-modal-body .readme-sec']);

const styleCss = read('src/style.css');
const templates = [
  'blog/template/post.html',
  'blog/template/404.html',
  'nook/template/detail.html',
];

describe('CLS：虚拟化的白名单', () => {
  it('只有明确写了占位依据的两个选择器可以 auto', () => {
    const bad = autoRules(styleCss)
      .map((r) => r.selector)
      .filter((sel) => !ALLOWED_AUTO.has(sel));
    expect(
      bad,
      `这些选择器开了 content-visibility: auto 却不在白名单里。` +
        `正文 / 长列表的高度随内容变化，常量占位一定估小 —— 文档高度会在滚动中长高。`
    ).toEqual([]);
  });

  it('每个 auto 规则都配了 contain-intrinsic-size', () => {
    // 不配就是浏览器默认的 300×150，跳得比配了更狠
    const missing = autoRules(styleCss)
      .filter((r) => !r.body.includes('contain-intrinsic-size'))
      .map((r) => r.selector);
    expect(missing, 'auto 必须同时给 contain-intrinsic-size').toEqual([]);
  });

  it('模板内联样式里不许出现虚拟化', () => {
    // 2026-12-05 那次偏移就是模板内联的 `.blog-section { content-visibility: auto }`
    // —— 它压过全局 section，改 style.css 完全没用
    for (const file of templates) {
      const html = read(file);
      const styles = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)]
        .map((m) => m[1])
        .join('\n');
      const sels = autoRules(styles).map((r) => r.selector);
      expect(sels, `${file} 的内联样式里出现了虚拟化`).toEqual([]);
    }
  });

  it('必须 opt-out 的区块仍然 opt-out', () => {
    // 这几块的高度随内容 / 换行连续变化，或含溢出到外面的浮窗；
    // 它们可能被写进组合选择器（#projects, #blog-preview, #nook-preview），
    // 所以按规则块取，不做字符串精确匹配。
    const clean = stripComments(styleCss);
    const chunks = clean.split('}');
    const bodyOf = (sel: string): string | null => {
      for (const c of chunks) {
        const open = c.lastIndexOf('{');
        if (open < 0) continue;
        const sels = c
          .slice(0, open)
          .split(',')
          .map((x) => x.trim());
        if (sels.includes(sel)) return c.slice(open + 1);
      }
      return null;
    };
    for (const sel of ['#about', '#projects', '#blog-preview', '#nook-preview']) {
      const body = bodyOf(sel);
      expect(body, `${sel} 没找到规则`).not.toBeNull();
      expect(body, `${sel} 应显式 content-visibility: visible`).toContain(
        'content-visibility: visible'
      );
    }
  });
});

describe('CLS：图片来源的尺寸', () => {
  it('构建脚本给每张图片补上 width/height', () => {
    const build = read('blog/build.ts');
    // 生成的 <img> 本身不带尺寸，靠后处理读文件头补上；删掉这段，懒加载图会撑开
    expect(build, '缺少给 img 补宽高的后处理').toMatch(/imgRe\s*=/);
    expect(build).toContain('width="${meta.width}"');
    expect(build).toContain('height="${meta.height}"');
    expect(build, '懒加载必须配 async 解码，否则首屏被解码长任务拖住').toContain('loading="lazy"');
  });

  it('文章目录与正文分隔的桩元素不改变文档高度', () => {
    // `.blog-section` 的高度只由内容决定；模板里若又写死 min-height / contain-intrinsic-size，
    // 就等于把常量估算搬了个地方
    const tpl = read('blog/template/post.html');
    const block = tpl.slice(
      tpl.indexOf('.blog-section {'),
      tpl.indexOf('}', tpl.indexOf('.blog-section {'))
    );
    expect(stripComments(block)).not.toMatch(/contain-intrinsic-size/);
    expect(stripComments(block)).not.toMatch(/content-visibility:\s*auto/);
  });
});

describe('CLS：构建产物里的图片尺寸（dist 存在时）', () => {
  const distBlog = join(ROOT, 'dist/blog');
  let files: string[] = [];
  try {
    files = readdirSync(distBlog).filter((f) => f.endsWith('.html'));
  } catch {
    files = [];
  }

  it.skipIf(files.length === 0)('每张 img 都带 width 与 height', () => {
    const bad: string[] = [];
    for (const f of files) {
      const html = readFileSync(join(distBlog, f), 'utf-8');
      for (const m of html.matchAll(/<img\b[^>]*>/g)) {
        const tag = m[0];
        if (!/\bwidth="/.test(tag) || !/\bheight="/.test(tag))
          bad.push(`${f}: ${tag.slice(0, 90)}`);
      }
    }
    expect(bad, '缺尺寸的图片会在懒加载完成时撑开页面').toEqual([]);
  });
});
