import { parseJsonLoose } from './llm.js';
import { POLICY_RULES, assertPolicyCompliant } from './policy.js';

/* -------------------------------------------------------------------------- */
/* Tier profiles                                                              */
/* -------------------------------------------------------------------------- */

const BRIEF = {
  key: 'brief',
  label: '精简',
  chars: 1000,
  maxArticles: 40,
  notesPerBatch: 6,
  insights: 3,
  actions: 3,
  quotes: 3,
  mapRange: [3, 5],
  appendix: 0,
  tagline: '约 1 屏：只留结论、必读与清单',
};

const NORMAL = {
  key: 'normal',
  label: '正常',
  chars: 3800,
  maxArticles: 70,
  notesPerBatch: 5,
  insights: 4,
  actions: 5,
  quotes: 5,
  mapRange: [3, 6],
  appendix: 16,
  tagline: '3-5 屏：知识地图 + 观点谱系 + 可执行清单',
};

const DEEP = {
  key: 'deep',
  label: '详尽',
  chars: 10000,
  maxArticles: 120,
  notesPerBatch: 4,
  insights: 6,
  actions: 8,
  quotes: 10,
  mapRange: [3, 7],
  appendix: 40,
  tagline: '8+ 屏：跨篇洞见 + 精读顺序 + 逐篇要点卡',
};

export const TIERS = { brief: BRIEF, normal: NORMAL, deep: DEEP };
// v1 called the long tier "detailed"; keep it working without adding a 4th tier.
Object.defineProperty(TIERS, 'detailed', { value: DEEP, enumerable: false });

const TIER_ALIASES = new Map([
  ['精简', 'brief'],
  ['正常', 'normal'],
  ['详尽', 'deep'],
  ['detailed', 'deep'],
  ['deep', 'deep'],
]);

/** Accepts brief/normal/deep, the legacy "detailed", and the Chinese labels. */
export function resolveTier(value) {
  const raw = String(value ?? '').trim();
  if (TIERS[raw]) return TIERS[raw];
  const lower = raw.toLowerCase();
  if (TIERS[lower]) return TIERS[lower];
  const alias = TIER_ALIASES.get(raw) ?? TIER_ALIASES.get(lower);
  return (alias && TIERS[alias]) || TIERS.normal;
}

export function tierList() {
  return Object.values(TIERS).map(({ key, label, chars, tagline, maxArticles, insights, actions, quotes }) => ({
    key,
    label,
    chars,
    tagline,
    maxArticles,
    insights,
    actions,
    quotes,
  }));
}

/* -------------------------------------------------------------------------- */
/* Shared helpers                                                             */
/* -------------------------------------------------------------------------- */

const SYSTEM_RULES = `${POLICY_RULES}

你是中文深度阅读编辑，长期给一位知识型读者做「读后报告」。写作铁律：
1. 只依据我给你的文章内容，不得编造事实、数据、人名、引文；材料没说的就写「材料未涉及」。
2. 拒绝空话套话（不许出现"深刻揭示了""发人深省""值得我们思考"这类句式），每个判断都要落在具体论据上。
3. 区分三种东西：作者的观点、作者引用的事实、你的推断。推断要标明「推论」。
4. 中文写作，短句为主，术语第一次出现时用一句话解释。
5. 直接给正文，不要写"以下是报告"之类的开场白，不要重复我的指令。
6. 材料不足时直说「材料不足以支撑这个判断」，不要用空话或编造补足。
7. 不盲从文章观点：作者的主张只是观点，不等于已证实的事实；涉及经验判断、因果、数据或建议时必须标注它来自原文还是推断，不得写成客观结论。
8. 对互相冲突、证据不足或经不起检验的建议，要明确指出其前提、边界与风险，不得为了讨好读者而背书；用户没有明确要求按某篇文章思路时，保持客观核验立场。`;

const NOTE_SCHEMA = `严格输出 JSON 数组，每个元素形如：
{"key":"answer:123","title":"文章标题","thesis":"作者最核心的一句话主张","points":["关键论点1","关键论点2","关键论点3"],"evidence":["作者用来支撑的具体事实/数据/案例，最多2条"],"actions":["原文明确建议读者去做的动作，动词开头，最多2条"],"quotes":["原文金句，最多1条，必须是原文"],"tags":["主题词"],"value":"高/中/低","note":"30字以内的特别提示，可为空"}`;

const SYNTHESIS_SCHEMA = `{
  "title": "报告标题：具体，不要用「收藏夹报告」这类空标题",
  "lead": "一句导读：这批收藏在讲什么、值不值得读，80 字内",
  "knowledgeMap": [{"name":"主题簇名（具体问题或动词短语）","count":3,"summary":"一句话主旨","representative":"代表篇标题","articles":["篇目标题"]}],
  "viewpoints": [{"issue":"真正的争议点","sideA":{"label":"A 方立场","sources":["篇目标题"]},"sideB":{"label":"B 方立场","sources":["篇目标题"]},"verdict":"哪方论据更硬、为什么"}],
  "insights": [{"text":"单篇读不出来的跨篇结论","sources":["依据的篇目标题，1-3 个"]}],
  "readingOrder": {"mustRead":[{"title":"篇目标题","why":"为什么必读","minutes":20}],"optional":[{"title":"篇目标题","why":"为什么选读","minutes":15}],"skip":[{"title":"篇目标题","why":"为什么可跳过"}]},
  "actions": [{"text":"动词开头的可执行动作，一两周内能做完","sources":["依据的篇目标题"]}],
  "quotes": [{"text":"原文摘录，逐字，≤45字","source":"篇目标题"}],
  "gaps": "这批材料的共同盲区，一句话"
}`;

const INSUFFICIENT_PREFIX = '本篇材料不足以支撑此区块：';

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function cut(value, max) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function toArray(value) {
  if (Array.isArray(value)) return value;
  if (value === undefined || value === null || value === '') return [];
  return [value];
}

