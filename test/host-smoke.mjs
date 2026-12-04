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

test('lite 动态兜底 —— 默认、0 和其他值关闭，仅 1 开启且服从总开关', async () => {
  const savedDynamic = process.env.DSH_ZH_DYNAMIC
  const savedPrompt = process.env.DSH_ZH_PROMPT
  try {
    for (const [value, prompt, expected] of [[undefined, '1', 0], ['0', '1', 0], ['true', '1', 0], ['1', '1', 1], ['1', '0', 0]]) {
      if (value === undefined) delete process.env.DSH_ZH_DYNAMIC
      else process.env.DSH_ZH_DYNAMIC = value
      process.env.DSH_ZH_PROMPT = prompt
      const plugin = await import(`../lib/index.js?lite=${value}-${prompt}`)
      let injections = 0
      plugin.apply({
        systemPrompt: { section() {} },
        on() { return () => {} },
        inject(deps) { assert.deepEqual(deps, ['llm']); injections += 1 },
      })
      assert.equal(injections, expected, `DSH_ZH_DYNAMIC=${value}, DSH_ZH_PROMPT=${prompt}`)
    }
  } finally {
    if (savedDynamic === undefined) delete process.env.DSH_ZH_DYNAMIC
    else process.env.DSH_ZH_DYNAMIC = savedDynamic
    if (savedPrompt === undefined) delete process.env.DSH_ZH_PROMPT
    else process.env.DSH_ZH_PROMPT = savedPrompt
  }
})

test('lite 子会话 —— pre-step 跳过 origin=subagent；assemble 照常汉化（宿主不给 agent）', async () => {
  const { listeners } = boot()
  const agent = { session: { header: { origin: 'subagent' } } }
  const preStep = listeners.find((l) => l.event === 'agent/pre-step').listener
  const assemble = listeners.find((l) => l.event === 'system-prompt/assemble').listener
  const decision = { kind: 'continue', messages: [{ role: 'user', content: [{ type: 'text', text: '继续' }] }] }
  let calls = 0
  // pre-step 的 payload 带 agent，能认出来，所以子会话不挂中文思考锚（省 token 的地方就在这）。
  assert.equal(await preStep({ agent }, async () => { calls += 1; return decision }), decision)
  assert.equal(decision.messages.length, 1)
  // assemble 的第二个参数是 AssembleContext，宿主只给 { scope?, signal? }，没有 agent。
  // 所以这条路无法按子会话区分 —— 它也不该区分：纯正则替换不花 token，
  // 唯一下模型的是动态兜底，默认已关。这里锁住「照常汉化」，防止有人以为能跳过。
  const upstream = { sections: [], contexts: [] }
  const result = { sections: [{ name: 'harness:identity', text: 'You are an AI agent powered by DeepSeek Harness.' }], contexts: [], tools: [{ name: 'read', description: TOOL_EN.read }] }
  await assemble(upstream, { agent }, async () => { calls += 1; return result })
  assert.notDeepEqual(result.sections[0].text, 'You are an AI agent powered by DeepSeek Harness.', 'assemble 应照常汉化')
  assert.equal(calls, 2)
})

