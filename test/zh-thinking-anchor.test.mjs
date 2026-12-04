/**
 * 中文思考锚的测试：每步注入一条极短要求，压住连续调工具时的英文短思考。
 *
 * 为什么值得单独测：这条锚的失败模式全是「静默」——
 *   - 该加没加 → 英文思考照旧，没人报错
 *   - 多加几条 → 每步白烧 token，而且模型会把锚当成一轮新对话
 *   - 加在图文消息上 → 破坏附件结构
 * 三种都不会抛异常，只能靠测试钉住。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { THINKING_ANCHOR, thinkingAnchor, translateMessages, anchorDue } from '../lib/zh-inject.js'

const userText = (text) => ({
  role: 'user',
  content: [{ type: 'text', text }],
})

test('锚本身：短、含中文、点名「思考」', () => {
  assert.ok(THINKING_ANCHOR.length < 60, `锚要短，实际 ${THINKING_ANCHOR.length} 字`)
  assert.ok(THINKING_ANCHOR.includes('中文'))
  assert.ok(THINKING_ANCHOR.includes('思考'))
})

test('锚必须点明「写成句子」——只说用中文堵不住短思考滑成英文', () => {
  // 2026-11-15，白开水提「中文思考不太好使」之后补的。旧锚只说了「思考用简体
  // 中文」这个结论，漏了「想的内容是要写给人看的句子」这个动作交代，于是模型
  // 在调工具间隙冒出的一句式思考（"Let me check the asar structure."）不觉得
  // 自己违反了规矩 —— 它只是「在心里过一遍」，没在「书写」。
  assert.ok(
    THINKING_ANCHOR.includes('句子'),
    `锚要交代「写成句子」，实际：${THINKING_ANCHOR}`,
  )
})

test('锚必须把「照抄不译」说给代码/路径/报错', () => {
  // 同一轮补的：旧锚只写「保持原样」，没说这些在思考里也该原样照抄，
  // 结果出现过把 lib/index.js 转写成中文说法的情况。
  assert.ok(
    THINKING_ANCHOR.includes('照抄') || THINKING_ANCHOR.includes('不译'),
    `锚要点明原文照抄，实际：${THINKING_ANCHOR}`,
  )
  assert.ok(
    THINKING_ANCHOR.includes('代码'),
    `锚要点名代码，实际：${THINKING_ANCHOR}`,
  )
})

test('最后一条是 user 文本消息时，补一条锚', () => {
  const messages = [userText('帮我看看这个文件')]
  const anchor = thinkingAnchor(messages)
  assert.ok(anchor !== null, '应该补锚')
  assert.equal(anchor.role, 'user')
  assert.equal(anchor.content[0].text, THINKING_ANCHOR)
})

test('已经有锚就不重复加（热重载、重复调用都不能叠）', () => {
  const messages = [
    userText('开始'),
    { role: 'user', content: [{ type: 'text', text: THINKING_ANCHOR }] },
  ]
  assert.equal(thinkingAnchor(messages), null, '不能加第二遍')
})

test('工具结果轮次也要加锚（这正是需求：连续调工具时不能断）', () => {
  // 2026-11-12 的实测：短思考全是英文的那几个，恰好都出现在「一轮里连续调工具」
  // 的时候（翻 asar、找插件目录）。所以锚必须**每一步**都挂，不能只在有新
  // 用户消息的那一步挂 —— 那正是漏掉的那部分。
  const messages = [
    userText('开始'),
    { role: 'assistant', content: [{ type: 'text', text: '好' }] },
    { role: 'tool', content: [{ type: 'text', text: '结果' }] },
  ]
  const anchor = thinkingAnchor(messages)
  assert.ok(anchor !== null, '工具轮次必须也加锚，否则连着调工具时又会漂回英文')
  assert.equal(anchor.content[0].text, THINKING_ANCHOR)
})

test('图文混排的消息不碰（别破坏附件结构）', () => {
  // 锚是**新起一条**，不是往原消息里塞，所以图文消息本身不受影响。
  // 这里锁的是：锚不能把附件分片带进自己那条里。
  const messages = [
    {
      role: 'user',
      content: [
        { type: 'text', text: '看这张图' },
        { type: 'image', attachment: { attachmentId: 'sha256:abc', mediaType: 'image/png' } },
      ],
    },
  ]
  const anchor = thinkingAnchor(messages)
  assert.ok(anchor !== null, '有消息就该加锚')
  assert.equal(anchor.content.length, 1, '锚里只能有一个分片')
  assert.equal(anchor.content[0].type, 'text', '锚里不能混进附件')
  assert.equal(anchor.content[0].text, THINKING_ANCHOR)
  // 原消息一点不动。
  assert.equal(messages[0].content.length, 2, '原消息的附件必须还在')
})

test('空数组、非数组、null 都不炸', () => {
  assert.equal(thinkingAnchor([]), null, '空数组不该加')
  assert.equal(thinkingAnchor(null), null)
  assert.equal(thinkingAnchor(undefined), null)
  assert.equal(thinkingAnchor('not an array'), null)
  assert.equal(thinkingAnchor([null, 42, 'x']), null, '没有可用消息就不加')
})

test('translateMessages 会把锚一并返回，并计入 added', () => {
  const messages = [userText('继续干活')]
  const out = translateMessages(messages, undefined)
  assert.equal(out.added, 1, 'added 应记 1 条')
  assert.ok(
    out.messages.some((m) => JSON.stringify(m.content).includes(THINKING_ANCHOR)),
    '输出里必须含锚',
  )
  assert.ok(out.messages.length > messages.length, '锚是新增的一条，不是替换')
})

test('translateMessages 不改原数组（原消息是冻结的）', () => {
  const messages = [userText('原文')]
  const before = JSON.stringify(messages)
  translateMessages(messages, undefined)
  assert.equal(JSON.stringify(messages), before, '原数组必须保持不变')
})

test('锚是一条完整的 user 消息：必须带 id 和 source.kind（2026-11-12 崩轮回归）', () => {
  // 宿主 agent-loop 的 step() 直接读 `message.source.kind`（没有可选链）。
  // 只要 decision.messages 里出现一条没有 source 的消息，整轮就会抛
  // `Cannot read properties of undefined (reading 'kind')`，而且每一步重演。
  const anchor = thinkingAnchor([userText('继续')])
  assert.equal(typeof anchor.id, 'string')
  assert.ok(anchor.id.length > 0, 'id 不能为空')
  assert.equal(anchor.role, 'user')
  assert.equal(typeof anchor.source, 'object')
  assert.equal(anchor.source.kind, 'think-zh-anchor')
  assert.notEqual(anchor.source.kind, 'runtime-context', '不能冒充 runtime-context，否则会被宿主当成上下文吞掉')
})

test('纯工具轮次也加锚（同一条需求：连着调工具时不能断）', () => {
  const out = translateMessages(
    [{ role: 'tool', content: [{ type: 'text', text: '工具结果' }] }],
    undefined,
  )
  assert.equal(out.added, 1)
})

test('节拍：默认每 3 步挂一次（2026-12-03 白开水要求稀疏化）', () => {
  // 曾经是每步必挂，一轮 25 个请求就堆 25 条一模一样的注入文本。
  const agent = {}
  const due = Array.from({ length: 7 }, () => anchorDue(agent))
  assert.deepEqual(
    due,
    [true, false, false, true, false, false, true],
    `默认间隔应为 3，实际节拍：${JSON.stringify(due)}`,
  )
})

test('节拍：不同 agent 各算各的，不串扰', () => {
  const a = {}
  const b = {}
  assert.equal(anchorDue(a), true)
  assert.equal(anchorDue(a), false)
  assert.equal(anchorDue(b), true, '新 agent 的第一拍必须挂，不能继承别人的计数')
})

test('节拍：translateMessages 真的按节拍少挂，不是只在 anchorDue 里生效', () => {
  // 这条锁的是调用点：如果 translateMessages 又改回无条件 thinkingAnchor()，
  // 上面的 anchorDue 测试仍然会过，但这里会红。破坏性验证：把那一行改回
  // `const anchor = thinkingAnchor(messages)`，本测试立刻失败。
  const agent = {}
  const messages = [userText('继续')]
  const added = Array.from({ length: 6 }, () => translateMessages(messages, agent).added)
  assert.deepEqual(added, [1, 0, 0, 1, 0, 0], `实际每步 added：${JSON.stringify(added)}`)
})

test('没有 agent 时不做节流（单元测试与异常路径保持旧行为）', () => {
  const messages = [userText('继续')]
  assert.equal(translateMessages(messages, undefined).added, 1)
  assert.equal(translateMessages(messages, undefined).added, 1)
})
