import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ZhihuClient, normalizeCookie, inspectCookie } from './zhihu.js';

/** 登录来源契约固定为 cookie / browser；v2.1 主路径是独立浏览器窗口一键登录（浏览器导入与粘贴作备用）。 */
export const LOGIN_SOURCES = ['cookie', 'browser'];

export const QR_UNSUPPORTED_MESSAGE =
  '请使用「一键登录（打开窗口扫码）」：插件会在本机 Edge/Chrome 独立窗口打开知乎登录页（扫码或账密登录），不需要调用知乎登录接口、也不需要 F12；粘贴 Cookie 仅作备用。';

const PASTE_FIX =
  '用「一键登录（打开窗口扫码）」（面板主按钮或工具 action="login_browser"）在本机独立窗口登录；也可在浏览器登录 zhihu.com 后按 F12 → Network 复制 Cookie 请求头，粘贴到面板「其他方式」——粘贴仅作备用。';

const SIGNATURE_FIX =
  '知乎接口需要 x-zse-96 签名，插件侧不逆向；登录请用「一键登录（打开窗口扫码）」（面板主按钮或 action="login_browser"）在本机浏览器窗口里扫码/账密登录，粘贴 Cookie 仅作备用。';

const ERROR_META = {
  AUTH_REQUIRED: {
    message: '还没有连接知乎账号，或当前 Cookie 无权访问。',
    fix: '点面板主按钮「一键登录（打开窗口扫码）」或工具 action="login_browser" 在本机浏览器窗口登录；粘贴 Cookie 仅作备用。没有账号也可以先解析任意公开用户。',
  },
  COOKIE_EXPIRED: {
    message: '知乎 Cookie 已失效。',
    fix: '点「一键登录（打开窗口扫码）」重新登录；或在「其他方式」里粘贴最新 Cookie。',
  },
  RATE_LIMITED: {
    message: '知乎请求被限流了（429/403）。',
    fix: '等 1-2 分钟再试；正在生成报告时先取消任务，并减少一次处理的篇数。',
  },
  USER_NOT_FOUND: {
    message: '没有找到这个知乎用户或收藏夹。',
    fix: '检查用户名或主页链接，例如 zhihu 或 https://www.zhihu.com/people/zhihu。',
  },
  UPSTREAM: {
    message: '知乎接口暂时不可用。',
    fix: '稍后重试；若连续失败，先在浏览器打开知乎确认能正常访问，再决定是否重新连接。',
  },
  SIGNATURE_REQUIRED: {
    message: '这个接口需要知乎的请求签名（x-zse-96），插件无法完成。',
    fix: SIGNATURE_FIX,
  },
  POLICY_BLOCKED: {
    message: '内容不符合合规审核要求，已终止分析与生成。',
    fix: '请取消勾选相关内容或换一批文章后再试；涉及违反底层逻辑的文章、问题或请求，本插件不分析、不总结、不生成。',
  },
};

function hasCjk(text) {
  return /[\u4e00-\u9fa5]/.test(String(text || ''));
}

/**
 * Turn any thrown value into the contract error body `{ code, message, fix }`.
 * code ∈ AUTH_REQUIRED | COOKIE_EXPIRED | RATE_LIMITED | USER_NOT_FOUND | UPSTREAM | SIGNATURE_REQUIRED
 */
