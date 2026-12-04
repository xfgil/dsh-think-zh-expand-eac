/**
 * dsh-think-zh-expand-eac —— 中文思考/回复增强（含系统提示词中文化）。
 *
 * 两个职责：
 *   1. 注册固定中文语言规则 section（order -90，位于人设之前，每轮最先读到）。
 *   2. 监听 `system-prompt/assemble`，把宿主与各插件注册的**英文散文 section**
 *      就地替换成中文。工具名/参数名/路径/标识符/JSON Schema 关键字/模板变量一律保持原样。
 *
 * 安全边界：改写表里每条规则都带特征正则校验，对不上就原样保留英文原文——
 * 宿主升级改了文案时只会「漏译」，绝不会写出破损的提示词。
 */
import { rewriteAssembly } from './zh-prompt.js';
import { rewriteTools } from './zh-tools.js';
import { translateMessages } from './zh-inject.js';

export const name = 'dsh-think-zh-expand-eac';
export const inject = ['systemPrompt'];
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
代码、命令、文件路径、标识符与技术术语保持原文，不翻译。`;

/** 是否启用提示词中文化（设 DSH_ZH_PROMPT=0 可关闭）。 */
const ZH_ENABLED = process.env.DSH_ZH_PROMPT !== '0';

export function apply(ctx) {
  ctx.systemPrompt.section({
    name: 'dsh-think-zh-eac',
    // Before the deployment persona so the instruction is read first every turn.
    order: -90,
    text: PROMPT_TEXT,
  });

  if (ZH_ENABLED) {
    // 第二轮：那些「以 user 消息形式每步注入」的英文不存在于 system prompt 里，
    // waterfall 看不到它们 —— runtime context 抬头、时间采样行、技能清单。
    // 走 agent/pre-step：拿到本步决策之后再改写 messages。
    if (!ctx.__dshThinkZhInjectHook) {
      ctx.__dshThinkZhInjectHook = true;
      let injectLogged = false;
      try {
        ctx.on(
          'agent/pre-step',
          async (payload, next) => {
            const decision = await next();
            if (decision === null || typeof decision !== 'object') return decision;
            if (decision.kind === 'reject' || payload?.signal?.aborted) return decision;
            try {
              const outcome = translateMessages(decision.messages, payload?.agent);
              if ((outcome.changed > 0 || outcome.dropped > 0) && !injectLogged) {
                injectLogged = true;
                ctx.logger?.info(
                  `[dsh-think-zh-expand-eac] 每步注入内容中文化已生效（本次改写 ${outcome.changed} 条` +
                    (outcome.dropped > 0 ? `，去重摘除 ${outcome.dropped} 条` : '') +
                    '）',
                );
              }
              // decision 自身也可能被冻结：有改动就返回一个浅拷贝。
              if (outcome.changed > 0 || outcome.dropped > 0) {
                return { ...decision, messages: outcome.messages };
              }
            } catch (err) {
              ctx.logger?.warn(
                '[dsh-think-zh-expand-eac] 注入内容汉化失败，保留原文: ' + String(err?.message || err),
              );
            }
            return decision;
          },
          // prepend 必须为 true：本 handler 要拿到「所有注入者都追加完之后」的
          // 最终 decision。挂在链头、先 await next() 才能看到 time-context
          // （同样 prepend）与技能清单等下游产物。
          { global: true, prepend: true },
        );
      } catch (e) {
        ctx.logger?.warn(
          '[dsh-think-zh-expand-eac] 注册 agent/pre-step 失败: ' + String(e?.message || e),
        );
      }
    }

    // 防重入：`global: true` 的监听器不随本插件 dispose 卸载，热重载每次 apply
    // 都会再挂一个，handler 会翻倍累积。用标记只挂一次（同 dsh-purge 的做法）。
    // 双重保险：rewriteAssembly 对已含中文的文本直接跳过，重复作用也幂等。
    if (!ctx.__dshThinkZhRewriteHook) {
      ctx.__dshThinkZhRewriteHook = true;
      let logged = false;
      try {
        ctx.on(
          'system-prompt/assemble',
          async (...args) => {
            const [assembly] = args;
            const next = args.length >= 3 ? args[args.length - 1] : null;
            // 改写必须发生在 next() 之后：mnemon:strategy / mnemon:routing
            // 是下游 handler 在 next() 里才新增的 section，上游看不到。
            let result = assembly;
            if (typeof next === 'function') {
              try {
                result = await next();
              } catch (err) {
                ctx.logger?.warn(
                  '[dsh-think-zh-expand-eac] 下游 assemble 失败，跳过汉化: ' + String(err?.message || err),
                );
                return assembly;
              }
            }
            try {
              const { changed, missed } = rewriteAssembly(result);
              // 工具描述是提示词里最大的一块纯英文（66 条 / 约 20K 字符）。
              // 它就在 assembly.tools 上，与 sections 同一条通路。
              const toolRes = rewriteTools(result);
              if (!logged) {
                logged = true;
                const miss = [...missed, ...toolRes.missed.map((n) => `tool:${n}`)];
                ctx.logger?.info(
                  `[dsh-think-zh-expand-eac] 系统提示词中文化已启用：本次汉化 ` +
                    `${changed.length + toolRes.changed.length} 条` +
                    `（section/context ${changed.length} + 工具描述 ${toolRes.changed.length}）` +
                    (miss.length ? `，未匹配 ${miss.length} 条（保留英文）: ${miss.join(', ')}` : ''),
                );
              }
            } catch (err) {
              // 改写失败绝不能破坏提示词组装：原样返回。
              ctx.logger?.warn(
                '[dsh-think-zh-expand-eac] 汉化失败，保留原文: ' + String(err?.message || err),
              );
            }
            return result;
          },
          { global: true, prepend: true },
        );
      } catch (e) {
        ctx.logger?.warn('[dsh-think-zh-expand-eac] 注册 assemble 监听失败: ' + String(e?.message || e));
      }
    }
  }

  ctx.logger?.info(
    '[dsh-think-zh-expand-eac] 中文思考/回复增强已启用（system-prompt section 注册' +
      (ZH_ENABLED ? ' + 英文提示词中文化）' : '，提示词中文化已关闭）'),
  );
}
