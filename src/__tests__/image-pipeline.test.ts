import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

/**
 * 图片流水线护栏（2026-12-09 重写 `scripts/optimize-images.ts` 时加）。
 *
 * 这一组钉的是**后果最贵的两件事**：
 *
 *   1. 正文引用了 `.avif`，但文件不存在 —— 只有上线后才会被发现，构建期完全静默；
 *   2. `pnpm build` 又变回「构建时顺手转图」—— 那会在工作树里写出未跟踪文件，
 *      本地跑完 `git status` 变脏，CI 里则是一遍白转。
 *
 * 顺带钉住编码参数的单一来源：q=75 / effort=6 是实测出来的（42dB 档），
 * 分散在几处就会漂移成「这张 75、那张 80」。
 */
const ROOT = join(import.meta.dirname, '..', '..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf-8');

const POSTS = join(ROOT, 'blog', 'post');
const SOURCE_EXT = ['.png', '.jpg', '.jpeg', '.webp'];

function walk(dir: string, match: (name: string) => boolean): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full, match));
    else if (match(entry.name)) out.push(full);
  }
  return out;
}

const rel = (p: string): string => relative(ROOT, p).split('\\').join('/');

describe('图片流水线：脚本契约', () => {
  const script = read('scripts/optimize-images.ts');
  const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string> };

  it('构建只做检查，不在工作树里写文件', () => {
    expect(pkg.scripts.build).toContain('optimize-images.ts --check');
    // 裸调用会写盘：`tsx scripts/optimize-images.ts && …` 就是那种写法
    expect(pkg.scripts.build).not.toMatch(/optimize-images\.ts (?!.*--check)/);
    expect(pkg.scripts['check:images']).toContain('--check');
  });

  it('源图不只认 png', () => {
    for (const ext of SOURCE_EXT) expect(script).toContain(`'${ext}'`);
  });

  it('宽度上限 1440（内容列 720 × 2x），且不放大', () => {
    expect(script).toMatch(/MAX_WIDTH = 1440/);
    expect(script).toContain('withoutEnlargement: true');
  });

  it('编码参数只有一处来源', () => {
    expect(script).toMatch(/const AVIF: AvifOptions = \{ quality: 75, effort: 6 \}/);
    const calls = script.match(/\.avif\(/g) ?? [];
    // 只允许出现一次，且必须传 AVIF 常量
    expect(calls.length).toBe(1);
    expect(script).toContain('.avif(AVIF)');
  });

  it('重编码留了幂等门槛，避免同参数反复二次压缩', () => {
    expect(script).toMatch(/MIN_GAIN = 0\.0\d+/);
    expect(script).toContain('MIN_GAIN');
  });
});

describe('图片流水线：仓库现状', () => {
  it('没有未转换的源图（源图必须已出同名 .avif，且不比源图旧）', () => {
    const sources = walk(POSTS, (name) =>
      SOURCE_EXT.some((ext) => name.toLowerCase().endsWith(ext))
    );
    const stale = sources.filter((file) => {
      const target = file.replace(/\.(png|jpe?g|webp)$/i, '.avif');
      if (!existsSync(target)) return true;
      return statSync(file).mtimeMs > statSync(target).mtimeMs;
    });
    expect(stale.map(rel)).toEqual([]);
  });

  it('正文不许直接引用源图（png / jpg / webp 会绕过 AVIF 转换）', () => {
    const posts = walk(POSTS, (name) => name.endsWith('.md'));
    const offenders: string[] = [];

    for (const post of posts) {
      const body = readFileSync(post, 'utf-8');
      for (const match of body.matchAll(/!\[[^\]]*\]\(([^)\s]+\.(?:png|jpe?g|webp))\)/gi)) {
        offenders.push(`${rel(post)} → ${match[1]}`);
      }
    }

    expect(offenders).toEqual([]);
  });

  it('正文引用的 .avif 都真实存在（否则上线才 404）', () => {
    const posts = walk(POSTS, (name) => name.endsWith('.md'));
    const missing: string[] = [];

    for (const post of posts) {
      const body = readFileSync(post, 'utf-8');
      for (const match of body.matchAll(/!\[[^\]]*\]\(([^)\s]+\.avif)\)/g)) {
        const href = match[1];
        if (/^[a-z]+:/i.test(href)) continue; // 绝对 URL 不归这里管
        const target = join(dirname(post), decodeURIComponent(href));
        if (!existsSync(target)) missing.push(`${rel(post)} → ${href}`);
      }
    }

    expect(missing).toEqual([]);
  });
});
