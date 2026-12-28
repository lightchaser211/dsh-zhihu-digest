const TIER_HINT =
  'brief=精简（约800字，一句话+五条结论+先读三篇）、normal=正常（约3800字）、deep=详尽（约10000字，含逐篇精读）';

/** Tool output must survive a JSON round-trip; drop undefined/Date/class instances. */
function plain(value) {
  if (value === undefined) return null;
  return JSON.parse(JSON.stringify(value));
}

function failure(error) {
  const message = String(error?.message || error || '未知错误');
  const result = { ok: false, error: message };
  if (error?.code) result.errorCode = String(error.code);
  if (error?.fix) result.fix = String(error.fix);
  return result;
}

/**
 * The model-facing tool. Same service as the UI panel: identical validation,
 * identical report pipeline, identical storage.
 */
export function createToolDefinition(service) {
  return {
    name: 'zhihu_digest',
    description: [
      '读取任意知乎用户的收藏夹，逐篇读完全文，生成读后报告。知乎已对匿名请求返回 403，所以第一步必须先连接自己的账号：默认用面板的「一键登录（打开窗口扫码）」（或 action="login_browser" 在本机打开 Edge/Chrome 登录窗口扫码/账密登录），粘贴 Cookie 方式仍可用（action="connect" 传 cookie）。连上之后可以读自己的收藏夹，也可以按用户名读别人的公开收藏夹。',
      `报告档位：${TIER_HINT}。`,
      '典型用法：action="user" 传入 user="zhihu" 或主页链接解析用户 → action="collections" 列出收藏夹 → action="items" 看条目 → action="report" 生成报告，返回报告文件路径与正文。',
      '要逐篇挑选时，先 action="items" 传 collectionId/offset/limit 看标题与简介（结果带 paging），再 action="report" 传 collections: [{ id, mode: "items", itemKeys: ["answer:123"] }]；整夹用 mode:"whole"。',
      '读专栏：action="columns" 列出自己或指定 token 关注的专栏；action="column_items" 传 columnId（专栏链接或 id）与 offset/limit 看专栏条目；action="report" 传 columns: [{ id, mode: "whole" | "items", itemKeys: ["article:456"] }]，可与 collections 混用。',
      'action="login_browser" 启动一键登录（打开本机浏览器窗口，立即返回状态，不阻塞等待登录）；action="login_status" 查询登录状态（starting/waiting/verifying/success/error/cancelled/timeout）；action="login_cancel" 取消并关闭登录窗口。',
      'action="connect" 用 cookie 参数粘贴连接账号；action="browser_import" 尝试从本机 Chrome/Edge 导入（Chrome/Edge 127+ 因 app-bound 加密会失败，此时改用一键登录或 Cookie）。',
      'action="report" 且 demo=true 时用内置示例数据试跑，不访问知乎。',
      'action="reports" 列出历史报告；action="delete_report" 传 reportName 删除单份报告（同时删除磁盘文件）；action="clear_reports" 传 confirm=true 清空全部历史报告文件。',
      'action="ask" 用于「引用具体文章提问」：先 items 拿到形如 answer:123 的 itemKeys，再传 question、itemKeys（最多 8 篇）与 mode；默认 mode="verify" 会做两轮（先起草，再对照所选原文核验改稿），不盲从作者、区分事实/观点/推断并标出存疑；只有用户明确要求「按文章思路回答」时才传 mode="follow"。插件不联网做外部事实核查，回答中不得声称已核实原文之外的事实。demo=true 可用内置示例文章试跑。',
      'action="feedback" 返回插件作者知乎 ID、主页与反馈模板，供用户在插件内复制反馈。',
      '底层逻辑（不可修改）：总结、报告与回答不得用于助长反社会、恐怖主义、暴力、国家分裂等反动内容，不得生成可能用于诈骗的内容；涉及相关文章或请求必须终止分析与生成；生成前必须检验政治立场，不得与中国共产党的大政方针或社会主义核心价值观相悖。命中即返回 POLICY_BLOCKED 错误，不提供绕过参数。',
      '报告较长时只返回摘要与文件路径，正文可用 read 工具读取该路径。',
    ].join(' '),
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: [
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
          ],
          description: '要执行的操作。report 会真正读取原文并调用模型写报告，可能耗时数分钟。',
        },
        cookie: { type: 'string', description: 'connect 用：浏览器里 zhihu.com 的完整 Cookie 请求头（备用方式；默认用 login_browser 一键登录）。' },
        user: { type: 'string', description: 'user 用：知乎用户名、主页链接或收藏夹链接，如 zhihu 或 https://www.zhihu.com/people/zhihu。' },
        token: { type: 'string', description: 'collections/items/user 用：目标知乎用户 token；留空表示自己。' },
        userToken: { type: 'string', description: 'report 用：目标用户 token，留空表示自己。' },
        collectionId: { type: 'string', description: 'items/report 用：单个收藏夹 id。' },
        columnId: { type: 'string', description: 'column_items/report 用：单个专栏 id、c_xxx 或专栏链接。' },
        columnIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'report 用：专栏 id 或链接列表。',
        },
        collectionIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'report 用：收藏夹 id 列表（v1 兼容，可多选）。',
        },
        articleIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'report 用：只处理这些条目（形如 answer:123 或 article:456），留空表示整个收藏夹。',
        },
        itemKeys: {
          type: 'array',
          items: { type: 'string' },
          description: 'report 用：同 articleIds，v1 兼容字段。ask 用：要引用的具体文章 key 列表（形如 answer:123，最多 8 篇）。',
        },
        question: { type: 'string', description: 'ask 用：你的问题（必填，≤4000 字）。' },
        mode: {
          type: 'string',
          enum: ['verify', 'follow'],
          description: 'ask 用：verify=客观核验（默认，推荐）；follow=按文章思路回答（仅在用户明确要求时）。',
        },
        tier: { type: 'string', enum: ['brief', 'normal', 'deep', 'detailed'], description: `报告档位，默认 normal。${TIER_HINT}` },
        limit: { type: 'number', description: '最多处理多少篇，默认按档位上限。' },
        offset: { type: 'number', description: 'items 用：从第几条开始（默认 0，与 limit 配合翻页）。' },
        columns: {
          type: 'array',
          description:
            'report 用：专栏选择，与 collections 同构，形如 [{"id":"c_123","mode":"whole"},{"id":"c_456","mode":"items","itemKeys":["article:1001"]}]。',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              mode: { type: 'string', enum: ['whole', 'items'] },
              itemKeys: { type: 'array', items: { type: 'string' } },
            },
            required: ['id'],
          },
        },
        collections: {
          type: 'array',
          description:
            'report 用：逐篇/整夹混合选择，形如 [{"id":"123","mode":"whole"},{"id":"456","mode":"items","itemKeys":["answer:1001"]}]。要逐篇挑选文章时传这个。',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              mode: { type: 'string', enum: ['whole', 'items'] },
              itemKeys: { type: 'array', items: { type: 'string' } },
            },
            required: ['id'],
          },
        },
        demo: { type: 'boolean', description: 'report 用：true 表示用内置示例数据试跑，不需要知乎账号。' },
        jobId: { type: 'string', description: 'job/cancel 用：startReport 返回的任务 id。' },
        reportName: { type: 'string', description: 'read_report/delete_report 用：报告文件名（来自 reports）。' },
        confirm: { type: 'boolean', description: 'clear_reports 用：传 true 确认清空全部历史报告（文件会从磁盘删除）。' },
        prefs: { type: 'object', additionalProperties: true, description: 'prefs 用：要保存的偏好，如 {"tier":"normal"}。' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    timeoutMs: 20 * 60 * 1000,
    output: {
      schema: {
        type: 'object',
        properties: {
          ok: { type: 'boolean' },
          summary: { type: 'string' },
          reportPath: { type: 'string' },
          markdown: { type: 'string' },
          answer: { type: 'string' },
          mode: { type: 'string' },
          verified: { type: 'boolean' },
          articles: { type: 'array', items: { type: 'object', additionalProperties: true } },
          failures: { type: 'array', items: { type: 'object', additionalProperties: true } },
          feedback: { type: 'object', additionalProperties: true },
          stats: { type: 'object', additionalProperties: true },
          user: { type: 'object', additionalProperties: true },
          profile: { type: 'object', additionalProperties: true },
          collections: { type: 'array', items: { type: 'object', additionalProperties: true } },
          columns: { type: 'array', items: { type: 'object', additionalProperties: true } },
          items: { type: 'array', items: { type: 'object', additionalProperties: true } },
          paging: { type: 'object', additionalProperties: true },
          reports: { type: 'array', items: { type: 'object', additionalProperties: true } },
          job: { type: 'object', additionalProperties: true },
          login: { type: 'object', additionalProperties: true },
          prefs: { type: 'object', additionalProperties: true },
          error: { type: 'string' },
          errorCode: { type: 'string' },
          fix: { type: 'string' },
        },
        additionalProperties: true,
      },
      render(args, value) {
        const text = value?.summary || (value?.ok === false ? `失败：${value.error || '未知错误'}` : '完成');
        return [{ type: 'text', text }];
      },
    },
    async execute(args) {
      try {
        return plain(await runAction(service, args || {}));
      } catch (error) {
        return failure(error);
      }
    },
  };
}

