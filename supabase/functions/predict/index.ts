// Proxies POST /predict to the ML service for any signed-in user (forecast
// requests are a normal-user feature, not admin-only). Preserves the
// response body from app/main.py's /predict untouched --
// {predicted_count, risk_level, confidence, drivers, recommendation,
// risk_meta} -- so the frontend contract in src/lib/api.ts stays intact.

import { errorResponse, handleOptions, proxyToMlService, verifyAuth } from '../_shared/helpers.ts';

Deno.serve(async (req) => {
  const preflight = handleOptions(req);
  if (preflight) return preflight;
  if (req.method !== 'POST') return errorResponse('Method not allowed.', 405);

  const auth = await verifyAuth(req);
  if ('error' in auth) return auth.error;

  let body: { station_id?: string; station_name?: string; financial_year?: string; crime_counts?: Record<string, number> };
  try {
    body = await req.json();
  } catch {
    return errorResponse('Invalid JSON body.', 400);
  }
  if (!body.station_id || !body.financial_year || !body.crime_counts) {
    return errorResponse('station_id, financial_year, and crime_counts are required.', 400);
  }

  // The verified user's id always wins over anything the client sent -- see
  // _shared/helpers.ts's module comment on why the ML service trusts this.
  return proxyToMlService('/predict', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, user_id: auth.user.id }),
  });
});
