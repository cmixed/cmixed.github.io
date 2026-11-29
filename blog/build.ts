import {
  readFileSync,
  readdirSync,
  writeFileSync,
  mkdirSync,
  copyFileSync,
  statSync,
  unlinkSync,
} from 'fs';
import { join, basename } from 'path';
import { marked } from 'marked';
import { fileURLToPath } from 'url';
import sharp from 'sharp';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { tmpdir } from 'os';
import { randomBytes, createHash } from 'crypto';
import {
  countAndSortNames,
  countImages,
  countWords,
  escapeXml,
  estimateReadTime,
  getGitLastModified,
  parseFrontmatter as parseFrontmatterBase,
  renderTemplate,
  toYmd,
} from '../src/lib/build-utils';
import { cardAttrBadge, cardAttribute, pinBadge, replaceIcons } from '../src/lib/icons';
import { chipCols } from '../src/lib/chip-width';

const execFileAsync = promisify(execFile);

// --- Mermaid pre-rendering via mmdc → SVG → sharp → AVIF ---
const __dirname = fileURLToPath(new URL('.', import.meta.url));

/* 产物脚本是固定文件名，浏览器/CDN 按 URL 缓存 —— 改了内容、用户拿到的还是旧版。
   这里读 dist 里已经写好的文件算一个短 hash，拼成 ?v=，与主页那边（vite 插件）
   用的是同一套算法。 */
function scriptVersion(name: string): string {
  try {
    const file = join(__dirname, '..', 'dist', `${name}.js`);
    return createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 8);
  } catch {
    return '0';
  }
}

function withScriptVersions(html: string): string {
  return html.replace(
    /(\.\.\/)(theme|cursor|ui|list)\.js/g,
    (_m, prefix: string, n: string) => `${prefix}${n}.js?v=${scriptVersion(n)}`
  );
}

const MERMAID_CACHE_DIR = join(__dirname, 'mermaid-cache');
const MAX_WIDTH = 1200;
const DPR = 2;

async function renderMermaidPng(def: string, theme: string): Promise<Buffer> {
  const tmpId = randomBytes(6).toString('hex');
  const tmpDir = tmpdir();
  const inputFile = join(tmpDir, `mermaid-${tmpId}.mmd`);
  const outputFile = join(tmpDir, `mermaid-${tmpId}.png`);

  writeFileSync(inputFile, def);

  try {
    const binPath = join(__dirname, '..', 'node_modules', '.bin', 'mmdc');
    const puppeteerConfig = join(__dirname, 'puppeteer-config.json');
    await execFileAsync(binPath, [
      '-i',
      inputFile,
      '-o',
      outputFile,
      '-t',
      theme === 'dark' ? 'dark' : 'default',
      '-b',
      'transparent',
      '-s',
      String(DPR),
      '--quiet',
      '--puppeteerConfigFile',
      puppeteerConfig,
    ]);
    return readFileSync(outputFile);
  } finally {
    try {
      unlinkSync(inputFile);
    } catch {
      /* ignore */
    }
    try {
      unlinkSync(outputFile);
    } catch {
      /* ignore */
    }
  }
}

function hashMermaidDef(def: string): string {
  return createHash('md5').update(def).digest('hex').slice(0, 12);
}

