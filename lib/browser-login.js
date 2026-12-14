import { spawn as nodeSpawn } from 'node:child_process';
import fsPromises from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * v2.1 zero-F12 login: open a real Edge/Chrome window (non-headless) on an
 * isolated temporary profile, let the user sign in to Zhihu's own login page,
 * then read z_c0 through the local CDP page target and hand it to the caller.
 *
 * Zero third-party dependencies. Every side effect (spawn, fs, fetch, WebSocket,
 * timers) is injectable through `deps` so the whole state machine runs offline.
 *
 * Security contract:
 * - The debugging port is chosen by the browser on 127.0.0.1 only.
 * - Cookies are never returned in status snapshots, messages, or errors.
 * - The cookie is only passed to the injected `verifyCookie` / `onCookie`.
 */

const ACTIVE_STATUSES = new Set(['starting', 'waiting', 'verifying']);
const DEFAULT_TIMEOUT_MS = 180000;
const DEFAULT_POLL_MS = 1000;
const PORT_WAIT_MS = 15000;
const CDP_TIMEOUT_MS = 5000;
const POLLED_AFTER_LOGIN_LIMIT = 3;

export const BROWSER_LOGIN_MESSAGES = {
  starting: '正在打开登录窗口…',
  waiting: '已打开登录窗口：请在窗口里扫码 / 登录，完成后会自动连接',
  verifying: '已读到登录信息，正在验证账号…',
  success: '已连接知乎账号',
  cancelled: '已取消登录（窗口已关闭）',
  timeout: '等待登录超时，已关闭登录窗口',
  noBrowser:
    '没有找到 Edge 或 Chrome：请安装 Edge 或 Chrome，或设置环境变量 ZHIHU_DIGEST_BROWSER 指向浏览器可执行文件，或改用「其他方式」粘贴 Cookie。',
  tempFail: '无法创建临时登录环境，请检查临时目录权限或磁盘空间，或改用「其他方式」粘贴 Cookie。',
  launchFail:
    '浏览器启动失败（可能被安全软件拦截，或浏览器路径不可用）：可尝试本机 Edge / Chrome，设置环境变量 ZHIHU_DIGEST_BROWSER 指定路径，或改用「其他方式」粘贴 Cookie。',
  portFail: '登录窗口没有就绪（调试端口未打开），请重试或改用「其他方式」粘贴 Cookie。',
  noCookie: '登录后没有读到登录凭证（z_c0），请重新登录；或改用「其他方式」粘贴 Cookie。',
  verifyFail: '登录凭证校验失败，请重新登录；或改用「其他方式」粘贴 Cookie。',
  saveFail: '保存登录凭据失败，请重试或改用「其他方式」粘贴 Cookie。',
};

function defaultExists(filePath) {
  try {
    return fsSync.existsSync(filePath);
  } catch {
    return false;
  }
}

function browserNameFromPath(filePath) {
  const base = path.basename(String(filePath || '')).toLowerCase();
  if (base.includes('msedge') || base.includes('edge')) return 'edge';
  if (base.includes('chrome')) return 'chrome';
  if (base.includes('chromium')) return 'chrome';
  return 'browser';
}

/**
 * Candidate Chromium-based browsers on this machine.
 * `ZHIHU_DIGEST_BROWSER` overrides and is tried first.
 * Returns `[{ name, path, exists }]`.
 */
