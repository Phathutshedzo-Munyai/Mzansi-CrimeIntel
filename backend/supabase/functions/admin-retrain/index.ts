// Proxies POST /retrain to the ML service. Admin only -- retraining
// replaces the live model every user's predictions come from.

import { errorResponse, handleOptions, proxyToMlService, requireAdmin, verifyAuth } from '../_shared/helpers.ts';

Deno.serve(async (req) => {
  const preflight = handleOptions(req);
  if (preflight) return preflight;
  if (req.method !== 'POST') return errorResponse('Method not allowed.', 405);

  const auth = await verifyAuth(req);
  if ('error' in auth) return auth.error;

  const admin = await requireAdmin(auth.user);
  if ('error' in admin) return admin.error;

  return proxyToMlService(`/retrain?user_id=${encodeURIComponent(auth.user.id)}`, { method: 'POST' });
});
