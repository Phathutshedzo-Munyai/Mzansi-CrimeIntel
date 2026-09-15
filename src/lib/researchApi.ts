// Talks directly to the FastAPI research/demo service (app/main.py's
// /research/* endpoints) -- this presentation build bypasses Supabase
// entirely (no project is configured; see src/lib/api.ts for the original
// DB-backed data layer, left untouched and unused for now).
//
// Base URL resolution: VITE_API_BASE_URL always wins if set. Otherwise, in
// dev (`npm run dev`, a separate Vite server on :5173) it falls back to
// http://127.0.0.1:8000, the address app/main.py listens on locally. In a
// production build it defaults to '' (same origin) because app/main.py
// serves the built frontend itself (see the app.mount("/", ...) at the
// bottom of app/main.py) -- API and frontend share one deployed origin.
import type { ResearchModelInfo, ResearchPrediction, ResearchStation, ResearchStationHistory } from '@/types/research';

const API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? (import.meta.env.DEV ? 'http://127.0.0.1:8000' : '');

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.detail ?? `Request failed (${res.status})`);
  }
  return res.json();
}

export async function fetchStationList(): Promise<ResearchStation[]> {
  const data = await getJson<{ stations: ResearchStation[] }>('/research/stations');
  return data.stations;
}

export async function fetchStationHistory(station: string): Promise<ResearchStationHistory> {
  return getJson(`/research/stations/${encodeURIComponent(station)}/history`);
}

export async function fetchStationForecast(station: string): Promise<ResearchPrediction> {
  const res = await fetch(`${API_BASE}/research/predict`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ station }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.detail ?? `Request failed (${res.status})`);
  }
  return res.json();
}

export async function fetchModelInfo(): Promise<ResearchModelInfo> {
  return getJson('/research/model-info');
}
