// Proxies POST /ingest-dataset (multipart CSV upload) to the ML service.
// Admin only. Rebuilds the multipart body server-side with the verified
// admin's user_id rather than trusting whatever the client attached. Does
// its own fetch (rather than reusing proxyToMlService) because a multipart
// FormData body needs to be passed through as-is, not JSON-stringified --
// but mirrors the same abort-timeout/502 behavior.

import { errorResponse, handleOptions, getMlServiceUrl, requireAdmin, verifyAuth } from '../_shared/helpers.ts';

Deno.serve(async (req) => {
  const preflight = handleOptions(req);
  if (preflight) return preflight;
  if (req.method !== 'POST') return errorResponse('Method not allowed.', 405);

  const auth = await verifyAuth(req);
  if ('error' in auth) return auth.error;

  const admin = await requireAdmin(auth.user);
  if ('error' in admin) return admin.error;

  let incoming: FormData;
  try {
    incoming = await req.formData();
  } catch {
    return errorResponse('Expected multipart/form-data with a file field.', 400);
  }
  const file = incoming.get('file');
  if (!(file instanceof File)) return errorResponse('Missing file in upload.', 400);

  const outgoing = new FormData();
  outgoing.set('file', file, file.name);
  outgoing.set('user_id', auth.user.id);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 120_000); // CSV ingestion can take longer than a normal proxy call
  try {
    const res = await fetch(`${getMlServiceUrl()}/ingest-dataset`, {
      method: 'POST',
      body: outgoing,
      signal: controller.signal,
    });
    const body = await res.text();
    return new Response(body, {
      status: res.status,
      headers: { 'Content-Type': res.headers.get('Content-Type') ?? 'application/json' },
    });
  } catch (err) {
    const message = err instanceof Error && err.name === 'AbortError'
      ? 'ML service did not respond in time.'
      : 'ML service is unreachable.';
    return errorResponse(message, 502);
  } finally {
    clearTimeout(timeout);
  }
});
