import { readFileSync, readdirSync, writeFileSync, mkdirSync, copyFileSync, statSync } from 'fs';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { createHash } from 'crypto';
import {
  countAndSortNames,
  parseFrontmatter as parseFrontmatterBase,
  escapeXml,
  getGitLastModified,
  type NameCount,
} from '../src/lib/build-utils';
import {
  cardAttrBadge,
  cardAttribute,
  categoryIcon,
  icon,
  pinBadge,
  replaceIcons,
} from '../src/lib/icons';
import { chipCols } from '../src/lib/chip-width';
import { marked } from 'marked';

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

const filesDir = join(__dirname, 'file');
const outDir = join(__dirname, '..', 'dist', 'nook');

interface ResourceData {
  id: string;
  title: string;
  category: string;
  file: string | null;
  url: string;
  pin: boolean;
  size: string;
  date: string;
  /** 最后更新时间：frontmatter 的 updated，没写就等同创建时间（排序用） */
  updated: string;
  tags: string[];
  /** 运行平台（Windows / Web …）。与 tags 分开：它决定卡片右上角那颗图标 */
  platform: string;
  /** 实现语言（C++ …）。多数资源没有，留空即按平台 → 首个标签回退 */
  language: string;
  description: string;
  body: string;
  dirPath: string;
}

interface ResourceMeta extends Record<string, unknown> {
  title?: string;
  category?: string;
  file?: string;
  url?: string;
  pin?: boolean | string;
  date?: string;
  updated?: string;
  tags?: string[];
  platform?: string;
  language?: string;
  description?: string;
}

function parseFrontmatter(content: string): { meta: ResourceMeta; body: string } {
  return parseFrontmatterBase<ResourceMeta>(content);
}

const CATEGORY_NAMES: Record<string, string> = {
  doc: '文档',
  tool: '工具',
  code: '代码',
  website: '网站',
};

