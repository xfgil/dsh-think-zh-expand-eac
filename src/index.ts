// @ts-nocheck
// Canonical server source; tsconfig.json emits this module into lib/.
/**
 * dsh-think-zh-expand-eac —— 中文思考/回复增强（含系统提示词中文化）。
 *
 * 两个职责：
 *   1. 注册固定中文语言规则 section（order -90，位于人设之前，每轮最先读到）。
 *   2. 监听 `system-prompt/assemble`，把宿主与各插件注册的**英文散文 section**
 *      就地替换成中文。工具名/参数名/路径/标识符/JSON Schema 关键字/模板变量一律保持原样。
 *
 * 汉化走两条路，先查表、查不到才找模型：
 *   A. 规则表（zh-prompt.js / zh-tools.js）—— 33 条 section 规则 + 66 条工具描述。
 *      快、准、可量、零成本，但**逐条写死**：宿主改措辞或装新插件，那段就退回英文。
 *   B. 动态兜底（zh-dynamic.js）—— 规则表没覆盖的段落交给模型翻，结果落盘缓存，
 *      同一段只翻一次。**只查缓存、绝不阻塞装配**：第一次见到某段先用英文，
 *      翻译在后台跑，下一轮才用上中文。详见 zh-dynamic.js 的模块注释。
 *
 * 安全边界：改写表里每条规则都带特征正则校验，对不上就原样保留英文原文——
 * 宿主升级改了文案时只会「漏译」，绝不会写出破损的提示词。动态那条路同样如此：
 * 译文过不了校验（丢占位符、没中文、长度离谱、带前言）就整条丢弃。
 */
import { rewriteAssembly } from './zh-prompt.js';
import { rewriteTools } from './zh-tools.js';
import { translateMessages } from './zh-inject.js';
import { TRANSLATE_SYSTEM, createDynamicTranslator, shouldTranslate } from './zh-dynamic.js';

export const name = 'dsh-think-zh-expand-eac';
// `llm` 只为动态兜底翻译服务，拿不到时插件照常工作（只是少了兜底那条路），
// 所以不写进 inject，改在 apply 里做存在性检查。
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

/**
 * 是否启用「规则表没覆盖到的段落交给模型翻」这条兜底路（默认关闭，DSH_ZH_DYNAMIC=1 开启）。
 *
 * 规则表是逐条写死的：装新插件、宿主改措辞，那段就静静退回英文，不会报错。
 * 这条兜底路补的就是这个缺口 —— 详见 zh-dynamic.js 的模块注释。
 */
const DYNAMIC_ENABLED = ZH_ENABLED && process.env.DSH_ZH_DYNAMIC === '1';

const CJK = /[\u4e00-\u9fff]/;

/**
 * 热重载防重入：模块级记住上一次挂的两个监听器。
 *
 * 2026-11-12 的教训 —— 这里原本用 `ctx.__dshThinkZhXxxHook` 标记「只挂一次」。
 * 那个写法在热重载下是**反的**：`global: true` 的监听器会随插件重载被卸载，
 * 而标记留在 ctx 上还是 true，于是新实例直接跳过注册 —— 一个监听器都不剩。
 * 表现不是报错，是提示词悄悄退回英文（只漏译，不崩），很难当场发现。
 *
 * 现在改成：每次 apply 都先把上一次的摘掉，再挂新的。热重载次数再多，
 * 存活的监听器数量恒为 1。
 */
let disposePreStep = null;
let disposeAssemble = null;

/** 动态兜底翻译器。没启用或拿不到 llm 时为 null。 */
let dynamic = null;

/** 宿主 SessionHeader.origin 明确标记子会话；parentSession 也可能是普通 fork，不能用来判断。 */
function isSubagent(agent) {
  try {
    return agent?.session?.header?.origin === 'subagent';
  } catch {
    // 旧宿主或会话尚不可读时没有可靠信号，照常汉化。
    return false;
  }
}

/** 摘掉一个 disposer，失败也不让异常冒出去。 */
function detach(disposer) {
  if (typeof disposer !== 'function') return;
  try {
    disposer();
  } catch (err) {
    // 旧监听器已经被宿主清掉时调用会抛，属于正常情况。
  }
}

/**
 * 从 agent 的模型选择里挑一个 `{ provider, model }`。
 *
 * 与 dsh-one-click-polish 的做法一致：先看会话事件里的 `model/selection` /
 * `request/header.config`，退而求其次问宿主的默认模型服务。
 * 拿不到就返回 undefined —— 宁可这轮不翻，也不要猜一个 provider 打过去。
 */
