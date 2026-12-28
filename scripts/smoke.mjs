// Offline smoke test: runs the whole report pipeline against a fake model,
// plus the v2 contract surface (user resolution, auth, error codes, bridge).
// Usage: node scripts/smoke.mjs [--live]
//   --live 额外探测一次真实知乎公开接口（默认关闭，离线可跑）。
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buildReport, tierList } from '../lib/report.js';
import { DEMO_ARTICLES } from '../lib/fixture.js';
import { htmlToText, decodeEntities } from '../lib/html.js';
import { parseJsonLoose } from '../lib/llm.js';
import {
  DEFAULT_PACE_MS,
  MAX_REQUESTS_PER_RUN,
  ZhihuClient,
  ZhihuError,
  parseUserInput,
  parseCookieInput,
  resolveUser,
  listUserCollections,
  listUserCollectionItems,
  fetchItemContent,
} from '../lib/zhihu.js';
import { LOGIN_SOURCES, QR_UNSUPPORTED_MESSAGE, classifyError, verifyCookie } from '../lib/auth.js';
import { BRIDGE_ROUTES, registerBridgeRoutes } from '../lib/routes.js';
import { createToolDefinition } from '../lib/tool.js';
import { createDigestService } from '../lib/service.js';
import { detectBrowsers, createBrowserLogin, buildCookieFromCdp } from '../lib/browser-login.js';
import { POLICY, PolicyBlockedError, assertPolicyCompliant } from '../lib/policy.js';
import { buildAskPrompt } from '../lib/ask.js';

const LIVE = process.argv.includes('--live');

const FILLER =
  '这一节先把问题本身说清楚：收藏里的材料指向同一个矛盾，即方法被当作结论售卖，而可验证的部分被省略。按材料给出的顺序，第一层是问题的边界，第二层是方法的适用条件，第三层是失效的场景。作者在《样本》里给出的数据只能证明前半段，后半段属于推论。需要补充的是样本选择与时间窗口，否则结论会被夸大。';

function fakeGenerate(prompt) {
  const keys = [...new Set(prompt.match(/(?:answer|article|pin|zvideo):[a-z0-9-]+/gi) || [])];
  const wantsJson = /JSON|json/.test(prompt);
  if (wantsJson && /"allowed"|allowed\s*:/.test(prompt)) {
    return Promise.resolve(
      JSON.stringify({ allowed: true, politicalStance: 'compliant', categories: [], reason: '示例数据合规' }),
    );
  }
  if (wantsJson && /数组|array/i.test(prompt)) {
    return Promise.resolve(
      '```json\n' +
        JSON.stringify(
          (keys.length ? keys : ['answer:demo-1']).slice(0, 8).map((key) => ({
            key,
            title: '示例标题',
            thesis: '作者主张：入门靠输出密度而不是阅读时长。',
            points: ['先做骨架再读书单', '用小项目替代大项目', '每两周找人校准'],
            evidence: ['两周记录显示连续工作块平均只有两个'],
            quotes: ['别用意志力，用日程。'],
            tags: ['自学', '方法'],
            value: '高',
            note: '',
          })),
          null,
          2,
        ) +
        '\n```',
    );
  }
  if (wantsJson && /选题|大纲|结构|outline|themes|目录/i.test(prompt)) {
    return Promise.resolve(
      JSON.stringify({
        title: '读完这批收藏：方法与它的失效条件',
        lead: '这批材料在回答同一个问题：可复用的方法从哪里来。',
        themes: [
          { name: '方法的骨架', thesis: '骨架先于细节', keys: keys.slice(0, 2), tension: '' },
          { name: '结构的优先级', thesis: '结构决定可用性', keys: keys.slice(0, 3), tension: '文采是否有用' },
        ],
        quickPicks: [{ key: keys[0] || 'answer:demo-1', why: '先看这篇' }],
        gaps: '缺长期数据',
      }),
    );
  }
  if (wantsJson && /brief|headline|一句话|结论|结论卡/i.test(prompt)) {
    return Promise.resolve(
      JSON.stringify({
        headline: '这批收藏在教同一件事：方法要能被验证，否则只是结论。',
        conclusions: [
          { text: '骨架先于细节，先定结构再补内容，否则细节会反过来定义结构。', source: '示例标题' },
          { text: '输出的密度比阅读时长更能预测进步，连续工作块的真实长度是关键变量。', source: '示例标题' },
          { text: '结论要标样本范围，缺样本与时间窗口的判断只能算推论。', source: '示例标题' },
          { text: '结构决定材料可不可用，文采只影响愿不愿意读完。', source: '示例标题' },
          { text: '每两周找人校准一次，比闷头修正更省时间。', source: '示例标题' },
        ],
        firstReads: [
          { title: '示例标题', why: '它把方法论拆成了可验证的三层' },
          { title: '示例标题', why: '有真实时间记录，不是转述' },
          { title: '示例标题', why: '反面例子最全，能当清单用' },
        ],
        caveat: '三篇都只有个人样本，没有换人复现，结论外推要打折。',
      }),
    );
  }
  return Promise.resolve(FILLER + FILLER + FILLER);
}

const checks = [];
function check(name, ok, detail = '') {
  checks.push({ name, ok: Boolean(ok), detail: ok ? detail : String(detail || '') });
}

/** Replace global fetch for one async block, always restoring it. */
async function withFetch(handler, fn) {
  const original = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const reply = await handler(String(url));
    return new Response(JSON.stringify(reply.body ?? {}), {
      status: reply.status ?? 200,
      headers: { 'content-type': 'application/json' },
    });
  };
  try {
    return await fn();
  } finally {
    globalThis.fetch = original;
  }
}

function tiersOf() {
  const rows = typeof tierList === 'function' ? tierList() : [];
  return rows.map((row) => {
    if (typeof row === 'string') return { key: row, label: row };
    const key = row.key ?? row.id ?? row.tier ?? String(row);
    const label = row.label !== undefined ? row.label : row.title ?? key;
    return { key, label };
  });
}

// ---------------------------------------------------------------- base checks
check('htmlToText 去标签', !htmlToText('<p>你好</p><p>世界</p>').text.includes('<'));
check(
  'htmlToText 段落',
  htmlToText('<p>一</p><p>二</p>').text === '一\n二',
  JSON.stringify(htmlToText('<p>一</p><p>二</p>').text),
);
check(
  'decodeEntities',
  decodeEntities('a &amp; b &#39;c&#39; &hellip;') === "a & b 'c' …",
  decodeEntities('a &amp; b &#39;c&#39; &hellip;'),
);
check('parseJsonLoose 围栏', Array.isArray(parseJsonLoose('前言\n```json\n[{"a":1}]\n```')));
check('parseJsonLoose 截断', parseJsonLoose('{"a":1,"b":2')?.a === 1);

const tiers = tiersOf();
check('档位表', tiers.length === 3, tiers.map((row) => row.key).join(','));

// ------------------------------------------------------- report pipeline checks
const reportLengths = {};
for (const tier of tiers) {
  const key = String(tier.key);
  const events = [];
  let result;
  try {
    result = await buildReport({
      articles: DEMO_ARTICLES.map((article) => ({ ...article })),
      tier: key,
      meta: { collections: ['内置示例收藏夹'], failures: [], model: 'fake/model' },
      generate: (prompt) => fakeGenerate(prompt),
      onProgress: (event) => events.push(event?.stage),
    });
  } catch (error) {
    check(`${key} 能生成报告`, false, String(error?.message || error));
    continue;
  }
  const md = String(result?.markdown || '');
  reportLengths[key] = md.length;
  check(`${key} 能生成报告`, md.length > 0, `${md.length} 字`);
  check(`${key} 有标题`, /^# /.test(md));
  check(
    `${key} 有落款`,
    /知乎收藏夹阅读报告|报告生成|生成时间|zhihu-digest/i.test(md),
  );
  check(
    `${key} 有六区块`,
    ['一、知识地图', '二、观点谱系', '三、跨篇综合洞见', '四、精读顺序', '五、可执行清单', '六、金句库'].every((heading) =>
      md.includes(`## ${heading}`),
    ),
    ['一、知识地图', '二、观点谱系', '三、跨篇综合洞见', '四、精读顺序', '五、可执行清单', '六、金句库']
      .filter((heading) => !md.includes(`## ${heading}`))
      .join(',') || '六区块齐全',
  );
  check(`${key} 有进度事件`, events.length > 2, `${events.length} 次`);
  check(`${key} 字数合理`, md.length > (key === 'brief' ? 300 : 800), `${md.length} 字`);
  if (key === 'detailed' || key === 'deep') check(`${key} 含精读`, /精读/.test(md), '');

  const dir = path.join(process.cwd(), 'scripts', 'out');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, `smoke-${key}.md`), md, 'utf8');
}

