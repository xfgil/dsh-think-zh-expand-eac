// @ts-nocheck
// Canonical server source; tsconfig.json emits this module into lib/.
/**
 * zh-dynamic —— 规则表的兜底：规则表没覆盖到的英文散文，交给模型翻，结果落盘缓存。
 *
 * 为什么需要它（2026-11-12）：
 *   `zh-prompt.js` 是**逐条写死**的（33 条 section 规则 + 66 条工具描述），
 *   每条都用正则或逐字比对认原文。宿主或插件一改措辞、一装新插件，那段就
 *   静静地退回英文，不报错。每加一个插件就要手工补一次规则，迟早跟不上。
 *
 * 这个模块的设计：
 *
 *   1. **只读缓存，绝不阻塞装配**。`system-prompt/assemble` 里只查缓存，
 *      查不到就这轮先用英文，同时把段落排进后台队列。翻译完成后写盘，
 *      **下一轮**才用上中文。这样装配耗时永远是毫秒级，不会因为调模型
 *      把启动卡住几十秒。
 *
 *   2. **工具名 / 参数名 / schema 一个字都不动**。翻之前把代码块、行内代码、
 *      模板变量、URL、文件路径、标识符全部挖成占位符（`%%T0%%`），翻完填回。
 *      模型看到的是一段挖了洞的中文待译文本，它就算想改也无从下嘴。
 *      `parameters`（JSON Schema）压根不经过这里 —— 本模块只处理
 *      section/context 的 text 和工具的 description。
 *
 *   3. **保守校验**，任何一条不满足就丢弃译文、保留英文：
 *      - 结果必须含中文
 *      - 长度在原文的 0.25 ~ 3 倍之间（防模型胡写或截断）
 *      - 占位符必须原样还在（少了说明模型啃掉了代码，整条作废）
 *      - 结果不能是「好的，以下是翻译：」这类前言
 *
 *   4. **缓存落盘**，同一个 name+text 只翻一次。文件在 `~/.dsh/zh-prompt-cache.json`，
 *      上限 2000 条，超了按最后使用时间淘汰最旧的。宿主升级后原文变了，
 *      除约定的空白与维护措辞归一外，hash 跟着变，自然重翻一次。
 *
 *   5. **默认关闭**。`DSH_ZH_DYNAMIC=1` 显式开启；`0` 明确关闭。
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';

const CJK = /[\u4e00-\u9fff]/;

/** 缓存条数上限。超了按 at 淘汰最旧的。 */
export const MAX_ENTRIES = 2000;

/** 一段至少要这么长才值得翻（太短的多半是标题、标识符）。 */
export const MIN_LENGTH = 40;

/** 一段至少要这么多英文词才当散文看。 */
export const MIN_WORDS = 8;

/** 单条翻译超时（毫秒）。超时丢弃，保留英文。 */
export const TRANSLATE_TIMEOUT_MS = 90000;

/** 默认缓存路径：`~/.dsh/zh-prompt-cache.json`。 */
export function defaultCachePath() {
  return join(homedir(), '.dsh', 'zh-prompt-cache.json');
}

/** name + 归一化原文 → 稳定 hash；仅用于键，不改送翻原文和缓存译文。 */
export function keyOf(name, text) {
  const normalized = String(text ?? '')
    .replace(/[\s\u3000]+/g, ' ')
    .trim()
    .replace(/巡检|检视|审阅|审核|检查|巡查|审查|查阅/g, '审查')
    .replace(/处理|遍历|轮次|通过/g, '处理');
  return createHash('sha256').update(String(name ?? '')).update('\n').update(normalized).digest('hex').slice(0, 32);
}

// ── 占位符：翻之前把不该动的东西挖出来 ────────────────────────────────────

/**
 * 需要保护的模式，按顺序处理（先长后短，避免代码块被行内代码规则切碎）。
 * 每个都带 `g` 标志，用 replace 收集命中。
 */
