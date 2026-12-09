import { describe, expect, it } from 'vite-plus/test';
import { firstRootBlock, rootBlocks } from '../../scripts/css-root';

describe('CSS :root 块提取', () => {
  it('按花括号深度配对，嵌套块不会截断', () => {
    const css = ':root { --a: 1; @media (x) { --b: 2; } }\n:root { --c: 3; }';
    const blocks = rootBlocks(css);
    expect(blocks).toHaveLength(2);
    expect(blocks[0].body).toContain('@media (x) { --b: 2; }');
    expect(blocks[1].body.trim()).toBe('--c: 3;');
  });

  it('忽略未闭合的 :root，不把后续内容吞进去', () => {
    expect(rootBlocks(':root { --a: 1;')).toEqual([]);
  });

  it('firstRootBlock 补回 :root 包裹', () => {
    expect(firstRootBlock(':root { --a: 1; }')).toBe(':root { --a: 1; }');
  });
});
