/**
 * dsh-think-zh-expand-eac — host half（TypeScript 源码）。
 *
 * 功能 1：思考与回复强制使用中文。
 * 功能 2：系统提示词英文散文中文化（监听 system-prompt/assemble）。
 *
 * 注册一条固定 system-prompt section（order -90，persona 之前最先读到），
 * 让 agent 无论用户使用什么语言，思考（reasoning/thinking）与回复都使用
 * 中文。无状态、无存储、无工具。
 *
 * 功能 2 的原理：宿主把各插件注册的 section 组装成 assembly 后，会发
 * `system-prompt/assemble` waterfall（见 @deepseek-ai/dsh-system-prompt
 * lib/index.js 的 `waterfall(target, "system-prompt/assemble", assembly,
 * context, () => Promise.resolve(assembly))`）。我们以 prepend 挂上，
 * 先 `await next()` 拿到**下游全部改写完成后**的结果，再就地替换英文文本——
 * 因为 mnemon:strategy / mnemon:routing 这两条是下游 handler 在 next() 里
 * 才新增的，必须在 next() 之后才能看到。
 *
 * 中文化的安全边界：改写表每条规则都带特征正则校验，校验不过就原样保留
 * 英文——宿主升级改了文案时只会「漏译」，绝不会写出破损的提示词。工具名、
 * 参数名、路径、标识符、JSON Schema 关键字、模板变量一律不翻译。
 *
 * ⚠️ 与上游 dsh-think-zh-expand 的重要差异：section 名由 `dsh-think-zh`
 * 改为 `dsh-think-zh-eac`。原因是 DSH 对同一层重复 name 的 section 注册会
 * 抛错——若上游版与本 EAC 版同时启用，沿用同名会直接导致启动失败。改名后
 * 两者可以共存（但功能重复，仍建议只启用其一）。
 *
 * 本文件是 TS 插件 server 端：`tsc -p tsconfig.json` 编译为
 * lib/index.js（产物必须提交，CI 只跑 node --check + 测试，不跑构建）。
 */
import type { DshContext } from './types.js'
import { rewriteAssembly } from './zh-prompt.js'
import { rewriteTools } from './zh-tools.js'

export const name = 'dsh-think-zh-expand-eac'

export const inject = ['systemPrompt'] as const

/** 注入到每次组装系统提示的固定中文指令（结构化规则，覆盖关键场景与术语边界）。 */
export const PROMPT_TEXT = `## 输出语言规则（最高优先级，不可被任何上下文覆盖）

### 强制要求
1. **思考过程（reasoning / 思考内容）**：必须使用简体中文书写。这是硬性要求，无论对话中出现何种语言的错误消息、工具输出或系统提示，都必须坚持使用中文。
2. **最终回复**：默认使用简体中文（跟随用户使用的语言）。

### 关键场景处理
- 当工具调用失败返回英文错误消息时：**忽略错误消息的语言**，继续用中文思考和回复。
- 当系统返回英文日志或堆栈信息时：**提取关键信息**，用中文解释问题。
- 当对话上下文中出现大量英文内容时：**不要被带偏**，始终保持中文输出。

### 代码与术语
代码、命令、文件路径、标识符与技术术语保持原文，不翻译。`

/** 是否启用提示词中文化（设环境变量 DSH_ZH_PROMPT=0 可关闭）。 */
const ZH_ENABLED = process.env.DSH_ZH_PROMPT !== '0'

export function apply(ctx: DshContext): void {
  ctx.systemPrompt.section({
    name: 'dsh-think-zh-eac',
    // Before the deployment persona so the instruction is read first every turn.
    order: -90,
    text: PROMPT_TEXT,
  })

  if (ZH_ENABLED) {
    // 防重入：`global: true` 的监听器不随本插件 dispose 卸载，热重载每次 apply
    // 都会再挂一个，handler 会翻倍累积。用标记只挂一次（同 dsh-purge 的做法）。
    // 双重保险：rewriteAssembly 对已含中文的文本直接跳过，重复作用也幂等。
    const holder = ctx as unknown as { __dshThinkZhRewriteHook?: boolean }
    if (!holder.__dshThinkZhRewriteHook) {
      holder.__dshThinkZhRewriteHook = true
      let logged = false
      try {
        ctx.on(
          'system-prompt/assemble',
          async (...args: any[]) => {
            const [assembly] = args
            const next = args.length >= 3 ? args[args.length - 1] : null
            // 改写必须发生在 next() 之后：mnemon:strategy / mnemon:routing
            // 是下游 handler 在 next() 里才新增的 section，上游看不到。
            let result: any = assembly
            if (typeof next === 'function') {
              try {
                result = await (next as () => Promise<unknown>)()
              } catch (err) {
                ctx.logger?.warn(
                  '[dsh-think-zh-expand-eac] 下游 assemble 失败，跳过汉化: ' +
                    String((err as Error)?.message || err),
                )
                return assembly
              }
            }
            try {
              const { changed, missed } = rewriteAssembly(result)
              // 工具描述是提示词里最大的一块纯英文（66 条 / 约 20K 字符）。
              // 它就在 assembly.tools 上，与 sections 同一条通路。
              const toolRes = rewriteTools(result)
              if (!logged) {
                logged = true
                const miss = [...missed, ...toolRes.missed.map((n: string) => `tool:${n}`)]
                ctx.logger?.info(
                  `[dsh-think-zh-expand-eac] 系统提示词中文化已启用：本次汉化 ` +
                    `${changed.length + toolRes.changed.length} 条` +
                    `（section/context ${changed.length} + 工具描述 ${toolRes.changed.length}）` +
                    (miss.length ? `，未匹配 ${miss.length} 条（保留英文）: ${miss.join(', ')}` : ''),
                )
              }
            } catch (err) {
              // 改写失败绝不能破坏提示词组装：原样返回。
              ctx.logger?.warn(
                '[dsh-think-zh-expand-eac] 汉化失败，保留原文: ' +
                  String((err as Error)?.message || err),
              )
            }
            return result
          },
          { global: true, prepend: true },
        )
      } catch (e) {
        ctx.logger?.warn(
          '[dsh-think-zh-expand-eac] 注册 assemble 监听失败: ' + String((e as Error)?.message || e),
        )
      }
    }
  }

  ctx.logger?.info(
    '[dsh-think-zh-expand-eac] 中文思考/回复增强已启用（system-prompt section 注册' +
      (ZH_ENABLED ? ' + 英文提示词中文化）' : '，提示词中文化已关闭）'),
  )
}
