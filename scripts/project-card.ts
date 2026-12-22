/* 项目卡片内容的唯一约束与纯函数。
 *
 * 每个项目仓库的 `.github/project-card.json` 是展示内容的来源；
 * `scripts/sync-projects.ts` 负责拉取、校验、合并进 `src/data/projects.json`。
 * 这里不联网，规则由 `src/__tests__/project-card.test.ts` 直接断言。
 */
export const PROJECT_CARD_SCHEMA = 1;
export const PROJECT_CARD_PATH = '.github/project-card.json';

export const PROJECT_CARD_LIMITS = {
  subtitle: { min: 1, max: 24 },
  desc: { min: 20, max: 160 },
  language: { min: 1, max: 24 },
  platform: { min: 1, max: 16 },
  tags: { min: 1, max: 3 },
  tag: { min: 1, max: 16 },
} as const;

export const ALLOWED_PLATFORMS = ['Windows', 'Linux', 'macOS', 'Web'] as const;

export interface ProjectCard {
  subtitle: string;
  desc: string;
  language: string;
  platform?: string;
  tags: string[];
}

export interface ProjectEntry extends ProjectCard {
  id: string;
  title: string;
  url: string;
}

export interface ProjectCardParseResult {
  card: ProjectCard | null;
  errors: string[];
}

interface TextRule {
  min: number;
  max: number;
}

function charCount(value: string): number {
  return Array.from(value).length;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasControlChar(value: string): boolean {
  for (const ch of value) {
    const code = ch.codePointAt(0) ?? 0;
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

function checkText(raw: unknown, field: string, rule: TextRule, errors: string[]): string | null {
  if (typeof raw !== 'string') {
    errors.push(`${field} 必须是字符串`);
    return null;
  }
  if (hasControlChar(raw)) {
    errors.push(`${field} 不能包含换行、制表符或其他控制字符`);
    return null;
  }
  const value = raw.trim();
  const length = charCount(value);
  if (length < rule.min || length > rule.max) {
    errors.push(`${field} 长度需在 ${rule.min}–${rule.max} 字之间（当前 ${length} 字）`);
    return null;
  }
  return value;
}

/** 解析并校验单条 `.github/project-card.json` 的内容；失败时 `card` 为 null。 */
export function parseProjectCard(raw: unknown): ProjectCardParseResult {
  let value: unknown = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { card: null, errors: [`JSON 解析失败：${message}`] };
    }
  }

  if (!isRecord(value)) {
    return { card: null, errors: ['顶层必须是 JSON 对象'] };
  }

  const errors: string[] = [];
  const allowed = new Set(['schema', 'subtitle', 'desc', 'language', 'platform', 'tags']);
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) {
      errors.push(
        `不支持的字段 "${key}"（只允许 schema / subtitle / desc / language / platform / tags）`
      );
    }
  }

  if (value.schema !== PROJECT_CARD_SCHEMA) {
    errors.push(`schema 必须为 ${PROJECT_CARD_SCHEMA}`);
  }

  const subtitle = checkText(value.subtitle, 'subtitle', PROJECT_CARD_LIMITS.subtitle, errors);
  const desc = checkText(value.desc, 'desc', PROJECT_CARD_LIMITS.desc, errors);
  const language = checkText(value.language, 'language', PROJECT_CARD_LIMITS.language, errors);

  let platform: string | undefined;
  if (value.platform !== undefined) {
    if (typeof value.platform !== 'string') {
      errors.push('platform 必须是字符串或省略');
    } else {
      const trimmed = value.platform.trim();
      if (trimmed) {
        if (hasControlChar(trimmed)) {
          errors.push('platform 不能包含换行、制表符或其他控制字符');
        } else if (!ALLOWED_PLATFORMS.includes(trimmed as (typeof ALLOWED_PLATFORMS)[number])) {
          errors.push(`platform 只能是 ${ALLOWED_PLATFORMS.join(' / ')} 之一，或省略`);
        } else {
          platform = trimmed;
        }
      }
    }
  }

  const tags: string[] = [];
  if (!Array.isArray(value.tags)) {
    errors.push('tags 必须是字符串数组');
  } else {
    if (
      value.tags.length < PROJECT_CARD_LIMITS.tags.min ||
      value.tags.length > PROJECT_CARD_LIMITS.tags.max
    ) {
      errors.push(
        `tags 数量需在 ${PROJECT_CARD_LIMITS.tags.min}–${PROJECT_CARD_LIMITS.tags.max} 个之间（当前 ${value.tags.length} 个）`
      );
    }
    const seen = new Set<string>();
    value.tags.forEach((rawTag, index) => {
      const tag = checkText(rawTag, `tags[${index}]`, PROJECT_CARD_LIMITS.tag, errors);
      if (tag === null) return;
      if (seen.has(tag)) {
        errors.push(`tags[${index}] 重复："${tag}"`);
        return;
      }
      seen.add(tag);
      tags.push(tag);
    });
  }

  if (errors.length > 0 || subtitle === null || desc === null || language === null) {
    return { card: null, errors };
  }

  return {
    card: {
      subtitle,
      desc,
      language,
      ...(platform ? { platform } : {}),
      tags,
    },
    errors: [],
  };
}

