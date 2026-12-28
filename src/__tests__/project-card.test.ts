import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';
import {
  PROJECT_CARD_PATH,
  mergeProjectCard,
  parseGitHubRepoUrl,
  parseProjectCard,
  sameProjectContent,
  type ProjectCard,
  type ProjectEntry,
} from '../../scripts/project-card';
import {
  parseProjectsToml,
  readProjects,
  serializeProjectsToml,
  sortProjectsByPriority,
} from '../../scripts/project-data';

const ROOT = join(import.meta.dirname, '..', '..');
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8');
const projectList = readProjects();

const validCard: ProjectCard = {
  subtitle: '单文件示例工具',
  desc: '面向桌面端的示例工具：支持批量处理、配置热重载与快捷键操作，减少重复步骤。',
  language: 'Rust',
  platform: 'Windows',
  tags: ['Tool', 'GUI'],
};

function rawCard(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schema: 1,
    subtitle: validCard.subtitle,
    desc: validCard.desc,
    language: validCard.language,
    platform: validCard.platform,
    tags: validCard.tags,
    ...overrides,
  };
}

describe('项目卡片数据与本站项目一致', () => {
  it('本站自己的 .github/project-card.json 与 projects.toml 对应条目一致', () => {
    const entry = projectList.find((project) => project.id === 'cmixed.github.io');
    expect(entry).toBeDefined();
    const { card, errors } = parseProjectCard(read(PROJECT_CARD_PATH));
    expect(errors).toEqual([]);
    expect(card).not.toBeNull();
    if (!entry || !card) return;
    expect(sameProjectContent(entry, card)).toBe(true);
  });

  it('projects.toml 的每条项目都满足卡片字段约束', () => {
    for (const project of projectList) {
      const { card, errors } = parseProjectCard({
        schema: 1,
        subtitle: project.subtitle,
        desc: project.desc,
        language: project.language,
        ...(project.platform ? { platform: project.platform } : {}),
        tags: project.tags,
      });
      expect(errors, project.id).toEqual([]);
      expect(card, project.id).not.toBeNull();
    }
  });

  it('projects.toml 使用与同步脚本一致的稳定排版', () => {
    expect(serializeProjectsToml(projectList)).toBe(read('src/data/projects.toml'));
  });

  it('projects.toml 按 priority 从高到低排列，同值保留文件顺序', () => {
    const priorities = projectList.map((project) => project.priority);
    expect(priorities).toEqual([...priorities].sort((a, b) => b - a));
    const parsed = parseProjectsToml(`
[[projects]]
id = "low"
title = "low"
url = "https://github.com/cmixed/low"
priority = 1
subtitle = "低位"
desc = "这是一段长度足够通过二十个字检查的低优先级描述。"
language = "TypeScript"
tags = ["Low"]

[[projects]]
id = "high-a"
title = "high-a"
url = "https://github.com/cmixed/high-a"
priority = 10
subtitle = "高位甲"
desc = "这是一段长度足够通过二十个字检查的高优先级描述甲。"
language = "TypeScript"
tags = ["High"]

[[projects]]
id = "high-b"
title = "high-b"
url = "https://github.com/cmixed/high-b"
priority = 10
subtitle = "高位乙"
desc = "这是一段长度足够通过二十个字检查的高优先级描述乙。"
language = "TypeScript"
tags = ["High"]
`);
    expect(parsed.map((project) => project.id)).toEqual(['high-a', 'high-b', 'low']);
    expect(sortProjectsByPriority(parsed).map((project) => project.id)).toEqual([
      'high-a',
      'high-b',
      'low',
    ]);
  });
});

describe('parseProjectsToml', () => {
  const entry = (overrides: Record<string, string | null> = {}): string => {
    const fields: Record<string, string | null> = {
      id: '"demo"',
      title: '"demo"',
      url: '"https://github.com/cmixed/demo"',
      priority: '10',
      subtitle: '"示例项目"',
      desc: '"这是一段长度足够通过二十个字检查的示例项目描述。"',
      language: '"Rust"',
      tags: '["Tool"]',
      ...overrides,
    };
    const lines = Object.entries(fields)
      .filter(([, value]) => value !== null)
      .map(([key, value]) => `${key} = ${value}`);
    return `[[projects]]\n${lines.join('\n')}\n`;
  };

  it('拒绝缺少 priority 或 priority 不是整数', () => {
    expect(() => parseProjectsToml(entry({ priority: null }))).toThrow('priority 必须是整数');
    expect(() => parseProjectsToml(entry({ priority: '1.5' }))).toThrow('priority 必须是整数');
  });

  it('拒绝重复 id、非法 url 与多余字段', () => {
    expect(() => parseProjectsToml(`${entry()}${entry()}`)).toThrow('项目 id 不能重复');
    expect(() => parseProjectsToml(entry({ url: '"https://gitlab.com/cmixed/demo"' }))).toThrow(
      '必须是 https://github.com/<owner>/<repo> 形式的仓库地址'
    );
    expect(() => parseProjectsToml(entry({ status: '"active"' }))).toThrow('不支持的字段 "status"');
  });

  it('校验展示字段，缺少必填项时给出明确错误', () => {
    expect(() => parseProjectsToml(entry({ desc: null }))).toThrow('demo');
  });
});

