const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

export class ZhihuHttpError extends Error {
  constructor(message, { status, code, retryable = false } = {}) {
    super(message);
    this.name = 'ZhihuHttpError';
    this.status = status;
    this.code = code;
    this.retryable = retryable;
  }
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * One JSON request against www.zhihu.com.
 * Retries transient failures (429 / 5xx / network) with backoff.
 */
export async function zhihuJson(url, { cookie, timeoutMs = 25000, retries = 2, signal } = {}) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    if (attempt > 0) await sleep(Math.min(8000, 700 * 2 ** (attempt - 1)));
    if (signal?.aborted) throw new Error('cancelled');
    let response;
    try {
      response = await fetch(url, {
        headers: {
          cookie,
          'user-agent': UA,
          accept: 'application/json, text/plain, */*',
          'accept-language': 'zh-CN,zh;q=0.9,en;q=0.6',
          referer: 'https://www.zhihu.com/',
          'x-requested-with': 'fetch',
          'x-api-version': '3.0.91',
        },
        redirect: 'follow',
        signal: signal ?? AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      lastError = new ZhihuHttpError(`网络请求失败：${error?.message || error}`, { retryable: true });
      continue;
    }

    const text = await response.text().catch(() => '');
    if (response.ok) {
      try {
        return JSON.parse(text);
      } catch {
        throw new ZhihuHttpError('知乎返回了非 JSON 内容（可能被反爬页面拦截）', { status: response.status });
      }
    }

    const hint = interpretFailure(response.status, text);
    if (hint.retryable && attempt < retries) {
      lastError = new ZhihuHttpError(hint.message, { status: response.status, code: hint.code, retryable: true });
      continue;
    }
    throw new ZhihuHttpError(hint.message, { status: response.status, code: hint.code });
  }
  throw lastError ?? new ZhihuHttpError('知乎请求失败');
}

export function interpretFailure(status, text = '') {
  const snippet = String(text).slice(0, 240);
  let code;
  try {
    code = JSON.parse(text)?.error?.code;
  } catch {
    code = undefined;
  }
  if (status === 401 || code === 100 || /未登录|请先登录|login/i.test(snippet)) {
    return { message: 'Cookie 已失效或未登录，请重新从浏览器复制 Cookie', code, retryable: false };
  }
  if (status === 403 && (code === 10003 || code === 40362)) {
    return { message: '知乎拒绝了这次请求（签名/风控校验）。请在浏览器里刷新一次收藏夹页面后重试，或稍后再试。', code, retryable: false };
  }
  if (status === 403) return { message: '知乎返回 403：账号可能被限制访问接口，请改用浏览器复制最新 Cookie 后重试。', code };
  if (status === 404) return { message: '接口返回 404：收藏夹可能已被删除或设为私密。', code };
  if (status === 429) return { message: '请求过于频繁（429），已自动退避，请稍后再生成。', code, retryable: true };
  if (status >= 500) return { message: `知乎服务异常（HTTP ${status}），请稍后重试。`, code, retryable: true };
  return { message: `知乎接口返回 HTTP ${status}${snippet ? `：${snippet}` : ''}`, code };
}
