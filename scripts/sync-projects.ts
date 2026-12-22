/* 把各项目仓库的 `.github/project-card.json` 同步进 `src/data/projects.json`。
 *
 *   pnpm sync:projects           # 拉取、校验；有变化时写回 projects.json
 *   pnpm sync:projects --check   # 只检查，不写盘；有变化或格式错误时退出码非 0
 *
 * 只更新展示字段（subtitle / desc / language / platform / tags），保留本站的
 * id / title / url 与顺序。仓库尚未添加卡片（404）只提示并保留现有内容；
 * 已存在但格式不合法则报错且不覆盖旧内容。本站自己的卡片直接读本地文件，
 * 其余公开仓库走 GitHub Contents API，不需要 token。
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  PROJECT_CARD_PATH,
  mergeProjectCard,
  parseGitHubRepoUrl,
  parseProjectCard,
  sameProjectContent,
  serializeProjects,
  type ProjectEntry,
} from './project-card';
import { readRepoUrl } from './site-meta';

const ROOT = join(import.meta.dirname, '..');
const PROJECTS_FILE = join(ROOT, 'src', 'data', 'projects.json');
const LOCAL_CARD_FILE = join(ROOT, PROJECT_CARD_PATH);
const CHECK_ONLY = process.argv.includes('--check');
const SELF_URL_FALLBACK = 'https://github.com/cmixed/cmixed.github.io';

type CardFetchResult =
  | { status: 'found'; raw: string }
  | { status: 'missing'; message: string }
  | { status: 'error'; message: string };

function loadProjects(): ProjectEntry[] {
  const raw = JSON.parse(readFileSync(PROJECTS_FILE, 'utf8')) as unknown;
  if (!Array.isArray(raw)) {
    throw new Error(`${PROJECTS_FILE} 必须是项目数组`);
  }
  return raw as ProjectEntry[];
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function readLocalCard(): CardFetchResult {
  try {
    return { status: 'found', raw: readFileSync(LOCAL_CARD_FILE, 'utf8') };
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') {
      return { status: 'missing', message: `缺少 ${PROJECT_CARD_PATH}` };
    }
    return { status: 'error', message: `读取本地卡片失败：${errorMessage(error)}` };
  }
}

async function fetchRemoteCard(owner: string, repo: string): Promise<CardFetchResult> {
  const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${PROJECT_CARD_PATH}`;
  let response: Response;
  try {
    response = await fetch(url, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'cmixed-homepage-project-sync',
        'X-GitHub-Api-Version': '2022-11-28',
      },
    });
  } catch (error) {
    return { status: 'error', message: `请求 GitHub 失败：${errorMessage(error)}` };
  }

  if (response.status === 404) {
    return { status: 'missing', message: `仓库里还没有 ${PROJECT_CARD_PATH}` };
  }
  if (!response.ok) {
    const detail = (await response.text().catch(() => '')).trim().slice(0, 200);
    return {
      status: 'error',
      message: `GitHub API ${response.status}${detail ? `：${detail}` : ''}`,
    };
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch (error) {
    return { status: 'error', message: `GitHub 返回的不是合法 JSON：${errorMessage(error)}` };
  }
  if (typeof data !== 'object' || data === null) {
    return { status: 'error', message: 'GitHub 返回内容格式异常' };
  }
  const content = (data as { content?: unknown; encoding?: unknown }).content;
  const encoding = (data as { content?: unknown; encoding?: unknown }).encoding;
  if (typeof content !== 'string' || encoding !== 'base64') {
    return { status: 'error', message: 'GitHub 返回的文件内容不是 base64' };
  }
  return { status: 'found', raw: Buffer.from(content, 'base64').toString('utf8') };
}

async function main(): Promise<number> {
  const projects = loadProjects();
  const selfUrl = readRepoUrl() ?? SELF_URL_FALLBACK;
  const nextProjects = projects.map((project) => ({ ...project }));
  const pending: string[] = [];
  let errors = 0;

  for (let index = 0; index < projects.length; index++) {
    const project = projects[index];
    const repo = parseGitHubRepoUrl(project.url);
    if (!repo) {
      console.error(`✗ ${project.id}: 无法解析 GitHub 仓库地址 ${project.url}`);
      errors++;
      continue;
    }

    const repoUrl = `https://github.com/${repo.owner}/${repo.repo}`;
    const fetched =
      repoUrl === selfUrl ? readLocalCard() : await fetchRemoteCard(repo.owner, repo.repo);

    if (fetched.status === 'missing') {
      console.warn(`- ${project.id}: ${fetched.message}（保留现有内容）`);
      continue;
    }
    if (fetched.status === 'error') {
      console.error(`✗ ${project.id}: ${fetched.message}`);
      errors++;
      continue;
    }

    const { card, errors: cardErrors } = parseProjectCard(fetched.raw);
    if (!card) {
      console.error(`✗ ${project.id}: ${PROJECT_CARD_PATH} 校验失败`);
      for (const message of cardErrors) console.error(`  - ${message}`);
      errors++;
      continue;
    }

    if (sameProjectContent(project, card)) {
      console.log(`= ${project.id}: 未变化`);
      continue;
    }

    pending.push(project.id);
    console.log(`~ ${project.id}: 项目说明有更新`);
    if (!CHECK_ONLY) nextProjects[index] = mergeProjectCard(project, card);
  }

  if (!CHECK_ONLY && pending.length > 0) {
    writeFileSync(PROJECTS_FILE, serializeProjects(nextProjects), 'utf8');
    console.log(
      `\n已同步到 src/data/projects.json：${pending.join('、')}（共 ${pending.length} 个项目）`
    );
  } else if (pending.length === 0 && errors === 0) {
    console.log('\n所有项目卡片都是最新的。');
  }

  if (CHECK_ONLY && pending.length > 0) {
    console.error(`\n以下项目卡片需要同步：${pending.join('、')}（运行 pnpm sync:projects）`);
  }

  return errors > 0 || (CHECK_ONLY && pending.length > 0) ? 1 : 0;
}

process.exitCode = await main();
