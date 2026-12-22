/* 首页项目卡片的 TOML 数据源与 Vite 虚拟模块。
 *
 * `src/data/projects.toml` 是本站维护的项目清单：
 *   - 本站拥有的字段：id / title / url / priority
 *   - 展示字段（subtitle / desc / language / platform / tags）：先写一份保底，
 *     由 `scripts/sync-projects.ts` 从各项目仓库的 `.github/project-card.json` 覆盖
 *
 * 页面按 priority 从高到低排序（同值保持文件顺序）。主站通过 `virtual:projects`
 * 拿到构建期解析好的数组，浏览器端不引入 TOML 解析器。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse as parseToml } from 'smol-toml';
import type { Plugin } from 'vite-plus';
import { parseGitHubRepoUrl, parseProjectCard, type ProjectEntry } from './project-card';

export const PROJECTS_TOML_PATH = join(import.meta.dirname, '..', 'src', 'data', 'projects.toml');
export const PROJECTS_VIRTUAL_ID = 'virtual:projects';
const RESOLVED_VIRTUAL_ID = `\0${PROJECTS_VIRTUAL_ID}`;

const HEADER = `# 首页项目卡片。
# 展示字段（subtitle / desc / language / platform / tags）是保底值，会被
# \`pnpm sync:projects\` 从各项目仓库的 \`.github/project-card.json\` 覆盖；
# id / title / url / priority 由本站维护。
# \`priority\` 越大越靠前，同值按文件顺序。`;

const ALLOWED_KEYS = new Set([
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${field} 必须是非空字符串`);
  }
  return value.trim();
}

function parseEntry(raw: unknown, index: number): ProjectEntry {
  const prefix = `projects[${index}]`;
  if (!isRecord(raw)) throw new Error(`${prefix} 必须是表`);

  for (const key of Object.keys(raw)) {
    if (!ALLOWED_KEYS.has(key)) {
      throw new Error(`${prefix} 不支持的字段 "${key}"`);
    }
  }

  const id = requireString(raw.id, `${prefix}.id`);
  if (!/^[a-z0-9][a-z0-9._-]*$/.test(id)) {
    throw new Error(`${prefix}.id 必须是稳定 slug，只能包含小写字母、数字、点、下划线和连字符`);
  }
  const title = requireString(raw.title, `${prefix}.title`);
  const url = requireString(raw.url, `${prefix}.url`);
  if (!parseGitHubRepoUrl(url)) {
    throw new Error(`${prefix}.url 必须是 https://github.com/<owner>/<repo> 形式的仓库地址`);
  }

  const priority = raw.priority;
  if (typeof priority !== 'number' || !Number.isInteger(priority)) {
    throw new Error(`${prefix}.priority 必须是整数`);
  }

  const cardInput: Record<string, unknown> = {
    schema: 1,
    subtitle: raw.subtitle,
    desc: raw.desc,
    language: raw.language,
    tags: raw.tags,
  };
  if (raw.platform !== undefined) cardInput.platform = raw.platform;
  const { card, errors } = parseProjectCard(cardInput);
  if (!card) {
    throw new Error(`${prefix}（${id}）字段不合法：${errors.join('；')}`);
  }

  return {
    id,
    title,
    url,
    priority,
    subtitle: card.subtitle,
    desc: card.desc,
    language: card.language,
    ...(card.platform ? { platform: card.platform } : {}),
    tags: card.tags,
  };
}

/** 按 priority 从高到低排序；同值保持文件中的先后顺序（Array.prototype.sort 稳定）。 */
export function sortProjectsByPriority(projects: ProjectEntry[]): ProjectEntry[] {
  return [...projects].sort((a, b) => b.priority - a.priority);
}

export function parseProjectsToml(raw: string): ProjectEntry[] {
  let document: unknown;
  try {
    document = parseToml(raw);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // eslint-disable-next-line preserve-caught-error -- tsconfig target ES2020 的 Error 构造器没有 cause 参数
    throw new Error(`projects.toml 解析失败：${message}`);
  }
  if (!isRecord(document) || !Array.isArray(document.projects)) {
    throw new Error('projects.toml 必须包含 [[projects]] 数组表');
  }
  const entries = document.projects.map(parseEntry);
  const ids = entries.map((entry) => entry.id);
  if (new Set(ids).size !== ids.length) {
    throw new Error(`projects.toml 中项目 id 不能重复：${ids.join('、')}`);
  }
  return sortProjectsByPriority(entries);
}

function quote(value: string): string {
  return JSON.stringify(value);
}

/** 生成稳定的 TOML 文本：固定表头、priority 降序、字段固定顺序、LF 换行。 */
export function serializeProjectsToml(projects: ProjectEntry[]): string {
  const sorted = sortProjectsByPriority(projects);
  const blocks = sorted.map((project) => {
    const lines = [
      '[[projects]]',
      `id = ${quote(project.id)}`,
      `title = ${quote(project.title)}`,
      `url = ${quote(project.url)}`,
      `priority = ${project.priority}`,
      `subtitle = ${quote(project.subtitle)}`,
      `desc = ${quote(project.desc)}`,
      `language = ${quote(project.language)}`,
    ];
    if (project.platform) lines.push(`platform = ${quote(project.platform)}`);
    lines.push(`tags = [${project.tags.map(quote).join(', ')}]`);
    return lines.join('\n');
  });
  return `${HEADER}\n\n${blocks.join('\n\n')}\n`;
}

export function readProjects(): ProjectEntry[] {
  return parseProjectsToml(readFileSync(PROJECTS_TOML_PATH, 'utf8'));
}

/** 给 `src/main.ts` 提供构建期解析好的项目数据，避免浏览器端打包 TOML 解析器。 */
export function projectData(): Plugin {
  return {
    name: 'project-data',
    resolveId(id) {
      if (id === PROJECTS_VIRTUAL_ID) return RESOLVED_VIRTUAL_ID;
      return null;
    },
    load(id) {
      if (id !== RESOLVED_VIRTUAL_ID) return null;
      this.addWatchFile(PROJECTS_TOML_PATH);
      return `export default ${JSON.stringify(readProjects())};`;
    },
  };
}
