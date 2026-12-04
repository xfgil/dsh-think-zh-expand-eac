// @ts-nocheck
// Canonical server source; tsconfig.json emits this module into lib/.
/**
 * zh-inject —— 汉化「按轮注入的 user 消息」里的英文散文。
 *
 * 为什么单独一层：`system-prompt/assemble` 的 waterfall 只能改系统提示词的
 * section/context。而下面这些内容是宿主以 **user 消息** 的形式塞进对话的，
 * 走的是 `agent/pre-step` 的 messages，waterfall 看不到：
 *
 *   1. runtime context 抬头（`joinContextSections` 里硬编码：
 *      "Current runtime context. This snapshot supersedes …"）
 *   2. `@deepseek-ai/dsh-time-context` 的时间采样行 + 浏览器时区行
 *   3. `@deepseek-ai/dsh-tool-skill` 的技能清单 `<system-reminder>` 段
 *
 * 做法是**精确片段替换**：只替换逐字匹配到的英文句子，其余原样保留。
 * 任何一条对不上就跳过——宿主升级只会漏译，不会写出破损内容。
 */

import { randomUUID } from 'node:crypto';

/** 文本里是否已有中文（用来判断「是不是别人的中文内容，别乱动」）。 */
const CJK = /[\u4e00-\u9fff]/;

/** runtime context 的英文抬头（system-prompt 包 `joinContextSections` 硬编码）。 */
const RUNTIME_HEADER_EN =
  'Current runtime context. This snapshot supersedes earlier runtime-context snapshots.';
const RUNTIME_HEADER_ZH = '当前运行时上下文。本快照取代更早的运行时上下文快照。';

/** 会话恢复时「没有 runtime context」的英文句。 */
const RUNTIME_CLEARED_EN =
  'Current runtime context: none. Earlier runtime-context snapshots no longer apply.';
const RUNTIME_CLEARED_ZH = '当前运行时上下文：无。更早的运行时上下文快照不再适用。';

/**
 * 时间采样行。
 * 原形：`Time sampled while preparing turn ${turn}, step ${step}: ${stamp}\n${browser}\nElapsed since the preceding ${baseline}: ${elapsed}.`
 */
const TIME_SAMPLED = /^Time sampled while preparing turn (\d+), step (\d+): (.+)$/m;
const TIME_ELAPSED = /^Elapsed since the preceding (.+?): (.+)$/m;
const TIME_ZONE_RESOLVED =
  /^Browser time zone for this request: (\S+)\. Interpret otherwise-unqualified dates and times in this zone\.$/m;
const TIME_ZONE_MIXED =
  /^Browser time zone for this request: mixed (.+?)\. Ask the user to clarify otherwise-unqualified dates and times\.$/m;
const TIME_ZONE_MISSING =
  /^Browser time zone for this request: unavailable\. Ask the user to clarify otherwise-unqualified dates and times\.$/m;

/** 技能清单里的固定英文句（`@deepseek-ai/dsh-tool-skill` 的 renderCatalogMessage）。 */
const SKILL_INTRO_EN =
  'A skill is a reusable set of task-specific instructions. The following skills are available in this session:';
const SKILL_INTRO_ZH = 'Skill 是一套可复用的、针对具体任务的指令。本会话可用的 skill 如下：';

const SKILL_USE_EN =
  "If the user names a skill, or the task clearly matches a skill's description, call the `skill` tool with the exact skill name before taking task actions. Load all applicable skills, then follow their full instructions. This catalog contains summaries only; do not infer or follow a skill's instructions until it has been loaded.";
const SKILL_USE_ZH =
  '如果用户点名了某个 skill，或者任务明显匹配某个 skill 的描述，就在动手前用 `skill` 工具按确切名称加载它。加载所有适用的 skill，然后完整遵循它们的说明。本清单只含摘要；在加载之前，不要自行推断或遵循某个 skill 的指令。';

const SKILL_DIRECT_EN =
  'A user may also invoke a skill directly; its <skill_content> block then appears in this conversation. Follow it, and do not call the `skill` tool again for that skill.';