describe('parseProjectCard', () => {
  it('接受合法卡片，并去掉字段两侧空白', () => {
    const result = parseProjectCard({
      ...rawCard(),
      subtitle: '  单文件示例工具  ',
      tags: [' Tool ', 'GUI'],
    });
    expect(result.errors).toEqual([]);
    expect(result.card).toEqual({
      ...validCard,
      subtitle: '单文件示例工具',
      tags: ['Tool', 'GUI'],
    });
  });

  it('平台可以省略，空字符串也视为省略', () => {
    const omitted = parseProjectCard({ ...rawCard(), platform: undefined });
    expect(omitted.errors).toEqual([]);
    expect(omitted.card?.platform).toBeUndefined();
    const empty = parseProjectCard({ ...rawCard(), platform: '' });
    expect(empty.errors).toEqual([]);
    expect(empty.card?.platform).toBeUndefined();
  });

  it('接受 JSON 字符串输入', () => {
    const result = parseProjectCard(JSON.stringify(rawCard()));
    expect(result.errors).toEqual([]);
    expect(result.card).toEqual(validCard);
  });

  it('拒绝非法 JSON 与非对象顶层', () => {
    expect(parseProjectCard('{ bad json').errors[0]).toContain('JSON 解析失败');
    expect(parseProjectCard('[]').errors[0]).toContain('顶层必须是 JSON 对象');
    expect(parseProjectCard('null').errors[0]).toContain('顶层必须是 JSON 对象');
  });

  it('拒绝未知字段与错误 schema', () => {
    const unknown = parseProjectCard(rawCard({ id: 'demo', title: 'demo', url: 'x' }));
    expect(unknown.card).toBeNull();
    expect(unknown.errors.join('\n')).toContain('不支持的字段 "id"');
    const schema = parseProjectCard(rawCard({ schema: 2 }));
    expect(schema.errors).toContain('schema 必须为 1');
  });

  it('检查字数上下限与换行', () => {
    expect(parseProjectCard(rawCard({ subtitle: '短' })).errors).toEqual([]);
    expect(parseProjectCard(rawCard({ subtitle: '长'.repeat(25) })).errors.join('\n')).toContain(
      'subtitle 长度需在 1–24 字之间'
    );
    expect(parseProjectCard(rawCard({ desc: '太短' })).errors.join('\n')).toContain(
      'desc 长度需在 20–160 字之间'
    );
    expect(parseProjectCard(rawCard({ desc: '长'.repeat(161) })).errors.join('\n')).toContain(
      'desc 长度需在 20–160 字之间'
    );
    expect(
      parseProjectCard(rawCard({ desc: `${validCard.desc}\n第二行` })).errors.join('\n')
    ).toContain('desc 不能包含换行');
    expect(parseProjectCard(rawCard({ tags: ['带\n换行'] })).errors.join('\n')).toContain(
      'tags[0] 不能包含换行'
    );
  });

  it('检查 platform 只能是四个约定值', () => {
    expect(parseProjectCard(rawCard({ platform: '跨平台' })).errors.join('\n')).toContain(
      'platform 只能是 Windows / Linux / macOS / Web 之一'
    );
    for (const platform of ['Windows', 'Linux', 'macOS', 'Web']) {
      expect(parseProjectCard(rawCard({ platform })).errors).toEqual([]);
    }
  });

  it('检查 tags 数量、长度、重复与类型', () => {
    expect(parseProjectCard(rawCard({ tags: [] })).errors.join('\n')).toContain(
      'tags 数量需在 1–3 个之间'
    );
    expect(parseProjectCard(rawCard({ tags: ['a', 'b', 'c', 'd'] })).errors.join('\n')).toContain(
      'tags 数量需在 1–3 个之间'
    );
    expect(parseProjectCard(rawCard({ tags: ['x'.repeat(17)] })).errors.join('\n')).toContain(
      'tags[0] 长度需在 1–16 字之间'
    );
    expect(parseProjectCard(rawCard({ tags: ['Tool', 'Tool'] })).errors.join('\n')).toContain(
      'tags[1] 重复："Tool"'
    );
    expect(parseProjectCard(rawCard({ tags: [1] })).errors.join('\n')).toContain(
      'tags[0] 必须是字符串'
    );
  });
});

