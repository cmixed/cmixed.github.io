/**
 * 量真实的 CLS：起一个本地静态服务，用 headless Chromium 把每页滚到底，
 * 收集 `layout-shift` 并按文档高度变化判断「页面在滚动中长高」。
 *
 * 为什么单独成脚本、不进 `vp test`：
 *   - `vp test` 在 `vp build` **之前**跑（见 `.github/workflows/deploy.yml`），
 *     拿不到 dist；这里要读构建产物；
 *   - 真 CLS 要浏览器排版，Node 里只能静态判断诱因（那部分在
 *     `src/__tests__/cls-guard.test.ts`，已随 `vp test` 每轮跑）。
 *
 * 判定：
 *   - **drift（滚动全程文档高度的最大变化）必须为 0**。这是唯一会导致
 *     「滚动条自己跑」的硬缺陷：文章页曾因 `content-visibility` 的常量占位，
 *     一路从 43264 涨到 158716。
 *   - CLS 只报不判（超过 0.5 才拦）。目录随阅读自动展开会稳定贡献约 0.35，
 *     那是交互设计，不是缺陷 —— 正文的文档内位置全程不变。
 *
 * 用法（先 `npm run build`）：
 *   pnpm check:cls    # 输出表格，任何页 drift 不为 0 时退出码 1
 *
 * 目前是手动 / 发布前检查，不进 `vp test`：它需要 dist 和 headless Chromium，
 * 比静态护栏重得多；静态诱因由 `cls-guard.test.ts` 每轮守住。
 */
import { createServer } from 'node:http';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import puppeteer, { type Browser } from 'puppeteer';

const ROOT = join(import.meta.dirname, '..');
const DIST = join(ROOT, 'dist');

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.avif': 'image/avif',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

interface Sample {
  /** 滚动全程文档高度的最大变化（px）。0 = 页面不会在滚动中长高 / 缩短。 */
  drift: number;
  cls: number;
  /**
   * 剔除目录（`.toc-*`）之后的 CLS 才是「缺陷信号」。
   * 目录随阅读自动收放旧章 / 展开新章，稳定贡献约 0.35–0.65 —— 那是渐进披露的设计，
   * 且正文在文档内的位置全程不变；把它算进去会让阈值失去意义。
   */
  clsNonToc: number;
  /** 贡献最大的几次偏移，用来看「是谁在动」。 */
  worst: { value: number; at: number; src: string }[];
  docH: number;
}

/** dist 里的静态服务。只读不写，路径越界一律 404。 */
function serveDist(): Promise<{ origin: string; close: () => void }> {
  const server = createServer((req, res) => {
    const raw = (req.url ?? '/').split('?')[0];
    let rel = decodeURIComponent(raw);
    if (rel.endsWith('/')) rel += 'index.html';
    const file = normalize(join(DIST, rel));
    if (!file.startsWith(DIST + sep)) {
      res.writeHead(404).end();
      return;
    }
    try {
      const body = readFileSync(file);
      res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      resolve({
        origin: `http://127.0.0.1:${port}`,
        close: () => server.close(),
      });
    });
  });
}

/** 收集 layout-shift 与滚动途中的文档高度。挂在页面上下文里。 */
function installProbe(): void {
  const w = window as unknown as {
    __cls: number;
    __clsNonToc: number;
    __worst: { value: number; at: number; src: string }[];
  };
  w.__cls = 0;
  w.__clsNonToc = 0;
  w.__worst = [];
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      const shift = entry as PerformanceEntry & {
        value: number;
        hadRecentInput: boolean;
        sources?: { node?: Node | null }[];
      };
      if (shift.hadRecentInput) continue;
      w.__cls += shift.value;
      const src = (shift.sources ?? [])
        .slice(0, 2)
        .map((s) => {
          const node = s.node;
          if (!node || !(node instanceof Element)) return 'anon';
          const cls = typeof node.className === 'string' ? node.className.split(' ')[0] : '';
          return `${node.tagName.toLowerCase()}${cls ? `.${cls}` : ''}`;
        })
        .join(' + ');
      // 目录的收放是设计行为：正文不动，只有右侧托盘内部在变。
      // 剔除它之后的 CLS 才是「缺陷信号」——见 Sample.clsNonToc。
      if (!src.includes('toc')) w.__clsNonToc += shift.value;
      if (shift.value < 0.004) continue;
      w.__worst.push({
        value: Number(shift.value.toFixed(4)),
        at: Math.round(window.scrollY),
        src,
      });
    }
  }).observe({ type: 'layout-shift', buffered: true });
}

