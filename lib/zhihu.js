import { zhihuJson, sleep } from './http.js';
import { htmlToText, shortExcerpt } from './html.js';

const API = 'https://www.zhihu.com/api/v4';

/** 连续请求的最小间隔（毫秒）。v2 契约要求 ≥ 350ms。 */
export const DEFAULT_PACE_MS = 350;
/** 单次运行（一个 client 实例）允许的知乎请求上限。 */
export const MAX_REQUESTS_PER_RUN = 80;

/** 知乎用这两个业务码表示签名/风控拒绝，其余 403 视为权限问题。 */
const FORBIDDEN_RATE_CODES = new Set([10003, 40362]);

const ERROR_DEFAULTS = {
  AUTH_REQUIRED: '还没有连接知乎账号，或当前 Cookie 无权访问。',
  COOKIE_EXPIRED: '知乎 Cookie 已失效。',
  RATE_LIMITED: '知乎请求被限流了，请稍后再试。',
  USER_NOT_FOUND: '没有找到这个知乎用户或收藏夹。',
  UPSTREAM: '知乎接口暂时不可用。',
  SIGNATURE_REQUIRED: '这个请求需要知乎的 x-zse-96 签名，插件侧不逆向。',
  POLICY_BLOCKED: '内容不符合合规审核要求，已终止分析与生成。',
};

/** Error with the six contract error codes; routes/auth turn it into { code, message, fix }. */
export class ZhihuError extends Error {
  constructor(code, message, { cause, status, retryAfter, fix } = {}) {
    super(message || ERROR_DEFAULTS[code] || '知乎请求失败');
    this.name = 'ZhihuError';
    this.code = code in ERROR_DEFAULTS ? code : 'UPSTREAM';
    if (status !== undefined) this.status = status;
    if (retryAfter !== undefined) this.retryAfter = retryAfter;
    if (fix !== undefined) this.fix = fix;
    if (cause !== undefined) this.cause = cause;
  }
}

/**
 * Normalize any thrown value into a ZhihuError. `authOn403` is for endpoints where a
 * 403 means "not public / no permission" instead of risk control.
 */
export function toZhihuError(error, { authOn403 = false } = {}) {
  if (error instanceof ZhihuError) return error;
  const status = Number(error?.status) || 0;
  const upstreamCode = error?.code;
  const message = String(error?.message || '').trim();
  const retryAfter = Number(error?.retryAfter) || 60;

  if (status === 401 || upstreamCode === 100) {
    return new ZhihuError('AUTH_REQUIRED', '知乎返回未登录：Cookie 已失效或没有登录，请重新粘贴 Cookie。', {
      cause: error,
      status: 401,
    });
  }
  if (status === 429) {
    return new ZhihuError('RATE_LIMITED', message || '请求过于频繁（429），请稍后再试。', {
      cause: error,
      status: 429,
      retryAfter,
    });
  }
  if (status === 403) {
    if (authOn403 && !FORBIDDEN_RATE_CODES.has(upstreamCode)) {
      return new ZhihuError('AUTH_REQUIRED', '这个用户或收藏夹不是公开的，或当前 Cookie 没有访问权限。', {
        cause: error,
        status: 403,
      });
    }
    return new ZhihuError('RATE_LIMITED', message || '知乎拒绝了这次请求（403，可能触发了风控）。', {
      cause: error,
      status: 403,
      retryAfter,
    });
  }
  if (status === 404) {
    return new ZhihuError('USER_NOT_FOUND', '没有找到对应的用户或收藏夹。', { cause: error, status: 404 });
  }
  return new ZhihuError('UPSTREAM', message || '知乎接口暂时不可用，请稍后再试。', {
    cause: error,
    status: status || undefined,
  });
}

function isoTime(value) {
  const n = Number(value);
  if (!n) return '';
  const ms = n > 1e12 ? n : n * 1000;
  const date = new Date(ms);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
}

/** Accept whatever the user pasted (Cookie header, full request header, multi-line). */
export function normalizeCookie(raw) {
  let value = String(raw ?? '').trim();
  value = value.replace(/^cookie\s*:\s*/i, '');
  value = value.replace(/[\r\n\t]+/g, ' ');
  value = value.replace(/;\s*/g, '; ').replace(/\s*=\s*/g, '=');
  value = value.replace(/\s{2,}/g, ' ').replace(/;\s*$/, '').trim();
  return value;
}

