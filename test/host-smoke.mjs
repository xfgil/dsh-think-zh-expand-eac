/**
 * dsh-think-zh-expand-eac — host 半冒烟测试。
 *
 * 用 mock context 挂载插件，断言：
 *   1. system-prompt section 注册正确（语言规则）；
 *   2. system-prompt/assemble 监听注册正确（提示词中文化）；
 *   3. 无 on/无 logger 时不炸。
 * client 半是浏览器专用；其语法由 `node --check lib/client.js` 校验。
 *
 * 使用 Node 内置 test runner（无需额外依赖）：
 *   node --test test/
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply, PROMPT_TEXT, inject, name } from '../lib/index.js'
import { TOOL_EN, TOOL_ZH } from '../lib/zh-tools.js'

/** 构造 mock context 并运行 apply，返回注册的 section、监听器与日志。 */
function boot({ withOn = true, withLogger = true } = {}) {
  const sections = []
  const listeners = []
  const logs = []
  const ctx = {
    systemPrompt: {
      section(section) {
        sections.push(section)
        return () => {}
      },
    },
  }
  if (withOn) {
    ctx.on = (event, listener, options) => {
      listeners.push({ event, listener, options })
      return () => {}
    }
  }
  if (withLogger) {
    ctx.logger = {
      info: (message) => logs.push(message),
      warn: (message) => logs.push(message),
      error: (message) => logs.push(message),
    }
  }
  apply(ctx)
  return { sections, listeners, logs, ctx }
}

test('插件名与上游区分（独立包名）', () => {
  assert.equal(name, 'dsh-think-zh-expand-eac', '导出 name 为 EAC 版包名')
})

test('注册且仅注册一条 system-prompt section', () => {
  const { sections } = boot()
  assert.equal(sections.length, 1, '恰好注册一条 section')
})

test('section 使用 EAC 专名，避免与上游同名冲突', () => {
  const { sections } = boot()
  const section = sections[0]
  assert.equal(section.name, 'dsh-think-zh-eac', 'section 名为 dsh-think-zh-eac（上游为 dsh-think-zh）')
  assert.equal(section.order, -90, 'order 为 -90（persona 之前最先读到）')
  assert.equal(typeof section.text, 'string', 'section text 为字符串')
})

test('注入的中文指令覆盖关键场景', () => {
  const { sections } = boot()
  const text = sections[0].text
  assert.ok(text.includes('思考'), '覆盖思考')
  assert.ok(text.includes('中文'), '强制中文')
  assert.ok(text.includes('回复'), '覆盖回复')
  assert.ok(text.includes('错误消息'), '覆盖英文错误消息场景')
  assert.ok(text.includes('日志'), '覆盖英文日志/堆栈场景')
  assert.ok(text.includes('不翻译'), '代码/命令/路径不翻译')
  assert.ok(text.includes('最高优先级'), '声明最高优先级')
  assert.equal(text, PROMPT_TEXT, 'PROMPT_TEXT 常量与注入文本一致')
})

test('inject 声明 systemPrompt 硬依赖', () => {
  assert.ok(Array.isArray(inject), 'inject 是数组')
  assert.ok(inject.includes('systemPrompt'), '声明 systemPrompt 硬依赖')
})

test('apply 输出带 EAC 前缀的启用日志', () => {
  const { logs } = boot()
  assert.ok(logs.length >= 1, '至少一条日志')
  const enable = logs.filter((m) => m.startsWith('[dsh-think-zh-expand-eac]') && m.includes('已启用'))
  assert.ok(enable.length >= 1, '存在一条描述已启用行为的日志')
})

test('缺少 logger 时仍能注册（可选链容错）', () => {
  const { sections } = boot({ withLogger: false })
  assert.equal(sections.length, 1, '无 logger 也注册成功')
})

test('挂上 system-prompt/assemble 监听（global + prepend，且要在 next() 之后改写）', () => {
  const { listeners } = boot()
  const hook = listeners.find((l) => l.event === 'system-prompt/assemble')
  assert.ok(hook, '注册了 system-prompt/assemble 监听')
  assert.equal(hook.options?.global, true, 'global: true（跨 scope 生效）')
  assert.equal(hook.options?.prepend, true, 'prepend: true（先拿到 next）')
})