async function measure(browser: Browser, origin: string, path: string): Promise<Sample> {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  await page.evaluateOnNewDocument(installProbe);
  await page.goto(`${origin}${encodeURI(path)}`, { waitUntil: 'networkidle2', timeout: 60_000 });

  const startH = await page.evaluate(() => document.documentElement.scrollHeight);
  let minH = startH;
  let maxH = startH;

  // 一屏一步；步数上限防止异常页面把 CI 拖死
  const step = 900;
  const steps = Math.min(Math.ceil(startH / step) + 2, 240);
  for (let i = 1; i <= steps; i++) {
    const h = await page.evaluate((y) => {
      window.scrollTo(0, y);
      return document.documentElement.scrollHeight;
    }, i * step);
    minH = Math.min(minH, h);
    maxH = Math.max(maxH, h);
    await new Promise((r) => setTimeout(r, 35));
  }
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await new Promise((r) => setTimeout(r, 600));

  const out = await page.evaluate(() => {
    const w = window as unknown as {
      __cls: number;
      __clsNonToc: number;
      __worst: { value: number; at: number; src: string }[];
    };
    return {
      cls: Number(w.__cls.toFixed(4)),
      clsNonToc: Number(w.__clsNonToc.toFixed(4)),
      worst: w.__worst.sort((a, b) => b.value - a.value).slice(0, 3),
      docH: document.documentElement.scrollHeight,
    };
  });
  await page.close();

  return {
    drift: maxH - minH,
    cls: out.cls,
    clsNonToc: out.clsNonToc,
    worst: out.worst,
    docH: out.docH,
  };
}

/** 按文件体积挑「最重的」几篇 —— 越长越容易暴露高度估算问题。 */
function heaviest(dir: string, count: number): { name: string; size: number }[] {
  try {
    return (
      readdirSync(dir)
        // index.html 是列表页、404 是兜底页：都不在「内容页」这一档里
        .filter((f) => f.endsWith('.html') && f !== '404.html' && f !== 'index.html')
        .map((f) => ({ name: f, size: statSync(join(dir, f)).size }))
        .sort((a, b) => b.size - a.size)
        .slice(0, count)
    );
  } catch {
    return [];
  }
}

const PAGES: { label: string; path: string }[] = [
  { label: '首页', path: '/' },
  { label: '博客列表', path: '/blog/' },
  ...heaviest(join(DIST, 'blog'), 2).map((f) => ({
    label: `文章 ${f.name.slice(0, 18)}${f.name.length > 18 ? '…' : ''}（${Math.round(f.size / 1024)}K）`,
    path: `/blog/${f.name}`,
  })),
  { label: '资源列表', path: '/nook/' },
  ...heaviest(join(DIST, 'nook'), 1).map((f) => ({
    label: `资源 ${f.name.replace('.html', '')}`,
    path: `/nook/${f.name}`,
  })),
];

async function main(): Promise<void> {
  try {
    statSync(join(DIST, 'index.html'));
  } catch {
    console.error('dist 不存在。先跑 `npm run build` —— 这个脚本量的是构建产物。');
    process.exit(1);
  }

  const { origin, close } = await serveDist();
  const browser = await puppeteer.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const rows: { label: string; s: Sample }[] = [];

  for (const p of PAGES) {
    const s = await measure(browser, origin, p.path);
    rows.push({ label: p.label, s });
    const flag = s.drift > 0 ? '  ← drift' : '';
    console.log(
      `${p.label.padEnd(34)} CLS ${s.cls.toFixed(4).padStart(7)}` +
        ` (非目录 ${s.clsNonToc.toFixed(4).padStart(6)})` +
        `  drift ${String(s.drift).padStart(5)}px  docH ${s.docH}${flag}`
    );
    for (const w of s.worst) console.log(`     ${w.value} @ y=${w.at}  ${w.src}`);
  }

  await browser.close();
  close();

  const drifted = rows.filter((r) => r.s.drift > 0);
  const tooHigh = rows.filter((r) => r.s.clsNonToc > 0.1);

  console.log('');
  if (drifted.length) {
    console.error('✗ 滚动中文档高度发生变化（滚动条会自己跑）：');
    for (const d of drifted) console.error(`   ${d.label}  drift ${d.s.drift}px`);
  }
  if (tooHigh.length) {
    console.error('✗ 剔除目录后的 CLS 仍超过 0.1（Core Web Vitals 的「好」线）：');
    for (const h of tooHigh) console.error(`   ${h.label}  ${h.s.clsNonToc}`);
  }
  if (drifted.length || tooHigh.length) process.exit(1);
  console.log('✓ 所有页面滚动全程高度恒定，非目录 CLS 都在 0.1 以内。');
}

void main();