function stripQuotes(value) {
  let text = String(value ?? '').trim();
  if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) {
    text = text.slice(1, -1);
  }
  return text;
}

function withMeta(cookie, format) {
  const normalized = normalizeCookie(cookie);
  const info = inspectCookie(normalized);
  return { cookie: normalized, format, pairs: info.pairs, hasLoginToken: info.hasLoginToken, hasDc0: info.hasDc0, names: info.names };
}

/**
 * Turn anything the user can plausibly copy into a Cookie header.
 * Supported: Cookie header value, "Cookie: ..." line, full HTTP header block,
 * DevTools cURL ("Copy as cURL"), DevTools cookie table rows (Name<TAB>Value),
 * JSON object, and a bare z_c0 value (Copy value on the z_c0 row).
 */
export function parseCookieInput(raw) {
  const text = String(raw ?? '').trim();
  if (!text) return { cookie: '', format: 'empty', pairs: 0, hasLoginToken: false, hasDc0: false, names: [] };

  if (text.startsWith('{')) {
    try {
      const obj = JSON.parse(text);
      const parts = [];
      for (const [key, value] of Object.entries(obj || {})) {
        if (typeof value === 'string' || typeof value === 'number') parts.push(`${key}=${value}`);
      }
      if (parts.length) return withMeta(parts.join('; '), 'json');
    } catch {
      /* not JSON, fall through */
    }
  }

  const curlHeader = text.match(/(?:-H|--header)\s+['"]\s*cookie\s*:\s*([^'"]+)['"]/i);
  const curlCookie = text.match(/(?:-b|--cookie)\s+['"]([^'"]+)['"]/i);
  if (curlHeader || curlCookie) return withMeta((curlHeader || curlCookie)[1], 'curl');

  const headerLine = text.match(/^\s*cookie\s*:\s*(.+)$/im);
  if (headerLine) return withMeta(headerLine[1], 'header');

  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length > 1 || (lines.length === 1 && lines[0].includes('\t'))) {
    const pairs = [];
    for (const line of lines) {
      const cells = line.includes('\t') ? line.split('\t') : line.includes(',') ? line.split(',') : null;
      if (!cells || cells.length < 2) continue;
      const name = stripQuotes(cells[0]);
      const value = stripQuotes(cells[1]);
      if (!/^[A-Za-z0-9_.-]+$/.test(name) || !value) continue;
      if (/^(name|名称)$/i.test(name)) continue;
      pairs.push(`${name}=${value}`);
    }
    if (pairs.length) return withMeta(pairs.join('; '), 'table');
  }

  if (!/[A-Za-z0-9_.-]+=/.test(stripQuotes(text)) && stripQuotes(text).length >= 16) {
    return withMeta(`z_c0=${stripQuotes(text)}`, 'bare-token');
  }

  return withMeta(text, 'string');
}

export function inspectCookie(value) {
  const pairs = String(value || '')
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean);
  const names = new Set(pairs.map((pair) => pair.split('=')[0]));
  return {
    pairs: pairs.length,
    hasLoginToken: names.has('z_c0'),
    hasDc0: names.has('d_c0'),
    names: [...names],
    length: String(value || '').length,
  };
}

export class ZhihuClient {
  constructor({ cookie, paceMs = DEFAULT_PACE_MS, signal, onProgress, maxRequests = MAX_REQUESTS_PER_RUN } = {}) {
    this.cookie = parseCookieInput(cookie).cookie;
    const pace = Number(paceMs);
    this.paceMs = Number.isFinite(pace) ? Math.max(0, pace) : DEFAULT_PACE_MS;
    const budget = Number(maxRequests);
    this.maxRequests = Number.isFinite(budget) && budget > 0 ? Math.floor(budget) : MAX_REQUESTS_PER_RUN;
    this.requestCount = 0;
    this.signal = signal;
    this.onProgress = onProgress;
    this.profile = undefined;
  }

