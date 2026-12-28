import fs from 'node:fs/promises';
import path from 'node:path';
import {
  ZhihuClient,
  ZhihuError,
  resolveUser as resolveZhihuUser,
  listUserCollections as listZhihuUserCollections,
  listUserCollectionItems as listZhihuUserCollectionItems,
  listUserColumns as listZhihuUserColumns,
  listUserColumnItems as listZhihuUserColumnItems,
  parseColumnInput,
  mapColumn,
  fetchItemContent as fetchZhihuItemContent,
  normalizeCookie,
  inspectCookie,
  parseCookieInput,
  kindLabel,
  normalizeItem,
} from './zhihu.js';
import { verifyCookie, importFromBrowser, LOGIN_SOURCES } from './auth.js';
import { createBrowserLogin } from './browser-login.js';
import { readCookie, writeCookie, clearCookie, readPrefs, writePrefs } from './store.js';
import { generateText, resolveModel, modelLabel } from './llm.js';
import { htmlToText } from './html.js';
import * as report from './report.js';
import { askArticles as askWithArticles, MAX_CITED_ARTICLES, normalizeAskMode } from './ask.js';
import { feedbackInfo } from './feedback.js';
import { createJobStore, hashCookie } from './jobs.js';
import { reportDir } from './paths.js';
import { DEMO_ARTICLES, demoCollectionMeta } from './fixture.js';

const { buildReport, resolveTier, tierList } = report;

const NEED_COOKIE =
  '还没有连接知乎账号：请先在「知乎收藏夹」页面点「一键登录（打开窗口扫码）」，或在「其他方式」里粘贴 zhihu.com Cookie（也可设置环境变量 ZHIHU_COOKIE）。';
const COOKIE_FIX =
  '在插件面板点「一键登录（打开窗口扫码）」；或在「其他方式」里粘贴 zhihu.com 的 Cookie 请求头。';
const COOKIE_FIX_ZC0 =
  '推荐直接用「一键登录（打开窗口扫码）」。若手动粘贴，没读到登录态常因为复制的是「某个 cookie 值」或只复制了一半。任选一种：①F12 → Application/应用 → Cookies → https://www.zhihu.com → 把 z_c0 那一行的 Value 双击全选复制；②F12 → Network/网络 → 刷新页面 → 右键任意 zhihu.com 请求 → Copy/复制 → Copy as cURL，整段粘进来；③Cookies 列表里点第一行后 Ctrl+A、Ctrl+C 整表粘进来。插件会自动清洗，格式乱也能认。';
const PROFILE_TTL = 10 * 60 * 1000;

function cookieFromInput(raw) {
  const parsed = parseCookieInput(raw);
  const names = Array.isArray(parsed.names) ? parsed.names.slice(0, 8).join('、') : '';
  if (!parsed.cookie || parsed.cookie.length < 12) {
    throw new ZhihuError('AUTH_REQUIRED', '粘贴的内容里没有读到 Cookie（太短了）。', { fix: COOKIE_FIX_ZC0 });
  }
  if (!parsed.hasLoginToken) {
    throw new ZhihuError(
      'AUTH_REQUIRED',
      `粘贴的内容里没有登录凭证 z_c0（识别为 ${parsed.format} 格式，只找到：${names || '空'}）。`,
      { fix: COOKIE_FIX_ZC0 },
    );
  }
  return parsed.cookie;
}
const COLLECTION_TTL = 5 * 60 * 1000;

const PHASE_BY_STAGE = {
  review: ['review', '合规审核'],
  collections: ['fetch', '抓取'],
  items: ['fetch', '抓取'],
  fetch: ['fetch', '抓取'],
  notes: ['notes', '要点卡'],
  outline: ['synthesize', '跨篇综合'],
  overview: ['synthesize', '跨篇综合'],
  theme: ['synthesize', '跨篇综合'],
  scan: ['synthesize', '跨篇综合'],
  deep: ['synthesize', '跨篇综合'],
  compare: ['synthesize', '跨篇综合'],
  actions: ['synthesize', '跨篇综合'],
  brief: ['synthesize', '跨篇综合'],
  assemble: ['write', '成稿'],
};

function stamp() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

function safeMessage(error) {
  return String(error?.message || error || '未知错误');
}

function clamp01(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

/** Map any tier spelling to the keys the installed report engine actually knows. */
function canonicalTier(value) {
  const key = String(value || 'normal').trim() || 'normal';
  const tiers = report.TIERS && typeof report.TIERS === 'object' ? report.TIERS : undefined;
  if (!tiers || !Object.keys(tiers).length) return key;
  if (tiers[key]) return key;
  if (key === 'deep' && tiers.detailed) return 'detailed';
  if (key === 'detailed' && tiers.deep) return 'deep';
  return 'normal';
}

const KEY_PATTERN = /^(answer|article|pin|zvideo):(.+)$/;
const NO_ITEMS_FIX = '先展开收藏夹勾选具体文章，或直接勾选整个收藏夹，再生成报告。';
const SELECTION_FIX = '先在面板里选一个收藏夹（或展开后勾选具体文章）再生成报告。';

function invalidSelection(message, fix = NO_ITEMS_FIX) {
  const error = new Error(message);
  error.code = 'INVALID_SELECTION';
  error.fix = fix;
  return error;
}

function parseOffsetValue(value) {
  if (value === undefined || value === null || value === '') return 0;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return 0;
  return Math.floor(number);
}

function parseLimitValue(value) {
  if (value === undefined || value === null || value === '') return 60;
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return 60;
  return Math.max(1, Math.min(100, Math.floor(number)));
}

function parseItemKey(value) {
  const key = String(value ?? '').trim();
  const match = key.match(KEY_PATTERN);
  if (!match) return undefined;
  return { key, kind: match[1], id: match[2] };
}

/** Public item view: never leaks html/text; adds excerpt-safe fields and readability. */
function publicItem(item) {
  const { html, text, ...rest } = item;
  const plainFromHtml = html ? htmlToText(html).text : '';
  const knownText = String(text || '') || plainFromHtml;
  const chars = knownText.length || Number(rest.chars) || 0;
  let readable = true;
  let unreadableReason;
  if (rest.kind === 'zvideo') {
    readable = false;
    unreadableReason = 'UNSUPPORTED_KIND';
  } else if (chars >= 80) {
    readable = true;
  } else if (chars > 0) {
    readable = false;
    unreadableReason = 'TOO_SHORT';
  } else if (html && html.length > 0) {
    readable = false;
    unreadableReason = 'NO_CONTENT';
  }
  const excerptRaw = String(rest.excerpt || '');
  const excerpt = excerptRaw.length > 120 ? `${excerptRaw.slice(0, 119)}…` : excerptRaw;
  const view = {
    ...rest,
    excerpt,
    chars,
    kindLabel: kindLabel(rest.kind),
    readable,
  };
  if (unreadableReason) view.unreadableReason = unreadableReason;
  return view;
}

function normalizePickEntries(list, label, fix) {
  if (!Array.isArray(list)) throw invalidSelection(`${label}选择格式不正确。`, fix);
  const merged = [];
  const indexById = new Map();
  for (const raw of list) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw invalidSelection(`${label}选择格式不正确。`, fix);
    }
    const id = String(raw.id ?? '').trim();
    if (!id) throw invalidSelection(`缺少${label} id。`, fix);
    const mode = raw.mode === undefined || raw.mode === null || raw.mode === '' ? 'whole' : String(raw.mode);
    if (mode !== 'whole' && mode !== 'items') {
      throw invalidSelection(`不支持的${label}选择方式：${mode}。`, fix);
    }
    let keys = [];
    if (mode === 'items') {
      if (!Array.isArray(raw.itemKeys) || raw.itemKeys.length === 0) {
        throw invalidSelection(`这个${label}还没有勾选文章。`, NO_ITEMS_FIX);
      }
      for (const value of raw.itemKeys) {
        const key = String(value ?? '').trim();
        if (!KEY_PATTERN.test(key)) {
          throw invalidSelection(`条目 key 格式不正确：${key || '（空）'}。`, `请重新展开${label}勾选具体文章后再生成。`);
        }
        keys.push(key);
      }
    }
    let entry = indexById.get(id);
    if (!entry) {
      entry = { id, whole: false, itemKeys: [] };
      indexById.set(id, entry);
      merged.push(entry);
    }
    if (mode === 'whole') {
      entry.whole = true;
      entry.itemKeys = [];
    } else if (!entry.whole) {
      for (const key of keys) {
        if (!entry.itemKeys.includes(key)) entry.itemKeys.push(key);
      }
    }
  }
  return merged;
}