export function classifyError(error) {
  const info = error && typeof error === 'object' ? error : { message: String(error || '') };
  const rawCode = typeof info.code === 'string' ? info.code : '';
  let code = ERROR_META[rawCode] ? rawCode : undefined;

  if (!code) {
    const status = Number(info.status) || 0;
    const text = String(info.message || '');
    if (status === 401) code = 'AUTH_REQUIRED';
    else if (status === 429 || status === 403) code = 'RATE_LIMITED';
    else if (status === 404) code = 'USER_NOT_FOUND';
    else if (/x-zse-96|签名/i.test(text)) code = 'SIGNATURE_REQUIRED';
    else if (/cookie[^。]{0,20}(失效|过期)|未登录|请先登录|401/i.test(text)) code = 'AUTH_REQUIRED';
    else if (/频繁|429|限流|rate.?limit/i.test(text)) code = 'RATE_LIMITED';
    else if (/不存在|没有找到|404/i.test(text)) code = 'USER_NOT_FOUND';
    else code = 'UPSTREAM';
  }

  const meta = ERROR_META[code];
  let message = String(info.message || '').trim();
  // Keep the body human: never leak a bare English stack/network message to the panel.
  if (!message || (!hasCjk(message) && code !== 'USER_NOT_FOUND')) message = meta.message;
  const fix = String(info.fix || '').trim() || meta.fix;
  return { code, message, fix };
}

/**
 * Validate a pasted Cookie without persisting it.
 * `{ ok:true, user }` or `{ ok:false, reason:'EXPIRED'|'INVALID'|'NETWORK', message }`.
 */
export async function verifyCookie(cookie) {
  const value = normalizeCookie(cookie);
  if (value.length < 20) {
    return { ok: false, reason: 'INVALID', message: 'Cookie 太短了，请粘贴完整的 Cookie 请求头（不是单个 cookie 值）。' };
  }
  const meta = inspectCookie(value);
  if (!meta.hasLoginToken) {
    return {
      ok: false,
      reason: 'INVALID',
      message: '这段 Cookie 里没有 z_c0（登录凭证），请确认已登录知乎，并复制的是 zhihu.com 的 Cookie 请求头。',
    };
  }
  const client = new ZhihuClient({ cookie: value, paceMs: 0 });
  try {
    const profile = await client.me();
    if (!profile?.token) {
      return { ok: false, reason: 'INVALID', message: 'Cookie 能通过验证，但知乎没有返回用户名（url_token），请重新登录后再复制一次。' };
    }
    return { ok: true, user: { token: profile.token, name: profile.name, avatarUrl: profile.avatar } };
  } catch (error) {
    const status = Number(error?.status) || 0;
    const message = String(error?.message || '');
    if (status === 401 || error?.upstreamCode === 100) {
      return { ok: false, reason: 'EXPIRED', message: 'Cookie 已失效（知乎返回未登录），请重新登录后复制最新 Cookie。' };
    }
    if (!status || status === 429 || status >= 500) {
      return { ok: false, reason: 'NETWORK', message: `连接知乎失败：${message || '网络不可用'}。确认网络后重试。` };
    }
    return { ok: false, reason: 'INVALID', message: `知乎拒绝了这个 Cookie：${message || '未登录或权限不足'}。` };
  }
}

function browserCandidates() {
  const home = os.homedir();
  const local = process.env.LOCALAPPDATA || '';
  const roots = [];
  if (process.platform === 'win32') {
    if (local) {
      roots.push({ browser: 'Chrome', root: path.join(local, 'Google', 'Chrome', 'User Data') });
      roots.push({ browser: 'Edge', root: path.join(local, 'Microsoft', 'Edge', 'User Data') });
    }
  } else if (process.platform === 'darwin') {
    roots.push({ browser: 'Chrome', root: path.join(home, 'Library', 'Application Support', 'Google', 'Chrome') });
    roots.push({ browser: 'Edge', root: path.join(home, 'Library', 'Application Support', 'Microsoft Edge') });
  } else {
    roots.push({ browser: 'Chrome', root: path.join(home, '.config', 'google-chrome') });
    roots.push({ browser: 'Chromium', root: path.join(home, '.config', 'chromium') });
  }
  const candidates = [];
  for (const item of roots) {
    for (const profile of ['Default', 'Profile 1', 'Profile 2', 'Profile 3']) {
      candidates.push({
        browser: item.browser,
        dbPath: path.join(item.root, profile, 'Network', 'Cookies'),
      });
    }
  }
  return candidates;
}

async function exists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

