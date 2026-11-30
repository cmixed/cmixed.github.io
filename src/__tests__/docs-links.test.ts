import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

/**
 * 文档重构后的死链防线（2026-11-30）。
 *
 * README / AGENTS / standards / design / changelog 之间互相引用很多：
 * README 指向 docs/design.md，design 回头指向 README 的速查表，changelog 指向 colors。
 * 文件移动或改名后，链接仍可能看起来「像对的」。这里把每个相对链接解析成真实路径，
 * 只允许指向仓库内存在的文件；外链、锚点、代码块里的示例不参与。
 */
const ROOT = join(import.meta.dirname, '..', '..');
const FILES = [
  'README.md',
  'AGENTS.md',
  'docs/standards.md',
  'docs/design.md',
  'docs/changelog.md',
];

describe('文档链接', () => {
  it('相对链接都指向仓库内存在的文件', () => {
    for (const file of FILES) {
      const text = readFileSync(join(ROOT, file), 'utf8');
      for (const match of text.matchAll(/\]\(([^)\s]+)\)/g)) {
        const href = match[1];
        if (/^(?:https?:|mailto:|#)/.test(href)) continue;
        const target = resolve(dirname(join(ROOT, file)), href.split('#')[0]);
        expect(existsSync(target), `${file} → ${href}`).toBe(true);
      }
    }
  });
});
