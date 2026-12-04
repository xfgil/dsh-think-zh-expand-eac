/**
 * zh-dynamic 的测试：占位符保护、该不该翻、译文校验、缓存读写、队列去重。
 *
 * 这个文件存在的理由是**静默失败**：这条兜底路的每个失败模式都是
 * 「悄悄退回英文」，不抛异常、不影响装配、日志里只有一行 warn。
 * 没有测试的话，等发现的时候已经在英文里泡了几天。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  MAX_ENTRIES,
  TRANSLATE_SYSTEM,
  acceptTranslation,
  createDynamicTranslator,
  defaultCachePath,
  estimateCost,
  keyOf,
  maskProtected,
  readCache,
  shouldTranslate,
  unmaskProtected,
  writeCache,
} from '../lib/zh-dynamic.js';

const tmp = () => {
  const dir = mkdtempSync(join(tmpdir(), 'zh-dyn-'));
  return { dir, path: join(dir, 'cache.json'), cleanup: () => rmSync(dir, { recursive: true, force: true }) };
};

test('maskProtected —— 代码块、行内代码、模板变量、路径、标识符都要挖出来', () => {
  const text = [
    'Read the file at C:\\Users\\x\\notes.md before editing.',
    'Run `pnpm install --frozen-lockfile` in the workspace.',
    'The model {{model}} receives {{cwd}} as context.',
    'Call getUserName() and set default_value first.',
    'See https://example.com/docs for more.',
  ].join('\n');
  const { masked, tokens } = maskProtected(text);
  assert.ok(tokens.length >= 7, `应该至少挖出 7 段，实际 ${tokens.length}`);
  assert.ok(!masked.includes('pnpm install'), '行内代码没被挖走');
  assert.ok(!masked.includes('{{model}}'), '模板变量没被挖走');
  assert.ok(!masked.includes('C:\\Users'), 'Windows 路径没被挖走');
  assert.ok(!masked.includes('https://'), 'URL 没被挖走');
  assert.ok(masked.includes('%%T0%%'), '占位符没写进去');
});

test('unmaskProtected —— 正常往返必须一字不差地还原', () => {
  const text = 'Use `read` to open C:\\a\\b.txt then call foo() with {{model}}.';
  const { masked, tokens } = maskProtected(text);
  const back = unmaskProtected(masked, tokens);
  assert.equal(back, text);
});

test('unmaskProtected —— 模型吞掉一个占位符就整条作废（返回 null）', () => {
  const text = 'Use `read` to open the file, then continue.';
  const { masked, tokens } = maskProtected(text);
  // 模拟模型把代码挖掉不还。
  const broken = masked.replace('%%T0%%', '');
  assert.equal(unmaskProtected(broken, tokens), null);
});

test('unmaskProtected —— 模型自己编了新占位符也作废', () => {
  const text = 'Use `read` to open the file, then continue.';
  const { masked, tokens } = maskProtected(text);
  const invented = `${masked} 另外 %%T99%% 也要。`;
  assert.equal(unmaskProtected(invented, tokens), null);
});

test('shouldTranslate —— 中文、太短、纯代码、纯标识符都不翻', () => {
  assert.equal(shouldTranslate('这已经是一段中文了，不需要翻译，长度也够。'), false, '中文不该翻');
  assert.equal(shouldTranslate('short text'), false, '太短不该翻');
  assert.equal(shouldTranslate('{"a": 1, "b": 2, "c": 3, "d": 4, "e": 5}'), false, 'JSON 不该翻');
  assert.equal(shouldTranslate('snake_case camelCase UPPER_CASE another_identifier'), false, '纯标识符不该翻');
  assert.equal(shouldTranslate(null), false);
  assert.equal(shouldTranslate(42), false);
});

test('shouldTranslate —— 真正的英文散文要翻', () => {
  const prose =
    'This tool reads the contents of a file and returns it as text. Use it when you need to inspect the source before editing.';
  assert.equal(shouldTranslate(prose), true);
});

test('shouldTranslate —— 主要是代码、自然语言很少的段落不翻', () => {
  const mostlyCode = ['```js', ...Array.from({ length: 30 }, (_, i) => `const value${i} = getValue${i}();`), '```'].join('\n');
  assert.equal(shouldTranslate(mostlyCode), false);
});

test('acceptTranslation —— 正常译文通过', () => {
  const en = 'This tool reads the contents of a file and returns it as plain text for inspection before editing.';
  const zh = '这个工具读取文件内容并以纯文本返回，供编辑前检查使用。';
  assert.equal(acceptTranslation(en, zh), true);
});

test('acceptTranslation —— 没中文、空、带前言、长度离谱，一律拒绝', () => {
  const en = 'This tool reads the contents of a file and returns it as plain text for inspection before editing.';
  assert.equal(acceptTranslation(en, ''), false, '空');
  assert.equal(acceptTranslation(en, 'This tool reads files.'), false, '还是英文');
  assert.equal(acceptTranslation(en, '好的，以下是翻译：这个工具读取文件内容。'), false, '带前言');
  assert.equal(acceptTranslation(en, '读。'), false, '太短，疑截断');
  assert.equal(acceptTranslation(en, '这'.repeat(en.length * 4)), false, '太长，疑胡写');
  assert.equal(acceptTranslation(en, null), false);
});

test('keyOf —— 同名不同文、同文不同名，hash 都要不同', () => {
  assert.notEqual(keyOf('a', 'text'), keyOf('a', 'text2'));
  assert.notEqual(keyOf('a', 'text'), keyOf('b', 'text'));
  assert.equal(keyOf('a', 'text'), keyOf('a', 'text'), '同输入必须稳定');
});

test('缓存读写 —— 往返一致，坏文件当空处理不抛', () => {
  const { path, cleanup } = tmp();
  try {
    assert.deepEqual(readCache(path).entries, {}, '文件不存在时给空表');
    const cache = { version: 1, entries: { k1: { zh: '中文', at: 1, name: 'n' } } };
    writeCache(cache, path);
    assert.deepEqual(readCache(path).entries, cache.entries);
    writeFileSync(path, '{ 这不是合法 JSON', 'utf8');
    assert.deepEqual(readCache(path).entries, {}, '坏文件必须降级成空表');
  } finally {
    cleanup();
  }
});

test('缓存淘汰 —— 超上限按 at 留最新的', () => {
  const { path, cleanup } = tmp();
  try {
    const entries = {};
    // MAX_ENTRIES + 5 条，最旧的 at 最小。
    for (let i = 0; i < MAX_ENTRIES + 5; i += 1) {
      entries[`k${i}`] = { zh: `中文${i}`, at: i, name: 'n' };
    }
    writeCache({ version: 1, entries }, path);
    const after = readCache(path).entries;
    assert.equal(Object.keys(after).length, MAX_ENTRIES, '应该正好留下上限条数');
    assert.equal(after.k0, undefined, '最旧的应该被淘汰');
    assert.ok(after[`k${MAX_ENTRIES + 4}`], '最新的必须还在');
  } finally {
    cleanup();
  }
});

test('createDynamicTranslator —— 命中缓存直接返回，不下队列', async () => {
  const { path, cleanup } = tmp();
  try {
    const text = 'This tool reads a file and returns its contents as text for you to inspect before editing it.';
    const key = keyOf('tool:x', text);
    writeCache({ version: 1, entries: { [key]: { zh: '（缓存里的中文）', at: 1, name: 'tool:x' } } }, path);
    let calls = 0;
    const dyn = createDynamicTranslator({ path, translate: async () => { calls += 1; return '（现翻）'; } });
    assert.equal(dyn.lookup('tool:x', text), '（缓存里的中文）');
    await dyn.drain();
    assert.equal(calls, 0, '命中缓存不该调模型');
  } finally {
    cleanup();
  }
});

test('createDynamicTranslator —— 没命中就排队，翻完写盘，下次能查到', async () => {
  const { path, cleanup } = tmp();
  try {
    const text = 'This tool reads a file and returns its contents as text for you to inspect before editing it.';
    const dyn = createDynamicTranslator({
      path,
      translate: async () => '这个工具读取文件内容，返回文本供你在编辑前查看。',
    });
    assert.equal(dyn.lookup('tool:x', text), null, '第一次查不到');
    dyn.enqueue('tool:x', text);
    await dyn.drain();
    assert.ok(dyn.lookup('tool:x', text)?.includes('读取文件'), '翻完应该能查到');
    // 落盘了：新建一个实例也能读到。
    const again = createDynamicTranslator({ path });
    assert.ok(again.lookup('tool:x', text)?.includes('读取文件'), '必须落盘，不能只留在内存');
  } finally {
    cleanup();
  }
});

test('createDynamicTranslator —— 同一段重复 enqueue 只翻一次', async () => {
  const { path, cleanup } = tmp();
  try {
    const text = 'This tool reads a file and returns its contents as text for you to inspect before editing it.';
    let calls = 0;
    const dyn = createDynamicTranslator({
      path,
      translate: async () => { calls += 1; return '这个工具读取文件内容，返回文本供你在编辑前查看。'; },
    });
    dyn.enqueue('tool:x', text);
    dyn.enqueue('tool:x', text);
    dyn.enqueue('tool:x', text);
    await dyn.drain();
    assert.equal(calls, 1, `重复排队应该合并成一次，实际调了 ${calls} 次`);
  } finally {
    cleanup();
  }
});

test('createDynamicTranslator —— 译文不过校验就不写盘，下次还会重试', async () => {
  const { path, cleanup } = tmp();
  try {
    const text = 'This tool reads a file and returns its contents as text for you to inspect before editing it.';
    const dyn = createDynamicTranslator({ path, translate: async () => '好的，以下是翻译：这是个工具。' });
    dyn.enqueue('tool:x', text);
    await dyn.drain();
    assert.equal(dyn.lookup('tool:x', text), null, '带前言的译文不能入库');
    assert.equal(dyn.stats().failed, 1);
  } finally {
    cleanup();
  }
});

test('createDynamicTranslator —— 翻译抛错只记失败，不冒泡', async () => {
  const { path, cleanup } = tmp();
  try {
    const text = 'This tool reads a file and returns its contents as text for you to inspect before editing it.';
    const dyn = createDynamicTranslator({ path, translate: async () => { throw new Error('模型挂了'); } });
    dyn.enqueue('tool:x', text);
    await dyn.drain(); // 不该抛
    assert.equal(dyn.lookup('tool:x', text), null);
    assert.equal(dyn.stats().failed, 1);
  } finally {
    cleanup();
  }
});

test('createDynamicTranslator —— enabled:false 时完全不工作', async () => {
  const { path, cleanup } = tmp();
  try {
    const text = 'This tool reads a file and returns its contents as text for you to inspect before editing it.';
    let calls = 0;
    const dyn = createDynamicTranslator({ path, enabled: false, translate: async () => { calls += 1; return '中文'; } });
    assert.equal(dyn.lookup('tool:x', text), null);
    dyn.enqueue('tool:x', text);
    await dyn.drain();
    assert.equal(calls, 0);
  } finally {
    cleanup();
  }
});

test('estimateCost —— 成本随文本长度增长，且给出输入/输出拆分', () => {
  const small = estimateCost(['a'.repeat(100)]);
  const big = estimateCost(['a'.repeat(1000)]);
  assert.ok(big.totalTokens > small.totalTokens);
  assert.ok(small.inputTokens > 0 && small.outputTokens > 0);
  assert.equal(small.totalTokens, small.inputTokens + small.outputTokens);
});

test('defaultCachePath —— 落在 ~/.dsh 下，文件名叫 zh-prompt-cache.json', () => {
  assert.ok(defaultCachePath().endsWith(join('.dsh', 'zh-prompt-cache.json')));
});

test('TRANSLATE_SYSTEM —— 必须明确要求保留占位符、只输出译文', () => {
  assert.ok(TRANSLATE_SYSTEM.includes('%%T0%%'), '要示范占位符形态');
  assert.ok(TRANSLATE_SYSTEM.includes('只输出译文'));
  assert.ok(TRANSLATE_SYSTEM.includes('不要任何前言'));
});

test('lite keyOf —— 只合并空白和指定维护措辞，其他文字及 name 保持区分', () => {
  const canonical = keyOf('deployment:persona-prefix', '开始 审查 本次处理');
  for (const review of ['巡检', '检视', '审阅', '审核', '检查', '巡查', '审查', '查阅']) {
    for (const pass of ['处理', '遍历', '轮次', '通过']) {
      assert.equal(keyOf('deployment:persona-prefix', ` \t开始\u3000\n${review}  本次${pass}\r\n`), canonical);
    }
  }
  assert.notEqual(keyOf('deployment:persona-prefix', '开始 审查 下次处理'), canonical);
  assert.notEqual(keyOf('other', '开始 审查 本次处理'), canonical);
  assert.notEqual(keyOf('deployment:persona-prefix', '开始 审查 本次处理。'), canonical);
});

test('lite 缓存 —— 变体共用 pending、落盘和 lookup，src/zh/送翻文本保留原样', async () => {
  const { path, cleanup } = tmp();
  try {
    const name = 'deployment:persona-prefix';
    const text = ' \t开始\u3000巡检 本次遍历，保留其他文字和标点。\n';
    const variant = '开始 审阅 本次轮次，保留其他文字和标点。';
    const zh = '  开始检查本次通过，保留其他文字和标点。\n';
    const seen = [];
    const dyn = createDynamicTranslator({ path, translate: async (input) => { seen.push(input); return zh; } });
    dyn.enqueue(name, text);
    dyn.enqueue(name, variant);
    await dyn.drain();
    assert.deepEqual(seen, [text]);
    assert.equal(dyn.lookup(name, variant), zh);
    dyn.enqueue(name, variant);
    await dyn.drain();
    assert.equal(seen.length, 1);
    const entries = readCache(path).entries;
    assert.equal(Object.keys(entries).length, 1);
    assert.equal(entries[keyOf(name, variant)].src, text);
    assert.equal(entries[keyOf(name, variant)].zh, zh);
    assert.equal(createDynamicTranslator({ path }).lookup(name, variant), zh);
  } finally {
    cleanup();
  }
});
