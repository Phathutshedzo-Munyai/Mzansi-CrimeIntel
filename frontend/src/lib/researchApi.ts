// Talks directly to the FastAPI research/demo service (app/main.py's
// /research/* endpoints) -- this presentation build bypasses Supabase
// entirely (no project is configured; see src/lib/api.ts for the original
// DB-backed data layer, left untouched and unused for now).
//
// Base URL resolution: VITE_API_BASE_URL wins if set to a non-empty value
// (e.g. the deployed FastAPI URL on Vercel). Otherwise requests go to the
// same origin: in dev, Vite's proxy (vite.config.ts) forwards /research/* to
// FastAPI on 127.0.0.1:8000; in a production build served by app/main.py
// itself (the app.mount("/", ...) at the bottom), API and frontend already
// share one origin.
import type {
  ResearchCategories,
  ResearchDataset,
  ResearchModelInfo,
  ResearchPrediction,
  ResearchStation,
  ResearchStationHistory,
  ResearchTrends,
} from '@/types/research';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '';

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.detail ?? `Request failed (${res.status})`);
  }
  return res.json();
}

export interface ResearchScope {
  province?: string;
  station?: string;
}

function scopeQuery({ province, station }: ResearchScope): string {
  const params = new URLSearchParams();
  if (station) params.set('station', station);
  else if (province) params.set('province', province);
  const query = params.toString();
  return query ? `?${query}` : '';
}

export function fetchTrends(scope: ResearchScope = {}): Promise<ResearchTrends> {
  return getJson(`/research/trends${scopeQuery(scope)}`);
}

export function fetchCategories(scope: ResearchScope = {}): Promise<ResearchCategories> {
  return getJson(`/research/categories${scopeQuery(scope)}`);
}

export function fetchDataset(): Promise<ResearchDataset> {
  return getJson('/research/dataset');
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