function cookieFromRows(rows) {
  const pairs = [];
  for (const row of rows) {
    if (!row?.name) continue;
    const value = typeof row.value === 'string' ? row.value.trim() : '';
    if (!value) continue;
    pairs.push(`${row.name}=${value}`);
  }
  return normalizeCookie(pairs.join('; '));
}

/**
 * Best-effort read of Zhihu cookies from the local Chrome/Edge cookie database.
 * Pure Node cannot DPAPI-decrypt Chrome's key, and Chrome >= 127 uses app-bound
 * encryption; both cases fail gracefully with a "paste the Cookie" fix.
 */
export async function importFromBrowser() {
  if (process.platform !== 'win32' && process.platform !== 'darwin' && process.platform !== 'linux') {
    return {
      ok: false,
      reason: 'UNSUPPORTED_PLATFORM',
      message: '当前系统不支持读取浏览器 Cookie。',
      fix: PASTE_FIX,
    };
  }

  const existing = [];
  for (const item of browserCandidates()) {
    if (await exists(item.dbPath)) existing.push(item);
  }
  if (!existing.length) {
    return {
      ok: false,
      reason: 'BROWSER_NOT_FOUND',
      message: '没有找到本机 Chrome/Edge 的 Cookie 数据库（可能没装浏览器，或从来没登录过知乎）。',
      fix: PASTE_FIX,
    };
  }

  let sqlite;
  try {
    sqlite = await import('node:sqlite');
  } catch {
    return {
      ok: false,
      reason: 'SQLITE_UNAVAILABLE',
      message: '当前 Node 运行时没有内置 SQLite，无法读取浏览器 Cookie 数据库。',
      fix: PASTE_FIX,
    };
  }

  // 逐个浏览器试（Edge 被占用时 Chrome 可能可用），每个浏览器只记一条失败。
  const attempts = [];
  for (const target of existing) {
    const result = await importFromOneBrowser(target, sqlite);
    if (result.ok) return result;
    if (!attempts.some((row) => row.browser === target.browser)) {
      attempts.push({ browser: target.browser, reason: result.reason, message: result.message, fix: result.fix });
    }
  }
  return summarizeBrowserAttempts(attempts);
}