export function detectBrowsers(options = {}) {
  const env = options.env || process.env;
  const platform = options.platform || process.platform;
  const exists = typeof options.exists === 'function' ? options.exists : defaultExists;
  const home = options.home || os.homedir();
  const candidates = [];
  const push = (name, filePath) => {
    if (filePath) candidates.push({ name, path: filePath });
  };

  const override = String(env.ZHIHU_DIGEST_BROWSER || '').trim();
  if (override) push(browserNameFromPath(override), override);

  if (platform === 'win32') {
    push('edge', path.win32.join('C:', 'Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'));
    push('edge', path.win32.join('C:', 'Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe'));
    push('chrome', path.win32.join('C:', 'Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'));
    push('chrome', path.win32.join('C:', 'Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe'));
    const local = env.LOCALAPPDATA;
    if (local) {
      push('chrome', path.win32.join(local, 'Google', 'Chrome', 'Application', 'chrome.exe'));
      push('edge', path.win32.join(local, 'Microsoft', 'Edge', 'Application', 'msedge.exe'));
    }
  } else if (platform === 'darwin') {
    push('chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
    push('edge', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge');
    push('chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium');
    push('chrome', path.join(home, 'Applications', 'Google Chrome.app', 'Contents', 'MacOS', 'Google Chrome'));
  } else {
    push('chrome', '/usr/bin/google-chrome');
    push('chrome', '/usr/bin/google-chrome-stable');
    push('chrome', '/usr/bin/chromium');
    push('chrome', '/usr/bin/chromium-browser');
    push('edge', '/usr/bin/microsoft-edge');
    push('edge', '/usr/bin/microsoft-edge-stable');
    push('chrome', '/snap/bin/chromium');
  }

  const seen = new Set();
  const out = [];
  for (const item of candidates) {
    const key = `${item.name}|${item.path}`;
    if (seen.has(key)) continue;
    seen.add(key);
    let ok = false;
    try {
      ok = Boolean(exists(item.path));
    } catch {
      ok = false;
    }
    out.push({ name: item.name, path: item.path, exists: ok });
  }
  return out;
}

function isZhihuDomain(domain) {
  const value = String(domain || '').toLowerCase().replace(/^\./, '');
  return value === 'zhihu.com' || value.endsWith('.zhihu.com');
}

/**
 * Build the cookie header from CDP cookies: z_c0 first, then d_c0 (if present),
 * then the remaining zhihu.com cookies. Returns null when z_c0 is missing.
 */
export function buildCookieFromCdp(cookies) {
  const rows = Array.isArray(cookies) ? cookies : [];
  const zhihu = rows.filter((row) => row && typeof row === 'object' && isZhihuDomain(row.domain));
  const zc0 = zhihu.find((row) => row.name === 'z_c0' && typeof row.value === 'string' && row.value);
  if (!zc0) return null;
  const pairs = [];
  const seen = new Set();
  const add = (row) => {
    if (!row || seen.has(row.name)) return;
    if (typeof row.value !== 'string' || !row.value) return;
    seen.add(row.name);
    pairs.push(`${row.name}=${row.value}`);
  };
  add(zc0);
  add(zhihu.find((row) => row.name === 'd_c0'));
  for (const row of zhihu) add(row);
  return pairs.join('; ');
}

function eventText(data) {
  if (typeof data === 'string') return data;
  if (data instanceof ArrayBuffer) return Buffer.from(new Uint8Array(data)).toString('utf8');
  if (ArrayBuffer.isView(data)) return Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString('utf8');
  return String(data ?? '');
}

function isLocalWsUrl(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'ws:' && parsed.protocol !== 'wss:') return false;
    return ['127.0.0.1', 'localhost', '[::1]', '::1'].includes(parsed.hostname);
  } catch {
    return false;
  }
}

/**
 * Create the browser-login singleton manager.
 *
 * @param {object} options
 * @param {number} [options.timeoutMs=180000] overall waiting budget
 * @param {number} [options.pollMs=1000] cookie polling interval
 * @param {string} [options.openUrl='https://www.zhihu.com/signin']
 * @param {(cookie:string)=>Promise<{ok:boolean,user?:object,message?:string}>} [options.verifyCookie]
 * @param {(cookie:string,user:object)=>Promise<void>|void} [options.onCookie]
 * @param {object} [options.deps] injectable { spawn, exists, fs, fetch, WebSocket, setTimeout, clearTimeout, now, detectBrowsers, killTree }
 */