test('监听器改写 next() 之后的结果，并保留下游新增的 section', async () => {
  const { listeners } = boot()
  const hook = listeners.find((l) => l.event === 'system-prompt/assemble')
  const upstream = {
    sections: [{ name: 'harness:identity', text: 'You are an AI agent powered by DeepSeek Harness.' }],
    contexts: [],
  }
  // 模拟下游 handler：在 next() 里新增一条 section（真实情况下是 mnemon:strategy）。
  const downstream = () => ({
    sections: [...upstream.sections, { name: 'custom:downstream', text: 'Added downstream.' }],
    contexts: [],
  })
  const result = await hook.listener(upstream, { agent: undefined, scope: undefined }, downstream)

  assert.equal(
    result.sections[0].text,
    '你是一个由 DeepSeek Harness 驱动的 AI 智能体。',
    '英文身份句被汉化',
  )
  assert.equal(result.sections.length, 2, '下游在 next() 里新增的 section 未被丢弃')
  assert.equal(result.sections[1].text, 'Added downstream.', '未登记的 section 保持原样')
})

test('重复 apply 不重复挂监听（热重载防重入）', () => {
  const { listeners, ctx } = boot()
  const before = listeners.length
  apply(ctx)
  assert.equal(listeners.length, before, '第二次 apply 不再挂新监听')
})

test('下游 assemble 抛错时返回原始 assembly，不把异常抛给宿主', async () => {
  const { listeners } = boot()
  const hook = listeners.find((l) => l.event === 'system-prompt/assemble')
  const upstream = {
    sections: [{ name: 'harness:identity', text: 'You are an AI agent powered by DeepSeek Harness.' }],
  }
  const result = await hook.listener(upstream, {}, () => {
    throw new Error('boom')
  })
  assert.equal(result, upstream, '抛错时原样返回上游装配结果')
  assert.equal(
    result.sections[0].text,
    'You are an AI agent powered by DeepSeek Harness.',
    '未做半途改写',
  )
})

test('工具描述被汉化，且不就地污染宿主工具注册表', async () => {
  const { listeners } = boot()
  const hook = listeners.find((l) => l.event === 'system-prompt/assemble')
  const enDesc = TOOL_EN.read
  // 模拟宿主工具注册表里的同一份引用（真实情况下 assembly.tools 就是它）。
  const hostTool = { name: 'read', description: enDesc, parameters: { type: 'object' } }
  const upstream = { sections: [], contexts: [], tools: [hostTool] }
  const result = await hook.listener(upstream, {}, () => upstream)

  assert.equal(result.tools[0].description, TOOL_ZH.read, '描述被替换成中文')
  assert.equal(result.tools[0].parameters, hostTool.parameters, 'parameters 引用保持不变')
  assert.equal(hostTool.description, enDesc, '宿主注册表里的对象未被就地修改')
  assert.notEqual(result.tools[0], hostTool, '命中的工具对象换成了新副本')
})

test('工具描述与快照不符时保留英文（宿主升级防呆）', async () => {
  const { listeners } = boot()
  const hook = listeners.find((l) => l.event === 'system-prompt/assemble')
  const upstream = {
    sections: [],
    contexts: [],
    tools: [{ name: 'read', description: 'A brand new English description.' }],
  }
  const result = await hook.listener(upstream, {}, () => upstream)
  assert.equal(result.tools[0].description, 'A brand new English description.', '原文变了就不动它')
})

test('未登记的工具原样保留', async () => {
  const { listeners } = boot()
  const hook = listeners.find((l) => l.event === 'system-prompt/assemble')
  const upstream = {
    sections: [],
    contexts: [],
    tools: [{ name: 'some_future_tool', description: 'Unknown English text.' }],
  }
  const result = await hook.listener(upstream, {}, () => upstream)
  assert.equal(result.tools[0].description, 'Unknown English text.', '未登记工具不被改动')
})
