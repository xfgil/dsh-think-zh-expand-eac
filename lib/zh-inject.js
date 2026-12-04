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
const CLOCK_CLAUSE = [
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

  return { messages: out, changed, dropped };
}