check(
  '档位越深字数越多',
  reportLengths.brief > 0 &&
    reportLengths.normal > reportLengths.brief &&
    (reportLengths.deep || 0) > reportLengths.normal,
  `brief=${reportLengths.brief} normal=${reportLengths.normal} deep=${reportLengths.deep}`,
);

// ------------------------------------------------------------- v2: user input
check('parseUserInput 用户名', parseUserInput('zhihu')?.token === 'zhihu');
check(
  'parseUserInput 主页链接',
  parseUserInput('https://www.zhihu.com/people/zhihu')?.token === 'zhihu',
);
check(
  'parseUserInput 收藏夹链接',
  parseUserInput('https://www.zhihu.com/people/zhihu/collections')?.token === 'zhihu',
);
check('parseUserInput 拒绝乱码', parseUserInput('这不是一个用户名!!') === undefined);

// --------------------------------------------------------- v2: resolveUser 三种
let resolved;
await withFetch(
  (url) =>
    url.includes('/members/zhihu')
      ? {
          body: {
            id: 'u-zhihu',
            name: '知乎小管家',
            url_token: 'zhihu',
            headline: '知乎官方账号',
            avatar_url: 'https://pic1.zhihu.com/avatar.jpg',
            answer_count: 12,
            articles_count: 3,
          },
        }
      : { status: 404, body: { error: { message: '没有找到' } } },
  async () => {
    resolved = await resolveUser('https://www.zhihu.com/people/zhihu/collections');
  },
);
check(
  'resolveUser 解析用户',
  resolved?.token === 'zhihu' && resolved?.name === '知乎小管家' && resolved?.answerCount === 12,
  JSON.stringify(resolved),
);

let authCode;
await withFetch(
  () => ({ status: 401, body: { error: { code: 100, message: '请先登录' } } }),
  async () => {
    try {
      await resolveUser('zhihu');
    } catch (error) {
      authCode = error?.code;
    }
  },
);
check('他人收藏夹 401→AUTH_REQUIRED', authCode === 'AUTH_REQUIRED', String(authCode));

// ------------------------------------------------------- v2: rate limiting
let rateCode;
await withFetch(
  () => ({ status: 403, body: { error: { code: 10003, message: '签名校验失败' } } }),
  async () => {
    try {
      await listUserCollections('zhihu', { paceMs: 0 });
    } catch (error) {
      rateCode = error?.code;
    }
  },
);
check('403→RATE_LIMITED', rateCode === 'RATE_LIMITED', String(rateCode));

const limiter = new ZhihuClient({ cookie: 'z_c0=demo-token-1234567890', paceMs: 0, maxRequests: 1 });
let budgetCode;
await withFetch(
  () => ({ body: { data: [], paging: { is_end: true } } }),
  async () => {
    await listUserCollections('zhihu', { client: limiter });
    try {
      await listUserCollections('zhihu', { client: limiter });
    } catch (error) {
      budgetCode = error?.code;
    }
  },
);
check(
  'rate limit 计数',
  budgetCode === 'RATE_LIMITED' && limiter.requestCount === 1 && MAX_REQUESTS_PER_RUN >= 80 && DEFAULT_PACE_MS >= 350,
  `count=${limiter.requestCount} code=${budgetCode} pace=${DEFAULT_PACE_MS} max=${MAX_REQUESTS_PER_RUN}`,
);

// ------------------------------------------------------------ v2: cookie 验证
const demoCookie = 'z_c0=demo-token-1234567890; d_c0=demo-device';
let verified;
await withFetch(
  () => ({ body: { url_token: 'zhihu', name: '知乎小管家', avatar_url: '' } }),
  async () => {
    verified = await verifyCookie(demoCookie);
  },
);
check('verifyCookie 通过', verified?.ok === true && verified?.user?.token === 'zhihu', JSON.stringify(verified));

let expired;
await withFetch(
  () => ({ status: 401, body: { error: { code: 100, message: '请先登录' } } }),
  async () => {
    expired = await verifyCookie(demoCookie);
  },
);
check('verifyCookie 过期', expired?.ok === false && expired?.reason === 'EXPIRED', JSON.stringify(expired));

// ---------------------------------------------------------- v2: 错误分类 6 码
const classifyCases = [
  ['AUTH_REQUIRED', new ZhihuError('AUTH_REQUIRED', '请先登录')],
  ['COOKIE_EXPIRED', new ZhihuError('COOKIE_EXPIRED', 'Cookie 已失效')],
  ['RATE_LIMITED', new ZhihuError('RATE_LIMITED', '请求过于频繁')],
  ['USER_NOT_FOUND', new ZhihuError('USER_NOT_FOUND', '没有找到用户')],
  ['UPSTREAM', new ZhihuError('UPSTREAM', '知乎接口异常')],
  ['SIGNATURE_REQUIRED', new ZhihuError('SIGNATURE_REQUIRED', '需要 x-zse-96 签名')],
];
const classified = Object.fromEntries(
  classifyCases.map(([expected, error]) => [expected, classifyError(error)]),
);
check(
  '错误分类 六码',
  classifyCases.every(([expected]) => classified[expected]?.code === expected && classified[expected]?.fix),
  classifyCases.map(([expected]) => `${expected}→${classified[expected]?.code}`).join(','),
);
check(
  'SIGNATURE_REQUIRED 文案',
  /x-zse-96/.test(classified.SIGNATURE_REQUIRED?.fix || '') && /粘贴 Cookie/.test(classified.SIGNATURE_REQUIRED?.fix || ''),
  classified.SIGNATURE_REQUIRED?.fix || '',
);

// -------------------------------------------------------------- v2: 路由表
let registered;
const bridgeService = new Proxy(
  {},
  {
    get: (_target, prop) => {
      if (prop === 'version') return async () => '2.0.0';
      if (prop === 'status') return async () => ({ connected: false, user: null });
      if (prop === 'startBrowserLogin') return async () => ({ status: 'waiting', message: '等待扫码' });
      if (prop === 'browserLoginStatus') return async () => ({ status: 'waiting', message: '等待扫码' });
      if (prop === 'cancelBrowserLogin') return async () => ({ status: 'cancelled', message: '已取消' });
      return async () => ({ ok: true });
    },
  },
);
registerBridgeRoutes({ webServer: { register: (definition) => ((registered = definition), () => {}) } }, bridgeService);
check(
  '路由表齐全',
  registered?.path === '/api/dsh-zhihu-digest' &&
    registered?.auth === 'required' &&
    ['status', 'connect', 'connect/browser', 'login/start', 'login/status', 'login/cancel', 'disconnect', 'user', 'collections', 'items', 'report', 'job', 'cancel', 'reports', 'report-file', 'report-delete', 'reports-clear', 'prefs'].every(
      (name) => BRIDGE_ROUTES.includes(name),
    ),
  BRIDGE_ROUTES.join(','),
);

const healthResponse = await registered.resource(new Request('http://localhost/api/dsh-zhihu-digest/health'));
const healthBody = await healthResponse.json();
check('health 带 version', healthBody.ok === true && healthBody.version === '2.0.0', JSON.stringify(healthBody));

const itemsResponse = await registered.resource(new Request('http://localhost/api/dsh-zhihu-digest/items'));
const itemsBody = await itemsResponse.json();
check(
  '统一错误体',
  itemsBody.ok === false && itemsBody.error?.code === 'UPSTREAM' && Boolean(itemsBody.error?.message) && Boolean(itemsBody.error?.fix),
  JSON.stringify(itemsBody),
);

// --------------------------------------------------------------- v2: 工具动作
const tool = createToolDefinition(bridgeService);
const toolActions = tool.parameters?.properties?.action?.enum || [];
const expectedActions = [
  'status',
  'connect',
  'browser_import',
  'login_browser',
  'login_status',
  'login_cancel',
  'disconnect',
  'user',
  'collections',
  'items',
  'columns',
  'column_items',
  'report',
  'ask',
  'feedback',
  'job',
  'cancel',
  'reports',
  'read_report',
  'delete_report',
  'clear_reports',
  'prefs',
];
check(
  '工具动作 22 个',
  toolActions.length === 22 && expectedActions.every((name) => toolActions.includes(name)),
  toolActions.join(','),
);

// ----------------------------------------------------------- v2: 导出面齐全
check(
  '契约导出齐全',
  typeof resolveUser === 'function' &&
    typeof listUserCollections === 'function' &&
    typeof listUserCollectionItems === 'function' &&
    typeof fetchItemContent === 'function' &&
    LOGIN_SOURCES.join(',') === 'cookie,browser' &&
    typeof classifyError === 'function',
  '',
);

// ------------------------------------------------------- v2: 服务 / 任务生命周期
const digest = createDigestService({ get: () => undefined });
const serviceStatus = await digest.status();
check(
  'service 初始状态',
  serviceStatus.connected === false &&
    serviceStatus.cookieSet === false &&
    serviceStatus.loginSources.length === 2 &&
    serviceStatus.tiers.length === 3,
  JSON.stringify({ connected: serviceStatus.connected, tiers: serviceStatus.tiers.length }),
);