async function renderMermaidBlocks(html: string, outDir: string): Promise<string> {
  const placeholderRe = /<!--MERMAID:(\S+?)-->/g;
  if (!placeholderRe.test(html)) return html;

  mkdirSync(MERMAID_CACHE_DIR, { recursive: true });
  const mermaidDir = join(outDir, 'mermaid');
  mkdirSync(mermaidDir, { recursive: true });

  let counter = 0;
  const results = new Map<string, string>();

  const defs = new Map<string, string>();
  html.replace(placeholderRe, (_match, b64) => {
    if (!defs.has(b64)) defs.set(b64, Buffer.from(b64, 'base64').toString('utf-8'));
    return '';
  });

  for (const [b64, def] of defs) {
    const hash = hashMermaidDef(def);
    const lightPath = join(mermaidDir, `${hash}-light.avif`);
    const darkPath = join(mermaidDir, `${hash}-dark.avif`);
    const cacheFile = join(MERMAID_CACHE_DIR, `${hash}.json`);

    // Skip if AVIF already exists
    try {
      statSync(lightPath);
      statSync(darkPath);
      const cached = JSON.parse(readFileSync(cacheFile, 'utf-8'));
      results.set(b64, buildMermaidImgHtml(hash, cached.w, cached.h));
      counter++;
      continue;
    } catch {
      // AVIF not cached, render below
    }

    try {
      const lightPng = await renderMermaidPng(def, 'default');
      const darkPng = await renderMermaidPng(def, 'dark');

      const lightMeta = await sharp(lightPng).metadata();
      const origW = lightMeta.width || 100;
      const origH = lightMeta.height || 100;

      const scale = Math.min(1, MAX_WIDTH / (origW / DPR));
      const outW = Math.round((origW / DPR) * scale);
      const outH = Math.round((origH / DPR) * scale);

      await Promise.all([
        sharp(lightPng).resize(outW, outH).avif({ quality: 70, effort: 4 }).toFile(lightPath),
        sharp(darkPng).resize(outW, outH).avif({ quality: 70, effort: 4 }).toFile(darkPath),
      ]);

      writeFileSync(cacheFile, JSON.stringify({ w: outW, h: outH }));
      results.set(b64, buildMermaidImgHtml(hash, outW, outH));
      counter++;
    } catch (err) {
      console.error(`Mermaid render failed for: ${def.slice(0, 60)}...`, err);
      results.set(b64, `<pre><code class="language-mermaid">${def}</code></pre>`);
    }
  }

  if (counter > 0) console.log(`  ✓ Rendered ${counter} mermaid diagram(s) as AVIF`);

  return html.replace(placeholderRe, (_match, b64) => results.get(b64) || '');
}

function buildMermaidImgHtml(hash: string, w: number, h: number): string {
  return `<div class="mermaid-diagram">
<img class="mermaid-img-light" src="mermaid/${hash}-light.avif" width="${w}" height="${h}" alt="Mermaid diagram" loading="lazy" decoding="async">
<img class="mermaid-img-dark" src="mermaid/${hash}-dark.avif" width="${w}" height="${h}" alt="Mermaid diagram" loading="lazy" decoding="async">
</div>`;
}

interface PostInfo {
  mdPath: string;
  slug: string;
  assetsDir: string | null;
}

interface PostData {
  slug: string;
  title: string;
  date: string;
  updated: string;
  tags: string[];
  description: string;
  readTime: number;
  wordCount: number;
  imageCount: number;
  pinned: boolean;
  prev?: { slug: string; title: string } | null;
  next?: { slug: string; title: string } | null;
}

