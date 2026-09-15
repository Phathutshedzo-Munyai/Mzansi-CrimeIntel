// Proxies GET /health from the ML service. Any signed-in user can call this
// -- it only exposes model version/load state/training row count, nothing
// sensitive, so it isn't admin-gated (flagged in the Phase 2 plan as a
// judgment call to revisit if that's ever considered too permissive).

import { errorResponse, handleOptions, proxyToMlService, verifyAuth } from '../_shared/helpers.ts';

Deno.serve(async (req) => {
  const preflight = handleOptions(req);
  if (preflight) return preflight;
  if (req.method !== 'GET') return errorResponse('Method not allowed.', 405);

  const auth = await verifyAuth(req);
  if ('error' in auth) return auth.error;

  return proxyToMlService('/health', { method: 'GET' });
});
