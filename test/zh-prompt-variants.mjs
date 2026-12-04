/**
 * zh-prompt 的「文案变体」回归测试。
 *
 * 为什么单独一个文件：宿主升级会改提示词措辞，改写规则靠特征正则匹配，
 * 对不上时 translateSection 静默返回 null（保留英文）——不会报错，
 * 只会让某一段悄悄退回英文。这种退化没有测试就永远发现不了。
 *
 * 本文件锁三类东西：
 *   1. 同一 section 名下的多版本文案（长短两版 edit 规则）。
 *   2. 名字跟着配置走的 section（tool:subagent_* 归一）。
 *   3. 反例：不认识的名字 / 对不上的文案必须返回 null，绝不瞎翻。
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { translateSection } from '../lib/zh-prompt.js';

const CJK = /[\u4e00-\u9fff]/;

/** 断言：翻出来了，且结果里真有中文。 */
const assertTranslated = (name, text, label) => {
  const out = translateSection(name, text);
  assert.notEqual(out, null, `${label}（${name}）应当被翻译，实际返回 null`);
  assert.match(out, CJK, `${label}（${name}）的译文里没有中文`);
  return out;
};

test('tool:edit —— 长短两版文案都要中文化', () => {
  // 0.2.1 及更早：前半句还在。
  const long = assertTranslated(
    'tool:edit',
    'Read a file before editing it (the default fs-observation-policy requires it), ' +
      'unless you just created or edited it in this session.',
    '长版',
  );
  assert.match(long, /fs-observation-policy/, '术语必须原样保留');

  // 0.2.2：前半句被宿主删掉，只剩「除非」。规则表若只写长版，这条会漏译。
  const short = assertTranslated(
    'tool:edit',
    'Read a file before editing it unless you just created or edited it in this session.',
    '短版',
  );
  assert.ok(!short.startsWith('Read a file'), '短版不该原样返回英文');
});

test('tool:subagent_* —— 名字跟着 toolName 走，都要归一到同一张规则表', () => {
  const text =
    'Start independent delegations with `subagent` or `subagent_fork` together in one assistant message ' +
    'and continue useful work while they run. When only waiting for their results remains, end your turn ' +
    'instead of sleeping or polling; the next result starts a new turn.';

  for (const name of ['tool:subagent', 'tool:subagent_codex', 'tool:subagent_claude_code']) {
    const out = assertTranslated(name, text, name);
    assert.match(out, /subagent/, '工具名必须原样保留');
    assert.match(out, /subagent_fork/, '内联的工具名列表要跟着捕获组一起走');
  }

  // fork 有自己的老文案，不能被归一规则吞掉。
  const fork = assertTranslated(
    'tool:subagent_fork',
    'Start independent subagent_fork delegations together in one assistant message.',
    'tool:subagent_fork 老文案',
  );
  assert.match(fork, /subagent_fork/);
});

test('mnemon:snapshot-history —— 快照前言要中文化', () => {
  const out = assertTranslated(
    'mnemon:snapshot-history',
    'Mnemon memory snapshots are complete projections in chronological order. The latest snapshot ' +
      'supersedes earlier snapshots as the current projected state; do not treat older versions as ' +
      'additional current facts or authority. Absence may reflect filtering or projection budgets and ' +
      'does not imply deletion from storage.',
    'snapshot 前言',
  );
  assert.match(out, /Mnemon/, '专有名词保留');
});

test('反例：不认识的 section 名与对不上的文案必须返回 null', () => {
  const unrelated = 'Completely unrelated English sentence that should never be touched.';

  assert.equal(translateSection('tool:totally-unknown', unrelated), null, '未登记的 section 名');
  assert.equal(translateSection('mnemon:snapshot-history', unrelated), null, '名字对但文案对不上');
  assert.equal(translateSection('tool:edit', unrelated), null, 'edit 的规则不该误吞别的文案');
});

test('已经是中文的文本不再处理（幂等，热重载安全）', () => {
  const zh = '编辑文件之前先读取它，除非你刚才在本会话中创建或编辑过它。';
  assert.equal(translateSection('tool:edit', zh), null, '已中文的文本应原样跳过');
});

test('空值与非字符串输入不炸', () => {
  for (const bad of ['', null, undefined, 42, {}, []]) {
    assert.equal(translateSection('tool:edit', bad), null, `输入 ${JSON.stringify(bad)} 应返回 null`);
  }
});