const PROTECTORS = [
  /```[\s\S]*?```/g, // 围栏代码块
  /`[^`\n]+`/g, // 行内代码
  /\{\{[^{}]*\}\}/g, // 模板变量 {{model}} / {{cwd}}
  /https?:\/\/[^\s)\]"'<>]+/g, // URL
  /\b[A-Za-z]:\\[^\s,;)"'<>]+/g, // Windows 绝对路径
  /\b(?:\.{0,2}\/)[A-Za-z0-9_./-]+/g, // 相对路径 ./foo/bar
  /\b[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*\(\)/g, // foo() / a.b()
  /\b[A-Za-z_][A-Za-z0-9_]*_[A-Za-z0-9_]+\b/g, // snake_case 标识符
  /\b[a-z]+[A-Z][A-Za-z0-9]*\b/g, // camelCase 标识符
];

/** 把受保护片段换成 `%%Tn%%`，返回 { masked, tokens }。 */
export function maskProtected(text) {
  const tokens = [];
  let masked = String(text ?? '');
  for (const pattern of PROTECTORS) {
    masked = masked.replace(pattern, (hit) => {
      const at = tokens.length;
      tokens.push(hit);
      return `%%T${at}%%`;
    });
  }
  return { masked, tokens };
}

/**
 * 把占位符填回去。
 *
 * 少一个占位符就返回 null —— 那说明模型把某段代码或路径吞掉了，
 * 这一条译文不能用（宁可留着英文，也不能交出一份少半截代码的提示词）。
 */
export function unmaskProtected(masked, tokens) {
  let out = String(masked ?? '');
  for (let i = 0; i < tokens.length; i += 1) {
    const mark = `%%T${i}%%`;
    if (!out.includes(mark)) return null;
    out = out.split(mark).join(tokens[i]);
  }
  // 还有残留的 %%Tn%% 说明模型编了新占位符，同样作废。
  if (/%%T\d+%%/.test(out)) return null;
  return out;
}

// ── 该不该翻 ──────────────────────────────────────────────────────────────

/**
 * 判断一段文本是否值得送去翻译。
 *
 * 明确不翻的情况：已经是中文、太短、词太少（是标识符不是句子）、
 * 看起来是 JSON/代码、或者挖掉保护段之后剩不下多少自然语言。
 */
export function shouldTranslate(text) {
  if (typeof text !== 'string') return false;
  const trimmed = text.trim();
  if (trimmed.length < MIN_LENGTH) return false;
  if (CJK.test(trimmed)) return false;
  // JSON / 数据结构：不是散文。
  if (/^[[{]/.test(trimmed)) return false;
  const words = trimmed.match(/\b[A-Za-z]{3,}\b/g);
  if (!words || words.length < MIN_WORDS) return false;
  // 挖掉代码后剩下的自然语言太少，说明这段主要是代码。
  const { masked } = maskProtected(trimmed);
  const proseLeft = masked.replace(/%%T\d+%%/g, '').trim();
  if (proseLeft.replace(/\s+/g, '').length < MIN_LENGTH) return false;
  return true;
}

// ── 译文校验 ──────────────────────────────────────────────────────────────

/** 模型爱加的开场白，出现就认为它没听指令，整条作废。 */
const PREAMBLE = /^(好的|当然|以下是|这是|翻译如下|译文)[，,：:\s]/;

/**
 * 校验一条译文能不能用。返回 true 才落盘。
 *
 * 判据都在「宁可不用」这一侧：少翻一段英文只是没翻，用错一份提示词会改行为。
 */
export function acceptTranslation(original, translated) {
  if (typeof translated !== 'string') return false;
  const out = translated.trim();
  if (out.length === 0) return false;
  if (!CJK.test(out)) return false; // 还是英文（或没翻）
  if (PREAMBLE.test(out)) return false; // 带前言，没按要求只给译文
  const ratio = out.length / Math.max(1, original.trim().length);
  if (ratio < 0.25 || ratio > 3) return false; // 截断了或者胡写了
  return true;
}

// ── 缓存 ──────────────────────────────────────────────────────────────────

/** 读缓存文件。坏了就当空的，不抛。 */
export function readCache(path = defaultCachePath()) {
  try {
    if (!existsSync(path)) return { version: 1, entries: {} };
    const raw = JSON.parse(readFileSync(path, 'utf8'));
    if (!raw || typeof raw !== 'object' || typeof raw.entries !== 'object' || raw.entries === null) {
      return { version: 1, entries: {} };
    }
    return raw;
  } catch {
    return { version: 1, entries: {} };
  }
}

/**
 * 写缓存文件（先写临时文件再改名，避免崩在中间留下半截 JSON）。
 * 超过上限就按 at 淘汰最旧的。
 */
export function writeCache(cache, path = defaultCachePath()) {
  const entries = { ...(cache?.entries ?? {}) };
  const keys = Object.keys(entries);
  if (keys.length > MAX_ENTRIES) {
    keys
      .sort((a, b) => (entries[a]?.at ?? 0) - (entries[b]?.at ?? 0))
      .slice(0, keys.length - MAX_ENTRIES)
      .forEach((k) => delete entries[k]);
  }
  const payload = { version: 1, entries };
  try {
    mkdirSync(dirname(path), { recursive: true });
    const tmp = `${path}.tmp`;
    writeFileSync(tmp, JSON.stringify(payload), 'utf8');
    renameSync(tmp, path);
  } catch {
    // 写不进去不影响运行：这一轮已经拿到的译文照样用，只是下次要重翻。
  }
  return payload;
}

// ── 一个能直接查的翻译表 ──────────────────────────────────────────────────

/**
 * 建一个「查得到就返回中文」的只读视图，附带后台翻译队列。
 *
 * @param {object} options
 * @param {string} [options.path]      缓存文件路径
 * @param {boolean} [options.enabled]  总开关
 * @param {(text: string) => Promise<string>} [options.translate]
 *        真正调模型翻译的函数；不传就只查缓存、不排队列（测试用）。
 * @param {(msg: string) => void} [options.log]
 */
export function createDynamicTranslator({ path = defaultCachePath(), enabled = true, translate, log } = {}) {
  let cache = enabled ? readCache(path) : { version: 1, entries: {} };
  /** 已排进队列、还没翻完的 key，防同一段被重复排队。 */
  const pending = new Set();
  /** 串行队列：同一时刻只跑一条翻译，别把 provider 打满。 */
  let chain = Promise.resolve();
  /** 本次进程内翻好了几条，用于日志与成本估算。 */
  let translated = 0;
  let failed = 0;

  /** 查缓存。命中就顺手更新 at（方便淘汰时保住常用的）。 */
  const lookup = (name, text) => {
    if (!enabled) return null;
    const key = keyOf(name, text);
    const hit = cache.entries[key];
    if (!hit || typeof hit.zh !== 'string' || hit.zh.length === 0) return null;
    hit.at = Date.now();
    return hit.zh;
  };

  /** 排队翻一段。翻好了写盘，下一轮 assemble 就能查到。 */
  const enqueue = (name, text) => {
    if (!enabled || typeof translate !== 'function') return;
    const key = keyOf(name, text);
    if (cache.entries[key] || pending.has(key)) return;
    pending.add(key);
    chain = chain
      .then(async () => {
        const { masked, tokens } = maskProtected(text);
        const raw = await Promise.race([
          translate(masked),
          new Promise((_, reject) => setTimeout(() => reject(new Error('翻译超时')), TRANSLATE_TIMEOUT_MS)),
        ]);
        const restored = unmaskProtected(raw, tokens);
        if (restored !== null && acceptTranslation(text, restored)) {
          cache.entries[key] = { zh: restored, src: text, at: Date.now(), name };
          writeCache(cache, path);
          translated += 1;
          log?.(`[zh-dynamic] 已翻译并缓存: ${name}（${text.length} 字）`);
        } else {
          failed += 1;
          log?.(`[zh-dynamic] 译文未通过校验，保留英文: ${name}`);
        }
      })
      .catch((err) => {
        failed += 1;
        log?.(`[zh-dynamic] 翻译失败（保留英文）: ${name} — ${String(err?.message || err)}`);
      })
      .finally(() => {
        pending.delete(key);
      });
  };

  return {
    lookup,
    enqueue,
    /** 等所有排队中的翻译跑完（测试与收尾用）。 */
    async drain() {
      await chain;
    },
    stats() {
      return { translated, failed, entries: Object.keys(cache.entries).length, pending: pending.size };
    },
    get cache() {
      return cache;
    },
  };
}

// ── 拼给模型看的那条消息 ──────────────────────────────────────────────────

/** 给翻译模型的系统提示。短、硬、只讲规则，不给它发挥空间。 */
export const TRANSLATE_SYSTEM = [
  '你是提示词翻译器。把用户给的英文文本翻译成简体中文。',
  '规则：',
  '1. 只输出译文，不要任何前言、解释、标点包裹或代码块。',
  '2. 保持原文结构：段落、换行、列表符号、编号、Markdown 标题层级都不变。',
  '3. 形如 %%T0%% 的占位符是代码、路径、URL 或标识符，必须原样保留在译文中原来的位置，一个都不能少、不能改。',
  '4. 技术术语按中文习惯译（例如 workspace → 工作区、tool → 工具、session → 会话），但已经是标识符形态的英文（snake_case、camelCase、带反引号的）不译。',
  '5. 不要增删信息，不要总结。',
].join('\n');

/**
 * 估一条翻译的 token 成本（粗略，按 4 字符 ≈ 1 token）。
 * 输入含 system 提示；输出按中文比英文短算（中文一字 ≈ 1 token）。
 */
export function estimateCost(texts) {
  const sysChars = TRANSLATE_SYSTEM.length;
  const inChars = texts.reduce((sum, t) => sum + String(t ?? '').length, 0);
  const outChars = Math.round(inChars * 0.7);
  const inputTokens = Math.round((inChars + sysChars) / 4);
  const outputTokens = Math.round(outChars / 1.5);
  return { inputTokens, outputTokens, totalTokens: inputTokens + outputTokens };
}