function progressLine(job) {
  const total = Number(job.total) || 0;
  const done = Number(job.done) || 0;
  const percent = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : Math.round((Number(job.progress) || 0) * 100);
  return `${job.phaseLabel || job.phase || '进行中'} ${percent}%${job.message ? `：${job.message}` : ''}`;
}

async function runAction(service, args) {
  const action = String(args.action || 'status');

  if (action === 'status') {
    const status = await service.status();
    const who = status.user?.name || status.profile?.name || '未知';
    const result = {
      ok: true,
      summary: status.connected
        ? `已连接知乎账号：${who}${status.user?.token ? `（${status.user.token}）` : ''}；当前默认模型 ${status.model}。`
        : `未连接知乎账号${status.lastError ? `（${status.lastError}）` : ''}。知乎对匿名请求返回 403，先 action="login_browser" 打开本机登录窗口扫码登录（或 action="connect" 粘贴 Cookie，或 demo=true 先看效果）；连上后再读自己或别人的收藏夹。`,
      stats: { connected: Boolean(status.connected), model: status.model || '', tiers: status.tiers || [] },
    };
    if (status.profile) result.profile = status.profile;
    if (status.user) result.user = status.user;
    return result;
  }

  if (action === 'connect') {
    if (!args.cookie) return { ok: false, error: '缺少 cookie：请粘贴浏览器里 zhihu.com 的完整 Cookie 请求头，或改用 login_browser 一键登录。' };
    const result = await service.connect(args.cookie);
    return {
      ok: true,
      summary: `已连接知乎账号：${result.user.name}（${result.user.token}）。之后直接 action="collections" 就能列出你的收藏夹。`,
      user: result.user,
      profile: result.profile,
    };
  }

  if (action === 'browser_import') {
    const result = await service.connectBrowser();
    return {
      ok: true,
      summary: `已从 ${result.browser || '本机浏览器'} 导入知乎 Cookie，账号：${result.user.name}（${result.user.token}）。`,
      user: result.user,
      profile: result.profile,
    };
  }

  if (action === 'login_browser') {
    const login = await service.startBrowserLogin();
    const active = ['starting', 'waiting', 'verifying'].includes(login?.status);
    let summary;
    if (active) {
      summary = `一键登录已启动（${login.status}）：请在弹出的浏览器窗口里扫码或登录知乎，完成后插件会自动校验并连接；可用 action="login_status" 查看进度，或 action="login_cancel" 取消。`;
    } else if (login?.status === 'success') {
      summary = `已连接知乎账号${login.user?.name ? `：${login.user.name}` : ''}（${login.message || '登录成功'}）。`;
    } else {
      summary = `一键登录未启动：${login?.error || login?.message || '未知原因'}`;
    }
    return { ok: true, summary, login };
  }

  if (action === 'login_status') {
    const login = await service.browserLoginStatus();
    const active = ['starting', 'waiting', 'verifying'].includes(login?.status);
    let summary;
    if (login?.status === 'success') {
      summary = `一键登录成功${login.user?.name ? `：${login.user.name}` : ''}。之后直接 action="collections" 就能列出收藏夹。`;
    } else if (active) {
      summary = `一键登录进行中（${login.status}）：${login.message || '请在弹出的浏览器窗口里扫码或登录知乎。'}`;
    } else if (login?.status === 'idle') {
      summary = '当前没有进行中的一键登录。用 action="login_browser" 启动。';
    } else {
      summary = `一键登录未完成（${login?.status || 'unknown'}）：${login?.error || login?.message || '可重试或改用 action="connect" 粘贴 Cookie。'}`;
    }
    return { ok: true, summary, login };
  }

  if (action === 'login_cancel') {
    const login = await service.cancelBrowserLogin();
    const active = ['starting', 'waiting', 'verifying'].includes(login?.status);
    return {
      ok: true,
      summary: active ? `取消请求已发送（${login.status}）。` : login?.status === 'cancelled' ? '已取消一键登录，登录窗口已关闭。' : `当前没有进行中的一键登录（状态：${login?.status || 'unknown'}）。`,
      login,
    };
  }

  if (action === 'disconnect') {
    await service.disconnect();
    return { ok: true, summary: '已断开知乎账号，本机保存的 Cookie 已删除。' };
  }

  if (action === 'user') {
    const input = String(args.user || args.token || '').trim();
    if (!input) return { ok: false, error: '缺少 user：请传入知乎用户名或主页链接，如 zhihu。' };
    const user = await service.resolveUser(input);
    return {
      ok: true,
      summary: `已解析用户：${user.name}（${user.token}）${user.headline ? `，${user.headline}` : ''}；回答 ${user.answerCount ?? '未知'}，文章 ${user.articleCount ?? '未知'}。主页：${user.url}`,
      user,
    };
  }

  if (action === 'collections') {
    const token = String(args.token || args.userToken || '').trim() || undefined;
    const collections = await service.listCollections({ token, refresh: true });
    const lines = collections
      .slice(0, 40)
      .map((row) => `- ${row.title}（id ${row.id}，${row.itemCount} 条${row.updatedAt ? `，更新于 ${String(row.updatedAt).slice(0, 10)}` : ''}）`);
    return {
      ok: true,
      summary: collections.length ? `共 ${collections.length} 个收藏夹：\n${lines.join('\n')}` : '没有找到收藏夹。',
      collections,
    };
  }

  if (action === 'items') {
    const collectionId = String(args.collectionId || args.collectionIds?.[0] || '');
    if (!collectionId) return { ok: false, error: '缺少 collectionId。' };
    const token = String(args.token || args.userToken || '').trim() || undefined;
    const itemsResult = await service.listCollectionItems(collectionId, {
      limit: args.limit === undefined ? 60 : args.limit,
      offset: args.offset === undefined ? 0 : args.offset,
      token,
    });
    const items = Array.isArray(itemsResult) ? itemsResult : Array.isArray(itemsResult?.items) ? itemsResult.items : [];
    const paging = itemsResult && !Array.isArray(itemsResult) ? itemsResult.paging : undefined;
    const lines = items
      .slice(0, 40)
      .map((row) => `- ${row.title}（${row.kindLabel}，${row.author}，赞 ${row.voteup}${row.readable === false ? '，不可读' : ''}）`);
    const totalNote =
      paging && paging.total !== null && paging.total !== undefined ? `（收藏夹共 ${paging.total} 条）` : '';
    const result = {
      ok: true,
      summary: `收藏夹内共返回 ${items.length} 条，${paging && paging.hasMore ? '还有更多' : '已到末尾'}${totalNote}：\n${lines.join('\n')}`,
      items,
    };
    if (paging) result.paging = paging;
    return result;
  }

  if (action === 'columns') {
    const token = String(args.token || args.userToken || '').trim() || undefined;
    const columns = await service.listColumns({ token, refresh: true });
    const lines = columns
      .slice(0, 40)
      .map((row) => `- ${row.title}（id ${row.id}，${row.itemCount !== undefined ? `${row.itemCount} 篇` : '篇数未知'}，${row.url}）`);
    return {
      ok: true,
      summary: columns.length ? `共 ${columns.length} 个关注专栏：\n${lines.join('\n')}` : '没有找到关注的专栏。',
      columns,
    };
  }

  if (action === 'column_items') {
    const columnId = String(args.columnId || args.columnIds?.[0] || '');
    if (!columnId) return { ok: false, error: '缺少 columnId（专栏 id 或链接）。' };
    const token = String(args.token || args.userToken || '').trim() || undefined;
    const itemsResult = await service.listColumnItems(columnId, {
      limit: args.limit === undefined ? 60 : args.limit,
      offset: args.offset === undefined ? 0 : args.offset,
      token,
    });
    const items = Array.isArray(itemsResult) ? itemsResult : Array.isArray(itemsResult?.items) ? itemsResult.items : [];
    const paging = itemsResult && !Array.isArray(itemsResult) ? itemsResult.paging : undefined;
    const lines = items
      .slice(0, 40)
      .map((row) => `- ${row.title}（${row.kindLabel}，${row.author}，赞 ${row.voteup}${row.readable === false ? '，不可读' : ''}）`);
    const totalNote = paging && paging.total !== null && paging.total !== undefined ? `（专栏共 ${paging.total} 条）` : '';
    const result = {
      ok: true,
      summary: `专栏内共返回 ${items.length} 条，${paging && paging.hasMore ? '还有更多' : '已到末尾'}${totalNote}：\n${lines.join('\n')}`,
      items,
    };
    if (paging) result.paging = paging;
    return result;
  }

  if (action === 'reports') {
    const reports = await service.listReports();
    const lines = reports.slice(0, 20).map((row) => `- ${row.title}｜${row.file || row.name}｜${Math.round((row.size || 0) / 1024)}KB`);
    return { ok: true, summary: reports.length ? `已有报告：\n${lines.join('\n')}` : '还没有生成过报告。', reports };
  }

  if (action === 'read_report') {
    const name = String(args.reportName || '');
    if (!name) return { ok: false, error: '缺少 reportName。' };
    const file = await service.readReport(name);
    return {
      ok: true,
      summary: `报告 ${name}（${file.markdown.length} 字）：\n${file.path}`,
      reportPath: file.path,
      markdown: file.markdown,
    };
  }

  if (action === 'delete_report') {
    const name = String(args.reportName || '').trim();
    if (!name) return { ok: false, error: '缺少 reportName。' };
    const removed = await service.deleteReport(name);
    return {
      ok: true,
      summary: `已删除报告 ${removed.file || name}（释放 ${Math.max(1, Math.round((removed.freedBytes || 0) / 1024))}KB）。`,
      ...removed,
    };
  }

  if (action === 'clear_reports') {
    if (args.confirm !== true) return { ok: false, error: '清空全部历史报告需要传 confirm=true 确认。' };
    const cleared = await service.clearReports();
    return {
      ok: true,
      summary: cleared.deleted
        ? `已清空 ${cleared.deleted} 份历史报告（释放约 ${Math.round((cleared.freedBytes || 0) / 1024)}KB）。`
        : '没有需要清空的历史报告。',
      ...cleared,
    };
  }

  if (action === 'job') {
    const jobId = String(args.jobId || '');
    if (!jobId) return { ok: false, error: '缺少 jobId。' };
    const job = service.getJob(jobId);
    if (!job) return { ok: false, error: '任务不存在或已过期。' };
    return {
      ok: true,
      summary: job.status === 'completed' && job.result ? `报告已完成：${job.result.path}（${job.result.stats?.chars || 0} 字）` : progressLine(job),
      job,
    };
  }

  if (action === 'cancel') {
    const jobId = String(args.jobId || '');
    if (!jobId) return { ok: false, error: '缺少 jobId。' };
    const result = service.cancelJob(jobId);
    return {
      ok: Boolean(result.ok),
      summary: result.cancelled ? `已取消任务 ${jobId}。` : result.ok ? `任务 ${jobId} 已结束（${result.status || '未知状态'}），无需取消。` : `取消失败：${result.error || '任务不存在。'}`,
      job: service.getJob(jobId),
    };
  }

  if (action === 'prefs') {
    if (args.prefs && typeof args.prefs === 'object') {
      const prefs = await service.prefs(args.prefs);
      return { ok: true, summary: `偏好已保存：档位 ${prefs.tier || 'normal'}。`, prefs };
    }
    const prefs = await service.prefs();
    return { ok: true, summary: `当前偏好：档位 ${prefs.tier || 'normal'}。`, prefs };
  }

  if (action === 'feedback') {
    const info = await service.feedback();
    return {
      ok: true,
      summary: [
        '功能反馈渠道：',
        `作者：${info.author.name}（知乎 ID：${info.author.zhihuId}）`,
        `主页：${info.author.zhihuUrl}`,
        '在插件面板「功能反馈」卡片里可以一键打开作者主页或复制反馈模板。',
      ].join('\n'),
      feedback: info,
    };
  }

  if (action === 'ask') {
    const question = String(args.question || '').trim();
    if (!question) return { ok: false, error: '缺少 question：请传入要问的问题。' };
    const result = await service.askArticles({
      question,
      itemKeys: Array.isArray(args.itemKeys) ? args.itemKeys.map(String) : [],
      mode: args.mode,
      demo: Boolean(args.demo),
    });
    const sourceLines = (result.articles || []).map(
      (article) => `[${article.index}] ${article.title}${article.author ? ` — ${article.author}` : ''}${article.url ? ` — ${article.url}` : ''}`,
    );
    return {
      ok: true,
      summary: [
        result.verified ? '已生成引用回答（已对照所选文章核验改稿）。' : '已按文章思路生成回答（未做核验改稿）。',
        `引用 ${result.articles?.length || 0} 篇，模式 ${result.mode === 'follow' ? 'follow' : 'verify'}。`,
        (result.failures || []).length ? `有 ${result.failures.length} 篇未能读取，已跳过：${result.failures.map((item) => item.title || item.key).join('、')}` : '',
        '',
        result.answer,
        '',
        sourceLines.length ? `引用文章：\n${sourceLines.join('\n')}` : '',
        result.mode === 'verify'
          ? '说明：核验基于所选文章原文的交叉检查与逻辑一致性审查，不等同于外部事实核查。'
          : '说明：这是按文章思路整理的答案，不等于事实已核实。',
      ]
        .filter((line) => line !== '')
        .join('\n'),
      answer: result.answer,
      mode: result.mode,
      verified: Boolean(result.verified),
      articles: result.articles || [],
      failures: result.failures || [],
      model: result.model,
    };
  }

  if (action === 'report') {
    const result = await service.runReport({
      collectionId: args.collectionId,
      collectionIds: Array.isArray(args.collectionIds) ? args.collectionIds.map(String) : [],
      collections: args.collections,
      columns: args.columns,
      columnIds: Array.isArray(args.columnIds) ? args.columnIds.map(String) : [],
      columnId: args.columnId,
      articleIds: Array.isArray(args.articleIds) ? args.articleIds.map(String) : [],
      itemKeys: Array.isArray(args.itemKeys) ? args.itemKeys.map(String) : [],
      userToken: args.userToken || args.token,
      tier: args.tier,
      limit: args.limit,
      demo: Boolean(args.demo),
    });
    const { stats } = result;
    const tierLabel = stats.tierLabel || result.tier;
    const usedCount = stats.used !== undefined ? stats.used : stats.articles;
    return {
      ok: true,
      summary: [
        `已生成${tierLabel}版报告，进入报告 ${usedCount} 篇（原文约 ${Math.round(stats.sourceChars / 1000)}k 字），成稿 ${stats.chars} 字（含标题与目录）。`,
        `文件：${result.path}`,
        stats.ignored ? `按档位上限忽略了 ${stats.ignored} 篇。` : '',
        stats.failures ? `有 ${stats.failures} 篇未能取到正文，已跳过。` : '',
        '',
        result.markdown.slice(0, 1800),
        result.markdown.length > 1800 ? '\n…（正文较长，完整内容请读取上面的文件）' : '',
      ]
        .filter((line) => line !== '')
        .join('\n'),
      reportPath: result.path,
      stats,
    };
  }

  return { ok: false, error: `未知操作：${action}` };
}