/**
 * Normalize the requested selection into ordered collection and column entries.
 * New `collections` / `columns` shapes win over legacy fields when present.
 */
function parseSelection(params = {}) {
  if (params.collections !== undefined || params.columns !== undefined) {
    const entries =
      params.collections === undefined ? [] : normalizePickEntries(params.collections, '收藏夹', SELECTION_FIX);
    const columnEntries =
      params.columns === undefined ? [] : normalizePickEntries(params.columns, '专栏', '先在面板里选一个专栏（或展开后勾选具体文章）再生成报告。');
    if (!entries.length && !columnEntries.length) {
      throw invalidSelection('还没有选择收藏夹、专栏或文章。', '先在面板里选一个收藏夹或专栏再生成报告。');
    }
    return { entries, columnEntries, legacyFilter: undefined, legacy: false };
  }

  const ids = uniqueIds([params.collectionId, ...(Array.isArray(params.collectionIds) ? params.collectionIds : [])]);
  const columnIds = uniqueIds([params.columnId, ...(Array.isArray(params.columnIds) ? params.columnIds : [])]).map(
    (value) => parseColumnInput(value)?.id || value,
  );
  if (!ids.length && !columnIds.length) {
    throw invalidSelection('还没有选择收藏夹、专栏或文章。', '先在面板里选一个收藏夹或专栏再生成报告。');
  }
  const wanted = new Set(
    [...(Array.isArray(params.itemKeys) ? params.itemKeys : []), ...(Array.isArray(params.articleIds) ? params.articleIds : [])]
      .map((value) => String(value || '').trim())
      .filter(Boolean),
  );
  return {
    entries: ids.map((id) => ({ id, whole: true, itemKeys: [] })),
    columnEntries: columnIds.map((id) => ({ id, whole: true, itemKeys: [] })),
    legacyFilter: wanted.size ? wanted : undefined,
    legacy: true,
  };
}

function matchesWanted(item, wanted) {
  for (const value of wanted) {
    if (!value) continue;
    if (item.key === value || item.id === value) return true;
    if (!value.includes(':') && item.key.endsWith(`:${value}`)) return true;
  }
  return false;
}