function resolveRoute(ctx, agent) {
  const isRoute = (v) => v && typeof v.provider === 'string' && typeof v.model === 'string';
  const routeOf = (v) => ({ provider: v.provider, model: v.model });
  const session = agent?.session;
  if (session !== undefined) {
    try {
      const events = session.snapshotEvents();
      for (let i = events.length - 1; i >= 0; i -= 1) {
        const event = events[i];
        if (event.type === 'model/selection' && isRoute(event.data)) return routeOf(event.data);
        if (event.type === 'request/header') {
          const cfg = event.data?.header?.config;
          if (isRoute(cfg)) return routeOf(cfg);
        }
      }
    } catch {
      // 会话恢复中可能拒绝读日志，走下面的默认模型。
    }
  }
  try {
    const fallback = ctx.get('agentDefaultModel')?.currentSelection?.();
    if (isRoute(fallback)) return routeOf(fallback);
  } catch {
    // 没有这个服务（老版本宿主）就放弃。
  }
  return undefined;
}

/**
 * 建一个翻译函数：一次只翻一段，走 `ctx.llm.stream` 收集 text-delta。
 *
 * 与主对话共用 provider/model，所以不需要额外配 key；代价是这几次调用
 * 会算进同一个账号的额度里（成本估算见 zh-dynamic.js 的 estimateCost）。
 */
function makeTranslator(ctx) {
  let route;
  return async (text) => {
    if (route === undefined) route = resolveRoute(ctx) ?? null;
    if (route === null) throw new Error('拿不到当前会话的模型，跳过');
    let out = '';
    const stream = ctx.llm.stream({
      provider: route.provider,
      model: route.model,
      messages: [{ role: 'user', content: [{ type: 'text', text }] }],
      system: TRANSLATE_SYSTEM,
    });
    for await (const chunk of stream) {
      if (chunk?.type === 'text-delta' && typeof chunk.text === 'string') out += chunk.text;
      else if (chunk?.type === 'finish' && chunk.reason?.kind === 'error') {
        throw new Error(chunk.reason?.failure?.message ?? '翻译请求失败');
      }
    }
    return out;
  };
}

/**
 * 给一条 text 走动态兜底：缓存命中就返回译文，没命中就排队并返回 null。
 */
function dynamicText(name, text, counter) {
  if (dynamic === null) return null;
  if (typeof text !== 'string' || text.length === 0) return null;
  if (CJK.test(text)) return null; // 已是中文，不动
  if (!shouldTranslate(text)) return null;
  const zh = dynamic.lookup(name, text);
  if (zh !== null) {
    counter.hit += 1;
    return zh;
  }
  dynamic.enqueue(name, text);
  counter.queued += 1;
  return null;
}

/**
 * 把动态兜底跑在一份 assembly 上：查缓存的直接换掉，查不到的下次再说。
 *
 * **只碰散文**：sections / contexts 的 `text`，工具的 `description`。
 * JSON Schema（`parameters`）、工具名、参数名一律不经过这里。
 * `complete: true` 的 section 跳过 —— 那一段是完整替换宿主提示词的，翻它等于改语义。
 */
export function applyDynamicFallback(assembly) {
  const counter = { hit: 0, queued: 0 };
  if (dynamic === null || !assembly || typeof assembly !== 'object') return counter;

  for (const entry of Array.isArray(assembly.sections) ? assembly.sections : []) {
    if (!entry || typeof entry !== 'object') continue;
    if (entry.complete === true) continue;
    const zh = dynamicText(entry.name, entry.text, counter);
    if (zh !== null) entry.text = zh;
  }

  for (const entry of Array.isArray(assembly.contexts) ? assembly.contexts : []) {
    if (!entry || typeof entry !== 'object') continue;
    const zh = dynamicText(entry.name, entry.text, counter);
    if (zh !== null) entry.text = zh;
  }

  // 工具描述：只改 description。parameters 是 JSON Schema，一个字都不动。
  for (const tool of Array.isArray(assembly.tools) ? assembly.tools : []) {
    if (!tool || typeof tool !== 'object') continue;
    const zh = dynamicText(`tool:${tool.name}`, tool.description, counter);
    if (zh !== null) tool.description = zh;
  }

  return counter;
}

