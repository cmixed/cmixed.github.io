import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';
import {
  countIssues,
  formatIssues,
  lintStrings,
  loadConfig,
  selectRepositoryFiles,
} from '../../scripts/check-markdown';

const root = process.cwd();

describe('仓库内的 Markdown 文章', () => {
  it('检查范围覆盖博客、资源小窝、README、AGENTS 与长期维护文档', () => {
    const files = selectRepositoryFiles(loadConfig());
    expect(files).toContain('README.md');
    expect(files).toContain('AGENTS.md');
    expect(files).toContain('docs/standards.md');
    expect(files).toContain('docs/design.md');
    expect(files).toContain('docs/changelog.md');
    // 生成物与归档不参与：改了源头再生成，不靠手写合规
    expect(files).not.toContain('docs/colors.md');
    expect(files.some((file) => file.startsWith('docs/compose/'))).toBe(false);
    expect(files.some((file) => /^blog\/post\/.+\.md$/.test(file))).toBe(true);
    expect(files.some((file) => /^nook\/file\/.+\/index\.md$/.test(file))).toBe(true);
    expect(files.some((file) => file.startsWith('nook/file/_template/'))).toBe(false);
  });

  it('全部通过 markdownlint 检查', async () => {
    const config = loadConfig();
    const files = selectRepositoryFiles(config);
    const strings = Object.fromEntries(
      files.map((file) => [file, readFileSync(join(root, file), 'utf8')])
    );
    const results = await lintStrings(strings, config);

    expect(countIssues(results), formatIssues(results).trim()).toBe(0);
  });
});