test('lite 未知会话 —— 缺字段、普通 fork、名称相似或读取失败仍照常汉化', async () => {
  const { listeners } = boot()
  const preStep = listeners.find((l) => l.event === 'agent/pre-step').listener
  const assemble = listeners.find((l) => l.event === 'system-prompt/assemble').listener
  for (const agent of [undefined, {}, { session: {} }, { session: { header: { parentSession: 'parent', isSeeded: true } } }, { session: { id: 'mnemon-review-123', header: { origin: 'unknown' } } }, { get session() { throw new Error('not ready') } }]) {
    const decision = { kind: 'continue', messages: [{ role: 'user', content: [{ type: 'text', text: '继续' }] }] }
    const translated = await preStep({ agent }, async () => decision)
    assert.ok(translated.messages.length > 1, '继续注入中文思考锚')
    const result = { sections: [{ name: 'harness:identity', text: 'You are an AI agent powered by DeepSeek Harness.' }], contexts: [] }
    await assemble(result, { agent }, async () => result)
    assert.match(result.sections[0].text, /[\u4e00-\u9fff]/)
  }
})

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
    // disposer 必须真的把条目从 listeners 里摘掉 —— 宿主的 on() 就是这么行为的。
    // 2026-11-12 之前这里是 `return () => {}`（空 disposer），于是「重复 apply 后
    // 存活监听器恒为一份」根本测不出来，热重载丢监听器的事故照样是绿的。
    ctx.on = (event, listener, options) => {
      const entry = { event, listener, options }
      listeners.push(entry)
      return () => {
        const at = listeners.indexOf(entry)
        if (at >= 0) listeners.splice(at, 1)
      }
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

test('拿不到 llm 服务时 apply 不炸，汉化监听器照样挂上', () => {
  // 2026-11-12 的实际事故：动态兜底里写的是
  //   `if (typeof ctx.llm?.stream === 'function')`
  // 以为可选链能兜住「没有这个服务」。但 cordis 对**没写进 inject 的服务**
  // 不是返回 undefined，是直接抛 `service llm not declared in inject` ——
  // `?.` 挡不住异常，apply 当场挂掉，后面的 agent/pre-step 与
  // system-prompt/assemble 一个都没注册上。
  //
  // 表现极其安静：不报错、不崩、插件看起来「装了」，只是提示词整体退回英文。
  // 当时靠数英文段才发现（从 3 段涨回 30 段）。
  //
  // 修法是走 ctx.inject(['llm']) 等服务就绪，不在 apply 里直接摸 ctx.llm。
  // 这条测试锁的就是那个行为：llm 拿不到 → 仍必须注册 1 个 section + 2 个监听器。
  const sections = []
  const listeners = []
  const ctx = {
    systemPrompt: {
      section(section) {
        sections.push(section)
        return () => {}
      },
    },
    // 模拟 cordis：访问未声明的服务是抛异常，不是返回 undefined。
    get llm() {
      throw new Error('service llm not declared in inject')
    },
    effect(fn) {
      return fn()
    },
    inject(deps, fn) {
      // 故意不调用 fn：模拟 llm 服务始终没就绪。
    },
    on(event, listener, options) {
      const entry = { event, listener, options }
      listeners.push(entry)
      return () => {
        const at = listeners.indexOf(entry)
        if (at >= 0) listeners.splice(at, 1)
      }
    },
    logger: { info: () => {}, warn: () => {}, error: () => {} },
  }

  assert.doesNotThrow(() => apply(ctx), 'apply 不能因为 llm 缺失而抛异常')
  assert.equal(sections.length, 1, '语言规则 section 必须照常注册')
  const events = listeners.map((entry) => entry.event).sort()
  assert.deepEqual(
    events,
    ['agent/pre-step', 'system-prompt/assemble'],
    '两个汉化监听器必须照常挂上',
  )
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

test('重复 apply 后存活的监听器恒为一份（热重载防重入）', () => {
  const { listeners, ctx } = boot()
  const count = (event) => listeners.filter((l) => l.event === event).length
  const assembleBefore = count('system-prompt/assemble')
  const preStepBefore = count('agent/pre-step')

  // 热重载 = 又 apply 一次。旧监听器由插件自己摘掉，新监听器挂上。
  // 关键是「存活数量」，不是「有没有新挂」——旧的写法只断言后者，
  // 于是漏掉了「旧监听器被宿主卸载、新实例因为 ctx 标记跳过注册」这种全灭。
  apply(ctx)
  apply(ctx)
  apply(ctx)

  assert.equal(count('system-prompt/assemble'), assembleBefore, 'system-prompt/assemble 恒为一份')
  assert.equal(count('agent/pre-step'), preStepBefore, 'agent/pre-step 恒为一份')
  assert.equal(assembleBefore, 1, 'assemble 监听本来就只有一份')
  assert.equal(preStepBefore, 1, 'pre-step 监听本来就只有一份')
})

test('热重载后旧监听器真的被摘掉（不会两份同时干活）', async () => {
  const { listeners, ctx } = boot()
  const first = listeners.find((l) => l.event === 'system-prompt/assemble')
  apply(ctx)
  const second = listeners.find((l) => l.event === 'system-prompt/assemble')

  assert.notEqual(first, second, '新实例挂的是新监听器对象')

  // 旧监听器被摘掉之后，再调它不该还有副作用；而新的必须仍然能把英文变中文。
  const upstream = {
    sections: [{ name: 'harness:identity', text: 'You are an AI agent powered by DeepSeek Harness.' }],
  }
  const result = await second.listener(upstream, {}, () => upstream)
  assert.equal(
    result.sections[0].text,
    '你是一个由 DeepSeek Harness 驱动的 AI 智能体。',
    '热重载后的监听器照常工作',
  )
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