export function apply(ctx) {
  ctx.systemPrompt.section({
    name: 'dsh-think-zh-eac',
    // Before the deployment persona so the instruction is read first every turn.
    order: -90,
    text: PROMPT_TEXT,
  });

  if (ZH_ENABLED) {
    // 动态兜底：用 ctx.inject(['llm']) 等 llm 服务就绪再建翻译器。
    // 不能直接摸 `ctx.llm`——没写进 inject 的服务在 cordis 里是**抛异常**的
    // （不是返回 undefined，`?.` 挡不住），摸一下整个 apply 就挂了，
    // 连带后面的汉化监听器一个都注册不上。2026-11-12 踩过这个坑。
    dynamic = null;
    if (DYNAMIC_ENABLED && typeof ctx.inject === 'function') {
      ctx.inject(['llm'], (inner) => {
        try {
          if (typeof inner.llm?.stream !== 'function') return;
          dynamic = createDynamicTranslator({
            translate: makeTranslator(inner),
            log: (msg) => ctx.logger?.info?.(`[dsh-think-zh-expand-eac] ${msg}`),
          });
          ctx.logger?.info?.('[dsh-think-zh-expand-eac] 动态兜底翻译已启用');
        } catch (e) {
          ctx.logger?.warn?.(
            '[dsh-think-zh-expand-eac] 动态兜底初始化失败（规则表照常工作）: ' + String(e?.message || e),
          );
        }
      });
    } else if (DYNAMIC_ENABLED) {
      ctx.logger?.info?.(
        '[dsh-think-zh-expand-eac] 宿主没有注入机制，动态兜底翻译不启用（规则表照常工作）',
      );
    }

    // 第二轮：那些「以 user 消息形式每步注入」的英文不存在于 system prompt 里，
    // waterfall 看不到它们 —— runtime context 抬头、时间采样行、技能清单。
    // 走 agent/pre-step：拿到本步决策之后再改写 messages。
    detach(disposePreStep);
    disposePreStep = null;
    {
      let injectLogged = false;
      try {
        disposePreStep = ctx.on(
          'agent/pre-step',
          async (payload, next) => {
            const decision = await next();
            if (isSubagent(payload?.agent)) return decision;
            if (decision === null || typeof decision !== 'object') return decision;
            if (decision.kind === 'reject' || payload?.signal?.aborted) return decision;
            try {
              const outcome = translateMessages(decision.messages, payload?.agent);
              if ((outcome.changed > 0 || outcome.dropped > 0 || outcome.added > 0) && !injectLogged) {
                injectLogged = true;
                ctx.logger?.info(
                  `[dsh-think-zh-expand-eac] 每步注入内容中文化已生效（本次改写 ${outcome.changed} 条` +
                    (outcome.dropped > 0 ? `，去重摘除 ${outcome.dropped} 条` : '') +
                    (outcome.added > 0 ? `，补中文思考锚 ${outcome.added} 条` : '') +
                    '）',
                );
              }
              // decision 自身也可能被冻结：有改动就返回一个浅拷贝。
              if (outcome.changed > 0 || outcome.dropped > 0 || outcome.added > 0) {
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

    // 防重入：先摘掉上一次挂的，再挂新的（不再是「只挂一次」）。
    // 细节与教训见文件上方 disposePreStep / disposeAssemble 的注释。
    // 双重保险：rewriteAssembly 对已含中文的文本直接跳过，重复作用也幂等。
    detach(disposeAssemble);
    disposeAssemble = null;
    {
      let logged = false;
      try {
        disposeAssemble = ctx.on(
          'system-prompt/assemble',
          async (...args) => {
            const [assembly, context] = args;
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
            // 这里不按子代理跳过：宿主 AssembleContext 只有 { scope?, signal? }，
            // 拿不到 agent（2026-12-04 核过宿主 d.ts），写 context?.agent 是死代码。
            // 而且这条链路本来就不花钱 —— rewriteAssembly / rewriteTools 是纯正则，
            // 唯一下模型的是动态兜底，它默认已关（DSH_ZH_DYNAMIC=1 才开）。
            try {
              // A：规则表（快、准、零成本）。
              const { changed, missed } = rewriteAssembly(result);
              // 工具描述是提示词里最大的一块纯英文（66 条 / 约 20K 字符）。
              // 它就在 assembly.tools 上，与 sections 同一条通路。
              const toolRes = rewriteTools(result);
              // B：规则表没打中的，走动态兜底（命中缓存的当场换，没命中的排队）。
              const dyn = applyDynamicFallback(result);
              if (!logged) {
                logged = true;
                const miss = [...missed, ...toolRes.missed.map((n) => `tool:${n}`)];
                const dynNote =
                  dynamic === null
                    ? '，动态兜底未启用'
                    : `，动态兜底命中 ${dyn.hit} 条、排队 ${dyn.queued} 条（下一轮生效）`;
                ctx.logger?.info(
                  `[dsh-think-zh-expand-eac] 系统提示词中文化已启用：本次汉化 ` +
                    `${changed.length + toolRes.changed.length} 条` +
                    `（section/context ${changed.length} + 工具描述 ${toolRes.changed.length}）` +
                    dynNote +
                    (miss.length ? `，规则表未匹配 ${miss.length} 条: ${miss.join(', ')}` : ''),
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
      (ZH_ENABLED
        ? ` + 英文提示词中文化${dynamic === null ? '；动态兜底未启用' : '；动态兜底已启用'}）`
        : '，提示词中文化已关闭）'),
  );
}
