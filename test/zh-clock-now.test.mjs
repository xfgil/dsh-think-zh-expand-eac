/**
 * 会话时钟行里「现在几点」的汉化测试。
 *
 * 背景（2026-11-16）：白开水问「授时插件是不是忘记授年月日了」。查下来
 * `dsh-session-clock` 每轮注入的那行**只有相对时长**（`previous user message
 * 5s ago`），一个日期都没有；工具返回值里才有完整时间戳。所以在插件侧给
 * 时钟行补了 `now <ISO>` 这个 clause，本插件负责把它摊平成中文。
 *
 * 这条测试钉的是「英文原样漏进中文提示词」这个失败模式 —— 它不报错、
 * 不影响功能，只是让模型多读一串 `2026-11-16T19:14:26+08:00[Asia/Shanghai]`。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { translateInjectedText } from '../lib/zh-inject.js';

const ISO = '2026-11-16T19:14:26+08:00[Asia/Shanghai]';

test('时钟行的 now 子句要变成中文的「现在 …」', () => {
  const en = `Session clock for session-abc: now ${ISO}; previous user message 5s ago, turn 23.`;
  const zh = translateInjectedText(en);

  assert.ok(zh.includes('会话时钟（session-abc）'), `抬头没中文：${zh}`);
  assert.ok(zh.includes('现在 2026-11-16 19:14:26'), `日期没摊平：${zh}`);
  assert.ok(zh.includes('（Asia/Shanghai）'), `时区丢了吗：${zh}`);
  assert.ok(!zh.includes('2026-11-16T19:14:26'), `ISO 的 T 还在：${zh}`);
  assert.ok(!zh.includes('+08:00'), `时区偏移还在：${zh}`);
  assert.ok(zh.includes('距上一条用户消息：5s 前'), `相对时长没中文：${zh}`);
});

test('没有会话 id 的时钟行也要处理（includeSessionId: false）', () => {
  const en = `Session clock: now ${ISO}; previous user message 5s ago.`;
  const zh = translateInjectedText(en);
  assert.ok(zh.startsWith('会话时钟：'), `抬头变了：${zh}`);
  assert.ok(zh.includes('现在 2026-11-16 19:14:26'), `日期没摊平：${zh}`);
});

test('只有 now、没有别的子句时也要出中文', () => {
  const en = `Session clock for s1: now ${ISO}.`;
  const zh = translateInjectedText(en);
  assert.ok(zh.includes('现在 2026-11-16'), `纯时间戳行漏了：${zh}`);
  assert.ok(!zh.includes('now '), `英文 now 还在：${zh}`);
});

test('旧格式（没有 now 子句）保持原行为，不回归', () => {
  const en = 'Session clock for s1: previous user message 1m 2s ago, turn 3.';
  const zh = translateInjectedText(en);
  assert.equal(zh, '会话时钟（s1）：距上一条用户消息：1m 2s 前，第 3 轮。');
});

test('认不出的时间串不吞掉，原样保留（宁可难看也不能丢时间）', () => {
  const en = 'Session clock for s1: now 明天下午; previous user message 5s ago.';
  const zh = translateInjectedText(en);
  assert.ok(zh.includes('明天下午'), `认不出的值被吞了：${zh}`);
});

test('已经中文化的时钟行不再变（幂等）', () => {
  const zh = '会话时钟（s1）：现在 2026-11-16 19:14:26（Asia/Shanghai）；距上一条用户消息：5s 前，第 3 轮。';
  assert.equal(translateInjectedText(zh), zh);
});

// ── 以下是 2026-11-16 自查补的边界：空值、无偏移、毫秒/Z、乱码 ──────────────

test('now 后面为空时不能把英文 now 漏进中文行', () => {
  const zh = translateInjectedText('Session clock for s1: now ; previous user message 5s ago.');
  assert.ok(!/\bnow\b/.test(zh), `英文 now 漏出来了：${zh}`);
  assert.ok(zh.includes('（时间未取到）'), `空值没给出说明：${zh}`);
});

test('带毫秒与 Z 的变体也要摊平（原来整条漏成 ISO）', () => {
  const zh = translateInjectedText(
    'Session clock for s1: now 2026-11-16T19:14:26.123Z; previous user message 5s ago.',
  );
  assert.ok(zh.includes('现在 2026-11-16 19:14:26'), `毫秒没处理：${zh}`);
  assert.ok(zh.includes('（UTC）'), `Z 没记成 UTC：${zh}`);
  assert.ok(!zh.includes('T19:14:26'), `ISO 原样漏出：${zh}`);
});

test('只有偏移量、没有方括号 IANA 名时用偏移量兜', () => {
  const zh = translateInjectedText(
    'Session clock for s1: now 2026-11-16T19:14:26+08:00; previous user message 5s ago.',
  );
  assert.ok(zh.includes('现在 2026-11-16 19:14:26'), `没摊平：${zh}`);
  assert.ok(zh.includes('（+08:00）'), `偏移量没保留：${zh}`);
});

test('认不出的 now 值不崩、不吞、不丢其它子句', () => {
  const zh = translateInjectedText('Session clock for s1: now 乱码; previous user message 5s ago.');
  assert.ok(zh.includes('乱码'), `值被吞了：${zh}`);
  assert.ok(zh.includes('距上一条用户消息：5s 前'), `其它子句被带走了：${zh}`);
});

test('没有 now 子句的老格式不受影响（别的子句照常出中文）', () => {
  const zh = translateInjectedText('Session clock for s1: previous user message 5s ago, turn 7.');
  assert.equal(zh, '会话时钟（s1）：距上一条用户消息：5s 前，第 7 轮。');
});
