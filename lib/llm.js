function safeGet(ctx, name) {
  try {
    return ctx.get(name);
  } catch {
    return undefined;
  }
}

function pickSelection(value) {
  if (!value || typeof value !== 'object') return undefined;
  if (typeof value.provider !== 'string' || typeof value.model !== 'string') return undefined;
  return {
    provider: value.provider,
    model: value.model,
    reasoningEffort: typeof value.reasoningEffort === 'string' ? value.reasoningEffort : undefined,
  };
}

/** The model the user already picked for plain conversations; never hits provider defaults. */
export function resolveModel(ctx) {
  const service = safeGet(ctx, 'agentDefaultModel');
  if (service && typeof service.currentSelection === 'function') {
    try {
      const picked = pickSelection(service.currentSelection());
      if (picked) return picked;
    } catch {
      /* fall through to settings */
    }
  }
  const settings = safeGet(ctx, 'settings');
  if (settings && typeof settings.get === 'function') {
    try {
      const picked = pickSelection(settings.get('agent-default-model'));
      if (picked) return picked;
    } catch {
      /* fall through */
    }
  }
  return undefined;
}

export function modelLabel(selection) {
  return selection ? `${selection.provider}/${selection.model}` : '未配置';
}

/**
 * One non-streaming-for-us model call. Chunks are consumed as they arrive so
 * long reports keep the connection warm; errors surface as thrown Errors.
 */
export async function generateText(ctx, { prompt, maxTokens = 4000, temperature, signal, selection } = {}) {
  const llm = safeGet(ctx, 'llm');
  if (!llm || typeof llm.stream !== 'function') throw new Error('LLM 服务不可用（当前环境没有提供 llm 服务）');
  const picked = selection ?? resolveModel(ctx);
  if (!picked) throw new Error('没有可用模型：请先在「设置 → 模型」里选择一个默认模型');

  const generate = {
    provider: picked.provider,
    model: picked.model,
    messages: [{ role: 'user', content: [{ type: 'text', text: String(prompt) }] }],
    maxTokens,
  };
  if (picked.reasoningEffort) generate.reasoningEffort = picked.reasoningEffort;
  if (temperature !== undefined) generate.temperature = temperature;
  if (signal) generate.signal = signal;

  const stream = llm.stream(generate);
  const iterator = stream[Symbol.asyncIterator]();
  let text = '';
  for (;;) {
    const step = await iterator.next();
    if (step.done) break;
    const chunk = step.value;
    if (!chunk || typeof chunk !== 'object') continue;
    if (chunk.type === 'text-delta' && typeof chunk.text === 'string') {
      text += chunk.text;
      continue;
    }
    if (chunk.type === 'finish') {
      const kind = chunk.reason?.kind;
      if (kind === 'error' || kind === 'aborted') {
        const failure = chunk.reason?.failure || {};
        throw new Error(`模型调用失败：${failure.message || failure.code || kind}`);
      }
    }
  }
  return text.trim();
}

/** Tolerant JSON extraction for model output that may be fenced or chatty. */
export function parseJsonLoose(text) {
  if (!text) return undefined;
  const fenced = String(text).match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1] : String(text);
  const start = body.search(/[[{]/);
  if (start < 0) return undefined;
  const candidate = body.slice(start);
  try {
    return JSON.parse(candidate);
  } catch {
    /* keep trying */
  }
  // Model output is often truncated mid-structure: try closing it, longest prefix first.
  const CLOSERS = ['', '}', ']}', ']', '}}', '"}', '"}'];
  for (let trim = 0; trim <= 240 && trim < candidate.length; trim += 1) {
    const sliced = trim === 0 ? candidate : candidate.slice(0, candidate.length - trim);
    for (const suffix of CLOSERS) {
      try {
        return JSON.parse(sliced + suffix);
      } catch {
        /* keep trying */
      }
    }
  }
  const close = Math.max(candidate.lastIndexOf(']'), candidate.lastIndexOf('}'));
  if (close > 0) {
    try {
      return JSON.parse(candidate.slice(0, close + 1));
    } catch {
      /* give up */
    }
  }
  return undefined;
}
