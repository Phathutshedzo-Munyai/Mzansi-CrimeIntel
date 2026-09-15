// Shared helpers for every Mzansi CrimeIntel edge function. These functions
// are the only thing standing between the browser and the ML service: the
// ML service itself does no auth of its own (see app/main.py), so every
// edge function here MUST call verifyAuth (and requireAdmin for
// admin-only endpoints) before proxying anything through.

import { createClient, type SupabaseClient, type User } from 'npm:@supabase/supabase-js@2';

export function getMlServiceUrl(): string {
  const url = Deno.env.get('ML_SERVICE_URL');
  if (!url) throw new Error('ML_SERVICE_URL secret is not set for this edge function.');
  return url;
}

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

export function handleOptions(req: Request): Response | null {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  return null;
}

export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

export function errorResponse(message: string, status: number): Response {
  return jsonResponse({ error: message }, status);
}

// Anon-key client used only to verify the caller's own JWT (auth.getUser
// checks the token against Supabase Auth, it does not trust the token blindly).
function getAnonClient(req: Request): SupabaseClient {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
}

// Service-role client used only for the requireAdmin profile lookup -- this
// key must never reach the browser, which is exactly why that check happens
// here and not in the frontend.
function getServiceRoleClient(): SupabaseClient {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
}

export async function verifyAuth(req: Request): Promise<{ user: User } | { error: Response }> {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return { error: errorResponse('Missing Authorization header.', 401) };

  const supabase = getAnonClient(req);
  const jwt = authHeader.replace(/^Bearer\s+/i, '');
  const { data, error } = await supabase.auth.getUser(jwt);
  if (error || !data.user) return { error: errorResponse('Invalid or expired session.', 401) };
  return { user: data.user };
}

export async function requireAdmin(user: User): Promise<{ ok: true } | { error: Response }> {
  const supabase = getServiceRoleClient();
  const { data, error } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
  if (error || !data || data.role !== 'admin') {
    return { error: errorResponse('Admin access required.', 403) };
  }
  return { ok: true };
}

// Proxies a request to the ML service with a hard timeout, turning a
// network-level failure into a clean 502 instead of an edge function crash
// -- this is one of the explicit failure modes the frontend needs to show
// (ML service unavailable) rather than silently swallow.
export async function proxyToMlService(
  path: string,
  init: RequestInit,
  timeoutMs = 30000,
): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${getMlServiceUrl()}${path}`, { ...init, signal: controller.signal });
    const body = await res.text();
    return new Response(body, {
      status: res.status,
      headers: { ...corsHeaders, 'Content-Type': res.headers.get('Content-Type') ?? 'application/json' },
    });
  } catch (err) {
    const message = err instanceof Error && err.name === 'AbortError'
      ? 'ML service did not respond in time.'
      : 'ML service is unreachable.';
    return errorResponse(message, 502);
  } finally {
    clearTimeout(timeout);
  }
}