  async request(path, { retries, authOn403 = false } = {}) {
    if (this.requestCount >= this.maxRequests) {
      throw new ZhihuError(
        'RATE_LIMITED',
        `本次运行已达到 ${this.maxRequests} 次知乎请求上限，请等一会儿再生成，或减少一次处理的篇数。`,
        { retryAfter: 60 },
      );
    }
    this.requestCount += 1;
    const url = path.startsWith('http') ? path : `${API}${path}`;
    if (this.paceMs > 0) await sleep(this.paceMs);
    try {
      return await zhihuJson(url, { cookie: this.cookie, retries, signal: this.signal });
    } catch (error) {
      throw toZhihuError(error, { authOn403 });
    }
  }

  async me() {
    const data = await this.request('/me?include=id,name,url_token,avatar_url,headline,gender', { authOn403: true });
    this.profile = {
      id: data?.id,
      name: data?.name || '知乎用户',
      token: data?.url_token,
      avatar: data?.avatar_url,
      headline: data?.headline || '',
    };
    return this.profile;
  }

  async profileOrThrow() {
    if (this.profile) return this.profile;
    return this.me();
  }

  /** All collections of the signed-in user, including private ones. */
  async listCollections({ limit = 200 } = {}) {
    const me = await this.profileOrThrow();
    if (!me.token) throw new ZhihuError('UPSTREAM', '知乎没有返回 url_token，无法列出收藏夹。');
    const collections = [];
    let offset = 0;
    for (let guard = 0; guard < 20; guard += 1) {
      const data = await this.request(
        `/people/${encodeURIComponent(me.token)}/collections?offset=${offset}&limit=20&include=data[*].answer_count,articles_count,item_count,is_public,description,title,created,updated`,
        { authOn403: true },
      );
      const rows = Array.isArray(data?.data) ? data.data : [];
      for (const row of rows) {
        collections.push(mapCollection(row, me.token));
      }
      this.onProgress?.({ stage: 'collections', loaded: collections.length, message: `已读取 ${collections.length} 个收藏夹` });
      const paging = data?.paging || {};
      if (paging.is_end || rows.length === 0) break;
      offset += rows.length;
      if (collections.length >= limit) break;
    }
    return collections.sort((a, b) => b.itemCount - a.itemCount).slice(0, limit);
  }

  /** Items of one collection, normalized but without full body text. */
  async listCollectionItems(collectionId, { limit = 80, html = false } = {}) {
    const items = [];
    let offset = 0;
    for (let guard = 0; guard < 40; guard += 1) {
      const data = await this.request(
        `/collections/${encodeURIComponent(collectionId)}/items?offset=${offset}&limit=20&include=data[*].content,created,updated,comment_count`,
      );
      const rows = Array.isArray(data?.data) ? data.data : [];
      for (const row of rows) {
        const normalized = normalizeItem(row?.content, { html });
        if (normalized) items.push(normalized);
      }
      this.onProgress?.({
        stage: 'items',
        collectionId,
        loaded: items.length,
        message: `收藏夹 ${collectionId} 已读取 ${items.length} 条`,
      });
      const paging = data?.paging || {};
      if (paging.is_end || rows.length === 0) break;
      offset += rows.length;
      if (items.length >= limit) break;
    }
    return items;
  }

  /** Columns followed by the signed-in user. */
  async listFollowingColumns({ limit = 100 } = {}) {
    const me = await this.profileOrThrow();
    if (!me.token) throw new ZhihuError('UPSTREAM', '知乎没有返回 url_token，无法列出关注的专栏。');
    const columns = [];
    let offset = 0;
    for (let guard = 0; guard < 20; guard += 1) {
      const data = await this.request(
        `/members/${encodeURIComponent(me.token)}/following-columns?offset=${offset}&limit=20`,
        { authOn403: true },
      );
      const rows = Array.isArray(data?.data) ? data.data : [];
      for (const row of rows) columns.push(mapColumn(row));
      this.onProgress?.({ stage: 'columns', loaded: columns.length, message: `已读取 ${columns.length} 个关注专栏` });
      const paging = data?.paging || {};
      if (paging.is_end || rows.length === 0) break;
      offset += rows.length;
      if (columns.length >= limit) break;
    }
    return columns.slice(0, limit);
  }