function truncateText(text: string, maxLen: number): string {
  const clean = text
    .replace(/[#*`[\]()>!-]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (clean.length <= maxLen) return clean;
  return clean.slice(0, maxLen) + '...';
}

function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  const size = (bytes / Math.pow(1024, i)).toFixed(i > 0 ? 1 : 0);
  return `${size} ${units[i]}`;
}

function discoverResources(): ResourceData[] {
  const results: ResourceData[] = [];
  const categories = ['doc', 'tool', 'code', 'website'];

  for (const category of categories) {
    const categoryDir = join(filesDir, category);
    try {
      statSync(categoryDir);
    } catch {
      continue;
    }

    for (const entry of readdirSync(categoryDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const dirPath = join(categoryDir, entry.name);
      const mdPath = join(dirPath, 'index.md');

      try {
        statSync(mdPath);
      } catch {
        continue;
      }

      const raw = readFileSync(mdPath, 'utf-8');
      const { meta, body } = parseFrontmatter(raw);
      const description = (meta.description as string) || truncateText(body, 120);
      const resourceUrl = (meta.url as string) || '';
      const isPinned = meta.pin === true || meta.pin === 'true';

      let filePath: string | null = null;
      let fileSize = '';
      // 日期：frontmatter > 最后一次 git 提交 > 资源文件/正文 mtime
      let resourceDate = meta.date || getGitLastModified(mdPath) || '';
      if (meta.file) {
        try {
          const fileStat = statSync(join(dirPath, meta.file));
          filePath = meta.file;
          fileSize = formatFileSize(fileStat.size);
          if (!resourceDate) {
            resourceDate = fileStat.mtime.toISOString().slice(0, 10);
          }
        } catch {
          console.warn(`  ⚠ File not found: ${entry.name}/${meta.file}`);
        }
      } else if (resourceUrl) {
        fileSize = '外部链接';
      }
      if (!resourceDate) {
        try {
          const mdStat = statSync(mdPath);
          resourceDate = mdStat.mtime.toISOString().slice(0, 10);
        } catch {
          resourceDate = '';
        }
      }

      results.push({
        id: entry.name,
        title: meta.title || entry.name,
        category: meta.category || category,
        file: filePath,
        url: resourceUrl,
        pin: isPinned,
        size: fileSize,
        date: resourceDate,
        updated: meta.updated || resourceDate,
        tags: Array.isArray(meta.tags) ? meta.tags : [],
        platform: typeof meta.platform === 'string' ? meta.platform : '',
        language: typeof meta.language === 'string' ? meta.language : '',
        description,
        body,
        dirPath,
      });
    }
  }

  results.sort((a, b) => {
    if (a.pin !== b.pin) return a.pin ? -1 : 1;
    return b.date.localeCompare(a.date);
  });
  return results;
}

// 栏顶这一行既是面板的说明、也是「全部」复位动作：共 N 个 · X 个分类。
// 统计从页头副标题搬上来，页头只剩标语；保留 .list-chip 类给筛选脚本绑状态。
// aria-label 补一个动作说明：「共 5 个 · 4 个分类」单看不像一个可点的按钮。
function renderAllChip(resourceCount: number, categoryCount: number): string {
  const text = `共 ${resourceCount} 个 · ${categoryCount} 个分类`;
  return `<button type="button" class="list-chip list-chip-all active" data-category="" aria-label="显示全部：${text}"><span class="list-chip-text">${text}</span></button>`;
}

function renderFilters(categories: NameCount[]): string {
  const catBtns = categories
    .map(({ name, count }) => {
      const label = CATEGORY_NAMES[name] || name;
      // 分类胶囊比纯文字多两样：前面的图标（约 1em）和右侧计数（约 1em）
      const cols = chipCols(label, 2);
      return `<button type="button" class="list-chip" data-category="${escapeXml(
        name
      )}" style="--chip-cols:${cols}"><span class="list-chip-label">${categoryIcon(name)}<span class="list-chip-text">${escapeXml(
        label
      )}</span></span><span class="list-chip-count">${count}</span></button>`;
    })
    .join('');
  // 占位：分类少时 list.js 会自动隐藏它
  return `${catBtns}<button type="button" class="list-chip-more" hidden></button>`;
}

function renderResources(resources: ResourceData[]): string {
  if (resources.length === 0) {
    return `<div class="nook-empty"><div class="nook-empty-icon">${icon('package')}</div><p>暂无资源</p></div>`;
  }

  return resources
    .map((r) => {
      const catIcon = categoryIcon(r.category);
      const catName = CATEGORY_NAMES[r.category] || r.category;
      const tags = r.tags
        .map((t) => `<span style="--chip-cols:${chipCols(t)}">${escapeXml(t)}</span>`)
        .join('');
      let fileBtn: string;
      if (r.url) {
        fileBtn = `<button class="nook-download nook-btn-website" onclick="event.preventDefault();event.stopPropagation();window.open('${escapeXml(r.url)}','_blank','noopener')">访问网站 →</button>`;
      } else if (r.file) {
        fileBtn = `<button class="nook-download" onclick="event.preventDefault();event.stopPropagation();window.open('file/${encodeURIComponent(r.id)}/${encodeURIComponent(r.file)}','_self')">下载 ${escapeXml(r.file.split('.').pop() || '')}</button>`;
      } else {
        fileBtn = `<span class="nook-download" style="opacity:0.5;cursor:not-allowed">文件缺失</span>`;
      }
      const metaParts = [];
      if (r.size) metaParts.push(escapeXml(r.size));
      if (r.date) metaParts.push(escapeXml(r.date));
      const metaStr = metaParts.join(' · ');
      const pinMark = r.pin ? pinBadge() : '';
      /* 资源卡右上角：平台 / 语言只出图标（文字不要），都没有才回退首个标签。
         分类胶囊在最右，两者并排 —— 一个说「什么类型」，一个说「跑在哪」。 */
      const attr = cardAttribute({
        language: r.language,
        platform: r.platform,
        tags: r.tags,
        withLabel: false,
      });
      // 客户端搜索的匹配源：标题 + 摘要 + 分类 + 语言 / 平台 + 标签
      const searchKey = [
        r.title,
        r.description,
        r.category,
        catName,
        r.language,
        r.platform,
        ...r.tags,
      ]
        .join(' ')
        .toLowerCase();

      return `<a href="${encodeURIComponent(r.id)}.html" class="nook-card fade-in-item${r.pin ? ' nook-card-pin' : ''}" data-card data-category="${escapeXml(r.category)}" data-date="${escapeXml(r.date)}" data-updated="${escapeXml(r.updated)}" data-search="${escapeXml(searchKey)}">
            <div class="nook-card-header">
                <div class="nook-card-title">${pinMark}${escapeXml(r.title)}</div>
                ${attr ? cardAttrBadge(attr) : ''}
                <span class="card-attr card-attr--category" title="${escapeXml(catName)}" aria-label="${escapeXml(catName)}">${catIcon}</span>
            </div>
            <div class="nook-card-desc">${escapeXml(r.description)}</div>
            <div class="nook-card-footer">
                <div class="nook-card-tags">${tags}<span class="tag-more" hidden></span></div>
                <div class="nook-card-meta">
                    <span class="nook-card-info">${metaStr}</span>
                    ${fileBtn}
                </div>
            </div>
            <span class="card-popover" aria-hidden="true">
                <span class="card-popover-body">
                    <span class="card-popover-title">${escapeXml(r.title)}</span>
                    <span class="card-popover-desc">${escapeXml(r.description)}</span>
                    <span class="card-popover-tags">${tags}</span>
                    <span class="card-popover-meta">${escapeXml(catName)}${metaStr ? ` · ${metaStr}` : ''}</span>
                </span>
            </span>
        </a>`;
    })
    .join('');
}

function renderDetailPage(r: ResourceData): string {
  const catIcon = categoryIcon(r.category);
  const catName = CATEGORY_NAMES[r.category] || r.category;
  const tags = r.tags
    .map((t) => `<span style="--chip-cols:${chipCols(t)}">${escapeXml(t)}</span>`)
    .join('');
  const metaParts = [];
  if (r.size) metaParts.push(escapeXml(r.size));
  if (r.date) metaParts.push(escapeXml(r.date));
  const metaStr = metaParts.join(' · ');
  let downloadBtn: string;
  if (r.url) {
    downloadBtn = `<a href="${escapeXml(r.url)}" class="nook-detail-download nook-btn-website" target="_blank" rel="noopener">访问网站 →</a>`;
  } else if (r.file) {
    downloadBtn = `<a href="file/${encodeURIComponent(r.id)}/${encodeURIComponent(r.file)}" class="nook-detail-download" download>下载 ${escapeXml(r.file)}</a>`;
  } else {
    downloadBtn = `<span class="nook-detail-download" style="opacity:0.5;cursor:not-allowed">文件缺失</span>`;
  }
  const content = marked.parse(r.body, { async: false });
  const descriptionHtml = r.description
    ? `<p class="nook-detail-desc">${escapeXml(r.description)}</p>`
    : '';

  const tpl = withScriptVersions(readFileSync(join(__dirname, 'template', 'detail.html'), 'utf-8'));
  const pinMark = r.pin ? pinBadge() : '';
  return replaceIcons(
    tpl
      .replace('{{titleHtml}}', pinMark + escapeXml(r.title))
      .replace(/\{\{title\}\}/g, escapeXml(r.title))
      .replace('{{description}}', escapeXml(r.description))
      .replace('{{slug}}', encodeURIComponent(r.id))
      .replace('{{categoryIcon}}', catIcon)
      .replace('{{categoryName}}', catName)
      .replace('{{size}}', metaStr)
      .replace('{{navMeta}}', metaStr)
      .replace(
        '{{navTags}}',
        [
          // 分类也进导航簇：≥1280 时正文头部的分类 / 标签 / 大小日期整行都撤掉，
          // 导航里必须带着同样三样信息，不能只留标签和日期。
          `<span class="nav-meta-category">${escapeXml(catName)}</span>`,
          ...r.tags.slice(0, 3).map((t) => `<span>${escapeXml(t)}</span>`),
          ...(r.tags.length > 3
            ? [`<span class="nav-meta-more">+${r.tags.length - 3}</span>`]
            : []),
        ].join('')
      )
      .replace('{{date}}', '')
      .replace('{{tags}}', tags)
      .replace('{{downloadBtn}}', downloadBtn)
      .replace('{{descriptionHtml}}', descriptionHtml)
      .replace('{{content}}', content)
  );
}

async function build(): Promise<void> {
  mkdirSync(outDir, { recursive: true });

  const resources = discoverResources();
  const categories = [...new Set(resources.map((r) => r.category))];
  const categoryStats = countAndSortNames(resources.map((r) => r.category));

  const allChip = renderAllChip(resources.length, categories.length);
  const filtersHtml = renderFilters(categoryStats);
  const resourcesHtml = renderResources(resources);

  const template = withScriptVersions(readFileSync(join(__dirname, 'index.html'), 'utf-8'));
  const html = replaceIcons(
    template
      .replace('{{allChip}}', allChip)
      .replace('{{filters}}', filtersHtml)
      .replace('{{resources}}', resourcesHtml)
  );
  writeFileSync(join(outDir, 'index.html'), html);

  // Generate detail pages
  for (const r of resources) {
    const detailHtml = renderDetailPage(r);
    writeFileSync(join(outDir, `${r.id}.html`), detailHtml);
  }

  // Copy 404 page
  const notFoundSrc = join(__dirname, '404.html');
  try {
    statSync(notFoundSrc);
    writeFileSync(join(outDir, '404.html'), replaceIcons(readFileSync(notFoundSrc, 'utf-8')));
  } catch {
    // 404 page is optional
  }

  // Copy main CSS from Vite output
  const cssDir = join(__dirname, '..', 'dist', 'assets');
  try {
    const cssFiles = readdirSync(cssDir).filter((f: string) => f.endsWith('.css'));
    if (cssFiles.length > 0) {
      writeFileSync(join(outDir, 'style.css'), readFileSync(join(cssDir, cssFiles[0]), 'utf-8'));
    }
  } catch {
    console.warn('  ⚠ Could not copy CSS from dist/assets/');
  }

  // Copy resource files
  for (const r of resources) {
    if (!r.file) continue;
    const srcFile = join(r.dirPath, r.file);
    const destDir = join(outDir, 'file', r.id);
    mkdirSync(destDir, { recursive: true });
    try {
      copyFileSync(srcFile, join(destDir, r.file));
    } catch {
      console.warn(`  ⚠ Failed to copy: ${r.id}/${r.file}`);
    }
  }

  // Generate data.json
  const dataJson = resources.map((r) => ({
    id: r.id,
    title: r.title,
    category: r.category,
    file: r.file,
    url: r.url,
    pin: r.pin,
    size: r.size,
    date: r.date,
    updated: r.updated,
    tags: r.tags,
    /* platform / language 必须一起带上：首页的资源预览卡读的就是这份 JSON，
       漏掉它们会让首页那边全部回退到「首个标签」，而列表页（构建期直出）却正确 ——
       同一个资源在两处显示不同的右上角属性。 */
    platform: r.platform,
    language: r.language,
    description: r.description,
  }));
  writeFileSync(
    join(outDir, 'data.json'),
    JSON.stringify({ resources: dataJson, categories }, null, 2)
  );

  // Generate RSS feed
  const rssItems = resources
    .sort((a, b) => {
      if (a.pin !== b.pin) return a.pin ? -1 : 1;
      return b.date.localeCompare(a.date);
    })
    .map(
      (r) => `
    <item>
        <title>${escapeXml(r.title)}</title>
        <link>https://cmixed.github.io/nook/${encodeURIComponent(r.id)}.html</link>
        <description>${escapeXml(r.description)}</description>
        <pubDate>${new Date(r.date).toUTCString()}</pubDate>
        <guid>https://cmixed.github.io/nook/${encodeURIComponent(r.id)}.html</guid>
    </item>`
    )
    .join('');

  const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
    <title>cmixed 资源小窝</title>
    <link>https://cmixed.github.io/nook/</link>
    <atom:link href="https://cmixed.github.io/nook/feed.xml" rel="self" type="application/rss+xml"/>
    <description>实用工具、文档与代码资源</description>
    <language>zh-cn</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
    ${rssItems}
</channel>
</rss>`;

  writeFileSync(join(outDir, 'feed.xml'), rss);

  // Generate sitemap. The root /sitemap.xml is an index that references this file.
  const buildDate = new Date().toISOString().slice(0, 10);
  const latestUpdated = resources.reduce(
    (latest, r) => (r.updated > latest ? r.updated : latest),
    buildDate
  );
  const sitemapUrls = resources
    .map(
      (r) => `  <url>
    <loc>https://cmixed.github.io/nook/${encodeURIComponent(r.id)}.html</loc>
    <lastmod>${r.updated || buildDate}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.7</priority>
  </url>`
    )
    .join('\n');
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://cmixed.github.io/nook/</loc>
    <lastmod>${latestUpdated}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.8</priority>
  </url>
${sitemapUrls}
</urlset>`;
  writeFileSync(join(outDir, 'sitemap.xml'), sitemap);

  console.log(
    `✓ ${resources.length} resources, ${categories.length} categories, RSS feed, sitemap`
  );
}

// Only run build when executed directly, not when imported
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  build().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
