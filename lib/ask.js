/**
 * Cited-article Q&A.
 *
 * The user explicitly picks 1..8 saved articles and asks a question. By default
 * the answer is produced in two passes:
 *   1) draft — answer the question strictly from the cited texts;
 *   2) verify — re-check the draft against the cited texts and rewrite it so
 *      unsupported claims are marked, not asserted.
 *
 * This is verification *against the selected sources*. The plugin cannot browse
 * the web from inside the model call, so it must never pretend to have done
 * external fact-checking.
 */

import { POLICY_RULES, assertPolicyCompliant } from './policy.js';

export const ASK_MODES = {
  verify: { key: 'verify', label: '客观核验', verified: true },
  follow: { key: 'follow', label: '按文章思路', verified: false },
};

export const MAX_CITED_ARTICLES = 8;
const PER_ARTICLE_CHARS = 12000;
const TOTAL_SOURCE_CHARS = 60000;
const MIN_ARTICLE_CHARS = 80;

export function normalizeAskMode(value) {
  return value === 'follow' ? 'follow' : 'verify';
}

function text(value) {
  return String(value ?? '').trim();
}

function clip(raw, max) {
  const value = String(raw ?? '');
  if (value.length <= max) return value;
  return `${value.slice(0, max)}\n…（原文过长，已截断 ${value.length - max} 字；引用前请打开原文核对）`;
}

function selectedSources(articles) {
  const list = Array.isArray(articles) ? articles : [];
  const picked = [];
  let remaining = TOTAL_SOURCE_CHARS;
  for (const article of list) {
    if (picked.length >= MAX_CITED_ARTICLES) break;
    const body = text(article?.text);
    if (body.length < MIN_ARTICLE_CHARS) continue;
    const per = Math.min(PER_ARTICLE_CHARS, remaining);
    if (per < MIN_ARTICLE_CHARS) break;
    const clipped = clip(body, per);
    remaining -= Math.min(body.length, per);
    picked.push({ ...article, text: clipped });
  }
  return picked;
}

function sourceBlocks(articles) {
  return articles
    .map((article, index) => {
      const head = [
        `### [${index + 1}] ${text(article.title) || text(article.key) || '未命名文章'}`,
        `作者：${text(article.author) || '匿名'}｜${article.kind === 'article' ? '专栏文章' : article.kind === 'pin' ? '想法' : '问答回答'}｜链接：${text(article.url) || '无'}`,
      ].join('\n');
      return `${head}\n${text(article.text)}`;
    })
    .join('\n\n---\n\n');
}

function articleMeta(articles) {
  return articles.map((article, index) => ({
    index: index + 1,
    key: text(article.key),
    kind: text(article.kind),
    id: text(article.id),
    title: text(article.title) || text(article.key),
    author: text(article.author),
    url: text(article.url),
    chars: text(article.text).length,
  }));
}

const SOURCE_RULES = `${POLICY_RULES}

写作铁律：
1. 只依据我给你的所选文章原文作答，不得编造原文没有的事实、数据、人名、引文或链接。
2. 不盲从作者：作者的主张只是“文章观点”，不等于已证实的事实。凡涉及经验判断、因果、数据或建议，都要说明它来自原文还是你的推断。
3. 明确区分四类内容：文章事实（可在原文中定位）、文章观点（作者立场）、我的推断/建议（给出条件、边界与风险）、存疑或当前材料无法核实。
4. 你无法联网，也不能声称做过外部事实核查。所谓“核验”只指基于所选原文的交叉检查与逻辑一致性审查；原文之外无法确认的事要直说“所选材料不足以核实”。
5. 不要给没有依据或经不起检验的建议；如果问题本身缺少信息，先说明补什么信息才能回答。
6. 中文作答，短句为主，术语第一次出现时用一句话解释。`;