  /** Items of one column. Unlike collections, the item rows are content payloads directly. */
  async listColumnItems(columnId, { limit = 80, html = false } = {}) {
    const id = parseColumnInput(columnId)?.id || String(columnId || '').trim();
    if (!id) throw new ZhihuError('UPSTREAM', '缺少专栏 id，无法读取专栏文章。');
    const items = [];
    let offset = 0;
    for (let guard = 0; guard < 60; guard += 1) {
      const data = await this.request(
        `/columns/${encodeURIComponent(id)}/items?offset=${offset}&limit=20&include=data[*].content,created,updated,comment_count`,
        { authOn403: true },
      );
      const rows = Array.isArray(data?.data) ? data.data : [];
      for (const row of rows) {
        const normalized = normalizeItem(row, { html });
        if (normalized) items.push({ ...normalized, createdAt: isoTime(normalized.created), chars: String(normalized.text || '').length });
      }
      this.onProgress?.({ stage: 'items', columnId: id, loaded: items.length, message: `专栏 ${id} 已读取 ${items.length} 条` });
      const paging = data?.paging || {};
      if (paging.is_end || rows.length === 0) break;
      offset += rows.length;
      if (items.length >= limit) break;
    }
    return items;
  }

  /** Full body text for one item; falls back to the detail endpoint when the list payload is truncated. */
  async hydrate(item) {
    const current = item.html ? htmlToText(item.html) : { text: item.text || '', images: 0, videos: 0 };
    if (current.text.length >= 400) return { ...item, ...current };
    const detail = await this.fetchDetail(item);
    if (!detail) return { ...item, ...current };
    const normalized = normalizeItem(detail, { html: true });
    if (!normalized) return { ...item, ...current };
    const parsed = normalized.html ? htmlToText(normalized.html) : { text: '', images: 0, videos: 0 };
    return {
      ...item,
      ...normalized,
      title: normalized.title || item.title,
      voteup: normalized.voteup ?? item.voteup,
      comments: normalized.comments ?? item.comments,
      ...parsed,
    };
  }

  async fetchDetail(item) {
    try {
      if (item.kind === 'answer') {
        return await this.request(
          `/answers/${encodeURIComponent(item.id)}?include=content,voteup_count,comment_count,created_time,updated_time,author,question`,
        );
      }
      if (item.kind === 'article') {
        return await this.request(`/articles/${encodeURIComponent(item.id)}?include=content,voteup_count,comment_count,created,updated,author`);
      }
      if (item.kind === 'pin') {
        return await this.request(`/pins/${encodeURIComponent(item.id)}?include=content,created,comment_count,reaction_count,author`);
      }
      if (item.kind === 'zvideo') {
        return await this.request(`/zvideo/${encodeURIComponent(item.id)}?include=title,description,author,statistics`);
      }
    } catch (error) {
      // Auth / rate-limit failures must surface; a single broken item should not kill the run.
      if (error instanceof ZhihuError && (error.code === 'AUTH_REQUIRED' || error.code === 'RATE_LIMITED')) throw error;
      return undefined;
    }
    return undefined;
  }
}

const KIND_LABEL = {
  answer: '回答',
  article: '文章',
  pin: '想法',
  zvideo: '视频',
  question: '问题',
};

export function kindLabel(kind) {
  return KIND_LABEL[kind] || '内容';
}

function mapCollection(row, token) {
  const id = String(row.id);
  return {
    id,
    title: row.title || '未命名收藏夹',
    description: row.description || '',
    isPublic: row.is_public !== false,
    itemCount: Number(row.item_count ?? (Number(row.answer_count || 0) + Number(row.articles_count || 0))) || 0,
    answerCount: Number(row.answer_count || 0),
    articleCount: Number(row.articles_count || 0),
    created: Number(row.created || 0),
    updatedAt: isoTime(row.updated ?? row.created),
    url: `https://www.zhihu.com/people/${encodeURIComponent(token)}/collections/${encodeURIComponent(id)}`,
  };
}