/** 只替换仓库拥有的展示字段；`id` / `title` / `url` 与顺序始终由本站保留。 */
export function mergeProjectCard(project: ProjectEntry, card: ProjectCard): ProjectEntry {
  return {
    id: project.id,
    title: project.title,
    subtitle: card.subtitle,
    desc: card.desc,
    url: project.url,
    language: card.language,
    ...(card.platform ? { platform: card.platform } : {}),
    tags: [...card.tags],
  };
}

/** 展示字段是否与远端卡片一致；少了 platform 与空字符串视为同一状态。 */
export function sameProjectContent(project: ProjectEntry, card: ProjectCard): boolean {
  return (
    project.subtitle === card.subtitle &&
    project.desc === card.desc &&
    project.language === card.language &&
    (project.platform ?? '') === (card.platform ?? '') &&
    project.tags.length === card.tags.length &&
    project.tags.every((tag, index) => tag === card.tags[index])
  );
}

/** 从 `https://github.com/<owner>/<repo>` 拆出仓库；不接受子路径或非 GitHub 地址。 */
export function parseGitHubRepoUrl(url: string): { owner: string; repo: string } | null {
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'github.com') return null;
    const parts = parsed.pathname.replace(/^\/+|\/+$/g, '').split('/');
    if (parts.length !== 2) return null;
    const owner = parts[0];
    const repo = parts[1].replace(/\.git$/, '');
    if (!owner || !repo || !/^[\w.-]+$/.test(owner) || !/^[\w.-]+$/.test(repo)) return null;
    return { owner, repo };
  } catch {
    return null;
  }
}

function quote(value: string): string {
  return JSON.stringify(value);
}

/** 保持 `src/data/projects.json` 现有排版：两空格缩进、tags 保持单行。 */
export function serializeProjects(projects: ProjectEntry[]): string {
  const lines: string[] = ['['];
  projects.forEach((project, index) => {
    const rows = [
      `    "id": ${quote(project.id)},`,
      `    "title": ${quote(project.title)},`,
      `    "subtitle": ${quote(project.subtitle)},`,
      `    "desc": ${quote(project.desc)},`,
      `    "url": ${quote(project.url)},`,
      `    "language": ${quote(project.language)},`,
    ];
    if (project.platform) rows.push(`    "platform": ${quote(project.platform)},`);
    rows.push(`    "tags": [${project.tags.map(quote).join(', ')}]`);
    lines.push('  {', ...rows, `  }${index === projects.length - 1 ? '' : ','}`);
  });
  lines.push(']');
  return `${lines.join('\n')}\n`;
}