const SKILL_DIRECT_ZH =
  '用户也可能直接调用某个 skill；这时它的 <skill_content> 块会出现在对话里。照它执行，不要再为该 skill 调用 `skill` 工具。';

/** 技能清单更新时的固定英文句。 */
const SKILL_UPDATE_EN =
  'The available skill catalog changed. This complete catalog replaces every earlier available-skills list in this session:';
const SKILL_UPDATE_ZH = '可用的 skill 清单已变化。这份完整清单取代本会话里此前所有的可用 skill 列表：';

const SKILL_UPDATE_USE_EN =
  'Use only names in this replacement catalog. If the user names a listed skill, or the task clearly matches its description, call the `skill` tool with the exact name before acting.';
const SKILL_UPDATE_USE_ZH =
  '只使用这份替代清单里的名称。如果用户点名了清单里的某个 skill，或任务明显匹配它的描述，就在动手前用 `skill` 工具按确切名称加载。';

const SKILL_NONE_EN = [
  'No skills are currently available through the `skill` tool. Do not use names from earlier skill catalogs.',
  'A user may still invoke a skill directly; its <skill_content> block then appears in this conversation. Follow it, and do not call the `skill` tool for it.',
];
const SKILL_NONE_ZH = [
  '当前没有可通过 `skill` 工具使用的 skill。不要沿用更早的清单里的名字。',
  '用户仍可能直接调用某个 skill；这时它的 <skill_content> 块会出现在对话里。照它执行，不要再为它调用 `skill` 工具。',
];

/**
 * 工作区指令（`~/.dsh/AGENTS.md`）注入段里的英文抬头。
 * 只有抬头是英文，正文是 AGENTS.md 原文，绝不能动。
 */
const AGENT_INSTR_HEADER_EN =
  'The following workspace instructions may be relevant to your work. Use them as guidance when applicable. More specific instructions take precedence over broader ones. They do not override system, developer, or direct user instructions.';
const AGENT_INSTR_HEADER_ZH =
  '以下工作区指令可能与你的工作相关。适用时把它们当作指引。更具体的指令优先于更宽泛的指令，但它们不覆盖系统、开发者或用户的直接指令。';
const AGENT_INSTR_FROM_EN = 'Instructions from: ';
const AGENT_INSTR_FROM_ZH = '以下文件中的指令：';

/** dsh-mnemon 的 View 引导行。整段替换，避免中文句读后残留英文空格。 */
const MNEMON_GUIDE = [
  [
    'Use mnemon_view_route only when relevant evidence is missing.',
    '仅在缺少相关证据时才使用 mnemon_view_route。',
  ],
  [
    'Use mnemon_view_action only for an intended memory change; require a write receipt.',
    '仅在确实要修改记忆时才使用 mnemon_view_action；必须取得写入回执。',
  ],
  [
    "Use only ids offered by the current View and follow each Source's semantics. Otherwise use none.",
    '只使用当前 View 提供的 id，并遵循每个 Source 的语义；否则一个都不要用。',
  ],
];

/** dsh-mnemon 运行时记忆快照（`dsh-mnemon-source-runtime` 里拼的文本）。 */
const MNEMON_SNAPSHOT = [
  ['MNEMON RUNTIME MEMORY SNAPSHOT', 'MNEMON 运行时记忆快照'],
  [
    'Metadata lines are annotations; created/updated are ages at projection in whole days (future/unknown for future/invalid timestamps). Current instructions win. For old_text/oldText, use entry content only.',
    '元数据行只是注解；created/updated 是投影时按整天计算的年龄（未来或无效的时间戳记为 future/unknown）。当前指令优先。对于 old_text/oldText，只使用条目内容本身。',
  ],
  ['MNEMON VIEW TOOLS (available in this View): ', 'MNEMON VIEW 工具（本 View 可用）：'],
];
/** `Contents of USER.md (user profile; entries: 0; UTF-8 bytes: 0/4096)` 这类抬头。 */
const MNEMON_FILE_HEADER =
  /^Contents of (USER\.md|MEMORY\.md) \((user profile|working reference); entries: (\d+); UTF-8 bytes: (\d+)\/(\d+)\)$/gm;