export function mapColumn(row) {
  const id = String(row?.id ?? row?.url_token ?? '').trim();
  const url = /^c_/i.test(id)
    ? `https://zhuanlan.zhihu.com/${encodeURIComponent(id)}`
    : `https://zhuanlan.zhihu.com/column/${encodeURIComponent(id)}`;
  return {
    id,
    title: row?.title || '未命名专栏',
    description: row?.description || '',
    author: row?.author?.name || '',
    avatar: row?.image_url || row?.author?.avatar_url || '',
    itemCount: Number.isFinite(Number(row?.articles_count)) ? Number(row.articles_count) : undefined,
    followers: Number.isFinite(Number(row?.followers)) ? Number(row.followers) : undefined,
    updatedAt: isoTime(row?.updated ?? row?.updated_time ?? row?.created),
    url,
  };
}

/** Pull a column id out of `c_123`, `https://zhuanlan.zhihu.com/c_123` or `/column/123`. */
export function parseColumnInput(input) {
  const raw = String(input ?? '').trim();
  if (!raw) return undefined;
  const match =
    raw.match(/(?:^|\/)(c_[A-Za-z0-9_-]+)/) ||
    raw.match(/zhuanlan\.zhihu\.com\/(?:column\/)?([A-Za-z0-9_-]+)/i) ||
    raw.match(/\/column\/([A-Za-z0-9_-]+)/i);
  let id = match?.[1];
  if (!id && /^[A-Za-z0-9_-]{3,64}$/.test(raw)) id = raw;
  if (!id) return undefined;
  return {
    id,
    url: /^c_/i.test(id)
      ? `https://zhuanlan.zhihu.com/${encodeURIComponent(id)}`
      : `https://zhuanlan.zhihu.com/column/${encodeURIComponent(id)}`,
  };
}

