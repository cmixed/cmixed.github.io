import sharp, { type AvifOptions } from 'sharp';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 图片流水线：源图 → AVIF。
 *
 * 三个模式，职责分开（2026-12-09 重写）：
 *
 *   （默认）            把 blog/post 下的 png / jpg / jpeg / webp 转成同名 .avif；
 *                       已有且不比源图旧就跳过，所以重复跑是安全的。
 *   --check            只查不写：源图存在、但 .avif 缺失或比源图旧 → 列出并 exit 1。
 *                       `pnpm build` 用的是这个模式 —— 构建不再往工作树里写文件，
 *                       但「忘了转」仍然会在构建时就失败，而不是上线后 404。
 *   --recompress       一次性迁移：把已有的 .avif 按当前参数重编码（含超过 MAX_WIDTH
 *                       的图降宽）。省不到 MIN_GAIN 的跳过，避免同参数反复二次压缩
 *                       累积损失 —— 所以它也是幂等的。
 *
 * 参数为什么是 q=75 / effort=6（2026-12-09 实测，3 张 350–375KB 的文字截图）：
 *
 *   q=80 → 省 56%（42.4dB）  q=75 → 省 62–65%（41.5–42.4dB）
 *   q=70 → 省 69%（40.5dB）  q=60 → 省 78%（38.3dB，3x 放大后字边发软）
 *
 * 42dB 已经是「肉眼看不出」的档位，q=75 比 q=70 只多 5–6% 体积却少 1dB 损失，
 * 取它做统一参数。**注意 effort 是关键**：存量那批图体积大不是因为尺寸，
 * 是因为当初的编码参数（effort 低），所以「重编码」比「缩尺寸」收益大得多 ——
 * 实测 28 张宽 >1440 的图缩到 1440 只省 3%。
 */

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const ROOT = join(__dirname, '..');

/** 扫描根。nook 暂不纳入：`nook/build.ts` 只拷 `r.file` 这一张下载文件，
 *  正文同目录的配图根本不会进 dist —— 转了也只是制造「已支持」的假象。 */
const ROOTS = [join(ROOT, 'blog', 'post')];

const SOURCE_EXT = ['.png', '.jpg', '.jpeg', '.webp'];
/** 内容列 720px × 2x DPR。超过这个宽度对 retina 屏幕也不再有增益。 */
const MAX_WIDTH = 1440;
const AVIF: AvifOptions = { quality: 75, effort: 6 };
/** 重编码省不到 8% 就不覆盖：同参数再压一次通常只省 1–3%，那是纯损失。 */
const MIN_GAIN = 0.08;

type Mode = 'convert' | 'check' | 'recompress';

function parseArgs(argv: string[]): { mode: Mode; dryRun: boolean; help: boolean } {
  const flags = new Set(argv);
  const mode: Mode = flags.has('--check')
    ? 'check'
    : flags.has('--recompress')
      ? 'recompress'
      : 'convert';
  return { mode, dryRun: flags.has('--dry-run'), help: flags.has('--help') || flags.has('-h') };
}

function walk(dir: string, exts: string[]): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full, exts));
    else if (exts.some((ext) => entry.name.toLowerCase().endsWith(ext))) out.push(full);
  }
  return out;
}

const rel = (p: string): string => relative(ROOT, p).split('\\').join('/');
const kb = (bytes: number): string => `${(bytes / 1024).toFixed(0)}KB`;

/**
 * 有界并发：sharp 自己会吃多线程，串行跑 N 张图时 CPU 反而闲着。
 * 固定 2 路，避免和 CI 的小内存抢；日志在全部完成后按输入顺序输出。
 */