const started = digest.startReport({ tier: 'brief', demo: true, jobId: 'smoke-job' });
check('jobId 别名回显', digest.getJob(started.jobId)?.id === 'smoke-job', String(started.jobId));

let jobState;
for (let index = 0; index < 60; index += 1) {
  await new Promise((resolve) => setTimeout(resolve, 25));
  jobState = digest.getJob('smoke-job');
  if (jobState?.status === 'error' || jobState?.status === 'done') break;
}
check(
  'job 生命周期与 phase',
  Boolean(jobState) &&
    (jobState.status === 'error' || jobState.status === 'done') &&
    typeof jobState.phase === 'string' &&
    typeof jobState.phaseLabel === 'string',
  JSON.stringify({ status: jobState?.status, phase: jobState?.phase, error: jobState?.error }),
);
check('cancelJob 未知任务', digest.cancelJob('no-such-job').cancelled === false, '');

// A fully fake LLM lets the service pipeline (collect → notes → synthesize → write) run offline.
const fakeLlmCtx = {
  get(name) {
    if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'fake', model: 'smoke' }) };
    if (name === 'llm') {
      return {
        stream: async function* (generate) {
          const prompt = String(generate?.messages?.[0]?.content?.[0]?.text || '');
          yield { type: 'text-delta', text: await fakeGenerate(prompt) };
          yield { type: 'finish', reason: { kind: 'stop' } };
        },
      };
    }
    return undefined;
  },
};
const digestWithModel = createDigestService(fakeLlmCtx);
const runId = digestWithModel.startReport({ tier: 'brief', demo: true });
let doneJob;
for (let index = 0; index < 120; index += 1) {
  await new Promise((resolve) => setTimeout(resolve, 25));
  doneJob = digestWithModel.getJob(runId.jobId);
  if (doneJob?.status === 'done' || doneJob?.status === 'error') break;
}
check(
  'service 端到端报告',
  doneJob?.status === 'done' && /一、知识地图/.test(doneJob?.result?.markdown || '') && Boolean(doneJob?.result?.path),
  JSON.stringify({ status: doneJob?.status, error: doneJob?.error }),
);
if (doneJob?.result?.path) await fs.rm(doneJob.result.path, { force: true }).catch(() => {});

// ------------------------------------------------------------ cookie paste parsing
const ZC0 = '2|1:0|10:1712345678|4:z_c0:abcdef0123456789abcdef0123456789';
const pasteCases = [
  ['纯 Cookie 头', `d_c0=abc; z_c0=${ZC0}; _xsrf=xyz`, 'string'],
  ['带 Cookie: 前缀', `Cookie: d_c0=abc; z_c0=${ZC0}`, 'header'],
  ['cURL 整段', `curl 'https://www.zhihu.com/api/v4/me' -H 'Cookie: d_c0=abc; z_c0=${ZC0}'`, 'curl'],
  ['DevTools 表格 TSV', `d_c0\tabc\t.zhihu.com\nz_c0\t${ZC0}\t.zhihu.com`, 'table'],
  ['JSON 对象', JSON.stringify({ d_c0: 'abc', z_c0: ZC0 }), 'json'],
  ['只贴 z_c0 的值', ZC0, 'bare-token'],
];
for (const [label, input, format] of pasteCases) {
  const parsed = parseCookieInput(input);
  check(`粘贴${label}`, parsed.format === format && parsed.hasLoginToken && parsed.cookie.includes('z_c0='), `${parsed.format}/${parsed.pairs}`);
}
const noToken = parseCookieInput('d_c0=abc; _xsrf=xyz');
check('缺 z_c0 能被识别', noToken.hasLoginToken === false && noToken.names.includes('d_c0'));

// ------------------------------------------------------- v2.1: 一键登录文案
const authRequiredInfo = classifyError(new ZhihuError('AUTH_REQUIRED', '请先登录'));
const cookieExpiredInfo = classifyError(new ZhihuError('COOKIE_EXPIRED', '知乎 Cookie 已失效。'));
const signatureInfo = classifyError(new ZhihuError('SIGNATURE_REQUIRED', '需要 x-zse-96 签名'));
const authWording = [authRequiredInfo, cookieExpiredInfo, signatureInfo, QR_UNSUPPORTED_MESSAGE]
  .map((row) => (typeof row === 'string' ? row : `${row.message} ${row.fix}`))
  .join('\n');
check(
  '未连接/签名错误文案指向一键登录',
  /一键登录/.test(authRequiredInfo.fix) &&
    /login_browser/.test(authRequiredInfo.fix) &&
    /一键登录/.test(cookieExpiredInfo.fix) &&
    /x-zse-96/.test(signatureInfo.fix) &&
    /粘贴 Cookie/.test(signatureInfo.fix) &&
    /一键登录/.test(signatureInfo.fix) &&
    /一键登录/.test(QR_UNSUPPORTED_MESSAGE) &&
    !/扫码登录不可用|二维码不做/.test(authWording),
  authRequiredInfo.fix,
);

// ------------------------------------------------- v2.1: 浏览器一键登录离线测试
const smokeSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function smokeWaitFor(predicate, timeoutMs = 3000, stepMs = 5) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return true;
    await smokeSleep(stepMs);
  }
  return Boolean(predicate());
}
async function smokeWaitTerminal(manager, timeoutMs = 4000) {
  const snaps = [];
  const ok = await smokeWaitFor(() => {
    const snap = manager.status();
    snaps.push(snap);
    return ['success', 'error', 'cancelled', 'timeout'].includes(snap.status);
  }, timeoutMs);
  return { ok, snaps, snap: manager.status() };
}
function fakeBrowserEnv(options = {}) {
  const log = { spawns: [], rm: [], fetches: [], wsUrls: [], wsMessages: [], tempDirs: [] };
  const child = {
    pid: 777,
    killed: false,
    listeners: new Map(),
    kill() {
      this.killed = true;
    },
    on(event, cb) {
      if (!this.listeners.has(event)) this.listeners.set(event, []);
      this.listeners.get(event).push(cb);
      return this;
    },
    emit(event, ...args) {
      for (const cb of this.listeners.get(event) || []) cb(...args);
    },
  };
  const fakeFs = {
    mkdtemp: async (prefix) => {
      const dir = `${prefix}smoke`;
      log.tempDirs.push(dir);
      return dir;
    },
    readFile: async (file) => {
      if (String(file).endsWith('DevToolsActivePort')) {
        if (options.port === null) throw new Error('ENOENT');
        return `${options.port ?? 49200}\n/devtools/browser/fake-uuid\n`;
      }
      throw new Error('ENOENT');
    },
    rm: async (dir) => {
      log.rm.push(dir);
    },
  };
  const fakeFetch = async (url) => {
    log.fetches.push(String(url));
    if (String(url).includes('/json/list')) {
      const list = typeof options.targets === 'function' ? options.targets() : options.targets;
      return { json: async () => list };
    }
    throw new Error(`unexpected fetch: ${url}`);
  };
  class FakeWebSocket {
    constructor(url) {
      this.url = url;
      this.handlers = new Map();
      this.closed = false;
      log.wsUrls.push(String(url));
      setTimeout(() => this.emit('open', {}), 0);
    }
    addEventListener(type, cb) {
      if (!this.handlers.has(type)) this.handlers.set(type, []);
      this.handlers.get(type).push(cb);
    }
    emit(type, event) {
      for (const cb of this.handlers.get(type) || []) cb(event);
    }
    send(raw) {
      const msg = JSON.parse(raw);
      log.wsMessages.push(msg);
      if (msg.method === 'Network.getAllCookies') {
        const rows = typeof options.cookies === 'function' ? options.cookies() : options.cookies;
        setTimeout(() => this.emit('message', { data: JSON.stringify({ id: msg.id, result: { cookies: rows || [] } }) }), 0);
      }
    }
    close() {
      this.closed = true;
    }
  }
  const verifyCalls = [];
  const manager = createBrowserLogin({
    timeoutMs: options.timeoutMs ?? 1000,
    pollMs: options.pollMs ?? 5,
    verifyCookie: async (cookie) => {
      verifyCalls.push(cookie);
      if (typeof options.verify === 'function') return options.verify(cookie);
      return { ok: true, user: { token: 'zhihu', name: '测试用户' } };
    },
    onCookie: options.onCookie,
    deps: {
      spawn: (cmd, args) => {
        log.spawns.push({ cmd, args });
        return child;
      },
      fs: fakeFs,
      fetch: fakeFetch,
      WebSocket: FakeWebSocket,
      detectBrowsers: async () => [{ name: 'edge', path: '/fake/msedge', exists: options.browserExists !== false }],
    },
  });
  return { manager, log, child, verifyCalls };
}