/** Pull a url_token out of "zhihu", "zhihu.com/people/zhihu", a full profile URL, etc. */
export function parseUserInput(input) {
  const raw = String(input ?? '').trim().replace(/^@/, '');
  if (!raw) return undefined;
  const urlMatch =
    raw.match(/zhihu\.com\/people\/([^/?#\s]+)/i) || raw.match(/^\/?people\/([^/?#\s]+)/i);
  let token = urlMatch?.[1];
  if (!token && /^[A-Za-z0-9_.-]{2,64}$/.test(raw)) token = raw;
  if (!token) return undefined;
  try {
    token = decodeURIComponent(token);
  } catch {
    /* keep the raw token */
  }
  if (!token) return undefined;
  return { token, url: `https://www.zhihu.com/people/${encodeURIComponent(token)}` };
}

/**
 * Resolve a username / profile URL to a public profile card.
 * The optional second argument is a test/内部 hook; the contract call resolveUser(input) works.
 */
export async function resolveUser(input, { cookie, paceMs, client } = {}) {
  const parsed = parseUserInput(input);
  if (!parsed) {
    throw new ZhihuError(
      'USER_NOT_FOUND',
      '无法识别这个输入：请输入知乎用户名（如 zhihu）或主页链接（https://www.zhihu.com/people/zhihu）。',
      { retryAfter: undefined },
    );
  }
  const api = client ?? new ZhihuClient({ cookie, paceMs });
  let data;
  try {
    data = await api.request(
      `/members/${encodeURIComponent(parsed.token)}?include=id,name,url_token,headline,avatar_url,answer_count,articles_count`,
    );
  } catch (error) {
    const mapped = toZhihuError(error);
    if (mapped.code === 'USER_NOT_FOUND') {
      throw new ZhihuError('USER_NOT_FOUND', `没有找到用户「${parsed.token}」，检查用户名是否拼错。`);
    }
    throw mapped;
  }
  if (!data || (!data.id && !data.name && !data.url_token)) {
    throw new ZhihuError('USER_NOT_FOUND', `没有找到用户「${parsed.token}」。`);
  }
  const token = data.url_token || parsed.token;
  return {
    token,
    name: data.name || token,
    headline: data.headline || '',
    url: `https://www.zhihu.com/people/${encodeURIComponent(token)}`,
    avatarUrl: data.avatar_url || '',
    answerCount: Number(data.answer_count) || 0,
    articleCount: Number(data.articles_count) || 0,
  };
}

/** Public collections of any user. 401/403 (non-risk-control) become AUTH_REQUIRED. */
export async function listUserCollections(token, { limit = 50, cookie, paceMs, client } = {}) {
  const userToken = String(token || '').trim();
  if (!userToken) throw new ZhihuError('USER_NOT_FOUND', '缺少用户名，无法列出收藏夹。');
  const api = client ?? new ZhihuClient({ cookie, paceMs });
  const collections = [];
  let offset = 0;
  for (let guard = 0; guard < 20; guard += 1) {
    let data;
    try {
      data = await api.request(
        `/people/${encodeURIComponent(userToken)}/collections?offset=${offset}&limit=20&include=data[*].answer_count,articles_count,item_count,is_public,description,title,created,updated`,
        { authOn403: true },
      );
    } catch (error) {
      throw toZhihuError(error, { authOn403: true });
    }
    const rows = Array.isArray(data?.data) ? data.data : [];
    for (const row of rows) collections.push(mapCollection(row, userToken));
    if (rows.length === 0) break;
    const paging = data?.paging || {};
    if (paging.is_end) break;
    offset += rows.length;
    if (collections.length >= limit) break;
  }
  return collections.sort((a, b) => b.itemCount - a.itemCount).slice(0, limit);
}

/** Items of any public collection, paginated to `limit`. */
export async function listUserCollectionItems(token, collectionId, { limit = 60, cookie, paceMs, client, html = false } = {}) {
  const id = String(collectionId || '').trim();
  if (!id) throw new ZhihuError('UPSTREAM', '缺少收藏夹 id，无法读取条目。');
  const api = client ?? new ZhihuClient({ cookie, paceMs });
  const items = [];
  let offset = 0;
  for (let guard = 0; guard < 40; guard += 1) {
    let data;
    try {
      data = await api.request(
        `/collections/${encodeURIComponent(id)}/items?offset=${offset}&limit=20&include=data[*].content,created,updated,comment_count`,
        { authOn403: true },
      );
    } catch (error) {
      throw toZhihuError(error, { authOn403: true });
    }
    const rows = Array.isArray(data?.data) ? data.data : [];
    for (const row of rows) {
      const normalized = normalizeItem(row?.content, { html });
      if (!normalized) continue;
      items.push({ ...normalized, createdAt: isoTime(normalized.created), chars: String(normalized.text || '').length });
    }
    if (rows.length === 0) break;
    const paging = data?.paging || {};
    if (paging.is_end) break;
    offset += rows.length;
    if (items.length >= limit) break;
  }
  return items.slice(0, limit);
}

/** Columns followed by any user (or yourself with a session cookie). */
export async function listUserColumns(token, { limit = 50, cookie, paceMs, client } = {}) {
  const userToken = String(token || '').trim();
  if (!userToken) throw new ZhihuError('USER_NOT_FOUND', '缺少用户名，无法列出关注的专栏。');
  const api = client ?? new ZhihuClient({ cookie, paceMs });
  const columns = [];
  let offset = 0;
  for (let guard = 0; guard < 20; guard += 1) {
    let data;
    try {
      data = await api.request(`/members/${encodeURIComponent(userToken)}/following-columns?offset=${offset}&limit=20`, {
        authOn403: true,
      });
    } catch (error) {
      throw toZhihuError(error, { authOn403: true });
    }
    const rows = Array.isArray(data?.data) ? data.data : [];
    for (const row of rows) columns.push(mapColumn(row));
    if (rows.length === 0) break;
    const paging = data?.paging || {};
    if (paging.is_end) break;
    offset += rows.length;
    if (columns.length >= limit) break;
  }
  return columns.slice(0, limit);
}

/** Items of a column (id, slug or URL). Rows are content payloads, not `row.content` wrappers. */
export async function listUserColumnItems(columnId, { limit = 60, cookie, paceMs, client, html = false } = {}) {
  const parsed = parseColumnInput(columnId);
  if (!parsed) throw new ZhihuError('UPSTREAM', '无法识别专栏链接或 id。', { fix: '请粘贴专栏首页链接，或形如 c_123456 的专栏 id。' });
  const api = client ?? new ZhihuClient({ cookie, paceMs });
  const items = [];
  let offset = 0;
  for (let guard = 0; guard < 60; guard += 1) {
    let data;
    try {
      data = await api.request(
        `/columns/${encodeURIComponent(parsed.id)}/items?offset=${offset}&limit=20&include=data[*].content,created,updated,comment_count`,
        { authOn403: true },
      );
    } catch (error) {
      throw toZhihuError(error, { authOn403: true });
    }
    const rows = Array.isArray(data?.data) ? data.data : [];
    for (const row of rows) {
      const normalized = normalizeItem(row, { html });
      if (!normalized) continue;
      items.push({ ...normalized, createdAt: isoTime(normalized.created), chars: String(normalized.text || '').length });
    }
    if (rows.length === 0) break;
    const paging = data?.paging || {};
    if (paging.is_end) break;
    offset += rows.length;
    if (items.length >= limit) break;
  }
  return items.slice(0, limit);
}

/** Full body + metadata for one item (reuses the v1 hydration path). */
export async function fetchItemContent(item, { cookie, paceMs, client } = {}) {
  if (!item || typeof item !== 'object' || !item.kind || !item.id) {
    throw new ZhihuError('UPSTREAM', '条目信息不完整，无法抓取正文。');
  }
  const api = client ?? new ZhihuClient({ cookie, paceMs });
  const hydrated = await api.hydrate(item);
  return {
    ...hydrated,
    createdAt: isoTime(hydrated.created),
    chars: String(hydrated.text || '').length,
    kindLabel: kindLabel(hydrated.kind),
  };
}

/**
 * Normalize one Zhihu content payload (from a collection item or a detail call).
 * Returns undefined for content we cannot read.
 */
export function normalizeItem(content, { html = true } = {}) {
  if (!content || typeof content !== 'object') return undefined;
  const kind = content.type;
  if (!kind) return undefined;
  const author = content.author?.name || '匿名用户';
  const created = Number(content.created_time ?? content.created ?? 0) * 1000;

  if (kind === 'answer' || kind === 'question') {
    const question = content.question || {};
    const title = content.title || question.title || '未命名回答';
    const item = {
      key: `answer:${content.id}`,
      kind: 'answer',
      id: String(content.id),
      title,
      subtitle: question.title && question.title !== title ? question.title : '',
      author,
      voteup: Number(content.voteup_count ?? content.vote_up_count ?? 0),
      comments: Number(content.comment_count ?? 0),
      created,
      url: question.id ? `https://www.zhihu.com/question/${question.id}/answer/${content.id}` : `https://www.zhihu.com/answer/${content.id}`,
      tags: Array.isArray(content.topic_names) ? content.topic_names.slice(0, 6) : [],
      excerpt: html ? shortExcerpt(content.content || '') : '',
    };
    if (html) item.html = content.content || '';
    return item;
  }

  if (kind === 'article') {
    const item = {
      key: `article:${content.id}`,
      kind: 'article',
      id: String(content.id),
      title: content.title || '未命名文章',
      subtitle: '',
      author,
      voteup: Number(content.voteup_count ?? 0),
      comments: Number(content.comment_count ?? 0),
      created,
      url: content.url || `https://zhuanlan.zhihu.com/p/${content.id}`,
      tags: Array.isArray(content.topics) ? content.topics.map((t) => t?.name).filter(Boolean).slice(0, 6) : [],
      excerpt: html ? shortExcerpt(content.content || '') : '',
    };
    if (html) item.html = content.content || '';
    return item;
  }

  if (kind === 'pin') {
    const item = {
      key: `pin:${content.id}`,
      kind: 'pin',
      id: String(content.id),
      title: shortExcerpt(content.content || '', 40) || '想法',
      subtitle: '',
      author,
      voteup: Number(content.reaction_count ?? 0),
      comments: Number(content.comment_count ?? 0),
      created,
      url: `https://www.zhihu.com/pin/${content.id}`,
      tags: [],
      excerpt: html ? shortExcerpt(content.content || '') : '',
    };
    if (html) item.html = content.content || '';
    return item;
  }

  if (kind === 'zvideo') {
    return {
      key: `zvideo:${content.id}`,
      kind: 'zvideo',
      id: String(content.id),
      title: content.title || '视频',
      subtitle: '',
      author,
      voteup: 0,
      comments: Number(content.comment_count ?? 0),
      created,
      url: content.url || `https://www.zhihu.com/zvideo/${content.id}`,
      tags: [],
      excerpt: content.description || '',
      html: '',
      text: content.description || '',
    };
  }

  return undefined;
}