export function buildAskPrompt({ question, articles, mode = 'verify' }) {
  const askMode = normalizeAskMode(mode);
  const picked = selectedSources(articles);
  if (!picked.length) throw new Error('引用的文章里没有可读正文，请换几篇再试。');
  const follow = askMode === 'follow';
  const instruction = follow
    ? `用户明确要求「按文章思路回答」：可以沿用所选文章的分析框架和作者立场，但必须注明哪些是原文观点、哪些不是已证实事实，不得编造。`
    : `请按「客观核验」方式回答：先回答问题，再交叉核对所选文章原文。即使多篇文章观点一致，也只能说“原文如此主张”，不能直接当成事实；对互相矛盾、缺乏证据或无法从原文核实的关键点必须单独列出。`;

  return `${SOURCE_RULES}

${instruction}

用户的问题：
${text(question)}

所选文章原文（共 ${picked.length} 篇，编号 [1]…[${picked.length}]）：
${sourceBlocks(picked)}

请输出 Markdown，按以下结构：
## 结论
先直接回答，并给出适用范围与把握程度。

## 依据与核验
- **文章事实（有原文出处）**：逐条列明，并在句末标注 [篇号]。
- **文章观点（作者主张）**：注明作者与篇号，不把观点写成事实。
- **我的推断与建议**：每条给出前提、边界与可能反例。
- **存疑或无法核实**：列出原文矛盾、证据不足或需要外部资料确认的点。

## 可执行建议
如果问题需要建议，给出能检验、有条件的步骤；如果材料不足，说明还需要什么信息。

## 引用文章
用 [篇号] 标题 — 作者 — 链接 的格式列出实际引用的文章。`;
}

export function buildVerifyPrompt({ question, articles, draft }) {
  const picked = selectedSources(articles);
  if (!picked.length) throw new Error('引用的文章里没有可读正文，请换几篇再试。');
  return `${POLICY_RULES}

你是事实核查编辑。下面有用户的问题、所选文章原文和一份待核查草稿。请对照原文逐条检查草稿并给出最终修订版回答。

核查要求：
1. 删除或改写原文没有依据的断言、数据、引文、链接；不得编造。
2. 检查草稿是否把“作者观点”写成“事实”，是否盲从作者；观点、事实、推断必须分开。
3. 检查是否给出经不起检验的建议；每条建议要有前提、边界或验证方式。
4. 原文之间互相矛盾、证据不足或无法从所选原文确认的点，要明确列为“存疑或无法核实”。
5. 你无法联网，不得声称完成外部事实核查；只能说明基于所选原文的交叉检查结果。
6. 保持中文，短句为主，Markdown 结构清晰。

用户的问题：
${text(question)}

所选文章原文：
${sourceBlocks(picked)}

待核查草稿：
${text(draft)}

请只输出修订后的完整回答（Markdown），不要输出核查过程，不要重复本指令。回答结构：
## 结论
## 依据与核验
（分：文章事实 / 文章观点 / 我的推断与建议 / 存疑或无法核实）
## 可执行建议
## 引用文章`;
}

/**
 * Ask a question using explicitly cited articles.
 * Returns { answer, mode, verified, articles, draftChars }.
 */
export async function askArticles({ question, articles, mode = 'verify', generate, signal, onProgress } = {}) {
  const q = text(question);
  if (!q) throw new Error('问题不能为空：先写下你想问的内容。');
  if (q.length > 4000) throw new Error('问题太长了（最多 4000 字），请精简后再试。');
  if (typeof generate !== 'function') throw new Error('问答引擎缺少模型调用函数 generate');
  const askMode = normalizeAskMode(mode);
  const picked = selectedSources(articles);
  if (!picked.length) throw new Error('引用的文章里没有可读正文，请换几篇再试。');
  const sources = articleMeta(picked);

  // Same immutable compliance gate as report generation: check full source
  // text and the question before drafting anything.
  await assertPolicyCompliant({
    articles: picked,
    question: q,
    generate,
    signal,
    onProgress,
  });

  onProgress?.({ stage: 'draft', message: askMode === 'follow' ? '按文章思路起草回答…' : '读取所选文章并起草回答…' });
  const draft = text(
    await generate(buildAskPrompt({ question: q, articles: picked, mode: askMode }), {
      maxTokens: 12000,
      signal,
    }),
  );
  if (!draft) throw new Error('模型没有返回草稿，请重试。');

  if (askMode === 'follow') {
    return {
      answer: draft,
      mode: 'follow',
      verified: false,
      articles: sources,
      draftChars: draft.length,
    };
  }

  onProgress?.({ stage: 'verify', message: '对照所选原文核验并修订回答…' });
  const verified = text(
    await generate(buildVerifyPrompt({ question: q, articles: picked, draft }), {
      maxTokens: 12000,
      signal,
    }),
  );
  return {
    answer: verified || draft,
    mode: 'verify',
    verified: true,
    articles: sources,
    draftChars: draft.length,
  };
}
