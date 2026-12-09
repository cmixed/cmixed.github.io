/* 把 src/style.css 的暗色 token 注入 public/404.html。
 *
 * 404 是自带内联样式的独立页（不加载 style.css，首屏零额外请求），此前手抄了
 * 30 多个 token 与四条时段柔光；改色板得改两处，靠 color-docs.test.ts 比对兜底。
 * 现在改为构建期从唯一来源注入：改 style.css，404 自动同步。
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite-plus';
import { rootBlocks } from './css-root';

const ROOT = join(import.meta.dirname, '..');
const CSS = join(ROOT, 'src/style.css');
const PAGE = join(ROOT, 'public/404.html');

const START = '/* @color-tokens:start */';
const END = '/* @color-tokens:end */';
const DAYLIGHT = '/* @daylight-tokens */';

/** 注入到 404 的 token：色板 + 角色层，只留声明本身（去注释），再去掉弹簧曲线与字体栈。 */
function tokenText(css: string): string {
  /* 只要前两块：暗色色板 + 角色层。后面的 :root 都在 @media 里（窄屏 dock 尺寸、
     prefers-reduced-transparency 的退化面），注入 404 会把默认值直接覆盖掉。 */
  const blocks = rootBlocks(css).slice(0, 2);
  if (!blocks.length) throw new Error('inline-tokens: style.css 里找不到 :root');
  const raw = blocks
    .map((block) => block.body)
    .join('\n')
    .replace(/\/\*[\s\S]*?\*\//g, '');
  return raw
    .split(';')
    .map((decl) => decl.trim().replace(/\s*\n\s*/g, ' '))
    .filter(Boolean)
    .filter((decl) => !/^--spring-(press|scroll)\s*:/.test(decl))
    .filter((decl) => !/^--font-(mono|nav-logo)\s*:/.test(decl))
    .map((decl) => '            ' + decl + ';')
    .join('\n');
}

function daylightText(css: string): string {
  return css
    .split('\n')
    .filter((line) => line.startsWith('html[data-daylight='))
    .map((line) => '        ' + line.trim())
    .join('\n');
}

export function injectTokens(html: string): string {
  const start = html.indexOf(START);
  const end = html.indexOf(END);
  if (start < 0 || end < 0) return html;
  const css = readFileSync(CSS, 'utf8');
  const withTokens =
    html.slice(0, start + START.length) +
    '\n' +
    tokenText(css) +
    '\n            ' +
    html.slice(end);
  return withTokens.replace('        ' + DAYLIGHT, daylightText(css));
}

export function inlineTokens(): Plugin {
  return {
    name: 'inline-tokens',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if ((req.url || '').split('?')[0] !== '/404.html') return next();
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end(injectTokens(readFileSync(PAGE, 'utf8')));
      });
    },
    closeBundle() {
      const out = join(ROOT, 'dist/404.html');
      try {
        const current = readFileSync(out, 'utf8');
        const next = injectTokens(current);
        if (next !== current) writeFileSync(out, next);
      } catch {
        /* dev / 单页构建没有 dist/404.html，忽略 */
      }
    },
  };
}