export function createBrowserLogin(options = {}) {
  const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : DEFAULT_TIMEOUT_MS;
  const pollMs = Number(options.pollMs) > 0 ? Number(options.pollMs) : DEFAULT_POLL_MS;
  const openUrl = options.openUrl || 'https://www.zhihu.com/signin';
  const verifyCookie =
    typeof options.verifyCookie === 'function'
      ? options.verifyCookie
      : async () => ({ ok: false, reason: 'INVALID', message: BROWSER_LOGIN_MESSAGES.verifyFail });
  const onCookie = typeof options.onCookie === 'function' ? options.onCookie : async () => {};
  const deps = options.deps && typeof options.deps === 'object' ? options.deps : {};

  const usingInjectedSpawn = typeof deps.spawn === 'function';
  const spawnFn = usingInjectedSpawn ? deps.spawn : nodeSpawn;
  const fs = {
    mkdtemp: fsPromises.mkdtemp.bind(fsPromises),
    readFile: fsPromises.readFile.bind(fsPromises),
    rm: fsPromises.rm.bind(fsPromises),
    ...(deps.fs || {}),
  };
  const fetchFn = typeof deps.fetch === 'function' ? deps.fetch : globalThis.fetch ? globalThis.fetch.bind(globalThis) : undefined;
  const WebSocketImpl = deps.WebSocket || globalThis.WebSocket;
  const timers = {
    setTimeout: typeof deps.setTimeout === 'function' ? deps.setTimeout : (fn, ms) => setTimeout(fn, ms),
    clearTimeout: typeof deps.clearTimeout === 'function' ? deps.clearTimeout : (handle) => clearTimeout(handle),
    now: typeof deps.now === 'function' ? deps.now : () => Date.now(),
  };
  const existsFn = typeof deps.exists === 'function' ? deps.exists : defaultExists;
  const killTree = typeof deps.killTree === 'function' ? deps.killTree : null;
  const tmpRoot = options.tmpDir || os.tmpdir();

  const state = {
    status: 'idle',
    startedAt: null,
    browser: null,
    message: '',
    error: undefined,
    user: undefined,
    polls: 0,
    child: null,
    tempDir: null,
  };
  let runSeq = 0;
  let currentRun = 0;

  function sleep(ms) {
    return new Promise((resolve) => {
      timers.setTimeout(resolve, Math.max(0, ms));
    });
  }

  function snapshot() {
    const snap = {
      status: state.status,
      startedAt: state.startedAt,
      browser: state.browser ? { name: state.browser.name, path: state.browser.path } : null,
      message: state.message || '',
      polls: state.polls,
    };
    if (state.error) snap.error = state.error;
    if (state.user) snap.user = { token: state.user.token, name: state.user.name };
    return snap;
  }

  async function closeChild(child) {
    if (!child) return;
    try {
      child.__closing = true;
    } catch {
      /* injected fake may be frozen */
    }
    try {
      if (typeof child.kill === 'function') child.kill();
    } catch {
      /* already gone */
    }
    if (killTree) {
      try {
        await killTree(child);
      } catch {
        /* best effort */
      }
      return;
    }
    if (!usingInjectedSpawn && process.platform === 'win32' && child.pid) {
      try {
        const killer = nodeSpawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
          windowsHide: true,
          stdio: 'ignore',
        });
        killer.on?.('error', () => {});
      } catch {
        /* best effort */
      }
    }
  }

  async function cleanup(child, dir) {
    if (child) await closeChild(child);
    if (dir) {
      try {
        await fs.rm(dir, { recursive: true, force: true });
      } catch {
        /* cleanup failure never changes the main result */
      }
    }
  }

  async function listTargets(port) {
    if (!fetchFn) throw new Error('fetch unavailable');
    const response = await fetchFn(`http://127.0.0.1:${port}/json/list`, { method: 'GET' });
    const data = await response.json();
    if (Array.isArray(data)) return data;
    return Array.isArray(data?.targets) ? data.targets : [];
  }

  function pickPageTarget(targets) {
    const pages = (Array.isArray(targets) ? targets : []).filter(
      (target) => target && target.type === 'page' && typeof target.webSocketDebuggerUrl === 'string' && target.webSocketDebuggerUrl,
    );
    return pages.find((target) => /zhihu\.com/i.test(String(target.url || ''))) || pages[0] || null;
  }

  function readCookiesOverWs(wsUrl) {
    return new Promise((resolve, reject) => {
      if (typeof WebSocketImpl !== 'function') {
        reject(new Error('WebSocket unavailable'));
        return;
      }
      if (!isLocalWsUrl(wsUrl)) {
        reject(new Error('refusing non-local CDP endpoint'));
        return;
      }
      let socket;
      try {
        socket = new WebSocketImpl(wsUrl);
      } catch (error) {
        reject(error);
        return;
      }
      let settled = false;
      let timer = null;
      const done = (error, cookies) => {
        if (settled) return;
        settled = true;
        if (timer !== null) {
          try {
            timers.clearTimeout(timer);
          } catch {
            /* ignore */
          }
        }
        try {
          socket.close?.();
        } catch {
          /* ignore */
        }
        if (error) reject(error);
        else resolve(cookies);
      };
      timer = timers.setTimeout(() => done(new Error('CDP timeout')), CDP_TIMEOUT_MS);
      const onOpen = () => {
        try {
          socket.send(JSON.stringify({ id: 1, method: 'Network.getAllCookies' }));
        } catch (error) {
          done(error);
        }
      };
      const onMessage = (event) => {
        let payload;
        try {
          payload = JSON.parse(eventText(event?.data));
        } catch {
          return;
        }
        if (!payload || payload.id !== 1) return;
        if (payload.error) {
          done(new Error(String(payload.error.message || 'CDP error')));
          return;
        }
        const cookies = payload.result && Array.isArray(payload.result.cookies) ? payload.result.cookies : [];
        done(null, cookies);
      };
      const onError = () => done(new Error('CDP connection failed'));
      if (typeof socket.addEventListener === 'function') {
        socket.addEventListener('open', onOpen);
        socket.addEventListener('message', onMessage);
        socket.addEventListener('error', onError);
      } else {
        socket.onopen = onOpen;
        socket.onmessage = onMessage;
        socket.onerror = onError;
      }
    });
  }

  async function fetchZhihuCookies(port) {
    const targets = await listTargets(port);
    const target = pickPageTarget(targets);
    if (!target) return { cookies: [], page: null };
    const cookies = await readCookiesOverWs(target.webSocketDebuggerUrl);
    return { cookies: Array.isArray(cookies) ? cookies : [], page: target };
  }

  async function run(runId) {
    let child = null;
    let tempDir = null;
    let ending = false;
    let exited = false;
    let failed = false;

    const finish = async (status, message, extra = {}) => {
      if (runId !== currentRun) return false;
      if (ending) return false;
      ending = true;
      const proc = child;
      const dir = tempDir;
      child = null;
      tempDir = null;
      if (proc) {
        try {
          proc.__closing = true;
        } catch {
          /* ignore */
        }
      }
      if (state.child === proc) state.child = null;
      if (state.tempDir === dir) state.tempDir = null;
      try {
        await cleanup(proc, dir);
      } catch {
        /* cleanup failure never changes the main result */
      }
      if (runId !== currentRun) return false;
      state.status = status;
      state.message = message;
      state.error = extra.error;
      if (extra.user) state.user = extra.user;
      return true;
    };

    try {
      const detected = await detect();
      if (runId !== currentRun) return;
      const found = (Array.isArray(detected) ? detected : []).find((item) => item && item.exists);
      if (!found) {
        await finish('error', BROWSER_LOGIN_MESSAGES.noBrowser, { error: BROWSER_LOGIN_MESSAGES.noBrowser });
        return;
      }
      state.browser = { name: found.name, path: found.path };

      try {
        tempDir = await fs.mkdtemp(path.join(tmpRoot, 'dsh-zhihu-login-'));
      } catch {
        await finish('error', BROWSER_LOGIN_MESSAGES.tempFail, { error: BROWSER_LOGIN_MESSAGES.tempFail });
        return;
      }
      if (runId !== currentRun) {
        await cleanup(null, tempDir);
        return;
      }
      state.tempDir = tempDir;

      const args = [
        `--user-data-dir=${tempDir}`,
        '--remote-debugging-port=0',
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-extensions',
        openUrl,
      ];
      try {
        child = spawnFn(found.path, args, { stdio: 'ignore', windowsHide: false });
      } catch {
        child = null;
      }
      if (!child) {
        await finish('error', BROWSER_LOGIN_MESSAGES.launchFail, { error: BROWSER_LOGIN_MESSAGES.launchFail });
        return;
      }
      state.child = child;

      const proc = child;
      const onExit = () => {
        exited = true;
        if (proc.__closing || ending || runId !== currentRun) return;
        if (!ACTIVE_STATUSES.has(state.status)) return;
        void finish('cancelled', BROWSER_LOGIN_MESSAGES.cancelled);
      };
      const onError = () => {
        failed = true;
        if (ending || runId !== currentRun) return;
        if (!ACTIVE_STATUSES.has(state.status)) return;
        void finish('error', BROWSER_LOGIN_MESSAGES.launchFail, { error: BROWSER_LOGIN_MESSAGES.launchFail });
      };
      if (typeof proc.on === 'function') {
        proc.on('exit', onExit);
        proc.on('error', onError);
      } else if (typeof proc.once === 'function') {
        proc.once('exit', onExit);
        proc.once('error', onError);
      }

      // Wait for DevToolsActivePort (browser picks the local debug port).
      const startedAt = state.startedAt ?? timers.now();
      const overallDeadline = startedAt + timeoutMs;
      const portDeadline = Math.min(overallDeadline, timers.now() + PORT_WAIT_MS);
      let port = 0;
      while (timers.now() < portDeadline) {
        if (runId !== currentRun || ending) return;
        if (exited || failed) return;
        try {
          const text = String(await fs.readFile(path.join(tempDir, 'DevToolsActivePort'), 'utf8'));
          const lines = text.split(/\r?\n/).map((line) => line.trim());
          const parsed = Number(lines[0]);
          if (Number.isInteger(parsed) && parsed > 0) {
            port = parsed;
            break;
          }
        } catch {
          /* not written yet */
        }
        await sleep(100);
      }
      if (runId !== currentRun || ending) return;
      if (exited || failed) return;
      if (!port) {
        if (timers.now() >= overallDeadline) {
          await finish('timeout', BROWSER_LOGIN_MESSAGES.timeout, { error: BROWSER_LOGIN_MESSAGES.timeout });
          return;
        }
        await finish('error', BROWSER_LOGIN_MESSAGES.portFail, { error: BROWSER_LOGIN_MESSAGES.portFail });
        return;
      }
      if (runId !== currentRun) return;
      state.status = 'waiting';
      state.message = BROWSER_LOGIN_MESSAGES.waiting;

      let loggedInPagePolls = 0;
      while (true) {
        if (runId !== currentRun || ending) return;
        if (exited || failed) return;
        if (timers.now() >= overallDeadline) {
          await finish('timeout', BROWSER_LOGIN_MESSAGES.timeout, { error: BROWSER_LOGIN_MESSAGES.timeout });
          return;
        }

        let cookies = [];
        let page = null;
        try {
          const result = await fetchZhihuCookies(port);
          cookies = result.cookies;
          page = result.page;
        } catch {
          /* transient: browser may be navigating, retry next poll */
        }
        if (runId !== currentRun || ending) return;
        if (exited || failed) return;

        const cookie = buildCookieFromCdp(cookies);
        if (cookie) {
          state.status = 'verifying';
          state.message = BROWSER_LOGIN_MESSAGES.verifying;
          let verified;
          try {
            verified = await verifyCookie(cookie);
          } catch (error) {
            verified = { ok: false, message: String(error?.message || '') };
          }
          if (runId !== currentRun) return;
          if (!verified || verified.ok !== true || !verified.user) {
            const reason = String(verified?.message || '');
            const message = /没有|未读到|z_c0/i.test(reason) ? reason : BROWSER_LOGIN_MESSAGES.verifyFail;
            await finish('error', message, { error: message });
            return;
          }
          try {
            await onCookie(cookie, verified.user);
          } catch {
            await finish('error', BROWSER_LOGIN_MESSAGES.saveFail, { error: BROWSER_LOGIN_MESSAGES.saveFail });
            return;
          }
          if (runId !== currentRun) return;
          const name = verified.user.name || verified.user.token || '';
          const message = name ? `${BROWSER_LOGIN_MESSAGES.success}：${name}` : BROWSER_LOGIN_MESSAGES.success;
          await finish('success', message, { user: verified.user });
          return;
        }

        // Signed in page but no z_c0: report it specifically instead of waiting for timeout.
        const pageUrl = String(page?.url || '');
        const pageLooksSignedIn = /^https?:\/\/(www\.)?zhihu\.com/i.test(pageUrl) && !/\/(signin|signup|login)/i.test(pageUrl);
        const hasZhihuCookie = cookies.some((row) => row && typeof row === 'object' && isZhihuDomain(row.domain));
        if (pageLooksSignedIn && hasZhihuCookie) {
          loggedInPagePolls += 1;
          if (loggedInPagePolls >= POLLED_AFTER_LOGIN_LIMIT) {
            await finish('error', BROWSER_LOGIN_MESSAGES.noCookie, { error: BROWSER_LOGIN_MESSAGES.noCookie });
            return;
          }
        }

        state.polls += 1;
        const remaining = overallDeadline - timers.now();
        await sleep(Math.min(pollMs, Math.max(1, remaining)));
      }
    } catch (error) {
      await finish('error', BROWSER_LOGIN_MESSAGES.launchFail, { error: BROWSER_LOGIN_MESSAGES.launchFail });
      void error;
    }
  }

  function detect() {
    if (typeof deps.detectBrowsers === 'function') return deps.detectBrowsers({ exists: existsFn, env: process.env });
    return detectBrowsers({ exists: existsFn });
  }

  /** Start the flow; returns the snapshot immediately without waiting for login. */
  function start() {
    if (ACTIVE_STATUSES.has(state.status)) return snapshot();
    runSeq += 1;
    const runId = runSeq;
    currentRun = runId;
    Object.assign(state, {
      status: 'starting',
      startedAt: timers.now(),
      browser: null,
      message: BROWSER_LOGIN_MESSAGES.starting,
      error: undefined,
      user: undefined,
      polls: 0,
      child: null,
      tempDir: null,
    });
    void run(runId).catch(() => {});
    return snapshot();
  }

  function status() {
    return snapshot();
  }

  /** Cancel an in-flight login, close the window and remove the temp profile. */
  async function cancel() {
    if (!ACTIVE_STATUSES.has(state.status)) return snapshot();
    currentRun += 1;
    const proc = state.child;
    const dir = state.tempDir;
    state.child = null;
    state.tempDir = null;
    if (proc) {
      try {
        proc.__closing = true;
      } catch {
        /* ignore */
      }
    }
    state.status = 'cancelled';
    state.message = BROWSER_LOGIN_MESSAGES.cancelled;
    state.error = undefined;
    try {
      await cleanup(proc, dir);
    } catch {
      /* best effort */
    }
    return snapshot();
  }

  /** Plugin unload: best-effort cleanup of the browser window and temp profile. */
  async function dispose() {
    if (ACTIVE_STATUSES.has(state.status)) {
      await cancel();
      return snapshot();
    }
    const proc = state.child;
    const dir = state.tempDir;
    state.child = null;
    state.tempDir = null;
    if (proc || dir) {
      try {
        await cleanup(proc, dir);
      } catch {
        /* best effort */
      }
    }
    return snapshot();
  }

  return { start, status, cancel, dispose };
}