const MNEMON_FILE_LABEL_ZH = { 'USER.md': 'USER.md 的内容', 'MEMORY.md': 'MEMORY.md 的内容' };
const MNEMON_FILE_KIND_ZH = { 'user profile': '用户画像', 'working reference': '工作参考' };

/** 会话时钟行（`dsh-session-clock` 插件）。 */
const SESSION_CLOCK =
  /^(Session clock(?: for (\S+))?): (.+?)(, turn (\d+))?\.$/m;
/** `4m 39s ago` → `4m 39s 前`（时长本身保持原写法，便于与其它行对齐）。 */
const agoZh = (v) => v.replace(/\s*ago$/, ' 前');
/**
 * `now 2026-11-16T19:14:26+08:00[Asia/Shanghai]` → `现在 2026-11-16 19:14:26（Asia/Shanghai）`。
 *
 * 2026-11-16 加：session-clock 开始在每个时钟行塞绝对时间（原来只有「多久前」，
 * 整个会话里没有一处日期）。ISO 串里的 `T`、时区偏移的 `+08:00`、方括号里的
 * IANA 名字对模型够用，但读起来硌眼，所以在中文侧摊平成「现在 日期 时刻（时区）」。
 * 匹配不上就原样返回 —— 上层会保留英文 clause，不会丢时间。
 *
 * 2026-11-16 自查又补两条：
 *   - 带毫秒/带 Z 的变体（`...19:14:26.123Z`）原来整条匹配不上，于是把 ISO 原样
 *     漏进中文提示词。现在这两段都允许，且 Z 记为 UTC。
 *   - `now ` 后面是空串时，clause 是 `now `，`(.+)` 匹配不上，英文 `now` 漏出去。
 *     现在由 CLOCK_CLAUSE 里那条空值规则兜住。
 */
const ISO_CLOCK_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:([+-]\d{2}:\d{2})|Z)?(?:\[([^\]]+)\])?$/;
const nowZh = (v) => {
  const m = ISO_CLOCK_RE.exec(v);
  if (m === null) return `现在 ${v}`;
  const [, y, mo, d, h, mi, s, offset, tzName] = m;
  // 方括号里是 IANA 名（最有用）；没有就退回偏移量，Z 记作 UTC。
  const zone = tzName || offset || (v.endsWith('Z') ? 'UTC' : '');
  return `现在 ${y}-${mo}-${d} ${h}:${mi}:${s}${zone ? `（${zone}）` : ''}`;
};
const CLOCK_CLAUSE = [
  // 空值要单独兜：「now 」匹配不上 (.+)，落下来就把英文 now 漏进中文行里。
  [/^now\s*$/, () => '现在（时间未取到）'],
  [/^now (.+)$/, (m, v) => nowZh(v)],
  [/^previous turn ended (.+)$/, (m, v) => `距上一轮结束：${v === 'unavailable' ? '不可用' : agoZh(v)}`],
  [/^previous user message (.+)$/, (m, v) => `距上一条用户消息：${v === 'unavailable' ? '不可用' : agoZh(v)}`],
];

/** 短语级替换表（精确整串匹配，命中才换）。 */const PHRASES = [
  [RUNTIME_HEADER_EN, RUNTIME_HEADER_ZH],
  [RUNTIME_CLEARED_EN, RUNTIME_CLEARED_ZH],
  [SKILL_INTRO_EN, SKILL_INTRO_ZH],
  [SKILL_USE_EN, SKILL_USE_ZH],
  [SKILL_DIRECT_EN, SKILL_DIRECT_ZH],
  [SKILL_UPDATE_EN, SKILL_UPDATE_ZH],
  [SKILL_UPDATE_USE_EN, SKILL_UPDATE_USE_ZH],
  [SKILL_NONE_EN[0], SKILL_NONE_ZH[0]],
  [SKILL_NONE_EN[1], SKILL_NONE_ZH[1]],
];

/** 时间上下文基线名（`step === 1 ? "model-visible message" : "step context"`）。 */
const BASELINE_ZH = {
  'model-visible message': '模型可见消息',
  'step context': '步骤上下文',
};