function uniqueIds(values) {
  const seen = new Set();
  const out = [];
  for (const value of values) {
    const id = String(value || '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/**
 * Single implementation of every operation the UI panel, the sidebar page and
 * the `zhihu_digest` tool expose. Nothing is duplicated per surface.
 */
export function createDigestService(ctx) {
  const jobs = createJobStore();
  const jobAliases = new Map();
  const cache = {
    profile: undefined,
    profileAt: 0,
    profileHash: '',
    collections: undefined,
    collectionsAt: 0,
    collectionsHash: '',
    users: new Map(),
    columns: undefined,
    columnsAt: 0,
    columnsHash: '',
    columnsUsers: new Map(),
  };
  let cachedVersion;

  async function currentCookie() {
    const stored = await readCookie(ctx);
    return stored.cookie ? stored : undefined;
  }

  async function profileOf(cookie, { fresh = false } = {}) {
    const hash = hashCookie(cookie);
    if (!fresh && cache.profile && cache.profileHash === hash && Date.now() - cache.profileAt < PROFILE_TTL) {
      return cache.profile;
    }
    const client = new ZhihuClient({ cookie });
    const profile = await client.me();
    cache.profile = profile;
    cache.profileAt = Date.now();
    cache.profileHash = hash;
    return profile;
  }

  async function version() {
    if (cachedVersion) return cachedVersion;
    try {
      const raw = await fs.readFile(new URL('../package.json', import.meta.url), 'utf8');
      cachedVersion = JSON.parse(raw)?.version || '2.0.0';
    } catch {
      cachedVersion = '2.0.0';
    }
    return cachedVersion;
  }

  async function status() {
    const stored = await currentCookie();
    const prefs = await readPrefs();
    const base = {
      connected: false,
      user: null,
      profile: null,
      cookieSet: Boolean(stored?.cookie),
      cookieSource: stored?.source ?? 'none',
      loginSources: LOGIN_SOURCES,
      qrLogin: false,
      prefs: { tier: prefs.tier || 'normal', lastUser: prefs.lastUser || '' },
      tiers: tierList(),
      model: modelLabel(resolveModel(ctx)),
      lastError: undefined,
    };
    if (!stored?.cookie) return base;
    try {
      const profile = await profileOf(stored.cookie);
      const user = {
        token: profile.token,
        name: profile.name,
        avatarUrl: profile.avatar,
        headline: profile.headline || '',
      };
      return { ...base, connected: Boolean(profile.token), user, profile };
    } catch (error) {
      return { ...base, lastError: safeMessage(error) };
    }
  }

  /** Persist a verified cookie and refresh the profile/collections caches. */
  async function persistVerifiedCookie(rawCookie, verifiedUser) {
    const cookie = normalizeCookie(rawCookie);
    await writeCookie(ctx, cookie);
    cache.profile = {
      token: verifiedUser.token,
      name: verifiedUser.name,
      avatar: verifiedUser.avatarUrl,
      headline: '',
    };
    cache.profileAt = Date.now();
    cache.profileHash = hashCookie(cookie);
    cache.collections = undefined;
    cache.collectionsAt = 0;
    cache.columns = undefined;
    cache.columnsAt = 0;
    cache.columnsUsers.clear();
    cache.users.clear();
    return {
      user: verifiedUser,
      profile: cache.profile,
      meta: inspectCookie(cookie),
    };
  }

  /** Validate then persist a pasted Cookie header. */
  async function connect(rawCookie) {
    const raw = cookieFromInput(rawCookie);
    const verified = await verifyCookie(raw);
    if (!verified.ok) {
      if (verified.reason === 'EXPIRED') throw new ZhihuError('COOKIE_EXPIRED', verified.message);
      if (verified.reason === 'NETWORK') throw new ZhihuError('UPSTREAM', verified.message);
      throw new ZhihuError('AUTH_REQUIRED', verified.message, { fix: COOKIE_FIX_ZC0 });
    }
    const saved = await persistVerifiedCookie(raw, verified.user);
    return { ...saved, source: 'cookie' };
  }

  /** Best-effort local browser import; always fails with a human next step. */
  async function connectBrowser() {
    const imported = await importFromBrowser();
    if (!imported.ok) {
      throw new ZhihuError('AUTH_REQUIRED', `从本机浏览器导入失败：${imported.message}`, {
        fix: imported.fix || COOKIE_FIX,
      });
    }
    const verified = imported.user ? { ok: true, user: imported.user } : await verifyCookie(imported.cookie);
    if (!verified.ok) {
      throw new ZhihuError('COOKIE_EXPIRED', `从浏览器导入的 Cookie 验证失败：${verified.message}`, { fix: COOKIE_FIX });
    }
    const saved = await persistVerifiedCookie(imported.cookie, verified.user);
    return {
      ...saved,
      source: 'browser',
      browser: imported.browser,
    };
  }

  let browserLogin;

  /** Read an optional property off ctx without tripping Cordis's undeclared-service guard. */
  function optionalCtx(key) {
    try {
      return ctx && typeof ctx === 'object' ? ctx[key] : undefined;
    } catch {
      return undefined;
    }
  }

  /** Singleton manager for the one-click browser login (injectable via ctx.browserLogin). */
  function browserLoginManager() {
    if (browserLogin) return browserLogin;
    const injected = optionalCtx('browserLogin');
    if (injected) {
      browserLogin = injected;
      return browserLogin;
    }
    const options = optionalCtx('browserLoginOptions') || {};
    browserLogin = createBrowserLogin({
      ...options,
      verifyCookie: async (cookie) => verifyCookie(cookie),
      onCookie: async (cookie, verifiedUser) => {
        await persistVerifiedCookie(cookie, verifiedUser);
      },
    });
    return browserLogin;
  }

  /** Start the zero-F12 login window; returns the snapshot immediately. */
  function startBrowserLogin() {
    const manager = browserLoginManager();
    return typeof manager.start === 'function' ? manager.start() : manager;
  }

  /** Snapshot of the one-click login state machine. */
  function browserLoginStatus() {
    const manager = browserLoginManager();
    return typeof manager.status === 'function' ? manager.status() : { status: 'idle' };
  }

  /** Cancel an in-flight one-click login and clean up its window/profile. */
  async function cancelBrowserLogin() {
    const manager = browserLoginManager();
    if (typeof manager.cancel !== 'function') return typeof manager.status === 'function' ? manager.status() : { status: 'idle' };
    return manager.cancel();
  }

  /** Plugin unload: close any login window and remove its temporary profile. */
  async function dispose() {
    if (!browserLogin) return;
    try {
      if (typeof browserLogin.dispose === 'function') await browserLogin.dispose();
      else if (typeof browserLogin.cancel === 'function') await browserLogin.cancel();
    } catch {
      /* best effort */
    }
  }

  async function disconnect() {
    await clearCookie(ctx);
    cache.profile = undefined;
    cache.collections = undefined;
    cache.columns = undefined;
    cache.columnsUsers.clear();
    cache.users.clear();
    return { ok: true };
  }

  /** Only verify without saving. */
  async function verify(rawCookie) {
    const raw = cookieFromInput(rawCookie);
    const verified = await verifyCookie(raw);
    if (!verified.ok) {
      const code = verified.reason === 'EXPIRED' ? 'COOKIE_EXPIRED' : verified.reason === 'NETWORK' ? 'UPSTREAM' : 'AUTH_REQUIRED';
      throw new ZhihuError(code, verified.message, { fix: COOKIE_FIX_ZC0 });
    }
    return { user: verified.user, meta: inspectCookie(raw) };
  }

  async function resolveUser(input) {
    const stored = await currentCookie();
    // 知乎已对匿名 API 返回 403（实测 /members 与 /people/*/collections 都是 403），
    // 所以先要 Cookie：这一步失败时给出能直接照做的话，而不是抛一个 403。
    if (!stored?.cookie) {
      throw new ZhihuError(
        'AUTH_REQUIRED',
        '知乎现在要求登录后才能读接口（连别人的公开收藏夹也一样，匿名请求会被拒绝）。请先在连接区粘贴你自己的 Cookie。',
        { fix: COOKIE_FIX },
      );
    }
    try {
      return await resolveZhihuUser(input, { cookie: stored.cookie });
    } catch (error) {
      if (error instanceof ZhihuError) throw error;
      throw new ZhihuError('UPSTREAM', safeMessage(error));
    }
  }

  async function listCollections({ token, refresh = false } = {}) {
    const target = String(token || '').trim();
    const stored = await currentCookie();
    let selfToken;
    if (stored?.cookie) {
      try {
        selfToken = (await profileOf(stored.cookie))?.token;
      } catch {
        selfToken = undefined;
      }
    }
    const isSelf = !target || (selfToken && target === selfToken);

    if (isSelf) {
      if (!stored?.cookie) throw new ZhihuError('AUTH_REQUIRED', NEED_COOKIE, { fix: COOKIE_FIX });
      const hash = hashCookie(stored.cookie);
      if (
        !refresh &&
        cache.collections &&
        cache.collectionsHash === hash &&
        Date.now() - cache.collectionsAt < COLLECTION_TTL
      ) {
        return cache.collections;
      }
      const client = new ZhihuClient({ cookie: stored.cookie });
      const collections = await client.listCollections();
      cache.collections = collections;
      cache.collectionsAt = Date.now();
      cache.collectionsHash = hash;
      return collections;
    }

    const cacheKey = `user:${target}`;
    const hit = cache.users.get(cacheKey);
    if (!refresh && hit && Date.now() - hit.at < COLLECTION_TTL) return hit.collections;
    if (!stored?.cookie) {
      throw new ZhihuError(
        'AUTH_REQUIRED',
        '知乎现在要求登录后才能读接口（别人的公开收藏夹也一样）。请先在连接区粘贴你自己的 Cookie，再查别人的收藏夹。',
        { fix: COOKIE_FIX },
      );
    }
    const collections = await listZhihuUserCollections(target, { limit: 200, cookie: stored.cookie });
    cache.users.set(cacheKey, { at: Date.now(), collections });
    return collections;
  }

  async function listColumns({ token, refresh = false } = {}) {
    const target = String(token || '').trim();
    const stored = await currentCookie();
    let selfToken;
    if (stored?.cookie) {
      try {
        selfToken = (await profileOf(stored.cookie))?.token;
      } catch {
        selfToken = undefined;
      }
    }
    const isSelf = !target || (selfToken && target === selfToken);
    if (!stored?.cookie) {
      throw new ZhihuError(
        'AUTH_REQUIRED',
        '知乎要求登录后才能读取专栏接口。请先在连接区连接知乎账号。',
        { fix: COOKIE_FIX },
      );
    }
    if (isSelf) {
      const hash = hashCookie(stored.cookie);
      if (
        !refresh &&
        cache.columns &&
        cache.columnsHash === hash &&
        Date.now() - cache.columnsAt < COLLECTION_TTL
      ) {
        return cache.columns;
      }
      const client = new ZhihuClient({ cookie: stored.cookie });
      const followed = await client.listFollowingColumns({ limit: 200 });
      const prefs = await readPrefs();
      const savedRaw = Array.isArray(prefs.savedColumns) ? prefs.savedColumns : [];
      const saved = [];
      const seen = new Set();
      for (const entry of savedRaw) {
        const parsed = parseColumnInput(typeof entry === 'string' ? entry : entry?.url || entry?.id || '');
        if (!parsed || seen.has(parsed.id)) continue;
        seen.add(parsed.id);
        saved.push({ parsed, entry });
      }
      const byId = new Map(followed.map((row) => [String(row.id), row]));
      const columns = followed.slice();
      for (const { parsed, entry } of saved) {
        if (byId.has(parsed.id)) {
          const row = byId.get(parsed.id);
          row.saved = true;
          continue;
        }
        let row = {
          id: parsed.id,
          title: (entry && typeof entry === 'object' && entry.title) || parsed.id,
          description: '',
          author: '',
          avatar: '',
          itemCount: undefined,
          followers: undefined,
          updatedAt: '',
          url: parsed.url,
          saved: true,
        };
        try {
          const detail = await client.request(
            `/columns/${encodeURIComponent(parsed.id)}?include=title,description,image_url,author,updated,articles_count,followers`,
            { retries: 1 },
          );
          if (detail && typeof detail === 'object') row = mapColumn({ ...detail, id: detail.id ?? parsed.id });
        } catch {
          /* keep the saved link with its id as the title */
        }
        row.saved = true;
        columns.push(row);
      }
      cache.columns = columns;
      cache.columnsAt = Date.now();
      cache.columnsHash = hash;
      return columns;
    }
    const cacheKey = `user:${target}`;
    const hit = cache.columnsUsers.get(cacheKey);
    if (!refresh && hit && Date.now() - hit.at < COLLECTION_TTL) return hit.columns;
    const columns = await listZhihuUserColumns(target, { limit: 200, cookie: stored.cookie });
    cache.columnsUsers.set(cacheKey, { at: Date.now(), columns });
    return columns;
  }

  async function fetchItemsPage(client, collectionId, offset, target) {
    const pathname = `/collections/${encodeURIComponent(collectionId)}/items?offset=${offset}&limit=20&include=data[*].content,created,updated,comment_count`;
    return client.request(pathname, target ? { authOn403: true } : {});
  }

  async function listCollectionItems(collectionId, { limit = 60, offset = 0, token, paceMs } = {}) {
    const id = String(collectionId || '').trim();
    if (!id) throw new ZhihuError('UPSTREAM', '缺少 collectionId（收藏夹 id）。', { fix: '刷新收藏夹列表后重试。' });
    const safeOffset = parseOffsetValue(offset);
    const safeLimit = parseLimitValue(limit);
    const target = String(token || '').trim();
    const stored = await currentCookie();
    if (!stored?.cookie) throw new ZhihuError('AUTH_REQUIRED', NEED_COOKIE, { fix: COOKIE_FIX });
    const client = new ZhihuClient({ cookie: stored.cookie, paceMs });
    const pageStart = Math.floor(safeOffset / 20) * 20;
    const localOffset = safeOffset - pageStart;
    let cursor = pageStart;
    let ended = false;
    let total;
    const collected = [];
    const seen = new Set();
    for (let guard = 0; guard < 80; guard += 1) {
      const data = await fetchItemsPage(client, id, cursor, target);
      const rows = Array.isArray(data?.data) ? data.data : [];
      const paging = data?.paging || {};
      if (total === undefined) {
        const raw = paging.totals ?? paging.total ?? paging.total_count;
        const n = Number(raw);
        if (Number.isFinite(n) && n >= 0) total = n;
      }
      for (const row of rows) {
        try {
          const normalized = normalizeItem(row?.content, { html: true });
          if (!normalized || seen.has(normalized.key)) continue;
          seen.add(normalized.key);
          collected.push(normalized);
        } catch {
          /* skip a malformed row without failing the page */
        }
      }
      if (!rows.length || paging.is_end) {
        ended = true;
        break;
      }
      cursor += rows.length;
      if (collected.length >= localOffset + safeLimit + 1) break;
    }
    const windowItems = collected.slice(localOffset, localOffset + safeLimit).map(publicItem);
    const hasMore = collected.length > localOffset + safeLimit;
    const nextOffset = hasMore ? safeOffset + windowItems.length : null;
    return {
      items: windowItems,
      paging: {
        offset: safeOffset,
        limit: safeLimit,
        hasMore,
        nextOffset,
        total: total ?? null,
      },
    };
  }

  async function listColumnItems(columnId, { limit = 60, offset = 0, token, paceMs } = {}) {
    const parsed = parseColumnInput(columnId);
    if (!parsed) {
      throw new ZhihuError('UPSTREAM', '缺少 columnId（专栏链接或专栏 id）。', { fix: '粘贴专栏首页链接，或刷新专栏列表后重试。' });
    }
    const safeOffset = parseOffsetValue(offset);
    const safeLimit = parseLimitValue(limit);
    const target = String(token || '').trim();
    const stored = await currentCookie();
    if (!stored?.cookie) throw new ZhihuError('AUTH_REQUIRED', NEED_COOKIE, { fix: COOKIE_FIX });
    const client = new ZhihuClient({ cookie: stored.cookie, paceMs });
    const pageStart = Math.floor(safeOffset / 20) * 20;
    const localOffset = safeOffset - pageStart;
    let cursor = pageStart;
    let total;
    const collected = [];
    const seen = new Set();
    for (let guard = 0; guard < 80; guard += 1) {
      const data = await client.request(
        `/columns/${encodeURIComponent(parsed.id)}/items?offset=${cursor}&limit=20&include=data[*].content,created,updated,comment_count`,
        { retries: 2, authOn403: Boolean(target) },
      );
      const rows = Array.isArray(data?.data) ? data.data : [];
      const paging = data?.paging || {};
      if (total === undefined) {
        const n = Number(paging.totals ?? paging.total ?? paging.total_count);
        if (Number.isFinite(n) && n >= 0) total = n;
      }
      for (const row of rows) {
        try {
          const normalized = normalizeItem(row, { html: true });
          if (!normalized || seen.has(normalized.key)) continue;
          seen.add(normalized.key);
          collected.push(normalized);
        } catch {
          /* skip a malformed row without failing the page */
        }
      }
      if (!rows.length || paging.is_end) break;
      cursor += rows.length;
      if (collected.length >= localOffset + safeLimit + 1) break;
    }
    const windowItems = collected.slice(localOffset, localOffset + safeLimit).map(publicItem);
    const hasMore = collected.length > localOffset + safeLimit;
    const nextOffset = hasMore ? safeOffset + windowItems.length : null;
    return {
      items: windowItems,
      paging: { offset: safeOffset, limit: safeLimit, hasMore, nextOffset, total: total ?? null },
    };
  }

  async function listUserCollections(token, { limit = 50 } = {}) {
    const stored = await currentCookie();
    return listZhihuUserCollections(token, { limit, cookie: stored?.cookie });
  }

  async function listUserCollectionItems(token, collectionId, { limit = 60 } = {}) {
    const stored = await currentCookie();
    return listZhihuUserCollectionItems(token, collectionId, { limit, cookie: stored?.cookie });
  }

  async function fetchItemContent(item) {
    const stored = await currentCookie();
    return fetchZhihuItemContent(item, { cookie: stored?.cookie });
  }

  async function requestDetailByKey(client, kind, id) {
    if (kind === 'answer') {
      return client.request(
        `/answers/${encodeURIComponent(id)}?include=content,voteup_count,comment_count,created_time,updated_time,author,question`,
      );
    }
    if (kind === 'article') {
      return client.request(`/articles/${encodeURIComponent(id)}?include=content,voteup_count,comment_count,created,updated,author`);
    }
    if (kind === 'pin') {
      return client.request(`/pins/${encodeURIComponent(id)}?include=content,created,comment_count,reaction_count,author`);
    }
    return undefined;
  }

  /** Fetch one explicitly selected key directly; never lists its collection. */
  async function fetchExplicitArticle(client, key) {
    const parsed = parseItemKey(key);
    if (!parsed) {
      throw new ZhihuError('UPSTREAM', `条目 key 格式不正确：${key}。`, { fix: '请重新在收藏夹里勾选具体文章后再生成。' });
    }
    if (parsed.kind === 'zvideo') {
      return { ok: false, title: key, reason: '视频不支持生成报告' };
    }
    const detail = await requestDetailByKey(client, parsed.kind, parsed.id);
    if (!detail || typeof detail !== 'object') {
      return { ok: false, title: key, reason: '取不到正文（条目可能已删除）' };
    }
    const normalized = normalizeItem({ ...detail, type: detail.type || parsed.kind }, { html: true });
    if (!normalized) {
      return { ok: false, title: key, reason: '无法解析条目正文' };
    }
    const parsedText = normalized.html ? htmlToText(normalized.html) : { text: normalized.text || '', images: 0, videos: 0 };
    if (String(parsedText.text || '').length < 80) {
      return { ok: false, title: normalized.title || key, reason: '正文过短' };
    }
    return {
      ok: true,
      article: {
        ...normalized,
        kind: normalized.kind || parsed.kind,
        text: parsedText.text,
        images: parsedText.images || 0,
        videos: parsedText.videos || 0,
        chars: parsedText.text.length,
      },
    };
  }

  /** Stream collection items in order until `need` usable candidates are collected or the end. */
  async function fetchWholeCandidates(client, collectionId, { need, skipKeys, legacyFilter, target, maxScan, onObservedKey }) {
    const items = [];
    const seen = new Set();
    let cursor = 0;
    let seenCount = 0;
    let ended = false;
    let scanStopped = false;
    for (let guard = 0; guard < 80 && items.length < need && !scanStopped; guard += 1) {
      const data = await fetchItemsPage(client, collectionId, cursor, target);
      const rows = Array.isArray(data?.data) ? data.data : [];
      for (const row of rows) {
        let normalized;
        try {
          normalized = normalizeItem(row?.content, { html: true });
        } catch {
          normalized = undefined;
        }
        if (!normalized || seen.has(normalized.key)) continue;
        if (maxScan !== undefined && seenCount >= maxScan) {
          scanStopped = true;
          break;
        }
        seen.add(normalized.key);
        seenCount += 1;
        onObservedKey?.(normalized.key);
        if (legacyFilter && !matchesWanted(normalized, legacyFilter)) continue;
        if (skipKeys && skipKeys.has(normalized.key)) continue;
        items.push(normalized);
        if (items.length >= need) break;
      }
      if (items.length >= need) break;
      const paging = data?.paging || {};
      if (!rows.length || paging.is_end) {
        ended = true;
        break;
      }
      if (scanStopped) break;
      cursor += rows.length;
    }
    return { items: items.slice(0, need), seenCount, ended };
  }

  /** Stream column items (rows are content payloads directly) until enough or the end. */
  async function fetchWholeColumnCandidates(client, columnId, { need, skipKeys, legacyFilter, target, maxScan, onObservedKey }) {
    const items = [];
    const seen = new Set();
    let cursor = 0;
    let seenCount = 0;
    let ended = false;
    let scanStopped = false;
    let total;
    for (let guard = 0; guard < 80 && items.length < need && !scanStopped; guard += 1) {
      const data = await client.request(
        `/columns/${encodeURIComponent(columnId)}/items?offset=${cursor}&limit=20&include=data[*].content,created,updated,comment_count`,
        { retries: 2, authOn403: Boolean(target) },
      );
      const rows = Array.isArray(data?.data) ? data.data : [];
      const paging = data?.paging || {};
      if (total === undefined) {
        const n = Number(paging.totals ?? paging.total ?? paging.total_count);
        if (Number.isFinite(n) && n >= 0) total = n;
      }
      for (const row of rows) {
        let normalized;
        try {
          normalized = normalizeItem(row, { html: true });
        } catch {
          normalized = undefined;
        }
        if (!normalized || seen.has(normalized.key)) continue;
        if (maxScan !== undefined && seenCount >= maxScan) {
          scanStopped = true;
          break;
        }
        seen.add(normalized.key);
        seenCount += 1;
        onObservedKey?.(normalized.key);
        if (legacyFilter && !matchesWanted(normalized, legacyFilter)) continue;
        if (skipKeys && skipKeys.has(normalized.key)) continue;
        items.push(normalized);
        if (items.length >= need) break;
      }
      if (items.length >= need) break;
      if (!rows.length || paging.is_end) {
        ended = true;
        break;
      }
      if (scanStopped) break;
      cursor += rows.length;
    }
    return { items: items.slice(0, need), seenCount, ended, total };
  }

  /**
   * Fetch the full bodies for a selection, then write the report.
   * `demo` uses the built-in sample articles instead of the network.
   */
  async function collectArticles({
    collectionIds = [],
    collectionId,
    collections,
    columnIds = [],
    columnId,
    columns,
    itemKeys = [],
    articleIds = [],
    tier = 'normal',
    demo = false,
    limit,
    cookie,
    paceMs,
    userToken,
    signal,
    onProgress,
  }) {
    const profile = resolveTier(canonicalTier(tier));
    const requestedLimit = Number(limit);
    const cap = Math.min(requestedLimit > 0 ? Math.floor(requestedLimit) : profile.maxArticles, profile.maxArticles);
    const failures = [];

    if (demo) {
      onProgress?.({ stage: 'fetch', progress: 0.2, done: DEMO_ARTICLES.length, total: DEMO_ARTICLES.length, message: '使用内置示例数据' });
      return {
        articles: DEMO_ARTICLES.map((article) => ({ ...article })),
        failures,
        collections: [demoCollectionMeta().title],
        total: DEMO_ARTICLES.length,
        requested: DEMO_ARTICLES.length,
        used: DEMO_ARTICLES.length,
        ignored: 0,
      };
    }

    const stored = cookie ? { cookie: String(cookie), source: 'param' } : await currentCookie();
    if (!stored?.cookie) throw new ZhihuError('AUTH_REQUIRED', NEED_COOKIE, { fix: COOKIE_FIX });

    const plan = parseSelection({ collections, collectionIds, collectionId, columns, columnIds, columnId, itemKeys, articleIds });

    const target = String(userToken || '').trim();
    const client = new ZhihuClient({ cookie: stored.cookie, signal, onProgress, paceMs });

    let metaRows = [];
    try {
      metaRows = target ? await listZhihuUserCollections(target, { limit: 200, cookie: stored.cookie, client }) : await client.listCollections({ limit: 200 });
    } catch (error) {
      if (error?.message === 'cancelled') throw error;
      metaRows = [];
    }
    const metaById = new Map();
    for (const row of metaRows) {
      if (row && row.id !== undefined && row.id !== null) metaById.set(String(row.id), row);
    }
    const nameOf = (id) => metaById.get(String(id))?.title || `收藏夹 ${id}`;
    const itemCountOf = (id) => {
      const row = metaById.get(String(id));
      if (!row) return undefined;
      const n = Number(row.itemCount);
      return Number.isFinite(n) && n >= 0 ? n : undefined;
    };

    const columnById = new Map();
    const wantedColumnIds = [...new Set(plan.columnEntries.map((entry) => entry.id))];
    if (wantedColumnIds.length) {
      try {
        const rows = target
          ? await listZhihuUserColumns(target, { limit: 200, cookie: stored.cookie, client })
          : await client.listFollowingColumns({ limit: 200 });
        for (const row of rows) columnById.set(String(row.id), row);
      } catch (error) {
        if (error?.message === 'cancelled') throw error;
      }
      for (const id of wantedColumnIds) {
        if (columnById.has(id)) continue;
        try {
          const detail = await client.request(`/columns/${encodeURIComponent(id)}?include=title,description,image_url,author,updated,articles_count,followers`, {
            retries: 1,
            authOn403: Boolean(target),
          });
          if (detail && typeof detail === 'object') columnById.set(id, mapColumn({ ...detail, id: detail.id ?? id }));
        } catch {
          /* a column title is nice to have; item reads will surface auth/rate errors */
        }
      }
    }
    const columnNameOf = (id) => {
      const row = columnById.get(String(id));
      return `专栏「${row?.title || id}」`;
    };
    const columnItemCountOf = (id) => {
      const row = columnById.get(String(id));
      const n = Number(row?.itemCount ?? row?.articles_count);
      return Number.isFinite(n) && n >= 0 ? n : undefined;
    };

    // Explicit `items` picks first (in request order); global key dedupe assigns first owner.
    const seenExplicit = new Set();
    const explicitOrder = [];
    for (const entry of plan.entries) {
      if (entry.whole) continue;
      for (const key of entry.itemKeys) {
        if (seenExplicit.has(key)) continue;
        seenExplicit.add(key);
        explicitOrder.push({ key, entry });
      }
    }
    for (const entry of plan.columnEntries) {
      if (entry.whole) continue;
      for (const key of entry.itemKeys) {
        if (seenExplicit.has(key)) continue;
        seenExplicit.add(key);
        explicitOrder.push({ key, entry });
      }
    }
    const explicitTake = explicitOrder.slice(0, cap);
    const takenKeys = new Set(explicitTake.map((row) => row.key));
    let remaining = cap - explicitTake.length;
    const wholeChosen = [];
    const availability = new Map();
    let wholeAvailableTotal = 0;
    const explicitKeySet = new Set(explicitOrder.map((row) => row.key));
    const overlapExplicit = new Set();
    const wholeSeenGlobal = new Set();
    const duplicateWholeKeys = new Set();
    const observeWholeKey = (key) => {
      if (explicitKeySet.has(key)) {
        overlapExplicit.add(key);
      } else if (wholeSeenGlobal.has(key)) {
        duplicateWholeKeys.add(key);
      } else {
        wholeSeenGlobal.add(key);
      }
    };

    for (const entry of plan.entries) {
      if (!entry.whole) continue;
      const metaCount = itemCountOf(entry.id);
      if (remaining <= 0) {
        const available = metaCount ?? 0;
        availability.set(entry.id, available);
        wholeAvailableTotal += available;
        continue;
      }
      onProgress?.({ stage: 'fetch', progress: 0.02, message: `读取收藏夹「${nameOf(entry.id)}」…` });
      const listed = await fetchWholeCandidates(client, entry.id, {
        need: remaining,
        skipKeys: takenKeys,
        legacyFilter: plan.legacyFilter,
        target,
        maxScan: plan.legacy ? cap : undefined,
        onObservedKey: observeWholeKey,
      });
      const chosen = listed.items.slice(0, remaining);
      for (const item of chosen) {
        takenKeys.add(item.key);
        wholeChosen.push(item);
      }
      remaining -= chosen.length;
      const available = metaCount !== undefined ? metaCount : listed.seenCount;
      availability.set(entry.id, available);
      wholeAvailableTotal += available;
    }

    for (const entry of plan.columnEntries) {
      if (!entry.whole) continue;
      const metaCount = columnItemCountOf(entry.id);
      if (remaining <= 0) {
        const available = metaCount ?? 0;
        availability.set(`column:${entry.id}`, available);
        wholeAvailableTotal += available;
        continue;
      }
      onProgress?.({ stage: 'fetch', progress: 0.02, message: `读取${columnNameOf(entry.id)}…` });
      const listed = await fetchWholeColumnCandidates(client, entry.id, {
        need: remaining,
        skipKeys: takenKeys,
        legacyFilter: plan.legacyFilter,
        target,
        maxScan: plan.legacy ? cap : undefined,
        onObservedKey: observeWholeKey,
      });
      const chosen = listed.items.slice(0, remaining);
      for (const item of chosen) {
        takenKeys.add(item.key);
        wholeChosen.push(item);
      }
      remaining -= chosen.length;
      const available = metaCount !== undefined ? metaCount : (listed.total ?? listed.seenCount);
      availability.set(`column:${entry.id}`, available);
      wholeAvailableTotal += available;
    }

    const entryIds = plan.entries.map((entry) => entry.id);
    let requested;
    let ignored;
    const chosenCount = explicitTake.length + wholeChosen.length;
    if (plan.legacyFilter) {
      requested = plan.legacyFilter.size || wholeAvailableTotal;
      ignored = Math.max(0, requested - wholeChosen.length);
    } else {
      // Deduped estimate: explicit keys + whole item counts, minus overlap between
      // explicit keys and whole collections, and duplicates across whole collections.
      const dedupedWholeTotal = Math.max(0, wholeAvailableTotal - overlapExplicit.size - duplicateWholeKeys.size);
      requested = explicitOrder.length + dedupedWholeTotal;
      ignored = Math.max(0, requested - chosenCount);
    }

    const selectedCount = chosenCount;
    if (!selectedCount) {
      throw new ZhihuError('UPSTREAM', '选中的收藏夹/专栏里没有可读的问答或文章（可能只有视频/图片内容）。', {
        fix: '换一个收藏夹或专栏，或取消勾选这些内容再试。',
      });
    }

    const articles = [];
    let fetched = 0;
    for (const row of explicitTake) {
      fetched += 1;
      onProgress?.({
        stage: 'fetch',
        progress: 0.05 + ((fetched - 1) / selectedCount) * 0.15,
        done: fetched,
        total: selectedCount,
        message: `抓取正文 ${fetched}/${selectedCount}：${row.key}`,
      });
      try {
        const outcome = await fetchExplicitArticle(client, row.key);
        if (outcome.ok) articles.push(outcome.article);
        else failures.push(`${outcome.title || row.key}（${outcome.reason}）`);
      } catch (error) {
        if (error?.message === 'cancelled') throw error;
        if (error instanceof ZhihuError && (error.code === 'AUTH_REQUIRED' || error.code === 'RATE_LIMITED' || error.code === 'COOKIE_EXPIRED')) throw error;
        failures.push(`${row.key}（${safeMessage(error)}）`);
      }
    }

    for (const item of wholeChosen) {
      fetched += 1;
      onProgress?.({
        stage: 'fetch',
        progress: 0.05 + ((fetched - 1) / selectedCount) * 0.15,
        done: fetched,
        total: selectedCount,
        message: `抓取正文 ${fetched}/${selectedCount}：${String(item.title || item.key).slice(0, 24)}`,
      });
      try {
        if (item.kind === 'zvideo') {
          failures.push(`${item.title || item.key}（该类型暂不支持）`);
          continue;
        }
        const hydrated = await client.hydrate(item);
        const text = String(hydrated.text || '');
        if (text.length < 80) {
          failures.push(`${item.title || item.key}（正文过短）`);
          continue;
        }
        articles.push({ ...hydrated, text, chars: text.length });
      } catch (error) {
        if (error?.message === 'cancelled') throw error;
        if (error instanceof ZhihuError && (error.code === 'AUTH_REQUIRED' || error.code === 'RATE_LIMITED' || error.code === 'COOKIE_EXPIRED')) throw error;
        failures.push(`${item.title || item.key}（${safeMessage(error)}）`);
      }
    }
    if (!articles.length) {
      throw new ZhihuError(
        'UPSTREAM',
        `选中 ${selectedCount} 条，但没有取到任何正文。最后一次错误：${failures[0] || '未知'}。可能是 Cookie 过期，请重新连接。`,
        { fix: '重新粘贴 Cookie，或换一个收藏夹再试。' },
      );
    }
    return {
      articles,
      failures,
      collections: [...entryIds.map(nameOf), ...plan.columnEntries.map((entry) => columnNameOf(entry.id))],
      columns: plan.columnEntries.map((entry) => columnNameOf(entry.id)),
      total: selectedCount,
      requested,
      used: articles.length,
      ignored,
    };
  }

  async function runReport(params = {}, { onProgress, signal } = {}) {
    const tier = canonicalTier(params.tier);
    const demo = Boolean(params.demo);
    const collected = await collectArticles({ ...params, tier, signal, onProgress });

    const selection = resolveModel(ctx);
    const model = modelLabel(selection);
    if (!selection) {
      throw new ZhihuError('UPSTREAM', '没有可用模型：请先在「设置 → 模型」里选择一个默认模型，再生成报告。', {
        fix: '打开「设置 → 模型」选一个默认模型后重试。',
      });
    }

    const result = await buildReport({
      articles: collected.articles,
      tier,
      meta: { collections: collected.collections, failures: collected.failures, model },
      generate: (prompt, options = {}) =>
        generateText(ctx, { prompt, maxTokens: options.maxTokens, signal: options.signal ?? signal, selection }),
      onProgress,
      signal,
    });

    const dir = reportDir();
    await fs.mkdir(dir, { recursive: true });
    const fileName = `zhihu-${tier}-${stamp()}${demo ? '-demo' : ''}.md`;
    const filePath = path.join(dir, fileName);
    await fs.writeFile(filePath, result.markdown, 'utf8');

    return {
      markdown: result.markdown,
      path: filePath,
      tier,
      stats: {
        ...result.stats,
        model,
        collections: collected.collections,
        failures: collected.failures.length,
        requested: collected.requested,
        used: collected.used,
        ignored: collected.ignored,
      },
      outline: result.outline,
      sections: result.sections,
      demo,
    };
  }

  /**
   * Answer a user question using explicitly cited articles.
   * Default `verify` mode does a draft + source-grounded verification pass.
   */
  async function askArticles(params = {}, { signal } = {}) {
    const question = String(params.question ?? '').trim();
    if (!question) {
      throw new ZhihuError('UPSTREAM', '问题不能为空：先写下你想问的内容。', {
        fix: '在「引用文章问答」里写下问题，再点「引用这些文章回答」。',
      });
    }
    const demo = Boolean(params.demo);
    const rawKeys = Array.isArray(params.itemKeys)
      ? params.itemKeys.map((key) => String(key ?? '').trim()).filter(Boolean)
      : [];
    const keys = [...new Set(rawKeys)].slice(0, MAX_CITED_ARTICLES);
    const failures = [];
    let articles = [];

    if (demo) {
      const picked = keys.length
        ? DEMO_ARTICLES.filter((article) => keys.includes(article.key) || keys.includes(`${article.kind}:${article.id}`))
        : DEMO_ARTICLES;
      articles = picked.slice(0, MAX_CITED_ARTICLES).map((article) => ({ ...article }));
      if (!articles.length) {
        throw new ZhihuError('UPSTREAM', '引用的示例文章不存在，请重新点选后再试。', {
          fix: '展开示例收藏夹，重新点「引用」。',
        });
      }
    } else {
      if (!keys.length) {
        throw new ZhihuError('UPSTREAM', '还没有引用文章：在收藏夹条目右侧点「引用」，选 1–8 篇再提问。', {
          fix: '展开收藏夹，在具体条目右侧点「引用」后再提问。',
        });
      }
      const stored = await currentCookie();
      if (!stored?.cookie) throw new ZhihuError('AUTH_REQUIRED', NEED_COOKIE, { fix: COOKIE_FIX });
      const client = new ZhihuClient({ cookie: stored.cookie, signal });
      for (const key of keys) {
        try {
          const result = await fetchExplicitArticle(client, key);
          if (result.ok) articles.push(result.article);
          else failures.push({ key, title: result.title || key, reason: result.reason });
        } catch (error) {
          if (error?.message === 'cancelled') throw error;
          failures.push({ key, title: key, reason: safeMessage(error) });
        }
      }
      if (!articles.length) {
        throw new ZhihuError('UPSTREAM', '引用的文章都没能读取正文。', {
          fix: '换几篇可读的文章再试；若提示登录过期，请重新连接知乎账号。',
          details: failures.slice(0, 8),
        });
      }
    }

    const selection = resolveModel(ctx);
    if (!selection) {
      throw new ZhihuError('UPSTREAM', '没有可用模型：请先在「设置 → 模型」里选择一个默认模型，再引用文章提问。', {
        fix: '打开「设置 → 模型」选一个默认模型后重试。',
      });
    }
    const model = modelLabel(selection);
    const result = await askWithArticles({
      question,
      articles,
      mode: normalizeAskMode(params.mode),
      signal,
      generate: (prompt, options = {}) =>
        generateText(ctx, {
          prompt,
          maxTokens: options.maxTokens,
          signal: options.signal ?? signal,
          selection,
        }),
    });
    return {
      ...result,
      question,
      model,
      failures,
      requested: keys.length || articles.length,
    };
  }

  async function feedback() {
    return feedbackInfo({ version: await version() });
  }

  function mapProgress(event) {
    const [phase, phaseLabel] = PHASE_BY_STAGE[event.stage] || ['synthesize', '跨篇综合'];
    const progress = clamp01(event.progress);
    const done = Number(event.done) > 0 ? Number(event.done) : Math.round(progress * 100);
    const total = Number(event.total) > 0 ? Number(event.total) : 100;
    return {
      stage: event.stage,
      phase,
      phaseLabel,
      message: event.message || phaseLabel,
      progress,
      done,
      total,
    };
  }

  function startReport(params = {}) {
    if (!params.demo) parseSelection(params);
    const alias = params.jobId ? String(params.jobId) : undefined;
    const job = jobs.create('report');
    if (alias) jobAliases.set(alias, job.id);
    const run = async () => {
      const controller = new AbortController();
      jobs.update(job.id, { controller });
      try {
        const result = await runReport(params, {
          signal: controller.signal,
          onProgress: (event) => {
            const patch = mapProgress(event);
            patch.progress = clamp01(event.progress);
            jobs.update(job.id, patch);
          },
        });
        jobs.finish(job.id, result);
        jobs.update(job.id, { phase: 'done', phaseLabel: '完成', done: 1, total: 1, message: '报告已生成' });
      } catch (error) {
        if (controller.signal.aborted || error?.message === 'cancelled') {
          jobs.update(job.id, {
            status: 'cancelled',
            stage: 'cancelled',
            phase: 'cancelled',
            phaseLabel: '已取消',
            message: '任务已取消',
            finishedAt: Date.now(),
          });
          return;
        }
        jobs.fail(job.id, safeMessage(error));
        jobs.update(job.id, { phase: 'error', phaseLabel: '失败', message: safeMessage(error) });
      }
    };
    void run();
    return { jobId: alias || job.id };
  }

  function getJob(id) {
    const real = jobAliases.get(String(id)) || String(id);
    const job = jobs.get(real);
    if (!job) return undefined;
    const { controller, ...rest } = job;
    return {
      ...rest,
      id: String(id),
      realId: real,
      phase: rest.phase || 'queued',
      phaseLabel: rest.phaseLabel || '排队中',
      done: Number(rest.done) || 0,
      total: Number(rest.total) || 0,
      result: rest.result
        ? {
            markdown: rest.result.markdown,
            path: rest.result.path,
            tier: rest.result.tier,
            stats: rest.result.stats,
            demo: rest.result.demo,
          }
        : undefined,
    };
  }

  function cancelJob(jobId) {
    const real = jobAliases.get(String(jobId)) || String(jobId);
    const job = jobs.get(real);
    if (!job) return { ok: false, cancelled: false, error: '任务不存在或已过期' };
    if (job.status !== 'running') return { ok: true, cancelled: false, status: job.status };
    try {
      job.controller?.abort();
    } catch {
      /* already aborted */
    }
    jobs.update(real, {
      status: 'cancelled',
      stage: 'cancelled',
      phase: 'cancelled',
      phaseLabel: '已取消',
      message: '任务已取消',
      finishedAt: Date.now(),
    });
    return { ok: true, cancelled: true, jobId: String(jobId) };
  }

  async function listReports() {
    const dir = reportDir();
    let names = [];
    try {
      names = await fs.readdir(dir);
    } catch {
      return [];
    }
    const rows = [];
    for (const name of names.filter((item) => item.endsWith('.md')).sort().reverse().slice(0, 40)) {
      const filePath = path.join(dir, name);
      try {
        const stat = await fs.stat(filePath);
        const head = (await fs.readFile(filePath, 'utf8')).slice(0, 400);
        const title = head.match(/^#\s+(.+)$/m)?.[1] || name;
        const tier = name.match(/zhihu-(brief|normal|deep|detailed)-/)?.[1] || '';
        rows.push({
          file: name,
          name,
          path: filePath,
          size: stat.size,
          mtime: stat.mtimeMs,
          createdAt: new Date(stat.mtimeMs).toISOString(),
          title,
          tier,
        });
      } catch {
        /* skip unreadable file */
      }
    }
    return rows;
  }

  async function readReport(name) {
    const dir = reportDir();
    const safe = path.basename(String(name || ''));
    if (!safe) throw new ZhihuError('UPSTREAM', '缺少报告文件名。', { fix: '先在报告列表里点一份报告。' });
    const filePath = path.join(dir, safe);
    try {
      return { path: filePath, file: safe, markdown: await fs.readFile(filePath, 'utf8') };
    } catch {
      throw new ZhihuError('UPSTREAM', `报告「${safe}」不存在或已被移动。`, { fix: '刷新报告列表后再打开。' });
    }
  }

  async function reportStorage() {
    const dir = reportDir();
    let names = [];
    try {
      names = await fs.readdir(dir);
    } catch {
      return { count: 0, bytes: 0 };
    }
    let count = 0;
    let bytes = 0;
    for (const name of names.filter((item) => item.endsWith('.md'))) {
      try {
        const stat = await fs.stat(path.join(dir, name));
        if (stat.isFile()) {
          count += 1;
          bytes += stat.size;
        }
      } catch {
        /* skip unreadable file */
      }
    }
    return { count, bytes };
  }

  async function deleteReport(name) {
    const dir = reportDir();
    const raw = String(name ?? '').trim();
    const safe = path.basename(raw);
    if (!safe || safe !== raw || !safe.endsWith('.md')) {
      throw new ZhihuError('UPSTREAM', '报告文件名无效。', { fix: '刷新报告列表后再删除。' });
    }
    const filePath = path.join(dir, safe);
    try {
      const stat = await fs.stat(filePath);
      if (!stat.isFile()) throw new Error('not a file');
      await fs.unlink(filePath);
      return { ok: true, file: safe, freedBytes: stat.size };
    } catch {
      throw new ZhihuError('UPSTREAM', `报告「${safe}」不存在或已被删除。`, { fix: '刷新报告列表后再试。' });
    }
  }

  async function clearReports() {
    const dir = reportDir();
    let names = [];
    try {
      names = await fs.readdir(dir);
    } catch {
      return { ok: true, deleted: 0, freedBytes: 0 };
    }
    let deleted = 0;
    let freedBytes = 0;
    for (const name of names.filter((item) => item.endsWith('.md'))) {
      const filePath = path.join(dir, name);
      try {
        const stat = await fs.stat(filePath);
        if (!stat.isFile()) continue;
        await fs.unlink(filePath);
        deleted += 1;
        freedBytes += stat.size;
      } catch {
        /* skip a file that disappeared or cannot be removed */
      }
    }
    return { ok: true, deleted, freedBytes };
  }

  async function prefs(patch) {
    if (patch && typeof patch === 'object') return writePrefs(patch);
    return readPrefs();
  }

  return {
    version,
    status,
    connect,
    connectBrowser,
    startBrowserLogin,
    browserLoginStatus,
    cancelBrowserLogin,
    dispose,
    verify,
    disconnect,
    resolveUser,
    listCollections,
    listCollectionItems,
    listColumns,
    listColumnItems,
    listUserCollections,
    listUserCollectionItems,
    fetchItemContent,
    startReport,
    runReport,
    askArticles,
    feedback,
    getJob,
    cancelJob,
    listReports,
    readReport,
    reportStorage,
    deleteReport,
    clearReports,
    prefs,
    jobs,
  };
}
