/**
 * 从 style.css 里取出 `:root` 块的共享工具。
 *
 * 三个脚本都要读同一份 token，但各自只关心不同部分：
 *   - inline-tokens  取前两块（暗色色板 + 角色层）注入 404；
 *   - og-image       取第一块（暗色 token）渲染分享卡；
 *   - build-color-docs 自己按 token 分组生成文档，不直接用这里的块。
 *
 * 之前 inline-tokens 用花括号深度匹配，og-image 却用 `indexOf('\n}')`；
 * 后者在块内出现嵌套结构时会截断。这里统一按花括号深度配对，块内容只返回
 * 大括号内的声明，调用方自己决定是否补回 `:root {}`。
 */
export interface CssRootBlock {
  /** `:root {` 与最后一个 `}` 之间的原文（不含两端）。 */
  body: string;
}

/**
 * 找到 CSS 里所有 `:root { ... }` 块。
 * 注释里的 `:root {` 也会被当作起始标记 —— style.css 的注释里没有这种写法，
 * 这里不做词法分析，保持零依赖。
 */
export function rootBlocks(css: string): CssRootBlock[] {
  const blocks: CssRootBlock[] = [];
  let from = 0;

  for (;;) {
    const open = css.indexOf(':root {', from);
    if (open < 0) break;

    const start = open + ':root {'.length;
    let depth = 0;
    let k = start;
    let closed = false;

    for (; k < css.length; k += 1) {
      if (css[k] === '{') depth += 1;
      else if (css[k] === '}') {
        if (depth === 0) {
          blocks.push({ body: css.slice(start, k) });
          closed = true;
          break;
        }
        depth -= 1;
      }
    }

    // 没闭合的块直接忽略；调用方按“没有找到 :root”处理
    if (!closed) break;
    from = k + 1;
  }

  return blocks;
}

/** 取第一块并补回 `:root {}`，给 og-image 这类需要直接塞进 HTML 的调用方。 */
export function firstRootBlock(css: string): string {
  const block = rootBlocks(css)[0];
  if (!block) throw new Error('style.css 里找不到 :root 块');
  return `:root {${block.body}}`;
}