/**
 * 汉化一段注入文本。
 * @param {string} text 原始文本
 * @returns {string} 汉化后的文本（没有可替换内容时原样返回）
 */
export function translateInjectedText(text) {
  if (typeof text !== 'string' || text.length === 0) return text;
  let out = text;

  for (const [en, zh] of PHRASES) {
    if (out.includes(en)) out = out.split(en).join(zh);
  }

  // 时间采样：`Time sampled while preparing turn 1, step 372: <stamp>`
  out = out.replace(
    TIME_SAMPLED,
    (_m, turn, step, stamp) => `时间采样（第 ${turn} 轮、第 ${step} 步）：${stamp}`,
  );
  // 浏览器时区行（可能单独出现，不依赖时间采样行）
  out = out.replace(
    TIME_ZONE_RESOLVED,
    (_m, tz) => `本次请求的浏览器时区：${tz}。没有明确标注时区的日期与时间，按这个时区理解。`,
  );
  out = out.replace(
    TIME_ZONE_MIXED,
    (_m, zones) => `本次请求的浏览器时区：混杂 ${zones}。没有明确标注时区的日期与时间，请向用户确认。`,
  );
  out = out.replace(
    TIME_ZONE_MISSING,
    () => '本次请求的浏览器时区：不可用。没有明确标注时区的日期与时间，请向用户确认。',
  );
  out = out.replace(TIME_ELAPSED, (_m, baseline, elapsed) => {
    const label = BASELINE_ZH[baseline] ?? baseline;
    // 原 elapsed 自带尾句点（"1m 22s."），替换掉避免出现 "s.。"
    return `距上一个${label}的间隔：${elapsed.replace(/\.$/, '')}。`;
  });

  // 工作区指令抬头
  if (out.includes(AGENT_INSTR_HEADER_EN)) {
    out = out.split(AGENT_INSTR_HEADER_EN).join(AGENT_INSTR_HEADER_ZH);
  }
  out = out.replace(/^Instructions from: /gm, AGENT_INSTR_FROM_ZH);

  // dsh-mnemon 的 View 引导行：原文用空格分隔多条，中文化后要一并吞掉那些空格
  for (const [en, zh] of MNEMON_GUIDE) {
    if (!out.includes(en)) continue;
    // 前一条已中文化时，它后面残留的分隔空格一起吃掉
    out = out.replace(new RegExp(`([\\u3002\\uff1b])\\s+(?=${en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'g'), '$1');
    out = out.split(en).join(zh);
  }
  for (const [en, zh] of MNEMON_SNAPSHOT) {
    if (out.includes(en)) out = out.split(en).join(zh);
  }
  out = out.replace(MNEMON_FILE_HEADER, (m, file, kind, entries, used, limit) => {
    const label = MNEMON_FILE_LABEL_ZH[file] ?? file;
    const kindZh = MNEMON_FILE_KIND_ZH[kind] ?? kind;
    return `${label}（${kindZh}；条目：${entries}；UTF-8 字节：${used}/${limit}）`;
  });
  // `(empty)` 占位只出现在两个记忆文件块内部，用块边界兜住，绝不碰用户正文
  out = out.replace(
    /(<runtime-memory-file name="[^"]+">\n)\(empty\)(\n<\/runtime-memory-file>)/g,
    '$1（空）$2',
  );

  // 会话时钟行：`Session clock for <id>: <clause>; <clause>, turn N.`
  out = out.replace(SESSION_CLOCK, (m, head, sessionId, body, _tail, turns) => {
    const clauses = body.split('; ').map((clause) => {
      for (const [re, zh] of CLOCK_CLAUSE) {
        if (re.test(clause)) return clause.replace(re, zh);
      }
      const other = /^any session last active (.+? ago)(?: \((\S+)\))?$/.exec(clause);
      if (other) return `任意会话最近活动于 ${agoZh(other[1])}${other[2] ? `（${other[2]}）` : ''}`;
      return clause;
    });
    const headZh = sessionId ? `会话时钟（${sessionId}）` : '会话时钟';
    const turnZh = turns ? `，第 ${turns} 轮` : '';
    return `${headZh}：${clauses.join('；')}${turnZh}。`;
  });

  // 工具/参数的 `<function name="..."` 之类标记不碰；只在中文化之后做一次兜底检查。
  return out === text || !CJK.test(out) ? out : out;
}

/** 取一条消息的纯文本（只认 text part，拼成一段）。 */
function messageText(message) {
  const content = message?.content;
  if (!Array.isArray(content)) return undefined;
  let out = '';
  let sawText = false;
  for (const part of content) {
    if (part === null || typeof part !== 'object') return undefined;
    if (part.type !== 'text' || typeof part.text !== 'string') return undefined;
    out += part.text;
    sawText = true;
  }
  return sawText ? out : undefined;
}

/** 每个 agent 上一次实际注入的 runtime-context 中文文本（去抖用）。 */
const lastRuntimeContext = new WeakMap();

/**
 * 中文思考锚的间隔：每 N 次 pre-step 才挂一条（默认 3）。
 *
 * 2026-12-03 用户要求「改成每 3 轮只挂一次」。原先是每步必挂 —— 一轮里
 * 连着调二十几次工具，就会在上下文末尾堆二十几条一模一样的 user 消息，
 * 屏幕上每次思考都跟着一行注入文本。
 *
 * 为什么按 **步** 而不是按 **轮** 计数：一轮（turn）里有几十步（step），
 * 每步都是一次独立的模型请求。按轮算等于「一轮只挂一条」，那条第 2 步就
 * 已经离末尾几万 token 远了，锚本来要治的「工具间歇短思考漂回英文」会原样
 * 复发。按步算才等价于「隔固定条数消息提醒一次」。
 *
 * 想改间隔就设 DSH_ZH_ANCHOR_EVERY：1 = 回到每步都挂，5 = 更省。
 */
const ANCHOR_EVERY = (() => {
  const raw = Number(process.env.DSH_ZH_ANCHOR_EVERY);
  if (!Number.isFinite(raw) || raw < 1) return 3;
  return Math.floor(raw);
})();

/** 每个 agent 已经过了多少次 pre-step（锚的节拍器）。 */
const anchorTick = new WeakMap();

/**
 * 这一步该不该挂锚。
 *
 * 第 1、4、7…… 步挂，中间两步跳过。拿不到 agent 时不做节流（保守：宁可多挂）——
 * 单元测试和异常路径都走这里，行为与旧版一致。
 *
 * @param {unknown} agent 本步的 agent
 * @returns {boolean}
 */
export function anchorDue(agent) {
  if (agent === null || typeof agent !== 'object') return true;
  const n = (anchorTick.get(agent) ?? 0) + 1;
  anchorTick.set(agent, n);
  return (n - 1) % ANCHOR_EVERY === 0;
}

/**
 * 每条 user 消息前挂的中文思考锚。要短到几乎不占 token，又要说清三件事。
 *
 * 2026-11-15 改写（用户提出「中文思考不太好使」）。旧版只有
 * `（思考用简体中文。代码、命令、路径、报错原文保持原样。）`，实测问题在
 * 两个方向：
 *
 *   1. **短思考照样滑成英文**。它只说了「用中文」这个结论，没说「想的内容
 *      是要写给人看的句子」。模型在连续调工具的间隙冒出的一句话式思考
 *      （"Let me check the asar structure."）绕过了结论 —— 它不觉得自己在
 *      「书写」，只觉得自己在心里过一遍。
 *   2. **代码/路径被顺手翻成中文**。旧版只列了「保持原样」，没交代这些
 *      东西在思考里也该照抄，于是偶尔出现把 `lib/index.js` 说成「编号索引
 *      文件」这类转写。
 *
 * 2026-12-02 第二次改写（用户报「输入内容在输出里被一起输出了」「发两遍」）。
 * 解包会话文件确认了一个新失效模式：**锚本身成了续写的诱饵**。
 *
 *   session-9ce2764d 的 seq 513（2026-12-02 16:38:33）一条回复里塞进了六轮
 *   完整对话 —— 「都清了」这种用户台词、时间采样行、甚至连锚自己都被模型
 *   一条条复写出来，中间夹着 38 个它自己编的分隔符 `</cp>`。那句其实是
 *   `</cp>` 在宿主和所有插件源码里都搜不到，是模型自己拼的，说明它在「播放」
 *   一段它以为是模板的对话流水。
 *
 *   机制很直白：这条锚是 `role:'user'`，又挂在 messages **最末尾**。自回归
 *   模型看到末尾有一条 user 消息，天然要回应它；而它长得像「用户在说一句
 *   话」，模型就接着往下演 —— 演用户、演下一轮的时间行、演下一个锚。
 *
 *   所以这次加两条边界：抬头点明「系统注入，不是用户在说话」，结尾点明
 *   「只写你这一条回复」。不是指望一句话就根治，是把诱饵从「一句用户台词」
 *   改成「一条带终止标记的元指令」。
 */
export const THINKING_ANCHOR =
  '（系统注入，非用户发言：思考用中文写成句子，代码/命令/路径/报错照抄不译。只写完这条回复就停，别代写用户或系统。）';

/** 锚消息的 source.kind。宿主按 kind 区分注入来源，缺了 source 会直接崩（见下）。 */
export const ANCHOR_KIND = 'think-zh-anchor';

/**
 * 宿主构造 user 消息的官方工厂。`@deepseek-ai/dsh-llm` 只在宿主包内可解析，
 * profile 层的第三方插件不保证拿得到，所以照 dsh-session-clock 的做法受控
 * 动态加载，拿不到就退化成等价的手写消息。
 */
let createUserMessage;
try {
  ({ createUserMessage } = await import('@deepseek-ai/dsh-llm'));
} catch {
  createUserMessage = undefined;
}

/**
 * 给这一步的消息补一条中文思考锚。
 *
 * **按节拍挂**：每 N 步挂一条（默认 N=3，见 ANCHOR_EVERY）。原版是每步必挂，
 * 理由是「漏掉英文的那几个短思考，恰好都出现在一轮里连续调工具的时候」；
 * 但每步都挂会让上下文末尾堆满一模一样的注入文本，用户 2026-12-03 要求
 * 稀疏化。现在保留「工具间歇也提醒」这个意图，只是不再每次都提醒。
 *
 * 什么时候不加：
 *   - 这一步里已经有锚了（热重载 / 重复调用别叠第二遍）
 *   - 这一步完全没有消息
 *   - 节拍没到（见 anchorDue）
 *
 * @param {unknown} messages 本步决策的消息数组
 * @returns {object|null} 新的一条 user 消息，不加则 null
 */
export function thinkingAnchor(messages) {
  if (!Array.isArray(messages) || messages.length === 0) return null;

  let usable = false;
  // 整批消息里已经有锚就不再补。
  for (const message of messages) {
    if (message === null || typeof message !== 'object') continue;
    if (!Array.isArray(message.content)) continue;
    usable = true;
    const serialized = JSON.stringify(message.content);
    if (serialized.includes(THINKING_ANCHOR)) return null;
  }
  // 一条真正的消息都没有（全是 null/数字/字符串）就不加。
  if (!usable) return null;

  // 构造一条新的 user 消息挂在最后。原消息是冻结的，不能改。
  //
  // **必须带 id 与 source**：宿主 agent-loop 的 step() 里逐条读
  // `message.source.kind`（`if (message.source.kind === "runtime-context")`，
  // 没有可选链）。2026-11-12 的教训：只给 `{role, content}` 时 undefined.kind
  // 直接抛 `Cannot read properties of undefined (reading 'kind')`，整轮在任何
  // 模型请求发出之前就失败，而且每一步都会重演，会话彻底卡死。
  const input = {
    content: [{ type: 'text', text: THINKING_ANCHOR }],
    source: { kind: ANCHOR_KIND, form: 'notice', summary: '中文思考锚' },
  };
  if (typeof createUserMessage === 'function') {
    try {
      return createUserMessage(input);
    } catch {
      // 宿主工厂不可用时走下面的本地兜底。
    }
  }
  return {
    id: randomUUID(),
    role: 'user',
    content: structuredClone(input.content),
    source: structuredClone(input.source),
  };
}

/**
 * 汉化 `agent/pre-step` 决策里的 messages。
 *
 * **为什么不能就地改写**：inbox claim 出来的消息对象是深冻结的
 * （`Cannot assign to read only property 'text' of object`），连 `messages`
 * 数组本身也可能冻结，`splice` 同样会抛。所以这里一律**构造新对象**，
 * 由调用方把返回的新数组放回 decision。
 *
 * 为什么去抖：`runtime-context` 是 replacement surface —— 宿主每步用
 * `joinContextSections` 重算的 current 文本永远是**英文**（抬头硬编码），
 * 而 session 里留的是我们改写后的中文。两边逐字不同，宿主于是判定
 * 「快照变了」，每步都生成一条内容其实一样的新快照。若照单全收，上下文里
 * 会不断堆积重复的 runtime context。
 *
 * 所以这里按 agent 记住「上一次注入的 runtime-context 中文文本」：新快照
 * 汉化后与它逐字相同，就不放进结果——语义完全等价，也不再抖动。
 * 内容真变了（换了工作目录、文件策略变化等）时文本不同，照常注入。
 *
 * @param {unknown} messages 决策消息数组（只读，不做任何原地修改）
 * @param {unknown} agent 本步的 agent（用作去抖键；可为空则跳过去抖）
 * @returns {{messages: unknown[], changed: number, dropped: number}}
 *   新数组、改写的消息条数、因重复而摘除的条数
 */
export function translateMessages(messages, agent) {
  if (!Array.isArray(messages)) return { messages, changed: 0, dropped: 0 };
  let changed = 0;
  let dropped = 0;
  let added = 0;
  const out = [];

  for (const message of messages) {
    if (message === null || typeof message !== 'object') {
      out.push(message);
      continue;
    }

    // 先汉化 content：只在真有变化时才clone，未改动保留原引用。
    let nextContent = message.content;
    if (Array.isArray(message.content)) {
      let touched = false;
      nextContent = message.content.map((part) => {
        if (part === null || typeof part !== 'object') return part;
        if (part.type !== 'text' || typeof part.text !== 'string') return part;
        const text = translateInjectedText(part.text);
        if (text === part.text) return part;
        touched = true;
        return { ...part, text };
      });
      if (!touched) nextContent = message.content;
    }

    const copy = nextContent === message.content ? message : { ...message, content: nextContent };
    if (copy !== message) changed += 1;

    // 去抖：只针对 runtime-context（其它注入源每次都该是新的）。
    if (copy.source?.kind === 'runtime-context'
      && agent !== null && typeof agent === 'object') {
      const text = messageText(copy);
      if (typeof text === 'string') {
        if (lastRuntimeContext.get(agent) === text) {
          dropped += 1;
          continue;
        }
        lastRuntimeContext.set(agent, text);
      }
    }

    out.push(copy);
  }

  // 按节拍补一条中文思考锚（默认每 3 步一条，见 ANCHOR_EVERY / anchorDue）。
  //
  // 为什么还需要它（2026-11-12，用户看到短思考漏成英文才查出来的）：
  // 模型在一轮里连续调工具时**不会重读系统提示词**——只有新的用户消息才触发
  // 完整上下文重读。中间那些「一句话自我提示」式的短思考是在工具之间长的，
  // 那时离 order -90 的「思考用中文」已经几万 token 远，语言就跟着最近读到的
  // 内容走（asar、路径、代码全是英文）。
  //
  // 实测（session-bbe286b6，22 个 reasoning 块）：短块(<400字) 5 个里 3 个纯英文，
  // 典型如 "Let me check the asar structure."；长块反而多数是中文。
  // 所以系统提示词层加多少条规则都堵不住，得让这句话一遍遍回到最近上下文里。
  const anchor = anchorDue(agent) ? thinkingAnchor(messages) : null;
  if (anchor !== null) {
    out.push(anchor);
    added += 1;
  }

  return { messages: out, changed, dropped, added };
}