marked.use({
  breaks: true,
  renderer: {
    image({ href, title, text }: { href: string; title?: string | null; text: string }): string {
      const titleAttr = title ? ` title="${title}"` : '';
      if (text) {
        return `<figure class="blog-img-figure"><img src="${href}" alt="${text}"${titleAttr} loading="lazy" decoding="async"><figcaption>${text}</figcaption></figure>`;
      }
      return `<img src="${href}" alt="${text}"${titleAttr} loading="lazy" decoding="async">`;
    },
    link({ href, title, text }: { href: string; title?: string | null; text: string }): string {
      const isExternal = /^https?:\/\//.test(href);
      const titleAttr = title ? ` title="${title}"` : '';
      if (isExternal) {
        return `<a href="${href}"${titleAttr} target="_blank" rel="noopener noreferrer">${text}</a>`;
      }
      return `<a href="${href}"${titleAttr}>${text}</a>`;
    },
    code({ text, lang }: { text: string; lang?: string; escaped?: boolean }): string {
      if (lang === 'mermaid') {
        // Encode definition as base64 in a comment placeholder for build-time rendering
        const b64 = Buffer.from(text.trim()).toString('base64');
        return `<!--MERMAID:${b64}-->`;
      }
      const escaped = text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
      const langClass = lang ? ` class="language-${lang}"` : '';
      return `<pre><code${langClass}>${escaped}</code></pre>`;
    },
  },
  extensions: [
    {
      name: 'highlight',
      level: 'inline' as const,
      start(src: string): number | undefined {
        return src.match(/==/)?.index;
      },
      tokenizer(src: string) {
        const match = src.match(/^==(.+?)==/);
        if (match) return { type: 'highlight', raw: match[0], text: match[1] };
      },
      renderer(token: unknown): string {
        return `<mark>${marked.parseInline((token as { text: string }).text, { async: false })}</mark>`;
      },
    },
  ],
});

const postsDir = join(__dirname, 'post');
const outDir = join(__dirname, '..', 'dist', 'blog');
const templatesDir = join(__dirname, 'template');

function splitIntoSections(html: string): string {
  const sectionRe = /(<h[12][\s>])/g;
  const parts: string[] = [];
  let lastEnd = 0;
  let match;
  while ((match = sectionRe.exec(html)) !== null) {
    if (match.index > lastEnd) {
      parts.push(html.slice(lastEnd, match.index));
    }
    lastEnd = match.index;
  }
  if (lastEnd < html.length) {
    parts.push(html.slice(lastEnd));
  }
  if (parts.length <= 1) return html;
  return parts.map((p) => `<section class="blog-section">${p}</section>`).join('');
}

interface PostMeta extends Record<string, unknown> {
  title?: string;
  date?: string;
  updated?: string;
  tags?: string[];
  description?: string;
  pinned?: boolean;
}

function parseFrontmatter(content: string): { meta: PostMeta; body: string } {
  return parseFrontmatterBase<PostMeta>(content);
}
export { parseFrontmatter, escapeXml };

function copyDirSync(src: string, dest: string): void {
  mkdirSync(dest, { recursive: true });
  for (const entry of readdirSync(src, { withFileTypes: true })) {
    const srcPath = join(src, entry.name),
      destPath = join(dest, entry.name);
    if (entry.isDirectory()) copyDirSync(srcPath, destPath);
    else if (!entry.name.endsWith('.md')) copyFileSync(srcPath, destPath);
  }
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\w\u4e00-\u9fff]+/g, '-')
    .replace(/^-|-$/g, '');
}

