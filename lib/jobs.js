import crypto from 'node:crypto';

let counter = 0;

export function createJobStore({ ttlMs = 6 * 60 * 60 * 1000 } = {}) {
  const jobs = new Map();

  function prune() {
    const now = Date.now();
    for (const [id, job] of jobs) {
      if (job.finishedAt && now - job.finishedAt > ttlMs) jobs.delete(id);
    }
  }

  return {
    create(kind) {
      prune();
      counter += 1;
      const id = `${Date.now().toString(36)}-${counter.toString(36)}`;
      const job = {
        id,
        kind,
        status: 'running',
        stage: 'queued',
        message: '排队中',
        progress: 0,
        startedAt: Date.now(),
        finishedAt: undefined,
        result: undefined,
        error: undefined,
      };
      jobs.set(id, job);
      return job;
    },
    get(id) {
      return jobs.get(id);
    },
    list() {
      prune();
      return [...jobs.values()].sort((a, b) => b.startedAt - a.startedAt);
    },
    update(id, patch) {
      const job = jobs.get(id);
      if (!job) return undefined;
      Object.assign(job, patch);
      return job;
    },
    finish(id, result) {
      return this.update(id, { status: 'done', stage: 'done', progress: 1, result, finishedAt: Date.now() });
    },
    fail(id, message) {
      return this.update(id, { status: 'error', stage: 'error', error: String(message || '未知错误'), finishedAt: Date.now() });
    },
  };
}

export function hashCookie(cookie) {
  return crypto.createHash('sha256').update(String(cookie || '')).digest('hex').slice(0, 12);
}