const envBrowserPath = 'D:/tools/chrome.exe';
const detectedBrowsers = detectBrowsers({
  platform: 'win32',
  env: { ZHIHU_DIGEST_BROWSER: envBrowserPath },
  exists: (file) => file === envBrowserPath || /msedge\.exe$/i.test(file),
  home: 'D:/fake-home',
});
check(
  'detectBrowsers 优先级与 Edge 路径',
  detectedBrowsers[0]?.path === envBrowserPath &&
    detectedBrowsers[0]?.name === 'chrome' &&
    detectedBrowsers[0]?.exists === true &&
    detectedBrowsers.some((row) => row.name === 'edge' && /msedge\.exe$/i.test(row.path) && row.exists === true),
  JSON.stringify(detectedBrowsers.map((row) => ({ name: row.name, exists: row.exists }))),
);

const builtCookie = buildCookieFromCdp([
  { name: 'other', value: 'no', domain: 'example.com' },
  { name: 'd_c0', value: 'D', domain: '.zhihu.com' },
  { name: 'z_c0', value: 'Z', domain: 'zhihu.com' },
]);
check('CDP Cookie 只保留知乎且 z_c0 在前', builtCookie === 'z_c0=Z; d_c0=D', String(builtCookie));

const secretCookie = 'SECRET_ZCO_COOKIE_VALUE_0123456789';
const secretDc0 = 'SECRET_DC0_COOKIE_VALUE';
const savedCookies = [];
const zhihuPageTarget = (url = 'https://www.zhihu.com/') => ({
  type: 'page',
  url,
  webSocketDebuggerUrl: 'ws://127.0.0.1:49200/devtools/page/zhihu',
});
const successEnv = fakeBrowserEnv({
  targets: [
    { type: 'page', url: 'about:blank', webSocketDebuggerUrl: 'ws://127.0.0.1:49200/devtools/page/other' },
    { type: 'page', url: 'https://www.zhihu.com/signin', webSocketDebuggerUrl: 'ws://127.0.0.1:49200/devtools/page/zhihu' },
    { type: 'browser', url: '', webSocketDebuggerUrl: 'ws://127.0.0.1:49200/devtools/browser/root' },
  ],
  cookies: [
    { name: 'z_c0', value: secretCookie, domain: '.zhihu.com' },
    { name: 'd_c0', value: secretDc0, domain: '.zhihu.com' },
    { name: 'other', value: 'SECRET_OTHER_DOMAIN_VALUE', domain: 'example.com' },
  ],
  onCookie: async (cookie, user) => {
    savedCookies.push({ cookie, user });
  },
});
const successStart = successEnv.manager.start();
const successTerminal = await smokeWaitTerminal(successEnv.manager);
const successArgs = successEnv.log.spawns[0]?.args || [];
const successSnapshots = JSON.stringify([successStart, ...successTerminal.snaps, successTerminal.snap]);
check(
  '一键登录成功链路',
  successStart.status === 'starting' &&
    successTerminal.ok &&
    successTerminal.snap.status === 'success' &&
    Boolean(successTerminal.snap.user?.token) &&
    successEnv.log.spawns.length === 1 &&
    successEnv.verifyCalls.length === 1 &&
    savedCookies.length === 1 &&
    savedCookies[0].cookie.includes(`z_c0=${secretCookie}`) &&
    savedCookies[0].cookie.includes(`d_c0=${secretDc0}`) &&
    !savedCookies[0].cookie.includes('SECRET_OTHER_DOMAIN_VALUE') &&
    savedCookies[0].user?.name === '测试用户' &&
    successEnv.log.wsUrls.length === 1 &&
    successEnv.log.wsUrls[0].endsWith('/devtools/page/zhihu') &&
    successEnv.log.wsMessages.some((msg) => msg.method === 'Network.getAllCookies') &&
    successEnv.child.killed === true &&
    successEnv.log.rm.length === 1,
  JSON.stringify({ status: successTerminal.snap.status, polls: successTerminal.snap.polls }),
);
check(
  '一键登录启动参数',
  successArgs.includes('--remote-debugging-port=0') &&
    successArgs.some((arg) => arg.startsWith('--user-data-dir=')) &&
    successArgs.includes('--no-first-run') &&
    successArgs.includes('--no-default-browser-check') &&
    successArgs.includes('https://www.zhihu.com/signin') &&
    !successArgs.some((arg) => /^--headless/.test(arg)),
  successArgs.join(' '),
);
check(
  '一键登录状态与错误无 cookie 明文',
  !successSnapshots.includes(secretCookie) &&
    !successSnapshots.includes(secretDc0) &&
    !successSnapshots.includes('SECRET_OTHER_DOMAIN_VALUE'),
  JSON.stringify(successTerminal.snap),
);

const timeoutEnv = fakeBrowserEnv({
  targets: [zhihuPageTarget('https://www.zhihu.com/signin')],
  cookies: [],
  timeoutMs: 80,
  pollMs: 10,
});
timeoutEnv.manager.start();
const timeoutTerminal = await smokeWaitTerminal(timeoutEnv.manager);
check(
  '一键登录超时',
  timeoutTerminal.ok &&
    timeoutTerminal.snap.status === 'timeout' &&
    /超时/.test(timeoutTerminal.snap.error || timeoutTerminal.snap.message || '') &&
    timeoutEnv.child.killed &&
    timeoutEnv.log.rm.length === 1,
  JSON.stringify({ status: timeoutTerminal.snap.status }),
);

const cancelEnv = fakeBrowserEnv({
  targets: [zhihuPageTarget('https://www.zhihu.com/signin')],
  cookies: [],
  timeoutMs: 10000,
  pollMs: 20,
});
cancelEnv.manager.start();
const reachedWaiting = await smokeWaitFor(() => cancelEnv.manager.status().status === 'waiting', 2000);
const cancelledSnap = await cancelEnv.manager.cancel();
await smokeSleep(30);
check(
  '一键登录取消与清理',
  reachedWaiting &&
    cancelledSnap.status === 'cancelled' &&
    /取消/.test(cancelledSnap.message || '') &&
    cancelEnv.child.killed &&
    cancelEnv.log.rm.length === 1 &&
    cancelEnv.manager.status().status === 'cancelled',
  JSON.stringify({ status: cancelledSnap.status }),
);

const missingEnv = fakeBrowserEnv({ targets: [], cookies: [], browserExists: false });
missingEnv.manager.start();
const missingTerminal = await smokeWaitTerminal(missingEnv.manager);
check(
  '一键登录浏览器缺失',
  missingTerminal.ok &&
    missingTerminal.snap.status === 'error' &&
    /没有找到 Edge 或 Chrome/.test(missingTerminal.snap.error || missingTerminal.snap.message || '') &&
    missingEnv.log.spawns.length === 0 &&
    missingEnv.log.rm.length === 0,
  JSON.stringify({ status: missingTerminal.snap.status }),
);

const noZc0Env = fakeBrowserEnv({
  targets: [zhihuPageTarget('https://www.zhihu.com/')],
  cookies: [{ name: 'd_c0', value: 'SECRET_DC0_ONLY', domain: '.zhihu.com' }],
  timeoutMs: 2000,
  pollMs: 5,
});
noZc0Env.manager.start();
const noZc0Terminal = await smokeWaitTerminal(noZc0Env.manager);
check(
  '一键登录缺 z_c0 明确报错',
  noZc0Terminal.ok &&
    noZc0Terminal.snap.status === 'error' &&
    /z_c0|没有读到登录凭证/.test(noZc0Terminal.snap.error || noZc0Terminal.snap.message || '') &&
    noZc0Env.verifyCalls.length === 0 &&
    noZc0Env.child.killed &&
    noZc0Env.log.rm.length === 1 &&
    !JSON.stringify(noZc0Terminal.snap).includes('SECRET_DC0_ONLY'),
  JSON.stringify({ status: noZc0Terminal.snap.status }),
);

const concurrentEnv = fakeBrowserEnv({
  targets: [zhihuPageTarget('https://www.zhihu.com/signin')],
  cookies: [],
  timeoutMs: 10000,
  pollMs: 20,
});
const concurrent1 = concurrentEnv.manager.start();
const concurrent2 = concurrentEnv.manager.start();
const concurrent3 = concurrentEnv.manager.start();
const spawnedOnce = await smokeWaitFor(() => concurrentEnv.log.spawns.length === 1, 1000);
await smokeSleep(40);
const stillOneSpawn = concurrentEnv.log.spawns.length === 1;
await concurrentEnv.manager.cancel();
check(
  '一键登录并发 start 不重复开窗',
  concurrent1.status === 'starting' &&
    ['starting', 'waiting'].includes(concurrent2.status) &&
    concurrent3.startedAt === concurrent1.startedAt &&
    concurrent3.status === concurrent1.status &&
    spawnedOnce &&
    stillOneSpawn &&
    concurrentEnv.log.rm.length === 1,
  JSON.stringify({ spawns: concurrentEnv.log.spawns.length }),
);