async function addImageDimensions(html: string, assetsDir: string | null): Promise<string> {
  const imgRe = /<img([^>]*?)src="([^"]*)"([^>]*)>/g;
  const matches = [...html.matchAll(imgRe)];
  if (matches.length === 0) return html;

  const results = await Promise.all(
    matches.map(async (m) => {
      const [full, before, src, after] = m;
      if (!src || src.startsWith('http') || src.startsWith('data:')) return full;
      if (before.includes('width=') || after.includes('width=')) return full;
      try {
        const imgPath = assetsDir ? join(assetsDir, src.replace(/^\.\//, '')) : src;
        const meta = await sharp(imgPath).metadata();
        if (meta.width && meta.height) {
          return `<img${before}src="${src}" width="${meta.width}" height="${meta.height}"${after}>`;
        }
      } catch {
        /* skip unreadable images */
      }
      return full;
    })
  );

  let i = 0;
  return html.replace(imgRe, () => results[i++]);
}

function discoverPosts(): PostInfo[] {
  const results: PostInfo[] = [];
  for (const entry of readdirSync(postsDir, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith('.md')) {
      results.push({
        mdPath: join(postsDir, entry.name),
        slug: basename(entry.name, '.md'),
        assetsDir: null,
      });
    } else if (entry.isDirectory()) {
      const dirPath = join(postsDir, entry.name);
      const mdFiles = readdirSync(dirPath).filter((f: string) => f.endsWith('.md'));
      if (mdFiles.length > 0)
        results.push({
          mdPath: join(dirPath, mdFiles[0]),
          slug: basename(entry.name),
          assetsDir: dirPath,
        });
    }
  }
  return results;
}

async function build(): Promise<void> {
  mkdirSync(outDir, { recursive: true });

  // Process posts
  const postInfos = discoverPosts();
  const posts: PostData[] = [];
  const postHtmlMap: Map<string, { toc: string; content: string; tocCollapsed: boolean }> =
    new Map();
  const headingRe = /<h([1234])>(.*?)<\/h\1>/g;

  for (const info of postInfos) {
    const raw = readFileSync(info.mdPath, 'utf-8');
    const { meta, body } = parseFrontmatter(raw);
    const htmlMarked = (marked(body) as string)
      .replace(/<table>/g, '<div class="table-wrapper"><table>')
      .replace(/<\/table>/g, '</table></div>');
    // Pre-render mermaid diagrams to AVIF images (dark + light)
    const htmlWithMermaid = await renderMermaidBlocks(htmlMarked, outDir);
    const htmlBase = await addImageDimensions(htmlWithMermaid, info.assetsDir);
    const readTime = estimateReadTime(body);

    // 最后修改日期：frontmatter > 最后一次 git 提交 > 文件 mtime
    const updated =
      meta.updated || getGitLastModified(info.mdPath) || toYmd(statSync(info.mdPath).mtime);

    posts.push({
      slug: info.slug,
      title: meta.title || info.slug,
      date: meta.date || '未知日期',
      updated,
      tags: Array.isArray(meta.tags) ? meta.tags : [],
      description: meta.description || '',
      readTime,
      wordCount: countWords(body),
      imageCount: countImages(htmlWithMermaid),
      pinned: meta.pinned === true,
    });

    // Standalone page (rewrite ./ paths to include slug directory)
    const htmlStandalone = htmlBase.replace(/\.\/(?=[^"']*\.avif)/g, `./${info.slug}/`);

    // Collect headings and add stable IDs based on text content
    interface Heading {
      id: string;
      level: number;
      text: string;
    }
    const headings: Heading[] = [];
    const usedIds = new Map<string, number>();
    const htmlWithIds = htmlStandalone.replace(headingRe, (_match, level, text) => {
      const cleanText = text.replace(/<[^>]+>/g, '');
      let id = slugify(cleanText);
      const count = usedIds.get(id) || 0;
      usedIds.set(id, count + 1);
      if (count > 0) id += `-${count}`;
      headings.push({ id, level: Number(level), text: cleanText });
      return `<h${level} id="${id}">${text}</h${level}>`;
    });

    // Build nested TOC: h1 (top, no arrow) > h2 (arrow, collapsible) > h3 (arrow if has h4) > h4
    const tocCollapsed = headings.length > 100;
    let tocHtml = '';
    const openGroups: number[] = []; // stack of open heading levels

    function closeTo(targetLevel: number): void {
      while (openGroups.length > 0 && openGroups[openGroups.length - 1] >= targetLevel) {
        openGroups.pop();
        tocHtml += '</div></div>';
      }
    }

    for (let i = 0; i < headings.length; i++) {
      const h = headings[i];

      if (h.level === 1) {
        closeTo(1);
        tocHtml += `<div class="toc-item toc-h1"><a href="#${h.id}" data-level="1">${h.text}</a></div>`;
      } else if (h.level === 2) {
        closeTo(2);
        const hasH3Children = i + 1 < headings.length && headings[i + 1].level >= 3;
        if (hasH3Children) {
          const collapsed = tocCollapsed ? ' collapsed' : '';
          tocHtml += `<div class="toc-group${collapsed}"><div class="toc-item"><span class="toc-arrow"></span><a href="#${h.id}" data-level="2" class="toc-link">${h.text}</a></div><div class="toc-children">`;
          openGroups.push(2);
        } else {
          tocHtml += `<div class="toc-item"><span class="toc-spacer"></span><a href="#${h.id}" data-level="2" class="toc-link">${h.text}</a></div>`;
        }
      } else if (h.level === 3) {
        closeTo(3);
        const hasChildren = i + 1 < headings.length && headings[i + 1].level === 4;
        if (hasChildren) {
          tocHtml += `<div class="toc-group collapsed"><div class="toc-item"><span class="toc-arrow"></span><a href="#${h.id}" data-level="3" class="toc-link">${h.text}</a></div><div class="toc-children">`;
          openGroups.push(3);
        } else {
          tocHtml += `<div class="toc-item"><span class="toc-spacer"></span><a href="#${h.id}" data-level="3" class="toc-link">${h.text}</a></div>`;
        }
      } else {
        // h4 — always a leaf
        tocHtml += `<div class="toc-item"><span class="toc-spacer"></span><a href="#${h.id}" data-level="4" class="toc-link">${h.text}</a></div>`;
      }
    }
    closeTo(0);

    // Prepend article title as first TOC item (scrolls to top)
    /* 用真链接而不是 `onclick` + `cursor:pointer` 的 div：
       `href="#top"` 是 HTML 规范里的魔法片段（页面没有 id="top" 时滚到文档顶部），
       键盘可聚焦、读屏会念成链接，也让 post.html 里「点目录项就收起抽屉」那段
       委托（closest('a, .toc-title')）自然覆盖到它 —— 之前它只挂了内联 onclick，
       跳转后抽屉关不掉，正是那个 bug 的来源。
       单引号写成转义的 `&#39;` 无必要：这里不用单引号拼属性。 */
    const titleText = escapeXml(meta.title || info.slug);
    tocHtml =
      `<div class="toc-item toc-title"><a href="#top"><span>${titleText}</span></a></div>` +
      tocHtml;

    postHtmlMap.set(info.slug, {
      toc: tocHtml,
      content: splitIntoSections(htmlWithIds),
      tocCollapsed,
    });

    // Copy assets
    if (info.assetsDir) {
      copyDirSync(info.assetsDir, join(outDir, info.slug));
    }
  }

  const pinned = posts
    .filter((p) => p.pinned)
    .sort((a, b) => new Date(b.updated).getTime() - new Date(a.updated).getTime());
  const rest = posts
    .filter((p) => !p.pinned)
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  posts.splice(0, posts.length, ...pinned, ...rest);

  // Add prev/next and generate final HTML
  const postTemplate = withScriptVersions(readFileSync(join(templatesDir, 'post.html'), 'utf-8'));
  for (let i = 0; i < posts.length; i++) {
    posts[i].prev =
      i < posts.length - 1 ? { slug: posts[i + 1].slug, title: posts[i + 1].title } : null;
    posts[i].next = i > 0 ? { slug: posts[i - 1].slug, title: posts[i - 1].title } : null;

    const post = posts[i];
    const { toc, content, tocCollapsed } = postHtmlMap.get(post.slug)!;

    let prevNextHtml = '';
    if (post.prev) {
      prevNextHtml += `<a class="blog-nav-post prev" href="${encodeURIComponent(post.prev.slug)}.html"><div class="blog-nav-post-label">&larr; 上一篇</div><div class="blog-nav-post-title">${escapeXml(post.prev.title)}</div></a>`;
    }
    if (post.next) {
      prevNextHtml += `<a class="blog-nav-post next" href="${encodeURIComponent(post.next.slug)}.html"><div class="blog-nav-post-label">下一篇 &rarr;</div><div class="blog-nav-post-title">${escapeXml(post.next.title)}</div></a>`;
    }

    const postHtml = renderTemplate(postTemplate, {
      slug: post.slug,
      description: escapeXml(post.description),
      descriptionHtml: post.description
        ? `<p class="blog-article-desc">${escapeXml(post.description)}</p>`
        : '',
      title: escapeXml(post.title),
      date: post.date,
      updated: post.updated,
      readTime: String(post.readTime),
      wordCount: String(post.wordCount),
      imageCount: String(post.imageCount),
      /* 文章页头部元信息：和列表卡同一口径 —— 只留「什么时候更新的 / 要读多久 / 多长」。
         去掉了「创建于」：它与「更新于」在绝大多数文章里是同一天，两段日期并排等于重复；
         发布日仍由 <meta property="article:published_time"> 和 JSON-LD 的 datePublished 携带。
         也去掉了「N 张图片」：0 张图片的稿子占多数，这一项在列表和正文里都不提供信息。
         分隔符统一成卡片用的「 · 」—— 原来那排 ASCII 竖线在中文里读起来像表格。
         空格分工是刻意的：段内一律 &nbsp;（日期 / 时长 / 字数各自不可拆），
         「 · 」前的 &nbsp; 让分隔符跟着前一段走、后面留一个普通空格 —— 断行只发生在
         这里，320px 窄屏能拆成两行而不是横向溢出，正常宽度仍是一行。 */
      articleMeta: [
        `更新于\u00a0${escapeXml(post.updated)}`,
        `阅读约\u00a0${post.readTime}\u00a0分钟`,
        `${post.wordCount}\u00a0字`,
      ].join('\u00a0· '),
      tags: post.tags.map((t) => `<span class="tag">${escapeXml(t)}</span>`).join(' '),
      /* 导航里的那一簇只放前三颗标签 + 余数：宽屏导航栏再宽也放不下六颗，
         头部保留完整标签行，导航里这簇是「这是什么文章」的速览，不是筛选器。 */
      navTags: [
        ...post.tags.slice(0, 3).map((t) => `<span>${escapeXml(t)}</span>`),
        ...(post.tags.length > 3
          ? [`<span class="nav-meta-more">+${post.tags.length - 3}</span>`]
          : []),
      ].join(''),
      keywords: escapeXml(post.tags.join(', ')),
      articleTags: post.tags
        .map((t) => `<meta property="article:tag" content="${escapeXml(t)}">`)
        .join('\n    '),
      toc,
      content,
      /* body 上常驻 `reading`（文章页的阅读版式作用域），`toc-collapsed` 按需附加。
         两者都放在同一个属性里，模板只需要一个 {{tocCollapsed}} 占位。 */
      tocCollapsed: tocCollapsed ? ' class="reading toc-collapsed"' : ' class="reading"',
      prevNext: prevNextHtml,
    });
    writeFileSync(join(outDir, `${post.slug}.html`), replaceIcons(postHtml));
  }

  const allTags = [...new Set(posts.flatMap((p) => p.tags))];
  const tagStats = countAndSortNames(posts.flatMap((p) => p.tags));

  // Generate data.json for main site blog preview
  const dataJson = posts.map((p) => ({
    slug: p.slug,
    title: p.title,
    date: p.date,
    updated: p.updated,
    tags: p.tags,
    description: p.description,
    ...(p.pinned ? { pinned: true } : {}),
  }));
  writeFileSync(join(outDir, 'data.json'), JSON.stringify({ posts: dataJson, allTags }, null, 2));

  // Generate RSS feed
  const rssItems = posts
    .map(
      (p) => `
    <item>
        <title>${escapeXml(p.title)}</title>
        <link>https://cmixed.github.io/blog/${encodeURIComponent(p.slug)}.html</link>
        <description>${escapeXml(p.description)}</description>
        <pubDate>${new Date(p.date).toUTCString()}</pubDate>
        <guid>https://cmixed.github.io/blog/${encodeURIComponent(p.slug)}.html</guid>
    </item>`
    )
    .join('');

  const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
    <title>cmixed 博客</title>
    <link>https://cmixed.github.io/blog/</link>
    <atom:link href="https://cmixed.github.io/blog/feed.xml" rel="self" type="application/rss+xml"/>
    <description>cmixed 的技术博客 - C++、Rust、系统编程、AI 应用</description>
    <language>zh-cn</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
    ${rssItems}
</channel>
</rss>`;

  writeFileSync(join(outDir, 'feed.xml'), rss);

  // Generate sitemap with blog posts
  const sitemapUrls = posts
    .map(
      (p) => `  <url>
    <loc>https://cmixed.github.io/blog/${encodeURIComponent(p.slug)}.html</loc>
    <lastmod>${p.updated}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.8</priority>
  </url>`
    )
    .join('\n');

  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://cmixed.github.io/blog/</loc>
    <lastmod>${posts.length > 0 ? posts[0].updated : toYmd(new Date())}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.9</priority>
  </url>
${sitemapUrls}
</urlset>`;

  writeFileSync(join(outDir, 'sitemap.xml'), sitemap);

  // Generate static blog list page
  const indexTemplate = withScriptVersions(readFileSync(join(__dirname, 'index.html'), 'utf-8'));
  // 「全部」与筛选标签用同一套胶囊（.list-chip），和资源小窝的分类栏同构：
  // 首项是「全部」、默认激活，点它等于清掉筛选。
  // 每个标签带 `--chip-cols`，宽度落到 2em 的整数倍（见 src/lib/chip-width.ts）。
  // 计数为 1 的算长尾：默认收起，由「其他 N 个」展开 —— 23 个标签平铺时，
  // 真正高频的几项（C++ 4、大规模 2）要往下滑才看得到。
  // 标签按热度降序输出，末尾放一颗「其他 N 个」。显示几条由 list.js 按断点决定
  // （--filters-visible：桌面 12、平板 8、手机 6）—— 构建期分不清设备，
  // 硬编码成「只显示 count>1」会让桌面只剩三四个。
  const chipHtml = (name: string, count: number): string =>
    `<a href="./?tag=${encodeURIComponent(name)}" class="list-chip" data-tag="${escapeXml(
      name
    )}" style="--chip-cols:${chipCols(name, 1)}"><span class="list-chip-label"><span class="list-chip-text">${escapeXml(
      name
    )}</span></span><span class="list-chip-count">${count}</span></a>`;
  // 栏顶这一行既是面板的说明、也是「全部」复位动作：共 N 篇 · X 个标签。
  // 统计原先挂在页头副标题前面，离它描述的这片标签隔着半个屏幕；搬上来之后
  // 数字和胶囊第一次挨在一起，页头就只剩标语。
  // 仍然保留 .list-chip / .list-chip-all 与空 data-tag —— 筛选脚本按它们绑定
  // 「当前是否全选」，去掉就丢了复位入口与状态同步。
  // aria-label 补一个动作说明：「共 8 篇 · 23 个标签」单看不像一个可点的链接。
  const allChip = `<a href="./" class="list-chip list-chip-all active" data-tag="" aria-label="显示全部：共 ${posts.length} 篇 · ${tagStats.length} 个标签"><span class="list-chip-text">共 ${posts.length} 篇 · ${tagStats.length} 个标签</span></a>`;
  const tagsHtml = [
    ...tagStats.map((t) => chipHtml(t.name, t.count)),
    `<button type="button" class="list-chip-more" id="filterMore" aria-expanded="false" aria-controls="filterScroll" hidden></button>`,
  ].join('');
  const postsHtml = posts
    .map((p) => {
      const pinMark = p.pinned ? pinBadge() : '';
      // 客户端搜索的匹配源：标题 + 摘要 + 标签（仅元数据，不含正文）
      const searchKey = [p.title, p.description, ...p.tags].join(' ').toLowerCase();
      // 标签与元信息在卡片和浮窗里是同一份内容，抽出来写一次
      const tagsHtml = p.tags
        .map((t) => `<span style="--chip-cols:${chipCols(t)}">${escapeXml(t)}</span>`)
        .join('');
      /* 卡片只留两段元信息：**什么时候更新的** + **要读多久**。
         原来一行五段（阅读 / 创建 / 更新 / 字数 / 图片数），12.8px 的字挤成一条灰带：
         扫视时读不出主次，而且「0 张图片」对一个列表页来说不提供任何信息。
         字数与图片数仍然在文章页的元信息里，那里才是需要它们的地方。 */
      const metaHtml = `更新于\u00a0${escapeXml(p.updated)}\u00a0· 阅读约\u00a0${p.readTime}\u00a0分钟`;
      /* 右上角属性位：与项目卡 / 资源卡走同一条 cardAttribute —— 博客没有
         language / platform 字段，所以只传标签，让它按「首标签」回退。
         带实际语言标记时（C++ / Rust / TypeScript）出品牌图标，其余出通用
         标签图标：三类卡片右上角因此都有东西，头部结构一致。
         纯图标（withLabel: false）—— 博客头只有一行，塞不下文字。 */
      const attr = cardAttribute({ tags: p.tags, withLabel: false });
      return `
        <a href="./${encodeURIComponent(p.slug)}.html" class="blog-page-card${p.pinned ? ' blog-page-card-pin' : ''}" data-card data-date="${escapeXml(p.date)}" data-updated="${escapeXml(p.updated)}" data-search="${escapeXml(searchKey)}">
            <div class="blog-page-card-head">
                <div class="blog-page-card-title">${pinMark}${escapeXml(p.title)}</div>
                ${attr ? cardAttrBadge(attr) : ''}
            </div>
            <div class="blog-page-card-desc">${escapeXml(p.description)}</div>
            <div class="blog-page-card-footer">
                <div class="blog-page-card-tags">${tagsHtml}<span class="tag-more" hidden></span></div>
                <div class="blog-page-card-meta">${metaHtml}</div>
            </div>
            <span class="card-popover" aria-hidden="true">
                <span class="card-popover-body">
                    <span class="card-popover-title">${escapeXml(p.title)}</span>
                    <span class="card-popover-desc">${escapeXml(p.description)}</span>
                    <span class="card-popover-tags">${tagsHtml}</span>
                    <span class="card-popover-meta">${metaHtml}</span>
                </span>
            </span>
        </a>`;
    })
    .join('');
  const indexHtml = replaceIcons(
    indexTemplate
      .replace('{{allChip}}', allChip)
      .replace('{{tags}}', tagsHtml)
      .replace('{{posts}}', postsHtml)
  );
  writeFileSync(join(outDir, 'index.html'), indexHtml);

  // Generate blog 404 page
  const notFoundTemplate = readFileSync(join(templatesDir, '404.html'), 'utf-8');
  writeFileSync(join(outDir, '404.html'), replaceIcons(notFoundTemplate));

  // Copy main CSS
  const cssDir = join(__dirname, '..', 'dist', 'assets');
  const cssFiles = readdirSync(cssDir).filter((f: string) => f.endsWith('.css'));
  if (cssFiles.length > 0)
    writeFileSync(join(outDir, 'style.css'), readFileSync(join(cssDir, cssFiles[0]), 'utf-8'));

  // Copy vendor scripts (self-hosted highlight.js, mermaid.js)
  const vendorDir = join(__dirname, 'vendor');
  if (statSync(vendorDir).isDirectory()) {
    copyDirSync(vendorDir, join(outDir, 'vendor'));
  }

  console.log(`✓ ${posts.length} posts, ${allTags.length} tags, RSS feed, 404 page`);
}

// Only run build when executed directly, not when imported
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  build().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
