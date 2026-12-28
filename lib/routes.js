import { ZhihuError } from './zhihu.js';
import { classifyError } from './auth.js';

const PREFIX = '/api/dsh-zhihu-digest';

/** Action names handled by the bridge (also asserted by scripts/smoke.mjs). */
export const BRIDGE_ROUTES = [
  'health',
  'status',
  'connect',
  'connect/browser',
  'login/start',
  'login/status',
  'login/cancel',
  'verify',
  'disconnect',
  'user',
  'collections',
  'items',
  'columns',
  'column-items',
  'report',
  'ask',
  'feedback',
  'job',
  'cancel',
  'reports',
  'report-file',
  'report-delete',
  'reports-clear',
  'prefs',
];

const STATUS_BY_CODE = {
  AUTH_REQUIRED: 401,
  COOKIE_EXPIRED: 401,
  RATE_LIMITED: 429,
  USER_NOT_FOUND: 404,
  SIGNATURE_REQUIRED: 400,
  UPSTREAM: 502,
  POLICY_BLOCKED: 403,
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

/** Every failure leaves the bridge in one shape: `{ ok:false, error:{ code, message, fix } }`. */
function fail(error) {
  if (error && error.code === 'INVALID_SELECTION') {
    return json(
      {
        ok: false,
        error: {
          code: 'INVALID_SELECTION',
          message: String(error.message || '选择无效。'),
          fix: String(error.fix || '请重新选择收藏夹、专栏或具体文章后再试。'),
        },
      },
      400,
    );
  }
  const info = classifyError(error);
  return json({ ok: false, error: info }, STATUS_BY_CODE[info.code] || 400);
}

function methodError(expected) {
  return json(
    {
      ok: false,
      error: {
        code: 'UPSTREAM',
        message: `这个接口只接受 ${expected} 请求。`,
        fix: '刷新页面后重试；如果是在地址栏直接打开，请改用面板里的按钮。',
      },
    },
    405,
  );
}

async function readBody(request) {
  if (request.method === 'GET' || request.method === 'HEAD') return {};
  try {
    const text = await request.text();
    if (!text) return {};
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * The panel's HTTP bridge. Every operation delegates to the one service
 * implementation that the `zhihu_digest` tool also calls.
 */
export function registerBridgeRoutes(ctx, service) {
  return ctx.webServer.register({
    kind: 'prefix',
    path: PREFIX,
    auth: 'required',
    resource: async (request) => {
      const url = new URL(request.url);
      const action = url.pathname.slice(PREFIX.length).replace(/^\/+/, '').replace(/\/+$/, '') || 'status';
      const method = request.method.toUpperCase();
      try {
        switch (action) {
          case 'health': {
            const version = typeof service.version === 'function' ? await service.version() : '2.0.0';
            return json({ ok: true, version });
          }

          case 'status':
            return json({ ok: true, ...(await service.status()) });

          case 'connect': {
            if (method !== 'POST') return methodError('POST');
            const body = await readBody(request);
            const result = await service.connect(body.cookie);
            return json({
              ok: true,
              user: result.user,
              profile: result.profile,
              meta: result.meta,
              source: result.source,
            });
          }

          case 'connect/browser': {
            if (method !== 'POST') return methodError('POST');
            const result = await service.connectBrowser();
            return json({
              ok: true,
              user: result.user,
              profile: result.profile,
              meta: result.meta,
              source: result.source,
              browser: result.browser,
            });
          }

          case 'login/start': {
            if (method !== 'POST') return methodError('POST');
            return json({ ok: true, login: await service.startBrowserLogin() });
          }

          case 'login/status': {
            if (method !== 'GET') return methodError('GET');
            return json({ ok: true, login: await service.browserLoginStatus() });
          }

          case 'login/cancel': {
            if (method !== 'POST') return methodError('POST');
            return json({ ok: true, login: await service.cancelBrowserLogin() });
          }

          case 'verify': {
            if (method !== 'POST') return methodError('POST');
            const body = await readBody(request);
            return json({ ok: true, ...(await service.verify(body.cookie)) });
          }

          case 'disconnect': {
            if (method !== 'POST') return methodError('POST');
            return json({ ok: true, ...(await service.disconnect()) });
          }

          case 'user': {
            const token = url.searchParams.get('token') || url.searchParams.get('user');
            if (!token) {
              const status = await service.status();
              if (!status?.user) {
                throw new ZhihuError('AUTH_REQUIRED', '请先输入知乎用户名或主页链接，再解析用户。', {
                  fix: '在输入框里填 zhihu 或 https://www.zhihu.com/people/zhihu。',
                });
              }
              return json({ ok: true, user: status.user });
            }
            return json({ ok: true, user: await service.resolveUser(token) });
          }

          case 'collections': {
            const token = url.searchParams.get('token') || undefined;
            return json({
              ok: true,
              collections: await service.listCollections({ token, refresh: url.searchParams.get('refresh') === '1' }),
            });
          }

          case 'items': {
            const collectionId = url.searchParams.get('collectionId');
            if (!collectionId) {
              throw new ZhihuError('UPSTREAM', '缺少 collectionId（收藏夹 id）。', { fix: '先选中一个收藏夹再拉取条目。' });
            }
            const token = url.searchParams.get('token') || undefined;
            const rawOffset = url.searchParams.get('offset');
            const rawLimit = url.searchParams.get('limit');
            const result = await service.listCollectionItems(collectionId, {
              offset: rawOffset === null ? 0 : rawOffset,
              limit: rawLimit === null ? 60 : rawLimit,
              token,
            });
            const items = Array.isArray(result) ? result : Array.isArray(result?.items) ? result.items : [];
            const paging = result && !Array.isArray(result) ? result.paging : undefined;
            return json(paging ? { ok: true, items, paging } : { ok: true, items });
          }

          case 'columns': {
            const token = url.searchParams.get('token') || undefined;
            return json({
              ok: true,
              columns: await service.listColumns({ token, refresh: url.searchParams.get('refresh') === '1' }),
            });
          }

          case 'column-items': {
            const columnId = url.searchParams.get('columnId') || url.searchParams.get('id') || url.searchParams.get('url');
            if (!columnId) {
              throw new ZhihuError('UPSTREAM', '缺少 columnId（专栏链接或专栏 id）。', { fix: '先选择一个专栏再拉取条目。' });
            }
            const token = url.searchParams.get('token') || undefined;
            const rawOffset = url.searchParams.get('offset');
            const rawLimit = url.searchParams.get('limit');
            const result = await service.listColumnItems(columnId, {
              offset: rawOffset === null ? 0 : rawOffset,
              limit: rawLimit === null ? 60 : rawLimit,
              token,
            });
            const items = Array.isArray(result) ? result : Array.isArray(result?.items) ? result.items : [];
            const paging = result && !Array.isArray(result) ? result.paging : undefined;
            return json(paging ? { ok: true, items, paging } : { ok: true, items });
          }

          case 'report': {
            if (method !== 'POST') return methodError('POST');
            const body = await readBody(request);
            const started = service.startReport({
              tier: body.tier,
              userToken: body.userToken || undefined,
              collections: body.collections,
              columns: body.columns,
              collectionId: body.collectionId || undefined,
              columnId: body.columnId || undefined,
              articleIds: Array.isArray(body.articleIds) ? body.articleIds.map(String) : [],
              limit: body.limit,
              jobId: body.jobId,
              demo: Boolean(body.demo),
              // v1 兼容字段：多收藏夹 / 指定条目
              collectionIds: Array.isArray(body.collectionIds) ? body.collectionIds.map(String) : [],
              columnIds: Array.isArray(body.columnIds) ? body.columnIds.map(String) : [],
              itemKeys: Array.isArray(body.itemKeys) ? body.itemKeys.map(String) : [],
            });
            return json({ ok: true, jobId: started.jobId });
          }

          case 'ask': {
            if (method !== 'POST') return methodError('POST');
            const body = await readBody(request);
            const result = await service.askArticles({
              question: body.question,
              itemKeys: Array.isArray(body.itemKeys) ? body.itemKeys.map(String) : [],
              mode: body.mode,
              demo: Boolean(body.demo),
            });
            return json({ ok: true, ...result });
          }

          case 'feedback':
            return json({ ok: true, ...(await service.feedback()) });

          case 'job': {
            const id = url.searchParams.get('id');
            if (!id) throw new ZhihuError('UPSTREAM', '缺少任务 id。', { fix: '刷新页面后重新生成报告。' });
            const job = service.getJob(id);
            if (!job) throw new ZhihuError('USER_NOT_FOUND', '任务不存在或已过期。', { fix: '重新点一次「生成报告」。' });
            return json({ ok: true, job });
          }

          case 'cancel': {
            if (method !== 'POST') return methodError('POST');
            const body = await readBody(request);
            const jobId = body.jobId || body.id;
            if (!jobId) throw new ZhihuError('UPSTREAM', '缺少 jobId。', { fix: '刷新页面后重新取消。' });
            return json({ ok: true, ...(service.cancelJob(jobId) ?? { cancelled: false }) });
          }

          case 'reports':
            return json({
              ok: true,
              reports: await service.listReports(),
              storage: service.reportStorage ? await service.reportStorage() : undefined,
            });

          case 'report-file': {
            const file = url.searchParams.get('file') || url.searchParams.get('name');
            if (!file) throw new ZhihuError('UPSTREAM', '缺少报告文件名。', { fix: '先在报告列表里点一份报告。' });
            return json({ ok: true, ...(await service.readReport(file)) });
          }

          case 'report-delete': {
            if (method !== 'POST') return methodError('POST');
            const body = await readBody(request);
            const file = String(body.file || body.name || url.searchParams.get('file') || url.searchParams.get('name') || '').trim();
            if (!file) throw new ZhihuError('UPSTREAM', '缺少报告文件名。', { fix: '刷新报告列表后再删除。' });
            return json(await service.deleteReport(file));
          }

          case 'reports-clear': {
            if (method !== 'POST') return methodError('POST');
            return json(await service.clearReports());
          }

          case 'prefs': {
            if (method === 'POST') {
              const body = await readBody(request);
              return json({ ok: true, prefs: await service.prefs(body) });
            }
            return json({ ok: true, prefs: await service.prefs() });
          }

          default:
            throw new ZhihuError('USER_NOT_FOUND', `未知操作：${action}`, {
              fix: '刷新页面后重试；如果问题仍在，说明前端与插件版本不一致。',
            });
        }
      } catch (error) {
        return fail(error);
      }
    },
  });
}