function unique(list) {
  return [...new Set(list.filter(Boolean))];
}

function normalizeForMatch(value) {
  return String(value ?? '')
    .replace(/[《》「」『』"'“”\s·:：,，。.!！?？\-—_()（）\[\]]/g, '')
    .toLowerCase();
}

function fmtDate(ts) {
  if (!ts) return '';
  try {
    return new Date(ts).toISOString().slice(0, 10);
  } catch {
    return '';
  }
}

function safeMessage(error) {
  const text = String(error?.message || error || '').trim();
  return text ? text.slice(0, 90) : '未知错误';
}

function dedupeBy(list, keyOf) {
  const seen = new Set();
  return list.filter((item) => {
    const key = keyOf(item);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/* -------------------------------------------------------------------------- */
/* Pass 1 — per-article note cards                                            */
/* -------------------------------------------------------------------------- */

function normalizeQuotes(value) {
  return toArray(value)
    .map((item) => (typeof item === 'string' ? item : item?.text))
    .map((item) => cut(item, 60))
    .filter(Boolean)
    .slice(0, 2);
}

export function normalizeNotes(raw) {
  const rows = Array.isArray(raw) ? raw : raw?.notes ?? raw?.cards ?? raw?.items ?? raw?.data;
  if (!Array.isArray(rows)) return [];
  return rows
    .filter((row) => row && typeof row === 'object')
    .map((row) => ({
      key: String(row.key ?? ''),
      title: cut(row.title, 120),
      thesis: cut(row.thesis ?? row.coreIdea ?? row.argument, 200),
      points: toArray(row.points ?? row.keyPoints).map((item) => cut(item, 120)).slice(0, 4),
      evidence: toArray(row.evidence ?? row.evidences).map((item) => cut(item, 120)).slice(0, 3),
      actions: toArray(row.actions ?? row.actionPoints ?? row.todos).map((item) => cut(item, 120)).slice(0, 3),
      quotes: normalizeQuotes(row.quotes ?? row.quote),
      tags: toArray(row.tags ?? row.keywords).map((item) => cut(item, 20)).slice(0, 5),
      value: cut(row.value, 4),
      note: cut(row.note, 60),
    }))
    .filter((row) => row.key || row.title);
}

function fallbackNotes(articles) {
  return articles.map((article) => {
    const paragraphs = String(article.text || '')
      .split(/\n+/)
      .map((line) => line.trim())
      .filter((line) => line.length > 30);
    const thesis = paragraphs[0]?.slice(0, 120) || article.title;
    const actionLines = paragraphs
      .filter((line) => /(?:建议|可以|应该|步骤|方法|练习|试试|清单|先.{1,10}再)/.test(line))
      .slice(0, 2)
      .map((line) => line.slice(0, 90));
    return {
      key: article.key,
      title: article.title,
      thesis,
      points: paragraphs.slice(1, 4).map((line) => line.slice(0, 90)),
      evidence: [],
      actions: actionLines,
      quotes: [],
      tags: (article.tags || []).slice(0, 4),
      value: '中',
      note: '',
    };
  });
}

function batchArticles(articles, { maxChars = 7000, maxCount = 5 } = {}) {
  const batches = [];
  let current = [];
  let chars = 0;
  for (const article of articles) {
    const size = Math.min(article.text?.length || 0, 8000);
    if (current.length && (chars + size > maxChars || current.length >= maxCount)) {
      batches.push(current);
      current = [];
      chars = 0;
    }
    current.push(article);
    chars += size;
  }
  if (current.length) batches.push(current);
  return batches;
}

function articleBlock(article, index) {
  const body = String(article.text || '').trim();
  return [
    `### [${index + 1}] ${article.title}`,
    `类型：${article.kind === 'article' ? '专栏文章' : article.kind === 'pin' ? '想法' : '问答回答'}｜作者：${article.author}｜赞同 ${article.voteup ?? 0}｜评论 ${article.comments ?? 0}｜${fmtDate(article.created)}`,
    article.subtitle ? `所属问题：${article.subtitle}` : '',
    body,
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Pass 1 — compress every article into a structured note card.
 * Batched so no single prompt carries more than a handful of full texts.
 */
export async function extractNotes({ articles, generate, onProgress, signal, notesPerBatch = 5 }) {
  const batches = batchArticles(articles, { maxChars: 7000, maxCount: notesPerBatch });
  const notes = [];
  for (let index = 0; index < batches.length; index += 1) {
    const batch = batches[index];
    const indexed = batch.map((article, local) => articleBlock(article, local));
    const keys = batch.map((article) => article.key);
    const prompt = `${SYSTEM_RULES}

下面是一个知乎收藏夹里的 ${batch.length} 篇内容（编号 [1]…[${batch.length}]）。请为每一篇做「要点卡」，供后续跨篇综合使用。

${indexed.join('\n\n---\n\n')}

要点卡要求：
- key 用我标注的 ${keys.join(' / ')} 中对应的那一个（按顺序对应）。
- title 用原文标题，不要改写。
- thesis 一句话说清作者到底在主张什么，不要复述标题。
- points 只取文章真正展开论证的 2-4 条，不要写"提出背景""介绍方法"这类过程描述。
- evidence 只放原文里给出的具体事实、数据、案例、条款；没有就返回空数组。
- actions 只放原文明确建议读者去做的动作（动词开头），没有就返回空数组。
- quotes 只在原文有明确金句时摘一句（≤40字，逐字摘录），没有就返回空数组。
- value：高（信息密度大或视角稀缺）/ 中（可信但常规）/ 低（回答很短或主要在凑字数）。
- note：如果这篇有需要注意的偏见、时效性问题、利益相关，写在这里，否则留空。
- ${NOTE_SCHEMA}`;

    let parsed;
    try {
      const text = await generate(prompt, { maxTokens: 3200, signal });
      parsed = parseJsonLoose(text);
    } catch (error) {
      if (error?.message === 'cancelled') throw error;
      parsed = undefined;
    }
    let batchNotes = normalizeNotes(parsed);
    if (batchNotes.length === 0) batchNotes = fallbackNotes(batch);
    // Align to batch order even if the model dropped, reordered or renamed entries.
    const aligned = batch.map((article, local) => {
      const matched =
        batchNotes.find((note) => note.key && note.key === article.key) ||
        batchNotes.find((note) => note.title && normalizeForMatch(note.title) === normalizeForMatch(article.title)) ||
        batchNotes[local] ||
        fallbackNotes([article])[0];
      return { ...matched, key: article.key, title: matched.title || article.title };
    });
    notes.push(...aligned);
    onProgress?.({
      stage: 'notes',
      progress: clamp((index + 1) / batches.length, 0, 1),
      message: `要点卡 ${Math.min(batches.length, index + 1)}/${batches.length} 组，共 ${notes.length}/${articles.length} 篇`,
    });
  }
  return notes;
}

/* -------------------------------------------------------------------------- */
/* Pass 2 — one cross-article synthesis over the note cards                    */
/* -------------------------------------------------------------------------- */

function buildCards(notes) {
  return notes
    .map((note, index) => {
      const lines = [`[${index + 1}] 《${note.title}》｜价值：${note.value || '中'}`];
      if (note.thesis) lines.push(`主张：${cut(note.thesis, 90)}`);
      if (note.points?.length) lines.push(`要点：${cut(note.points.slice(0, 3).join('；'), 110)}`);
      if (note.evidence?.length) lines.push(`论据：${cut(note.evidence.slice(0, 2).join('；'), 90)}`);
      if (note.actions?.length) lines.push(`可执行：${cut(note.actions.slice(0, 2).join('；'), 80)}`);
      if (note.quotes?.length) lines.push(`金句：${cut(note.quotes[0], 50)}`);
      if (note.note) lines.push(`注意：${cut(note.note, 40)}`);
      return lines.join('\n');
    })
    .join('\n\n');
}

function synthesisPrompt({ notes, meta, profile }) {
  const [mapMin, mapMax] = profile.mapRange;
  const lengths =
    profile.key === 'brief'
      ? { insight: '40-60', verdict: '40-60', mapSummary: '25-40', why: '15-25', action: '20-35' }
      : profile.key === 'deep'
        ? { insight: '90-140', verdict: '120-180', mapSummary: '60-100', why: '30-50', action: '30-50' }
        : { insight: '60-90', verdict: '80-120', mapSummary: '40-70', why: '20-35', action: '25-40' };
  return `${SYSTEM_RULES}

这是一次知乎收藏阅读的「要点卡」，共 ${notes.length} 篇，编号 [1]…[${notes.length}]。收藏夹：${meta.collections.join('、') || '未命名'}。

${buildCards(notes)}

请把要点卡综合成一份「${profile.label}」档读后报告。只输出一个 JSON 对象，不要 Markdown 代码块，不要解释文字：
${SYNTHESIS_SCHEMA}

硬性要求：
- title 具体，不要「收藏夹报告」这类空标题；lead 80 字内说清这批内容在讲什么、值不值得读。
- knowledgeMap 给 ${mapMin}-${mapMax} 个主题簇，覆盖全部篇目；每簇的 representative 与 articles 必须是上面真实出现过的篇目标题。
- viewpoints 给 2-4 个真正对立的争点（A 方 vs B 方），标注各自依据的篇目；材料没有对立就返回 {"insufficient":"具体原因"}，不要硬造。
- insights 至少 ${profile.insights} 条，必须是单篇读不出来的跨篇结论；每条在 sources 里写依据的篇目标题（1-3 个）。
- readingOrder 分 mustRead / optional / skip 三档，每项给 title、why、minutes（整数分钟）；必读 2-4 篇。
- actions 至少 ${profile.actions} 条，每条以动词开头、能在一两周内做完，sources 标注依据篇目。
- quotes 恰好 ${profile.quotes} 条，逐字摘自要点卡里的金句，source 写篇目标题；不够就少给，不要改写。
- 篇幅（${profile.label}档）：insights 每条 ${lengths.insight} 字；viewpoints 的 verdict ${lengths.verdict} 字；knowledgeMap 每簇 summary ${lengths.mapSummary} 字；readingOrder 每项 why ${lengths.why} 字；actions 每条 ${lengths.action} 字。
- 任何区块材料不足时，用 {"insufficient":"具体原因"} 代替数组，不要返回空数组。
- 所有篇目标题只能取自上面的要点卡，禁止新造。`;
}

function synthesisMaxTokens(profile) {
  if (profile.key === 'deep') return 9000;
  if (profile.key === 'brief') return 4000;
  return 6000;
}

async function generateJson({ generate, prompt, signal, maxTokens = 3000 }) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const text = await generate(
      attempt === 0 ? prompt : `${prompt}\n\n【重要】上一次输出不是合法 JSON。这次只输出 JSON 对象，不要任何解释文字，不要 Markdown 代码块以外的内容。`,
      { maxTokens, signal },
    );
    const parsed = parseJsonLoose(text);
    if (parsed && typeof parsed === 'object') return parsed;
  }
  return undefined;
}

/* -------------------------------------------------------------------------- */
/* Synthesis normalisation + traceability                                     */
/* -------------------------------------------------------------------------- */

function resolveTitle(notes, value) {
  const raw = typeof value === 'string' ? value : value?.title ?? value?.name ?? '';
  const cleaned = String(raw ?? '').replace(/^《+|》+$/g, '').trim();
  if (!cleaned) return '';
  const numeric = Number(cleaned.replace(/^\[|\]$/g, ''));
  if (Number.isInteger(numeric) && numeric >= 1 && numeric <= notes.length) return notes[numeric - 1].title;
  const needle = normalizeForMatch(cleaned);
  if (!needle) return '';
  const exact = notes.find((note) => normalizeForMatch(note.title) === needle);
  if (exact) return exact.title;
  const fuzzy = notes.find((note) => {
    const title = normalizeForMatch(note.title);
    return title && (title.includes(needle) || needle.includes(title));
  });
  return fuzzy ? fuzzy.title : '';
}

function extractTitles(text, notes) {
  const found = [];
  const pattern = /《([^》]{1,80})》/g;
  let match;
  const source = String(text ?? '');
  while ((match = pattern.exec(source))) {
    const title = resolveTitle(notes, match[1]);
    if (title) found.push(title);
  }
  return unique(found);
}

function readSection(body, keys) {
  for (const key of keys) {
    const value = body?.[key];
    if (value !== undefined && value !== null) return splitSection(value);
  }
  return { items: [], insufficient: '' };
}

function splitSection(value) {
  if (typeof value === 'string') {
    const text = cut(value, 300);
    return { items: text ? [text] : [], insufficient: '' };
  }
  if (Array.isArray(value)) return { items: value, insufficient: '' };
  if (typeof value !== 'object') return { items: [], insufficient: '' };
  const insufficient = cut(value.insufficient ?? value.reason ?? '', 140);
  if (Array.isArray(value.items)) return { items: value.items, insufficient };
  if (Array.isArray(value.list)) return { items: value.list, insufficient };
  if (Array.isArray(value.data)) return { items: value.data, insufficient };
  const numericKeys = Object.keys(value).filter((key) => /^\d+$/.test(key));
  if (numericKeys.length) {
    return {
      items: numericKeys.sort((a, b) => Number(a) - Number(b)).map((key) => value[key]),
      insufficient,
    };
  }
  // A model that was asked for an array sometimes returns one item bare.
  if (['issue', 'text', 'insight', 'name', 'title', 'thesis', 'point', 'conclusion'].some((key) => key in value)) {
    return { items: [value], insufficient };
  }
  return { items: [], insufficient };
}

function normalizeCluster(item, notes) {
  if (typeof item === 'string') {
    const name = cut(item, 40);
    return name ? { name, count: 0, summary: '', representative: '', articles: [] } : null;
  }
  if (!item || typeof item !== 'object') return null;
  const name = cut(item.name ?? item.title ?? item.cluster ?? item.theme, 40);
  if (!name) return null;
  const articles = unique(
    toArray(item.articles ?? item.titles ?? item.keys ?? item.sources)
      .map((value) => resolveTitle(notes, value))
      .filter(Boolean),
  );
  const representative = resolveTitle(notes, item.representative ?? item.rep ?? '') || articles[0] || '';
  const count = Number(item.count) > 0 ? Math.round(Number(item.count)) : articles.length;
  return {
    name,
    count,
    summary: cut(item.summary ?? item.thesis ?? item.oneLine ?? item.description, 140),
    representative,
    articles,
  };
}

function fallbackClusters(notes) {
  const groups = new Map();
  for (const note of notes) {
    const tag = note.tags[0] || '其他';
    if (!groups.has(tag)) groups.set(tag, []);
    groups.get(tag).push(note);
  }
  return [...groups.entries()]
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 7)
    .map(([tag, group]) => ({
      name: tag,
      count: group.length,
      summary: `${tag}：${group[0].thesis || group[0].title}`,
      representative: group[0].title,
      articles: group.map((note) => note.title),
    }));
}

function normalizeSide(side, notes) {
  if (!side) return { label: '', sources: [] };
  if (typeof side === 'string') {
    const label = cut(side, 90);
    return { label, sources: extractTitles(label, notes) };
  }
  const label = cut(side.label ?? side.stance ?? side.name ?? side.text ?? side.summary, 90);
  const sources = unique(
    toArray(side.sources ?? side.source ?? side.keys ?? side.articles)
      .map((value) => resolveTitle(notes, value))
      .filter(Boolean)
      .concat(extractTitles(label, notes)),
  );
  return { label, sources };
}

function normalizeViewpoint(item, notes) {
  if (typeof item === 'string') {
    const issue = cut(item, 90);
    return issue ? { issue, sideA: { label: '', sources: [] }, sideB: { label: '', sources: [] }, verdict: '' } : null;
  }
  if (!item || typeof item !== 'object') return null;
  let sideA = item.sideA ?? item.a ?? item.side1 ?? item.left;
  let sideB = item.sideB ?? item.b ?? item.side2 ?? item.right;
  if (Array.isArray(item.sides)) {
    sideA = sideA ?? item.sides[0];
    sideB = sideB ?? item.sides[1];
  }
  const issue = cut(item.issue ?? item.question ?? item.topic ?? item.name, 90);
  const a = normalizeSide(sideA, notes);
  const b = normalizeSide(sideB, notes);
  const verdict = cut(item.verdict ?? item.conclusion ?? item.judgement ?? item.summary, 180);
  if (!issue && !a.label && !b.label) return null;
  return { issue: issue || '未命名的争点', sideA: a, sideB: b, verdict };
}

function normalizeInsight(item, notes) {
  if (typeof item === 'string') {
    const text = cut(item, 260);
    return text ? { text, sources: extractTitles(text, notes) } : null;
  }
  if (!item || typeof item !== 'object') return null;
  const text = cut(item.text ?? item.insight ?? item.conclusion ?? item.point ?? item.summary, 280);
  if (!text) return null;
  let sources = unique(
    toArray(item.sources ?? item.source ?? item.keys ?? item.articles)
      .map((value) => resolveTitle(notes, value))
      .filter(Boolean),
  );
  if (!sources.length) sources = extractTitles(text, notes);
  return { text, sources };
}

function normalizeAction(item, notes) {
  const rawText = typeof item === 'string' ? item : item?.text ?? item?.action ?? item?.todo ?? item?.summary;
  const text = cut(String(rawText ?? '').replace(/^[-*•\d.、)\s]+/, ''), 180);
  if (!text) return null;
  let sources = unique(
    toArray(typeof item === 'string' ? [] : item.sources ?? item.source ?? item.keys ?? item.articles)
      .map((value) => resolveTitle(notes, value))
      .filter(Boolean),
  );
  if (!sources.length) sources = extractTitles(text, notes);
  return { text, sources };
}

function normalizeQuote(item, notes) {
  if (typeof item === 'string') {
    const [rawText, rawSource] = String(item)
      .split(/——|--/)
      .map((part) => part.trim());
    const text = cut(rawText.replace(/^「|」$/g, ''), 90);
    if (!text) return null;
    let source = resolveTitle(notes, rawSource || '');
    if (!source) {
      const needle = normalizeForMatch(text).slice(0, 14);
      source = notes.find((note) => note.quotes?.some((quote) => normalizeForMatch(quote).includes(needle)))?.title || '';
    }
    return { text, source, verified: false };
  }
  if (!item || typeof item !== 'object') return null;
  const text = cut(item.text ?? item.quote ?? item.excerpt, 90);
  if (!text) return null;
  const source = resolveTitle(notes, item.source ?? item.from ?? item.title ?? '');
  return { text, source, verified: false };
}

function quoteGrounded(text, articles) {
  const needle = normalizeForMatch(text).slice(0, 14);
  if (needle.length < 6) return false;
  return articles.some((article) => normalizeForMatch(article.text).includes(needle));
}

function estimateMinutes(note, articleByKey) {
  const article = articleByKey.get(note.key);
  const chars = String(article?.text || '').length;
  return clamp(Math.round(chars / 500) || 12, 5, 60);
}

function normalizeReadingItem(item, notes, articleByKey) {
  if (typeof item === 'string') {
    const title = resolveTitle(notes, item);
    if (!title) return null;
    const note = notes.find((row) => row.title === title);
    return { title, why: '', minutes: note ? estimateMinutes(note, articleByKey) : 0 };
  }
  if (!item || typeof item !== 'object') return null;
  const title = resolveTitle(notes, item.title ?? item.name ?? item.article);
  if (!title) return null;
  const note = notes.find((row) => row.title === title);
  const parsed = Number.parseInt(item.minutes ?? item.min ?? item.time, 10);
  const minutes = Number.isFinite(parsed) && parsed > 0 ? clamp(parsed, 1, 180) : note ? estimateMinutes(note, articleByKey) : 0;
  return { title, why: cut(item.why ?? item.reason ?? item.note, 120), minutes };
}

function fallbackReadingOrder(notes, articleByKey) {
  const score = (note) => {
    const valueScore = note.value === '高' ? 3 : note.value === '低' ? 1 : 2;
    return valueScore * 100 + (note.evidence?.length || 0) * 10 + Math.min(String(note.thesis || '').length, 40);
  };
  const ranked = [...notes].sort((a, b) => score(b) - score(a));
  const out = { mustRead: [], optional: [], skip: [] };
  for (const note of ranked) {
    const item = { title: note.title, why: '', minutes: estimateMinutes(note, articleByKey) };
    if (out.mustRead.length < Math.min(3, ranked.length)) out.mustRead.push(item);
    else if (out.optional.length < 3) out.optional.push(item);
    else out.skip.push({ title: note.title, why: note.value === '低' ? '要点卡判断价值偏低' : '与其余篇目重复度高', minutes: 0 });
  }
  return out;
}

function normalizeReadingOrder(raw, notes, articles) {
  const articleByKey = new Map(articles.map((article) => [article.key, article]));
  const empty = { mustRead: [], optional: [], skip: [] };
  let parsed = empty;
  if (Array.isArray(raw)) {
    parsed = { mustRead: raw, optional: [], skip: [] };
  } else if (raw && typeof raw === 'object') {
    parsed = {
      mustRead: toArray(raw.mustRead ?? raw.must ?? raw.必读 ?? raw.required),
      optional: toArray(raw.optional ?? raw.choose ?? raw.选读 ?? raw.recommended),
      skip: toArray(raw.skip ?? raw.skippable ?? raw.可跳过 ?? raw.dropped),
    };
  }
  const normalizeList = (list) =>
    dedupeBy(
      list.map((item) => normalizeReadingItem(item, notes, articleByKey)).filter(Boolean),
      (item) => item.title,
    );
  const out = { mustRead: normalizeList(parsed.mustRead), optional: normalizeList(parsed.optional), skip: normalizeList(parsed.skip) };
  // A title may only live in one bucket: mustRead wins over optional, optional over skip.
  const seen = new Set(out.mustRead.map((item) => item.title));
  out.optional = out.optional.filter((item) => !seen.has(item.title));
  for (const item of out.optional) seen.add(item.title);
  out.skip = out.skip.filter((item) => !seen.has(item.title));
  // Never leave "必读" empty when we do have material.
  if (!out.mustRead.length && notes.length) {
    const fallback = fallbackReadingOrder(notes, articleByKey);
    const taken = new Set([...seen, ...out.optional.map((item) => item.title), ...out.skip.map((item) => item.title)]);
    out.mustRead = fallback.mustRead.filter((item) => !taken.has(item.title)).slice(0, 3);
  }
  return out;
}

function normalizeSynthesis(raw, { notes, profile, articles, failureReason = '' }) {
  const body = Array.isArray(raw) ? { insights: raw } : raw && typeof raw === 'object' ? raw : {};
  const insufficient = {};

  const mapRead = readSection(body, ['knowledgeMap', 'knowledge_map', 'map', 'clusters', '知识地图']);
  let clusters = mapRead.items.map((item) => normalizeCluster(item, notes)).filter(Boolean);
  if (!clusters.length) clusters = fallbackClusters(notes);
  clusters = clusters.slice(0, profile.mapRange[1]);
  if (!clusters.length) {
    insufficient.knowledgeMap = mapRead.insufficient || '要点卡里没有可归并的主题标签，跨篇综合也没有给出主题簇';
  } else if (notes.length < profile.mapRange[0]) {
    insufficient.knowledgeMap = `只有 ${notes.length} 篇材料，凑不出 ${profile.mapRange[0]} 个以上的主题簇，这里按现有标签归并`;
  } else if (clusters.length < profile.mapRange[0]) {
    insufficient.knowledgeMap = `要点卡只归并出 ${clusters.length} 个主题簇（${profile.label}档期望 ${profile.mapRange[0]}-${profile.mapRange[1]} 个），材料主题过于集中`;
  }

  const viewRead = readSection(body, ['viewpoints', 'viewpointGroups', 'contrasts', '观点谱系']);
  const viewpoints = viewRead.items.map((item) => normalizeViewpoint(item, notes)).filter(Boolean);
  if (!viewpoints.length) {
    insufficient.viewpoints =
      notes.length < 2
        ? `只有 ${notes.length} 篇材料，构不成观点对照`
        : viewRead.insufficient ||
          (failureReason
            ? `跨篇综合没有返回可解析的结果（${failureReason}），要点卡里也没有成组的相反主张`
            : '这批材料基本在同一立场上展开，要点卡里没有成组的相反主张，不硬造对立');
  }

  const insightRead = readSection(body, ['insights', 'crossCuttingInsights', '跨篇综合洞见', 'conclusions']);
  const insights = dedupeBy(
    insightRead.items.map((item) => normalizeInsight(item, notes)).filter(Boolean),
    (item) => normalizeForMatch(item.text),
  );
  if (!insights.length) {
    insufficient.insights =
      insightRead.insufficient ||
      (failureReason
        ? `跨篇综合没有返回可解析的结果（${failureReason}），单篇要点卡不足以安全地推出跨篇结论`
        : notes.length < 2
          ? `只有 ${notes.length} 篇材料，提炼不出跨篇洞见`
          : '可用材料没有支撑起跨篇结论');
  } else if (insights.length < profile.insights) {
    insufficient.insights = `可用材料只支持 ${insights.length} 条跨篇洞见（${profile.label}档要求 ≥${profile.insights} 条），不足部分不编造`;
  }

  const actionRead = readSection(body, ['actions', 'actionItems', '可执行清单', 'todos']);
  let actions = actionRead.items.map((item) => normalizeAction(item, notes)).filter(Boolean);
  if (!actions.length) {
    // Deterministic backfill: actions already recorded per article, each still traceable.
    actions = notes.flatMap((note) => (note.actions || []).map((text) => ({ text: cut(text, 180), sources: [note.title] })));
  }
  actions = dedupeBy(actions, (item) => normalizeForMatch(item.text));
  if (!actions.length) {
    insufficient.actions = actionRead.insufficient || '要点卡里没有记录可执行点';
  } else if (actions.length < profile.actions) {
    insufficient.actions = `可用材料只支持 ${actions.length} 条可执行动作（${profile.label}档要求 ≥${profile.actions} 条），不足部分不编造`;
  }

  const quoteRead = readSection(body, ['quotes', '金句库', 'excerpts']);
  let quotes = quoteRead.items.map((item) => normalizeQuote(item, notes)).filter(Boolean);
  if (!quotes.length) {
    quotes = notes.flatMap((note) => (note.quotes || []).map((text) => ({ text: cut(text, 90), source: note.title, verified: false })));
  }
  quotes = dedupeBy(quotes, (item) => normalizeForMatch(item.text)).slice(0, profile.quotes);
  for (const quote of quotes) quote.verified = quoteGrounded(quote.text, articles);
  if (!quotes.length) {
    insufficient.quotes = quoteRead.insufficient || '要点卡里没有可引用的原文短句';
  } else if (quotes.length < profile.quotes) {
    insufficient.quotes = `只摘到 ${quotes.length} 条可引用金句（${profile.label}档要求 ${profile.quotes} 条），原文没有更多可独立摘录的句子`;
  }

  const readingOrder = normalizeReadingOrder(
    body.readingOrder ?? body.reading_order ?? body.精读顺序 ?? body.reading,
    notes,
    articles,
  );

  return {
    title: cut(body.title ?? body.headline, 80),
    lead: cut(body.lead ?? body.overview ?? body.summary, 160),
    gaps: cut(body.gaps ?? body.gap, 180),
    sections: { knowledgeMap: clusters, viewpoints, insights, readingOrder, actions, quotes },
    insufficient,
  };
}

/* -------------------------------------------------------------------------- */
/* Markdown assembly                                                          */
/* -------------------------------------------------------------------------- */

function totalMinutes(readingOrder) {
  return [...(readingOrder.mustRead || []), ...(readingOrder.optional || [])].reduce((sum, item) => sum + (item.minutes || 0), 0);
}

function insufficiency(reason) {
  return `> ${INSUFFICIENT_PREFIX}${reason}`;
}

function sourceTag(sources) {
  if (!sources?.length) return '依据未标注（模型没给出出处，按推论处理）';
  return `依据：${sources.map((title) => `《${title}》`).join('、')}`;
}

function renderKnowledgeMap(section, reason) {
  const lines = [];
  section.forEach((cluster, index) => {
    const count = cluster.count || cluster.articles?.length || 0;
    const meta = [count ? `覆盖 ${count} 篇` : '', cluster.representative ? `代表篇：《${cluster.representative}》` : '']
      .filter(Boolean)
      .join(' · ');
    lines.push(`**${index + 1}. ${cluster.name}**${meta ? `（${meta}）` : ''}`);
    if (cluster.summary) lines.push(cluster.summary);
    lines.push('');
  });
  if (reason) lines.push(insufficiency(reason));
  return lines.join('\n').trim();
}

function renderViewpoints(section, reason) {
  const lines = [];
  section.forEach((issue) => {
    lines.push(`### 争点：${issue.issue}`);
    const side = (label, data) => {
      const head = data.label ? `**${label}**：${data.label}` : `**${label}**：只标注了依据篇目`;
      return `- ${head}${data.sources.length ? `（${data.sources.map((title) => `《${title}》`).join('、')}）` : ''}`;
    };
    lines.push(side('A 方', issue.sideA));
    lines.push(side('B 方', issue.sideB));
    if (issue.verdict) lines.push(`- **裁决**：${issue.verdict}`);
    lines.push('');
  });
  if (reason) lines.push(insufficiency(reason));
  return lines.join('\n').trim();
}

function renderInsights(section, reason) {
  const lines = section.map(
    (insight, index) => `${index + 1}. ${insight.text}\n   > ${sourceTag(insight.sources)}`,
  );
  if (reason) lines.push(insufficiency(reason));
  return lines.join('\n').trim();
}

function renderReadingOrder(section, reason, label) {
  const bucket = (title, list, showMinutes) => {
    const lines = [`### ${title}`];
    if (!list.length) lines.push('- 无');
    for (const item of list) {
      const minutes = showMinutes && item.minutes ? `约 ${item.minutes} 分钟` : '';
      const detail = [minutes, item.why].filter(Boolean).join(' —— ');
      lines.push(`- **《${item.title}》**${detail ? `：${detail}` : ''}`);
    }
    return lines.join('\n');
  };
  const total = totalMinutes(section);
  const lines = [
    bucket('必读', section.mustRead, true),
    '',
    bucket('选读', section.optional, true),
    '',
    bucket('可跳过', section.skip, false),
  ];
  if (total) lines.push('', `> 合计约 ${total} 分钟（必读 ${section.mustRead.length} 篇 + 选读 ${section.optional.length} 篇）；可跳过 ${section.skip.length} 篇。`);
  if (reason) lines.push('', insufficiency(reason));
  return lines.join('\n').trim();
}

function renderActions(section, reason) {
  const lines = section.map((action) => `- [ ] ${action.text}（${sourceTag(action.sources)}）`);
  if (reason) lines.push(insufficiency(reason));
  return lines.join('\n').trim();
}

function renderQuotes(section, reason) {
  const lines = section.map((quote) => {
    const source = quote.source ? `《${quote.source}》` : '出处未标注';
    const warning = quote.verified ? '' : '（转录自要点卡，未能逐字核对原文）';
    return `> 「${quote.text}」 —— ${source}${warning}`;
  });
  if (reason) lines.push(insufficiency(reason));
  return lines.join('\n').trim();
}

function renderAppendix(notes, limit) {
  if (!limit || !notes.length) return '';
  const ranked = [...notes]
    .sort((a, b) => {
      const score = (note) => (note.value === '高' ? 3 : note.value === '低' ? 1 : 2) * 100 + (note.evidence?.length || 0);
      return score(b) - score(a);
    })
    .slice(0, limit);
  const lines = ['## 附录：逐篇要点卡', '', `> 跨篇综合用到的单篇压缩卡（前 ${ranked.length} 篇），供核对出处与回查。`, ''];
  for (const note of ranked) {
    lines.push(`### 《${note.title}》`);
    if (note.thesis) lines.push(`- 核心论点：${note.thesis}`);
    if (note.evidence?.length) lines.push(`- 关键论据：${note.evidence.join('；')}`);
    if (note.actions?.length) lines.push(`- 可执行点：${note.actions.join('；')}`);
    if (note.note) lines.push(`- 注意：${note.note}`);
    lines.push(`- 价值：${note.value || '中'}`);
    lines.push('');
  }
  return lines.join('\n').trim();
}

function defaultTitle(meta) {
  const name = meta.collections[0];
  return name ? `${name} · 报告` : '收藏夹 · 报告';
}

function assemble({ synthesis, meta, profile, notes, articles }) {
  const { sections, insufficient } = synthesis;
  const blocks = [
    { heading: '一、知识地图', body: renderKnowledgeMap(sections.knowledgeMap, insufficient.knowledgeMap) },
    { heading: '二、观点谱系', body: renderViewpoints(sections.viewpoints, insufficient.viewpoints) },
    { heading: '三、跨篇综合洞见', body: renderInsights(sections.insights, insufficient.insights) },
    { heading: '四、精读顺序', body: renderReadingOrder(sections.readingOrder, insufficient.readingOrder, profile.label) },
    { heading: '五、可执行清单', body: renderActions(sections.actions, insufficient.actions) },
    { heading: '六、金句库', body: renderQuotes(sections.quotes, insufficient.quotes) },
  ];

  const bodyLines = [];
  for (const block of blocks) {
    bodyLines.push(`## ${block.heading}`, '', block.body, '');
  }
  const appendix = renderAppendix(notes, profile.appendix);
  if (appendix) bodyLines.push('---', '', appendix, '');
  const bodyText = bodyLines.join('\n');
  const chars = Math.max(100, Math.round(((bodyText.replace(/\s+/g, '').length + 99) / 100) * 100));

  const lines = [];
  lines.push(`# ${synthesis.title || defaultTitle(meta)}`);
  lines.push('');
  lines.push(`> ${synthesis.lead || '这批收藏合起来在回答同一类问题；下面按能站得住的部分重排。'}`);
  lines.push('>');
  lines.push(
    `> ${profile.label}版 · 共读 ${articles.length} 篇 · 正文约 ${chars} 字 · 收藏夹：${
      meta.collections.join('、') || '未命名'
    } · ${new Date().toLocaleString('zh-CN', { hour12: false })} · 模型：${meta.model}`,
  );
  if (synthesis.gaps) {
    lines.push('>');
    lines.push(`> 共同盲区：${synthesis.gaps}`);
  }
  lines.push('');
  if (profile.key !== 'brief') {
    lines.push('## 目录');
    lines.push('');
    blocks.forEach((block, index) => lines.push(`${index + 1}. ${block.heading}`));
    lines.push('');
  }
  lines.push(bodyText.trim());
  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push(
    `> 报告由 DeepSeek Harness「知乎收藏夹阅读报告」生成：${articles.length} 篇原文先压成要点卡，再做一次跨篇综合。原文观点归原作者，标注「推论」的部分是编辑判断。报告基于所选原文做交叉核读，不等同于外部事实核查；涉及健康、法律、投资等高风险内容，请回到原文或权威来源核对。内容生成前已按不可修改的底层逻辑完成合规审核，不得用于违法或有害用途。`,
  );
  if (meta.failures?.length) {
    lines.push(
      `> 本次有 ${meta.failures.length} 篇因接口限制未能取到正文，已跳过：${meta.failures.slice(0, 5).join('；')}${
        meta.failures.length > 5 ? ' 等' : ''
      }`,
    );
  }
  lines.push('');
  return { markdown: lines.join('\n'), chars };
}

/* -------------------------------------------------------------------------- */
/* Public entry                                                               */
/* -------------------------------------------------------------------------- */

/**
 * Two-phase report: (1) compress every article into a note card, (2) one
 * cross-article synthesis over those cards, then render the six contract blocks.
 *
 * Signature is unchanged from v1: { articles, tier, meta, generate, onProgress, signal }.
 */
export async function buildReport({ articles, tier, meta = {}, generate, onProgress, signal }) {
  const startedAt = Date.now();
  const profile = resolveTier(tier);
  const input = Array.isArray(articles) ? articles : [];
  const usable = input.filter((article) => String(article?.text || '').length >= 80).slice(0, profile.maxArticles);
  if (!usable.length) {
    throw new Error('选中的收藏内容里没有可读正文（可能都是视频、图片或短想法），换一个收藏夹或取消勾选这些内容再试');
  }
  const totalChars = usable.reduce((sum, article) => sum + String(article.text || '').length, 0);
  const reportMeta = {
    collections: toArray(meta.collections).map(String).filter(Boolean),
    model: meta.model ?? '未知',
    failures: toArray(meta.failures),
  };
  if (typeof generate !== 'function') throw new Error('报告引擎缺少模型调用函数 generate');

  const counters = { promptChars: 0, outputChars: 0 };
  const countedGenerate = async (prompt, options = {}) => {
    counters.promptChars += String(prompt || '').length;
    const text = await generate(prompt, options);
    counters.outputChars += String(text || '').length;
    return text;
  };

  // Mandatory, fail-closed compliance review before any analysis/generation.
  await assertPolicyCompliant({
    articles: usable,
    generate: countedGenerate,
    signal,
    onProgress,
  });

  onProgress?.({
    stage: 'notes',
    progress: 0,
    message: `要点卡：逐篇压缩 ${usable.length} 篇（约 ${Math.round(totalChars / 1000)}k 字）`,
  });
  const notes = await extractNotes({
    articles: usable,
    generate: countedGenerate,
    signal,
    notesPerBatch: profile.notesPerBatch,
    onProgress: (event) => onProgress?.({ ...event, progress: 0.05 + event.progress * 0.45 }),
  });

  onProgress?.({ stage: 'synthesis', progress: 0.5, message: `跨篇综合：把 ${notes.length} 张要点卡合成 6 个区块` });
  let raw;
  let failureReason = '';
  try {
    raw = await generateJson({
      generate: countedGenerate,
      prompt: synthesisPrompt({ notes, meta: reportMeta, profile }),
      signal,
      maxTokens: synthesisMaxTokens(profile),
    });
  } catch (error) {
    if (error?.message === 'cancelled') throw error;
    failureReason = safeMessage(error);
    raw = undefined;
  }
  if (!raw) failureReason = failureReason || '模型输出不是可解析的 JSON';
  const synthesis = normalizeSynthesis(raw, { notes, profile, articles: usable, failureReason });
  onProgress?.({
    stage: 'synthesis',
    progress: 0.85,
    message: `跨篇综合完成：洞见 ${synthesis.sections.insights.length} 条 · 动作 ${synthesis.sections.actions.length} 条 · 金句 ${synthesis.sections.quotes.length} 条`,
  });

  onProgress?.({ stage: 'assemble', progress: 0.92, message: '成稿：排版 6 个区块' });
  const { markdown, chars } = assemble({ synthesis, meta: reportMeta, profile, notes, articles: usable });

  const sections = synthesis.sections;
  return {
    markdown,
    tier: profile.key,
    stats: {
      articles: usable.length,
      tokensApprox: Math.round((counters.promptChars + counters.outputChars) / 1.7),
      elapsedMs: Date.now() - startedAt,
      chars,
      sourceChars: totalChars,
      tier: profile.key,
      tierLabel: profile.label,
      themes: sections.knowledgeMap.length,
      insights: sections.insights.length,
      actions: sections.actions.length,
      quotes: sections.quotes.length,
      insufficientSections: Object.keys(synthesis.insufficient),
    },
    sections,
    outline: {
      title: synthesis.title,
      lead: synthesis.lead,
      themes: sections.knowledgeMap.map((cluster) => ({
        name: cluster.name,
        thesis: cluster.summary,
        keys: cluster.articles,
        tension: '',
      })),
      gaps: synthesis.gaps,
    },
    notes,
  };
}

// v1 name kept for any external caller that still imports it.
export const generateReport = buildReport;