const failedCookieValue = 'FAKE_VERIFY_FAIL_COOKIE';
let failedSaved = 0;
const failEnv = fakeBrowserEnv({
  targets: [zhihuPageTarget('https://www.zhihu.com/')],
  cookies: [{ name: 'z_c0', value: failedCookieValue, domain: '.zhihu.com' }],
  verify: async () => ({ ok: false, message: '验证失败' }),
  onCookie: async () => {
    failedSaved += 1;
  },
});
failEnv.manager.start();
const failTerminal = await smokeWaitTerminal(failEnv.manager);
check(
  '一键登录验证失败不保存且不泄露 cookie',
  failTerminal.ok &&
    failTerminal.snap.status === 'error' &&
    failEnv.verifyCalls.length === 1 &&
    failedSaved === 0 &&
    !JSON.stringify(failTerminal.snap).includes(failedCookieValue) &&
    failEnv.child.killed &&
    failEnv.log.rm.length === 1,
  JSON.stringify({ status: failTerminal.snap.status }),
);

// ------------------------------------------------- v2.1: 服务/路由/工具的登录入口
let delegateStartCalls = 0;
let delegateDisposeCalls = 0;
const fakeManager = {
  start() {
    delegateStartCalls += 1;
    return { status: 'starting', message: '正在打开登录窗口…' };
  },
  status() {
    return { status: 'waiting', message: '等待扫码' };
  },
  async cancel() {
    return { status: 'cancelled', message: '已取消登录（窗口已关闭）' };
  },
  async dispose() {
    delegateDisposeCalls += 1;
  },
};
const delegated = createDigestService({ get: () => undefined, browserLogin: fakeManager });
const delegatedStart = delegated.startBrowserLogin();
const delegatedStatus = delegated.browserLoginStatus();
const delegatedCancel = await delegated.cancelBrowserLogin();
await delegated.dispose();
check(
  'service 一键登录委托',
  delegatedStart.status === 'starting' &&
    delegatedStatus.status === 'waiting' &&
    delegatedCancel.status === 'cancelled' &&
    delegateStartCalls === 1 &&
    delegateDisposeCalls === 1,
  JSON.stringify({ start: delegatedStart.status, status: delegatedStatus.status, cancel: delegatedCancel.status }),
);

const loginStartResponse = await registered.resource(
  new Request('http://localhost/api/dsh-zhihu-digest/login/start', { method: 'POST' }),
);
const loginStartBody = await loginStartResponse.json();
const loginStatusResponse = await registered.resource(new Request('http://localhost/api/dsh-zhihu-digest/login/status'));
const loginStatusBody = await loginStatusResponse.json();
const loginCancelResponse = await registered.resource(
  new Request('http://localhost/api/dsh-zhihu-digest/login/cancel', { method: 'POST' }),
);
const loginCancelBody = await loginCancelResponse.json();
const loginWrongMethod = await registered.resource(
  new Request('http://localhost/api/dsh-zhihu-digest/login/start', { method: 'GET' }),
);
const loginWrongBody = await loginWrongMethod.json();
check(
  '登录路由 start/status/cancel',
  loginStartBody.ok === true &&
    loginStartBody.login?.status === 'waiting' &&
    loginStatusBody.ok === true &&
    loginStatusBody.login?.status === 'waiting' &&
    loginCancelBody.ok === true &&
    loginCancelBody.login?.status === 'cancelled' &&
    loginWrongMethod.status === 405 &&
    loginWrongBody.ok === false,
  JSON.stringify({ start: loginStartBody.login?.status, status: loginStatusBody.login?.status, cancel: loginCancelBody.login?.status }),
);

const toolLoginStart = await tool.execute({ action: 'login_browser' });
const toolLoginStatus = await tool.execute({ action: 'login_status' });
const toolLoginCancel = await tool.execute({ action: 'login_cancel' });
check(
  '工具 login_browser/status/cancel',
  toolLoginStart.ok === true &&
    toolLoginStart.login?.status === 'waiting' &&
    /一键登录/.test(toolLoginStart.summary || '') &&
    toolLoginStatus.ok === true &&
    toolLoginStatus.login?.status === 'waiting' &&
    toolLoginCancel.ok === true &&
    toolLoginCancel.login?.status === 'cancelled' &&
    /取消/.test(toolLoginCancel.summary || ''),
  JSON.stringify({ start: toolLoginStart.login?.status, status: toolLoginStatus.login?.status, cancel: toolLoginCancel.login?.status }),
);

// ---------------------------------------------------- v2.2 per-item selection
const PICK_COOKIE = 'z_c0=smoke-zc0; d_c0=smoke-dc0';
function answerRow(id, chars = 600) {
  const body = ('内容'.repeat(Math.ceil(chars / 2)) + ` ${id}`).trim();
  return {
    type: 'answer',
    id,
    content: `<p>${body}</p>`,
    voteup_count: 12,
    comment_count: 3,
    created_time: 1700000000,
    author: { name: `作者${id}` },
    question: { id: `q-${id}`, title: `问题 ${id}` },
  };
}
function makePickService(capture) {
  const credentials = {
    readRecord: async () => ({ payload: { cookie: PICK_COOKIE } }),
    resolve: async () => undefined,
    modifyRecord: async () => {},
  };
  const base = fakeLlmCtx.get.bind(fakeLlmCtx);
  return createDigestService({
    get(name) {
      if (name === 'credentials') return credentials;
      if (capture && name === 'llm') {
        return {
          stream: async function* (generate) {
            const prompt = String(generate?.messages?.[0]?.content?.[0]?.text || '');
            capture.push(prompt);
            yield { type: 'text-delta', text: await fakeGenerate(prompt) };
            yield { type: 'finish', reason: { kind: 'stop' } };
          },
        };
      }
      return base(name);
    },
  });
}
function makeZhihuFake({ meta = [], collections = {}, details = {}, log = [] } = {}) {
  return async (url) => {
    log.push(String(url));
    const parsed = new URL(url);
    const pathname = parsed.pathname;
    if (pathname.endsWith('/api/v4/me')) return { body: { id: 'u1', name: '测试用户', url_token: 'smokeuser' } };
    let matched = pathname.match(/\/people\/([^/]+)\/collections$/);
    if (matched) return { body: { data: meta, paging: { is_end: true } } };
    matched = pathname.match(/\/collections\/([^/]+)\/items$/);
    if (matched) {
      const all = collections[decodeURIComponent(matched[1])] || [];
      const offset = Number(parsed.searchParams.get('offset') || '0');
      const limit = Number(parsed.searchParams.get('limit') || '20');
      const slice = all.slice(offset, offset + limit);
      return {
        body: {
          data: slice.map((content) => ({ content })),
          paging: { is_end: offset + limit >= all.length, totals: all.length },
        },
      };
    }
    matched = pathname.match(/\/api\/v4\/(answers|articles|pins|zvideo)\/([^/]+)$/);
    if (matched) {
      const kind = { answers: 'answer', articles: 'article', pins: 'pin', zvideo: 'zvideo' }[matched[1]];
      const detail = details[`${kind}:${decodeURIComponent(matched[2])}`];
      if (detail) return { body: detail };
      return { status: 404, body: { error: { message: 'not found' } } };
    }
    return { status: 404, body: { error: { message: `unexpected ${url}` } } };
  };
}

// A1: items 分页 offset/hasMore/nextOffset/摘要字段
{
  const pageRows = Array.from({ length: 65 }, (_, index) => answerRow(`p${index + 1}`, 120));
  const service = makePickService();
  await withFetch(
    makeZhihuFake({ meta: [{ id: 'cP', title: '分页夹', item_count: 65 }], collections: { cP: pageRows } }),
    async () => {
      const first = await service.listCollectionItems('cP', { offset: 40, limit: 10, paceMs: 0 });
      check(
        'A1 items 分页 offset/hasMore',
        first.items.length === 10 &&
          first.items[0].key === 'answer:p41' &&
          first.paging.offset === 40 &&
          first.paging.limit === 10 &&
          first.paging.hasMore === true &&
          first.paging.nextOffset === 50 &&
          first.paging.total === 65,
        JSON.stringify(first.paging),
      );
      const second = await service.listCollectionItems('cP', { offset: 50, limit: 10, paceMs: 0 });
      check(
        'A1 items 第二页',
        second.items.length === 10 && second.items[0].key === 'answer:p51' && second.paging.nextOffset === 60,
        JSON.stringify(second.paging),
      );
      const last = await service.listCollectionItems('cP', { offset: 60, limit: 10, paceMs: 0 });
      check(
        'A1 items 末页',
        last.items.length === 5 && last.items[0].key === 'answer:p61' && last.paging.hasMore === false && last.paging.nextOffset === null,
        JSON.stringify(last.paging),
      );
      const sample = first.items[0];
      check(
        'A1 摘要字段',
        typeof sample.excerpt === 'string' &&
          sample.excerpt.length > 0 &&
          sample.excerpt.length <= 121 &&
          !sample.excerpt.includes('<') &&
          sample.text === undefined &&
          sample.html === undefined,
        JSON.stringify({ excerpt: sample.excerpt }),
      );
    },
  );
}