const JOBS = 2;
async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = [];
  let next = 0;
  async function worker(): Promise<void> {
    for (;;) {
      const index = next;
      next += 1;
      if (index >= items.length) return;
      results[index] = await fn(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return results;
}

function avifPathOf(source: string): string {
  return source.replace(/\.(png|jpe?g|webp)$/i, '.avif');
}

/** 源图比 .avif 新（或 .avif 不存在）就当「没转」。 */
function isStale(source: string): boolean {
  const target = avifPathOf(source);
  if (!existsSync(target)) return true;
  return statSync(source).mtimeMs > statSync(target).mtimeMs;
}

async function toAvif(input: string | Buffer): Promise<Buffer> {
  const pipeline = sharp(input);
  const meta = await pipeline.metadata();
  if (meta.width && meta.width > MAX_WIDTH) {
    pipeline.resize({ width: MAX_WIDTH, withoutEnlargement: true });
  }
  return pipeline.avif(AVIF).toBuffer();
}

async function runConvert(write: boolean): Promise<number> {
  const sources = ROOTS.flatMap((root) => walk(root, SOURCE_EXT));
  const stale = sources.filter(isStale);

  if (stale.length === 0) {
    console.log(`图片：${sources.length} 张源图，全部已转换。`);
    return 0;
  }

  if (!write) {
    for (const file of stale) {
      const target = avifPathOf(file);
      const why = existsSync(target) ? '.avif 比源图旧' : '缺少 .avif';
      console.error(`  ✗ ${rel(file)} ${why}`);
    }
    console.error(`\n图片：${stale.length} 张源图未转换。先跑 \`pnpm optimize-images\`。`);
    return 1;
  }

  const results = await mapLimit(stale, JOBS, async (file) => {
    const target = avifPathOf(file);
    const buf = await toAvif(file);
    writeFileSync(target, buf);
    return { file, before: statSync(file).size, after: buf.length };
  });

  let saved = 0;
  for (const { file, before, after } of results) {
    saved += Math.max(0, before - after);
    console.log(
      `  ${rel(file)} → .avif  ${kb(before)} → ${kb(after)}` +
        ` (${((1 - after / before) * 100).toFixed(0)}%↓)`
    );
  }
  console.log(`图片：转换 ${stale.length} 张，省 ${kb(saved)}。`);
  return 0;
}

async function runRecompress(write: boolean): Promise<number> {
  const files = ROOTS.flatMap((root) => walk(root, ['.avif']));

  const results = await mapLimit(files, JOBS, async (file) => {
    const original = readFileSync(file);
    const buf = await toAvif(original);
    const skipped = buf.length > original.length * (1 - MIN_GAIN);
    if (!skipped && write) writeFileSync(file, buf);
    return {
      file,
      before: original.length,
      after: skipped ? original.length : buf.length,
      skipped,
    };
  });

  let changed = 0;
  let skipped = 0;
  let before = 0;
  let after = 0;
  for (const result of results) {
    before += result.before;
    after += result.after;
    if (result.skipped) {
      skipped++;
      continue;
    }
    changed++;
    console.log(
      `  ${rel(result.file)}  ${kb(result.before)} → ${kb(result.after)}` +
        ` (${((1 - result.after / result.before) * 100).toFixed(0)}%↓)`
    );
  }

  const saved = before - after;
  console.log(
    `图片：${changed} 张可重编码（省 ${kb(saved)}），${skipped} 张已达标跳过；` +
      `合计 ${kb(before)} → ${kb(after)}` +
      (write ? '。' : '（未写盘，加 --recompress 执行）')
  );
  return 0;
}

async function main(): Promise<void> {
  const { mode, dryRun, help } = parseArgs(process.argv.slice(2));

  if (help) {
    console.log(`用法：
  pnpm optimize-images                源图 → AVIF（增量，已有且更新的跳过）
  pnpm optimize-images --check        只查不写，有未转换的源图就 exit 1
  pnpm optimize-images --recompress   已有 AVIF 按当前参数重编码（一次性迁移）
  任意模式加 --dry-run                 只打印不写盘`);
    return;
  }

  const write = mode !== 'check' && !dryRun;
  process.exitCode = mode === 'check' ? await runConvert(false) : await runConvert(write);
  if (mode === 'recompress') await runRecompress(write);
}

await main();