describe('mergeProjectCard / sameProjectContent', () => {
  const project: ProjectEntry = {
    id: 'demo',
    title: 'demo',
    url: 'https://github.com/cmixed/demo',
    priority: 42,
    subtitle: '旧定位',
    desc: '旧的描述内容，长度足够通过二十个字的检查。',
    language: 'Python',
    platform: 'Linux',
    tags: ['Old'],
  };

  it('只替换展示字段，保留 id / title / url / priority 与字段顺序', () => {
    const merged = mergeProjectCard(project, validCard);
    expect(merged.id).toBe('demo');
    expect(merged.title).toBe('demo');
    expect(merged.url).toBe('https://github.com/cmixed/demo');
    expect(merged.priority).toBe(42);
    expect(merged).toEqual({
      id: 'demo',
      title: 'demo',
      url: project.url,
      priority: 42,
      subtitle: validCard.subtitle,
      desc: validCard.desc,
      language: validCard.language,
      platform: 'Windows',
      tags: ['Tool', 'GUI'],
    });
    expect(Object.keys(merged)).toEqual([
      'id',
      'title',
      'url',
      'priority',
      'subtitle',
      'desc',
      'language',
      'platform',
      'tags',
    ]);
  });

  it('卡片没有 platform 时删掉旧 platform 字段', () => {
    const merged = mergeProjectCard(project, { ...validCard, platform: undefined });
    expect(merged.platform).toBeUndefined();
    expect('platform' in merged).toBe(false);
    expect(Object.keys(merged)).toEqual([
      'id',
      'title',
      'url',
      'priority',
      'subtitle',
      'desc',
      'language',
      'tags',
    ]);
  });

  it('比较内容时忽略 platform 的缺省与空串差异', () => {
    const base: ProjectCard = {
      subtitle: project.subtitle,
      desc: project.desc,
      language: project.language,
      tags: [...project.tags],
    };
    const card = { ...base, platform: undefined };
    expect(sameProjectContent({ ...project, platform: undefined }, card)).toBe(true);
    expect(sameProjectContent({ ...project, platform: '' }, card)).toBe(true);
    expect(sameProjectContent(project, card)).toBe(false);
  });

  it('tags 顺序变化也算内容变化', () => {
    const withTags = { ...project, tags: ['Old', 'Tool'] };
    const matching: ProjectCard = {
      subtitle: project.subtitle,
      desc: project.desc,
      language: project.language,
      platform: project.platform,
      tags: ['Old', 'Tool'],
    };
    expect(sameProjectContent(withTags, matching)).toBe(true);
    expect(sameProjectContent(withTags, { ...matching, tags: ['Tool', 'Old'] })).toBe(false);
  });
});

describe('parseGitHubRepoUrl', () => {
  it('解析标准仓库地址', () => {
    expect(parseGitHubRepoUrl('https://github.com/cmixed/srs')).toEqual({
      owner: 'cmixed',
      repo: 'srs',
    });
    expect(parseGitHubRepoUrl('https://github.com/cmixed/zcol/')).toEqual({
      owner: 'cmixed',
      repo: 'zcol',
    });
    expect(parseGitHubRepoUrl('https://github.com/cmixed/demo.git')).toEqual({
      owner: 'cmixed',
      repo: 'demo',
    });
  });

  it('拒绝子路径与非 GitHub 地址', () => {
    expect(parseGitHubRepoUrl('https://github.com/cmixed/demo/tree/main')).toBeNull();
    expect(parseGitHubRepoUrl('http://github.com/cmixed/demo')).toBeNull();
    expect(parseGitHubRepoUrl('https://gitlab.com/cmixed/demo')).toBeNull();
    expect(parseGitHubRepoUrl('not a url')).toBeNull();
  });
});

describe('项目同步链路存在且顺序固定', () => {
  it('package.json 暴露 sync:projects 命令', () => {
    const pkg = JSON.parse(read('package.json')) as { scripts?: Record<string, string> };
    expect(pkg.scripts?.['sync:projects']).toBe('tsx scripts/sync-projects.ts');
  });

  it('定时 workflow 会拉取并提交，提交标题合规', () => {
    const workflow = read('.github/workflows/sync-projects.yml');
    expect(workflow).toContain('schedule:');
    expect(workflow).toContain('workflow_dispatch:');
    expect(workflow).toContain('contents: write');
    expect(workflow).toContain('pnpm sync:projects');
    expect(workflow).toContain('src/data/projects.toml');
    expect(workflow).toContain('chore(projects): sync project descriptions');
    expect(workflow).toContain('git push');
  });

  it('部署构建在 vp run build 之前先同步项目卡片，失败不阻塞但输出 warning', () => {
    const workflow = read('.github/workflows/deploy.yml');
    const syncIndex = workflow.indexOf('Sync project cards before build');
    const buildIndex = workflow.indexOf('run: vp run build');
    expect(syncIndex).toBeGreaterThan(0);
    expect(buildIndex).toBeGreaterThan(syncIndex);
    const step = workflow.slice(syncIndex, buildIndex);
    expect(step).toContain('pnpm sync:projects');
    expect(step).toContain('if ! pnpm sync:projects');
    expect(step).toContain('::warning');
    expect(step).not.toContain('continue-on-error: true');
  });

  it('约束文档可直接复制给各项目仓库的 AI', () => {
    const doc = read('docs/project-card.md');
    expect(doc).toContain('.github/project-card.json');
    expect(doc).toContain('`schema`');
    expect(doc).toContain('`subtitle`');
    expect(doc).toContain('`desc`');
    expect(doc).toContain('`language`');
    expect(doc).toContain('`platform`');
    expect(doc).toContain('`tags`');
  });
});