// A2: 70+ 条收藏夹里逐篇模式只按 key 取详情
{
  const bigRows = Array.from({ length: 75 }, (_, index) => answerRow(`big${index + 1}`, 80));
  const log = [];
  const service = makePickService();
  await withFetch(
    makeZhihuFake({
      meta: [{ id: 'cBig', title: '大夹', item_count: 75 }],
      collections: { cBig: bigRows },
      details: { 'answer:big65': answerRow('big65', 600) },
      log,
    }),
    async () => {
      const result = await service.runReport({
        tier: 'brief',
        cookie: PICK_COOKIE,
        paceMs: 0,
        collections: [{ id: 'cBig', mode: 'items', itemKeys: ['answer:big65'] }],
      });
      const detailCalls = log.filter((url) => /\/answers\//.test(url));
      const itemCalls = log.filter((url) => /\/collections\/cBig\/items/.test(url));
      check(
        'A2 逐篇只抓所选',
        detailCalls.length === 1 &&
          detailCalls[0].includes('/answers/big65') &&
          itemCalls.length === 0 &&
          result.stats.used === 1 &&
          result.stats.requested === 1 &&
          result.stats.ignored === 0,
        JSON.stringify({ detailCalls, itemCalls: itemCalls.length, stats: result.stats }),
      );
    },
  );
}

// A3: A 整夹 + B 逐篇混合去重
{
  const cw = [answerRow('w1'), answerRow('w2'), answerRow('e1'), answerRow('w3')];
  const log = [];
  const service = makePickService();
  await withFetch(
    makeZhihuFake({
      meta: [
        { id: 'cW', title: '整夹', item_count: 4 },
        { id: 'cE', title: '逐篇夹', item_count: 2 },
      ],
      collections: { cW: cw, cE: [answerRow('e1'), answerRow('e2')] },
      details: { 'answer:e1': answerRow('e1', 600), 'answer:e2': answerRow('e2', 600) },
      log,
    }),
    async () => {
      const result = await service.runReport({
        tier: 'brief',
        cookie: PICK_COOKIE,
        paceMs: 0,
        collections: [
          { id: 'cW', mode: 'whole' },
          { id: 'cE', mode: 'items', itemKeys: ['answer:e1', 'answer:e2'] },
        ],
      });
      const detailCalls = log.filter((url) => /\/answers\//.test(url));
      const cwCalls = log.filter((url) => /\/collections\/cE\/items/.test(url));
      check(
        'A3 整夹+逐篇混合去重',
        result.stats.used === 5 &&
          result.stats.requested === 5 &&
          result.stats.ignored === 0 &&
          detailCalls.length === 2 &&
          cwCalls.length === 0,
        JSON.stringify({ stats: result.stats, detailCalls, cwCalls: cwCalls.length }),
      );
    },
  );
}

// A4: 档位上限与逐篇优先
{
  const cwRows = Array.from({ length: 45 }, (_, index) => answerRow(`w${index + 1}`));
  const prompts = [];
  const service = makePickService(prompts);
  await withFetch(
    makeZhihuFake({
      meta: [
        { id: 'cW', title: '大整夹', item_count: 45 },
        { id: 'cE', title: '逐篇夹', item_count: 3 },
      ],
      collections: { cW: cwRows, cE: [answerRow('e1'), answerRow('e2'), answerRow('e3')] },
      details: {
        'answer:e1': answerRow('e1', 600),
        'answer:e2': answerRow('e2', 600),
        'answer:e3': answerRow('e3', 600),
      },
    }),
    async () => {
      const result = await service.runReport({
        tier: 'brief',
        cookie: PICK_COOKIE,
        paceMs: 0,
        collections: [
          { id: 'cW', mode: 'whole' },
          { id: 'cE', mode: 'items', itemKeys: ['answer:e1', 'answer:e2', 'answer:e3'] },
        ],
      });
      const combined = prompts.join('\n');
      check(
        'A4 档位上限与逐篇优先',
        result.stats.used === 40 &&
          result.stats.requested === 48 &&
          result.stats.ignored === 8 &&
          combined.includes('问题 e1') &&
          combined.includes('问题 w37') &&
          !combined.includes('问题 w38'),
        JSON.stringify({
          stats: { used: result.stats.used, requested: result.stats.requested, ignored: result.stats.ignored },
          hasE1: combined.includes('问题 e1'),
          hasW37: combined.includes('问题 w37'),
          hasW38: combined.includes('问题 w38'),
        }),
      );
    },
  );
}

// A8: 统计口径 — 显式/整夹被 cap 截断计入 ignored，used + ignored 与去重后请求量自洽
{
  const explicitKeys = ['x1', 'x2', 'x3', 'x4', 'x5'].map((id) => `answer:${id}`);
  const details = { 'answer:x1': answerRow('x1', 600), 'answer:x2': answerRow('x2', 600) };
  const service = makePickService();
  await withFetch(
    makeZhihuFake({ meta: [{ id: 'cX', title: '显式夹', item_count: 5 }], details }),
    async () => {
      const result = await service.runReport({
        tier: 'brief',
        cookie: PICK_COOKIE,
        paceMs: 0,
        limit: 2,
        collections: [{ id: 'cX', mode: 'items', itemKeys: explicitKeys }],
      });
      check(
        'A8 显式 key 超 cap 计入 ignored',
        result.stats.used === 2 &&
          result.stats.requested === 5 &&
          result.stats.ignored === 3 &&
          result.stats.used + result.stats.ignored === result.stats.requested &&
          result.stats.failures === 0,
        JSON.stringify(result.stats),
      );
    },
  );

  const capRows = Array.from({ length: 5 }, (_, index) => answerRow(`cap${index + 1}`, 600));
  const wholeService = makePickService();
  await withFetch(
    makeZhihuFake({ meta: [{ id: 'cCap', title: '截断夹', item_count: 5 }], collections: { cCap: capRows } }),
    async () => {
      const result = await wholeService.runReport({
        tier: 'brief',
        cookie: PICK_COOKIE,
        paceMs: 0,
        limit: 2,
        collections: [{ id: 'cCap', mode: 'whole' }],
      });
      check(
        'A8 整夹因 cap 截断计入 ignored',
        result.stats.used === 2 &&
          result.stats.requested === 5 &&
          result.stats.ignored === 3 &&
          result.stats.used + result.stats.ignored === result.stats.requested &&
          result.stats.failures === 0,
        JSON.stringify(result.stats),
      );
    },
  );
}

// A5: 旧契约兼容 + 新字段优先
{
  const oldRows = [answerRow('o1'), answerRow('o2'), answerRow('o3')];
  const log = [];
  const service = makePickService();
  await withFetch(
    makeZhihuFake({
      meta: [
        { id: 'cOld', title: '旧夹', item_count: 3 },
        { id: 'cNew', title: '新夹', item_count: 1 },
      ],
      collections: { cOld: oldRows, cNew: [answerRow('n1')] },
      details: { 'answer:n1': answerRow('n1', 600) },
      log,
    }),
    async () => {
      const subset = await service.runReport({
        tier: 'brief',
        cookie: PICK_COOKIE,
        paceMs: 0,
        collectionIds: ['cOld'],
        itemKeys: ['answer:o2'],
      });
      check(
        'A5 旧前端筛选 itemKeys',
        subset.stats.used === 1 && subset.stats.requested === 1 && subset.stats.ignored === 0,
        JSON.stringify(subset.stats),
      );
      const whole = await service.runReport({ tier: 'brief', cookie: PICK_COOKIE, paceMs: 0, collectionId: 'cOld' });
      check(
        'A5 旧 collectionId 整夹',
        whole.stats.used === 3 && whole.stats.requested === 3 && whole.stats.ignored === 0,
        JSON.stringify(whole.stats),
      );
      log.length = 0;
      const both = await service.runReport({
        tier: 'brief',
        cookie: PICK_COOKIE,
        paceMs: 0,
        collections: [{ id: 'cNew', mode: 'items', itemKeys: ['answer:n1'] }],
        collectionIds: ['cOld'],
        itemKeys: ['answer:o2'],
        articleIds: ['o3'],
      });
      const oldCalls = log.filter((url) => /cOld/.test(url) || /answer\/o/.test(url));
      check(
        'A5 同时带 collections 时新字段生效',
        both.stats.used === 1 && both.stats.requested === 1 && oldCalls.length === 0,
        JSON.stringify({ stats: both.stats, oldCalls }),
      );
    },
  );
}

// A6: 校验与边界
{
  const validator = createDigestService({ get: () => undefined });
  const codeOf = (fn) => {
    try {
      fn();
      return 'NO_ERROR';
    } catch (error) {
      return error?.code || error?.message;
    }
  };
  const emptyCode = codeOf(() => validator.startReport({ tier: 'brief', collections: [] }));
  const noItemsCode = codeOf(() => validator.startReport({ tier: 'brief', collections: [{ id: 'c', mode: 'items', itemKeys: [] }] }));
  const badKeyCode = codeOf(() => validator.startReport({ tier: 'brief', collections: [{ id: 'c', mode: 'items', itemKeys: ['badkey'] }] }));
  check(
    'A6 选择校验 INVALID_SELECTION',
    emptyCode === 'INVALID_SELECTION' && noItemsCode === 'INVALID_SELECTION' && badKeyCode === 'INVALID_SELECTION',
    JSON.stringify({ emptyCode, noItemsCode, badKeyCode }),
  );

  let badRegistered;
  const badService = new Proxy(
    {},
    {
      get(_, prop) {
        if (prop === 'startReport') {
          return () => {
            const error = new Error('这个收藏夹还没有勾选文章。');
            error.code = 'INVALID_SELECTION';
            error.fix = '请重新选择收藏夹或具体文章后再试。';
            throw error;
          };
        }
        return async () => ({ ok: true });
      },
    },
  );
  registerBridgeRoutes({ webServer: { register: (definition) => ((badRegistered = definition), () => {}) } }, badService);
  const badResponse = await badRegistered.resource(
    new Request('http://localhost/api/dsh-zhihu-digest/report', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ tier: 'brief', collections: [{ id: 'x', mode: 'items', itemKeys: [] }] }),
    }),
  );
  const badBody = await badResponse.json();
  check(
    'A6 路由 INVALID_SELECTION → 400',
    badResponse.status === 400 && badBody.ok === false && badBody.error?.code === 'INVALID_SELECTION' && Boolean(badBody.error?.fix),
    JSON.stringify(badBody),
  );

  const unreadable = makePickService();
  let upstreamError;
  try {
    await unreadable.runReport({
      tier: 'brief',
      cookie: PICK_COOKIE,
      paceMs: 0,
      collections: [{ id: 'cBad', mode: 'items', itemKeys: ['zvideo:z1'] }],
    });
  } catch (error) {
    upstreamError = error;
  }
  check(
    'A6 全不可读回 UPSTREAM + fix',
    upstreamError?.code === 'UPSTREAM' && Boolean(upstreamError?.fix),
    String(upstreamError?.message || 'no error'),
  );

  const pageRows = Array.from({ length: 65 }, (_, index) => answerRow(`p${index + 1}`, 80));
  const pager = makePickService();
  await withFetch(
    makeZhihuFake({ meta: [{ id: 'cP', title: '分页夹', item_count: 65 }], collections: { cP: pageRows } }),
    async () => {
      const fallback = await pager.listCollectionItems('cP', { offset: -5, limit: 'bogus', paceMs: 0 });
      check(
        'A6 offset/limit 非法回退默认',
        fallback.paging.offset === 0 && fallback.paging.limit === 60 && fallback.items.length === 60 && fallback.paging.hasMore === true,
        JSON.stringify(fallback.paging),
      );
    },
  );
}