/** 读单个浏览器的 Cookie 数据库；失败时返回带 fix 的原因。 */
async function importFromOneBrowser(target, sqlite) {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-zhihu-cookie-'));
  const copyPath = path.join(tmpDir, 'Cookies');
  try {
    try {
      await fs.copyFile(target.dbPath, copyPath);
    } catch {
      return {
        ok: false,
        reason: 'DB_LOCKED',
        message: `无法读取 ${target.browser} 的 Cookie 数据库（文件被占用或权限不足）。`,
        fix: `完全退出 ${target.browser} 后重试；或${PASTE_FIX}`,
      };
    }

    let rows;
    try {
      const db = new sqlite.DatabaseSync(copyPath, { readOnly: true });
      try {
        rows = db.prepare("SELECT host_key, name, value, encrypted_value, expires_utc FROM cookies WHERE host_key LIKE '%zhihu.com'").all();
      } finally {
        db.close();
      }
    } catch {
      return {
        ok: false,
        reason: 'DB_LOCKED',
        message: `读取 ${target.browser} 的 Cookie 数据库失败（文件损坏或被占用）。`,
        fix: `完全退出 ${target.browser} 后重试；或${PASTE_FIX}`,
      };
    }

    if (!rows?.length) {
      return {
        ok: false,
        reason: 'NO_ZHIHU_COOKIE',
        message: `${target.browser} 里没有知乎（zhihu.com）的 Cookie，说明还没在这个浏览器里登录过知乎。`,
        fix: `先在这个浏览器登录知乎，再点一次导入；或${PASTE_FIX}`,
      };
    }

    const plain = cookieFromRows(rows.filter((row) => typeof row.value === 'string' && row.value.trim()));
    if (plain) {
      const verified = await verifyCookie(plain);
      if (verified.ok) {
        return { ok: true, cookie: plain, user: verified.user, source: 'browser', browser: target.browser };
      }
      return {
        ok: false,
        reason: 'EXPIRED',
        message: `从 ${target.browser} 读到了知乎 Cookie，但验证失败：${verified.message}`,
        fix: '用「一键登录（打开窗口扫码）」重新登录，或在「其他方式」里粘贴新的 Cookie。',
      };
    }

    const encrypted = rows.filter((row) => row.encrypted_value);
    const prefixes = new Set(
      encrypted
        .map((row) => (Buffer.isBuffer(row.encrypted_value) ? row.encrypted_value.subarray(0, 3).toString('latin1') : ''))
        .filter(Boolean),
    );
    if (prefixes.has('v20')) {
      return {
        ok: false,
        reason: 'APP_BOUND_ENCRYPTION',
        message: `${target.browser} 127+ 使用 app-bound 加密保存 Cookie，第三方程序无法解密（这是浏览器的安全设计，不是插件的问题）。`,
        fix: PASTE_FIX,
      };
    }
    if (encrypted.length) {
      return {
        ok: false,
        reason: 'DECRYPT_UNSUPPORTED',
        message: `${target.browser} 的 Cookie 是加密存储的（v10/DPAPI），纯 Node 环境无法解密。`,
        fix: PASTE_FIX,
      };
    }
    return {
      ok: false,
      reason: 'NO_ZHIHU_COOKIE',
      message: `${target.browser} 里有知乎 Cookie，但没有可用的值。`,
      fix: PASTE_FIX,
    };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

const ATTEMPT_LABEL = {
  DB_LOCKED: '数据库被浏览器占用',
  APP_BOUND_ENCRYPTION: '127+ 加密，读不出明文',
  DECRYPT_UNSUPPORTED: '加密存储，纯 Node 解不开',
  NO_ZHIHU_COOKIE: '没有知乎 Cookie',
  EXPIRED: '有 Cookie 但已失效',
  BROWSER_NOT_FOUND: '没有数据库',
}

const ATTEMPT_PRIORITY = ['APP_BOUND_ENCRYPTION', 'EXPIRED', 'NO_ZHIHU_COOKIE', 'DECRYPT_UNSUPPORTED', 'DB_LOCKED']

/** 全部浏览器都失败时，挑最该先处理的那条原因告诉用户。 */
function summarizeBrowserAttempts(attempts) {
  const sorted = [...attempts].sort(
    (a, b) => ATTEMPT_PRIORITY.indexOf(a.reason) - ATTEMPT_PRIORITY.indexOf(b.reason),
  )
  const first = sorted[0] || { browser: '浏览器', reason: 'BROWSER_NOT_FOUND' }
  const label = ATTEMPT_LABEL[first.reason] || '读取失败'
  const detail = `已试过 ${attempts.map((row) => `${row.browser}：${ATTEMPT_LABEL[row.reason] || row.reason}`).join('；')}。`

  const fixByReason = {
    APP_BOUND_ENCRYPTION: `127 及以上版本的浏览器用 app-bound 加密保护 Cookie，任何第三方都读不出明文。请${PASTE_FIX}`,
    EXPIRED: '用「一键登录（打开窗口扫码）」重新登录；或在浏览器里重新登录知乎（打开 zhihu.com 确认右上角是你的头像）后再点一次导入。',
    NO_ZHIHU_COOKIE: '先在这个浏览器里登录一次知乎，确认能打开自己的收藏夹页面，再点导入。',
    DECRYPT_UNSUPPORTED: `这个浏览器的 Cookie 是 DPAPI 加密的，纯 Node 环境解不开。${PASTE_FIX}`,
    DB_LOCKED: '把该浏览器完全退出（任务管理器里确认没有残留进程）后重试；或直接用「一键登录（打开窗口扫码）」/在「其他方式」里粘贴 Cookie。',
  }

  return {
    ok: false,
    reason: first.reason,
    message: `自动导入失败：${label}。${detail}`,
    fix: fixByReason[first.reason] || PASTE_FIX,
    attempts,
  }
}
