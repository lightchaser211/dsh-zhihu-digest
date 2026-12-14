import fs from 'node:fs/promises';
import path from 'node:path';
import { storageDir, prefsPath, cookieFallbackPath } from './paths.js';

const RECORD_KEY = 'dsh-zhihu-digest/session-cookie';
const ENV_REF = 'ZHIHU_COOKIE';

function safeGet(ctx, name) {
  try {
    return ctx.get(name);
  } catch {
    return undefined;
  }
}

async function ensureDir(filePath) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
}

async function readFileIfExists(filePath) {
  try {
    return await fs.readFile(filePath, 'utf8');
  } catch {
    return undefined;
  }
}

/** Read the stored Zhihu session cookie. Sources in priority order: record → env ref → plugin file. */
export async function readCookie(ctx) {
  const credentials = safeGet(ctx, 'credentials');
  if (credentials?.readRecord) {
    try {
      const record = await credentials.readRecord(RECORD_KEY);
      const value = record?.payload?.cookie;
      if (typeof value === 'string' && value.trim()) {
        return { cookie: value.trim(), source: 'record', updatedAt: record.payload.updatedAt };
      }
    } catch {
      /* fall through to the remaining sources */
    }
  }

  if (credentials?.resolve) {
    try {
      const value = await credentials.resolve(ENV_REF);
      if (typeof value === 'string' && value.trim()) return { cookie: value.trim(), source: 'env' };
    } catch {
      /* fall through */
    }
  }

  const file = await readFileIfExists(cookieFallbackPath());
  if (file) {
    try {
      const parsed = JSON.parse(file);
      if (typeof parsed?.cookie === 'string' && parsed.cookie.trim()) {
        return { cookie: parsed.cookie.trim(), source: 'file', updatedAt: parsed.updatedAt };
      }
    } catch {
      /* ignore an unreadable fallback file */
    }
  }

  return { cookie: undefined, source: 'none' };
}

/** Persist the Zhihu session cookie. Records keep it out of plugin config. */
export async function writeCookie(ctx, cookie) {
  const credentials = safeGet(ctx, 'credentials');
  if (credentials?.modifyRecord) {
    const payload = { cookie, updatedAt: Date.now() };
    await credentials.modifyRecord(RECORD_KEY, (current) => ({
      kind: 'grant',
      payload: { ...(current?.payload && typeof current.payload === 'object' ? current.payload : {}), ...payload },
    }));
    return { stored: 'record' };
  }
  const file = cookieFallbackPath();
  await ensureDir(file);
  await fs.writeFile(file, JSON.stringify({ cookie, updatedAt: Date.now() }, null, 2), { mode: 0o600 });
  return { stored: 'file' };
}

export async function clearCookie(ctx) {
  let removed = false;
  const credentials = safeGet(ctx, 'credentials');
  if (credentials?.deleteRecord) {
    try {
      await credentials.deleteRecord(RECORD_KEY);
      removed = true;
    } catch {
      /* nothing stored there */
    }
  }
  const file = cookieFallbackPath();
  try {
    await fs.unlink(file);
    removed = true;
  } catch {
    /* already gone */
  }
  return { removed };
}

export async function readPrefs() {
  const raw = await readFileIfExists(prefsPath());
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export async function writePrefs(patch) {
  const current = await readPrefs();
  const next = { ...current, ...(patch ?? {}) };
  await ensureDir(prefsPath());
  await fs.writeFile(prefsPath(), JSON.stringify(next, null, 2), 'utf8');
  return next;
}