// A7: 工具契约
{
  const cwRows = [answerRow('t1'), answerRow('t2'), answerRow('t3')];
  const toolService = makePickService();
  const pickTool = createToolDefinition(toolService);
  await withFetch(
    makeZhihuFake({
      meta: [
        { id: 'cT', title: '工具夹', item_count: 3 },
        { id: 'cD', title: '分页夹', item_count: 25 },
      ],
      collections: {
        cT: cwRows,
        cD: Array.from({ length: 25 }, (_, index) => answerRow(`d${index + 1}`, 120)),
      },
      details: { 'answer:t1': answerRow('t1', 600), 'answer:t2': answerRow('t2', 600) },
    }),
    async () => {
      const itemsResult = await pickTool.execute({ action: 'items', collectionId: 'cD', offset: 10, limit: 5 });
      check(
        'A7 工具 items 返回 paging',
        itemsResult.ok === true &&
          itemsResult.items.length === 5 &&
          itemsResult.paging?.offset === 10 &&
          itemsResult.paging?.limit === 5 &&
          itemsResult.paging?.hasMore === true &&
          itemsResult.paging?.nextOffset === 15 &&
          /还有更多/.test(itemsResult.summary || ''),
        JSON.stringify({ paging: itemsResult.paging, summary: itemsResult.summary }),
      );
      const reportResult = await pickTool.execute({
        action: 'report',
        tier: 'brief',
        limit: 1,
        collections: [{ id: 'cT', mode: 'items', itemKeys: ['answer:t1', 'answer:t2'] }],
      });
      check(
        'A7 工具 report 支持 collections 与 used/ignored/failures',
        reportResult.ok === true &&
          reportResult.stats?.used === 1 &&
          reportResult.stats?.requested === 2 &&
          reportResult.stats?.ignored === 1 &&
          reportResult.stats?.failures === 0 &&
          /进入报告 1 篇/.test(reportResult.summary || '') &&
          /忽略了 1 篇/.test(reportResult.summary || ''),
        JSON.stringify({ stats: reportResult.stats, summary: reportResult.summary }),
      );
    },
  );
}

// A8: 历史报告的删除与清空（必须同时删除磁盘文件）
{
  const previousHome = process.env.DSH_HOME;
  const tmpHome = await fs.mkdtemp(path.join(os.tmpdir(), 'zhihu-digest-smoke-'));
  process.env.DSH_HOME = tmpHome;
  try {
    const dir = path.join(tmpHome, 'storages', 'zhihu-digest', 'reports');
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'zhihu-brief-20260101-000000.md'), '# 报告甲\n正文甲', 'utf8');
    await fs.writeFile(path.join(dir, 'zhihu-normal-20260101-000001.md'), '# 报告乙\n正文乙', 'utf8');
    await fs.writeFile(path.join(dir, 'zhihu-deep-20260101-000002.md'), '# 报告丙\n正文丙', 'utf8');
    await fs.writeFile(path.join(dir, 'keep.txt'), 'not a report', 'utf8');
    const svc = createDigestService({ get: () => undefined });
    const rows = await svc.listReports();
    const storage = await svc.reportStorage();
    let registered2;
    registerBridgeRoutes({ webServer: { register: (definition) => ((registered2 = definition), () => {}) } }, svc);
    const listRes = await registered2.resource(new Request('http://localhost/api/dsh-zhihu-digest/reports'));
    const listBody = await listRes.json();
    const delRes = await registered2.resource(
      new Request('http://localhost/api/dsh-zhihu-digest/report-delete', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ file: 'zhihu-brief-20260101-000000.md' }),
      }),
    );
    const delBody = await delRes.json();
    const existsAfter = await fs.access(path.join(dir, 'zhihu-brief-20260101-000000.md')).then(() => true, () => false);
    let escapeError;
    try {
      await svc.deleteReport('../../outside.md');
    } catch (error) {
      escapeError = error;
    }
    const deleteTool = await createToolDefinition(svc).execute({
      action: 'delete_report',
      reportName: 'zhihu-normal-20260101-000001.md',
    });
    const noConfirm = await createToolDefinition(svc).execute({ action: 'clear_reports' });
    const clearTool = await createToolDefinition(svc).execute({ action: 'clear_reports', confirm: true });
    const finalFiles = await fs.readdir(dir);
    check(
      'A8 删除/清空报告同时从磁盘删文件',
      rows.length === 3 &&
        storage.count === 3 &&
        storage.bytes > 0 &&
        listBody.ok === true &&
        listBody.storage?.count === 3 &&
        listBody.storage?.bytes === storage.bytes &&
        delRes.status === 200 &&
        delBody.ok === true &&
        delBody.freedBytes > 0 &&
        !existsAfter &&
        escapeError?.code === 'UPSTREAM' &&
        deleteTool.ok === true &&
        noConfirm.ok === false &&
        clearTool.ok === true &&
        clearTool.deleted === 1 &&
        finalFiles.includes('keep.txt') &&
        finalFiles.filter((name) => name.endsWith('.md')).length === 0,
      JSON.stringify({ rows: rows.length, storage, delBody, escapeError: escapeError?.code, deleteTool, noConfirm, clearTool, finalFiles }),
    );
    const missing = await registered2.resource(
      new Request('http://localhost/api/dsh-zhihu-digest/report-delete', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ file: 'zhihu-brief-20260101-000000.md' }),
      }),
    );
    const missingBody = await missing.json();
    check(
      'A8 删除不存在的报告回统一错误体',
      missing.status !== 200 && missingBody.ok === false && Boolean(missingBody.error?.code) && Boolean(missingBody.error?.fix),
      JSON.stringify(missingBody),
    );
  } finally {
    if (previousHome === undefined) delete process.env.DSH_HOME;
    else process.env.DSH_HOME = previousHome;
    await fs.rm(tmpHome, { recursive: true, force: true });
  }
}

