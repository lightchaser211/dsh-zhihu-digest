import { createDigestService } from './lib/service.js';
import { registerBridgeRoutes } from './lib/routes.js';
import { createToolDefinition } from './lib/tool.js';

export const name = 'dsh-zhihu-digest';

/** Host services this plugin touches; declared so activation happens after they exist. */
export const inject = ['tools', 'webServer'];

/**
 * Host half of the Zhihu collection digest plugin:
 * - `zhihu_digest` tool for the model
 * - `/api/dsh-zhihu-digest/*` bridge for the panel and the bundle page
 * - generated reports under $DSH_HOME/storages/zhihu-digest/reports
 */
export function apply(ctx) {
  const service = createDigestService(ctx);

  ctx.effect(() => registerBridgeRoutes(ctx, service), 'zhihu-digest: bridge routes');
  ctx.effect(() => ctx.tools.register(createToolDefinition(service)), 'zhihu-digest: zhihu_digest tool');
  ctx.effect(
    () => () => {
      try {
        const pending = service.dispose?.();
        if (pending && typeof pending.catch === 'function') pending.catch(() => {});
      } catch {
        /* best-effort cleanup of the browser login window on unload */
      }
    },
    'zhihu-digest: browser login cleanup',
  );
}