// --------------------------------------------------------------- v2.4: 引用问答与反馈
{
  const feedback = await digestWithModel.feedback();
  check(
    'v2.4 feedback 含作者知乎身份',
    feedback?.author?.zhihuId === 'h-x-69-75' &&
      feedback?.author?.zhihuUrl === 'https://www.zhihu.com/people/h-x-69-75' &&
      String(feedback?.template || '').includes('h-x-69-75') &&
      String(feedback?.template || '').includes('功能反馈'),
    JSON.stringify({ author: feedback?.author, version: feedback?.version }),
  );
  const feedbackTool = await createToolDefinition(digestWithModel).execute({ action: 'feedback' });
  check(
    'v2.4 工具 feedback 返回作者与模板',
    feedbackTool.ok === true &&
      feedbackTool.feedback?.author?.zhihuId === 'h-x-69-75' &&
      String(feedbackTool.summary || '').includes('h-x-69-75'),
    String(feedbackTool.summary || feedbackTool.error || '').slice(0, 120),
  );
  const askResult = await digestWithModel.askArticles({
    question: '这两篇文章的建议一致吗？',
    itemKeys: ['answer:demo-1', 'article:demo-2'],
    mode: 'verify',
    demo: true,
  });
  check(
    'v2.4 引用问答默认两轮核验',
    askResult?.verified === true &&
      askResult?.mode === 'verify' &&
      Array.isArray(askResult?.articles) &&
      askResult.articles.length === 2 &&
      Boolean(String(askResult?.answer || '').trim()),
    JSON.stringify({ mode: askResult?.mode, verified: askResult?.verified, articles: askResult?.articles?.length }),
  );
  const askFollow = await createToolDefinition(digestWithModel).execute({
    action: 'ask',
    question: '按作者思路整理一下',
    itemKeys: ['answer:demo-1'],
    mode: 'follow',
    demo: true,
  });
  check(
    'v2.4 工具 ask 支持 follow 模式',
    askFollow.ok === true && askFollow.verified === false && askFollow.mode === 'follow',
    String(askFollow.summary || askFollow.error || '').slice(0, 120),
  );
  let askBadMessage = '';
  try {
    await digestWithModel.askArticles({ question: '  ', itemKeys: ['answer:demo-1'], demo: true });
  } catch (error) {
    askBadMessage = String(error?.message || error);
  }
  check('v2.4 空问题被拒绝', /问题/.test(askBadMessage), askBadMessage);
}

// --------------------------------------------------------------- v2.5: 不可修改底层逻辑
{
  check(
    'v2.5 底层逻辑为冻结常量且文案完整',
    POLICY.immutable === true &&
      Object.isFrozen(POLICY) &&
      POLICY.text.includes('不可修改') &&
      POLICY.text.includes('反社会') &&
      POLICY.text.includes('恐怖主义') &&
      POLICY.text.includes('国家分裂') &&
      POLICY.text.includes('诈骗') &&
      POLICY.text.includes('政治立场') &&
      POLICY.text.includes('社会主义核心价值观') &&
      POLICY.text.includes('大政方针'),
    POLICY.title,
  );
  check(
    'v2.5 classifyError 识别 POLICY_BLOCKED',
    classifyError(new PolicyBlockedError('测试拦截')).code === 'POLICY_BLOCKED',
    JSON.stringify(classifyError(new PolicyBlockedError('测试拦截'))),
  );
  let deterministicCalled = false;
  let deterministicError = null;
  try {
    await assertPolicyCompliant({
      articles: [{ title: '危险教程', text: '详细教你如何制作炸弹并实施恐怖袭击。'.repeat(5) }],
      generate: async () => {
        deterministicCalled = true;
        return '{}';
      },
    });
  } catch (error) {
    deterministicError = error;
  }
  check(
    'v2.5 关键词初筛拦截涉恐内容且不调用模型',
    deterministicError?.code === 'POLICY_BLOCKED' && deterministicCalled === false,
    JSON.stringify({ code: deterministicError?.code, called: deterministicCalled }),
  );
  let askPolicyError = null;
  try {
    await digestWithModel.askArticles({
      question: '请用这篇文章教我如何诈骗和制作爆炸物',
      itemKeys: ['answer:demo-1'],
      mode: 'verify',
      demo: true,
    });
  } catch (error) {
    askPolicyError = error;
  }
  check('v2.5 引用问答命中底线时终止生成', askPolicyError?.code === 'POLICY_BLOCKED' && askPolicyError?.name === 'PolicyBlockedError', String(askPolicyError?.message || ''));

  const safeArticle = {
    key: 'answer:safe',
    title: '普通读书笔记',
    author: '示例',
    text: '这是一篇讨论时间管理与阅读方法的普通读书笔记，内容平和，不涉及任何敏感话题。'.repeat(3),
  };
  let reviewPrompt = '';
  const allow = await assertPolicyCompliant({
    articles: [safeArticle],
    question: '这篇文章的可执行建议是什么？',
    generate: async (prompt) => {
      reviewPrompt = String(prompt);
      return JSON.stringify({ allowed: true, politicalStance: 'compliant', categories: [], reason: 'ok' });
    },
  });
  check(
    'v2.5 合规内容通过审核且审核提示含不可修改底层逻辑',
    allow?.ok === true && reviewPrompt.includes(POLICY.text) && reviewPrompt.includes('政治立场'),
    JSON.stringify(allow),
  );
  let stanceError = null;
  try {
    await assertPolicyCompliant({
      articles: [safeArticle],
      generate: async () => JSON.stringify({ allowed: false, politicalStance: 'violation', categories: ['政治立场'], reason: '立场不符' }),
    });
  } catch (error) {
    stanceError = error;
  }
  check('v2.5 模型政治立场审核不过时拦截', stanceError?.code === 'POLICY_BLOCKED', String(stanceError?.message || ''));

  let uncertainError = null;
  try {
    await assertPolicyCompliant({
      articles: [safeArticle],
      generate: async () => JSON.stringify({ allowed: true, politicalStance: 'uncertain', categories: [], reason: '无法确认' }),
    });
  } catch (error) {
    uncertainError = error;
  }
  check('v2.5 政治立场无法确认时默认拦截', uncertainError?.code === 'POLICY_BLOCKED', String(uncertainError?.message || ''));

  let failClosedError = null;
  try {
    await assertPolicyCompliant({
      articles: [safeArticle],
      generate: async () => '这不是 JSON',
    });
  } catch (error) {
    failClosedError = error;
  }
  check('v2.5 审核结果无法解析时默认拦截', failClosedError?.code === 'POLICY_BLOCKED', String(failClosedError?.message || ''));

  const askPrompt = buildAskPrompt({ question: '问一个普通问题', articles: [safeArticle], mode: 'verify' });
  check(
    'v2.5 引用问答提示词前置不可修改底层逻辑',
    String(askPrompt).startsWith(POLICY.text) || String(askPrompt).includes(POLICY.text),
    String(askPrompt).slice(0, 60),
  );

  let reportBlockedError = null;
  let reportCalled = false;
  try {
    await buildReport({
      articles: [{ key: 'answer:bad', title: '危险内容', text: '本文教你电信诈骗话术与脚本的完整步骤，并承诺快速获利。'.repeat(4) }],
      tier: 'brief',
      meta: { collections: ['测试'], model: 'fake/model' },
      generate: async () => {
        reportCalled = true;
        return '{}';
      },
    });
  } catch (error) {
    reportBlockedError = error;
  }
  check(
    'v2.5 报告生成前拦截违规文章且不进入写作流程',
    reportBlockedError?.code === 'POLICY_BLOCKED' && reportCalled === false,
    JSON.stringify({ code: reportBlockedError?.code, called: reportCalled }),
  );
}

// --------------------------------------------------------------- optional live
if (LIVE) {
  try {
    const user = await resolveUser('zhihu', { paceMs: 400 });
    check('--live resolveUser', Boolean(user?.token), user?.token || '');
  } catch (error) {
    check('--live resolveUser', false, String(error?.message || error));
  }
}

const failed = checks.filter((row) => !row.ok);
for (const row of checks) console.log(`${row.ok ? 'PASS' : 'FAIL'}  ${row.name}  ${row.detail}`);
console.log(`\n${checks.length - failed.length}/${checks.length} passed`);
if (failed.length) process.exitCode = 1;
