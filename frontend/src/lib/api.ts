import type {
  Province,
  Municipality,
  Station,
  CrimeCategory,
  CrimeRecord,
  Prediction,
  PredictionHistoryEntry,
  DashboardStats,
  TrendPoint,
  CategoryShare,
  ProvinceComparison,
  TopRiskStation,
  RiskMeta,
} from '@/types';
import { supabase } from '@/lib/supabase';
import { FINANCIAL_YEARS } from '@/lib/constants';

// ---------------------------------------------------------------------------
// Reference data
// ---------------------------------------------------------------------------

export async function fetchProvinces(): Promise<Province[]> {
  const { data, error } = await supabase
    .from('provinces')
    .select('id, code, name')
    .order('name');
  if (error) throw error;
  return data ?? [];
}

export async function fetchMunicipalities(provinceId?: string): Promise<Municipality[]> {
  let q = supabase.from('municipalities').select('id, province_id, name').order('name');
  if (provinceId) q = q.eq('province_id', provinceId);
  const { data, error } = await q;
  if (error) throw error;
  return data ?? [];
}

export async function fetchStations(filters?: {
  provinceId?: string;
  municipalityId?: string;
}): Promise<Station[]> {
  let q = supabase
    .from('stations')
    .select('id, province_id, municipality_id, name, latitude, longitude, location_unknown, risk_level, province:provinces(id, code, name), municipality:municipalities(id, name)')
    .order('name');
  if (filters?.provinceId) q = q.eq('province_id', filters.provinceId);
  if (filters?.municipalityId) q = q.eq('municipality_id', filters.municipalityId);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as unknown as Station[];
}

export async function fetchCrimeCategories(): Promise<CrimeCategory[]> {
  const { data, error } = await supabase
    .from('crime_categories')
    .select('id, name, "group"')
    .order('name');
  if (error) throw error;
  return data ?? [];
}

export async function fetchCrimeRecords(filters?: {
  stationId?: string;
  provinceId?: string;
  financialYear?: string;
  categoryId?: string;
}): Promise<CrimeRecord[]> {
  let q = supabase.from('crime_records').select(
    'id, station_id, category_id, financial_year, count, station:stations(id, name, province_id, risk_level), category:crime_categories(id, name, "group")',
  );
  if (filters?.stationId) q = q.eq('station_id', filters.stationId);
  if (filters?.financialYear) q = q.eq('financial_year', filters.financialYear);
  if (filters?.categoryId) q = q.eq('category_id', filters.categoryId);
  if (filters?.provinceId) {
    const { data: stns } = await supabase
      .from('stations')
      .select('id')
      .eq('province_id', filters.provinceId);
    if (stns && stns.length) {
      q = q.in('station_id', stns.map((s) => s.id));
    } else {
      return [];
    }
  }
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as unknown as CrimeRecord[];
}

// ---------------------------------------------------------------------------
// Predictions + history
// ---------------------------------------------------------------------------

export async function fetchLatestPrediction(
  stationId: string,
  financialYear: string,
): Promise<Prediction | null> {
  const { data, error } = await supabase
    .from('predictions')
    .select('id, station_id, financial_year, predicted_count, risk_level, confidence, drivers, recommendation, generated_by, generated_at, station:stations(id, name, province_id, risk_level)')
    .eq('station_id', stationId)
    .eq('financial_year', financialYear)
    .maybeSingle();
  if (error) throw error;
  return data as Prediction | null;
}

export async function fetchPredictionHistory(limit = 50): Promise<PredictionHistoryEntry[]> {
  const { data, error } = await supabase
    .from('prediction_history')
    .select('id, station_id, financial_year, inputs, predicted_count, risk_level, confidence, drivers, recommendation, generated_by, generated_at, station:stations(id, name)')
    .order('generated_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as unknown as PredictionHistoryEntry[];
}

export async function fetchAllPredictions(): Promise<Prediction[]> {
  const { data, error } = await supabase
    .from('predictions')
    .select('id, station_id, financial_year, predicted_count, risk_level, confidence, drivers, recommendation, generated_by, generated_at, station:stations(id, name, province_id, risk_level, latitude, longitude, location_unknown)')
    .order('generated_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as Prediction[];
}

// ---------------------------------------------------------------------------
// Dashboard aggregates (computed client-side from joined queries)
// ---------------------------------------------------------------------------

export async function fetchDashboardData(): Promise<{
  stats: DashboardStats;
  trend: TrendPoint[];
  categoryShare: CategoryShare[];
  provinceComparison: ProvinceComparison[];
  topRiskStations: TopRiskStation[];
  recentHistory: PredictionHistoryEntry[];
}> {
  const [stations, records, history] = await Promise.all([
    fetchStations(),
    fetchCrimeRecords(),
    fetchPredictionHistory(8),
  ]);

  const totalCrime = records.reduce((s, r) => s + r.count, 0);
  const yearsCovered = new Set(records.map((r) => r.financial_year)).size || 1;
  const stationCount = stations.length || 1;

  const stats: DashboardStats = {
    totalStations: stations.length,
    averageCrimeCount: Math.round(totalCrime / (stationCount * yearsCovered)),
    highRisk: stations.filter((s) => s.risk_level === 'High').length,
    mediumRisk: stations.filter((s) => s.risk_level === 'Medium').length,
    lowRisk: stations.filter((s) => s.risk_level === 'Low').length,
    predictionRequests: history.length,
    latestYear: FINANCIAL_YEARS[FINANCIAL_YEARS.length - 1],
  };

  // National trend by year
  const trendMap = new Map<string, number>();
  for (const r of records) {
    trendMap.set(r.financial_year, (trendMap.get(r.financial_year) ?? 0) + r.count);
  }
  const trend: TrendPoint[] = FINANCIAL_YEARS.map((y) => ({
    financial_year: y,
    total: trendMap.get(y) ?? 0,
  }));

  // Category distribution
  const catMap = new Map<string, { group: string; total: number }>();
  for (const r of records) {
    const name = r.category?.name ?? 'Unknown';
    const group = r.category?.group ?? 'Other';
    const cur = catMap.get(name) ?? { group, total: 0 };
    cur.total += r.count;
    catMap.set(name, cur);
  }
  const categoryShare: CategoryShare[] = [...catMap.entries()]
    .map(([category, v]) => ({ category, group: v.group, total: v.total }))
    .sort((a, b) => b.total - a.total);

  // Province comparison
  const provMap = new Map<string, number>();
  for (const r of records) {
    const prov = r.station?.province_id;
    if (!prov) continue;
    const name = stations.find((s) => s.id === r.station_id)?.province?.name ?? prov;
    provMap.set(name, (provMap.get(name) ?? 0) + r.count);
  }
  const provinceComparison: ProvinceComparison[] = [...provMap.entries()]
    .map(([province, total]) => ({ province, total }))
    .sort((a, b) => b.total - a.total);

  // Top risk stations (by total crime, high first)
  const stationTotals = new Map<string, number>();
  for (const r of records) {
    stationTotals.set(r.station_id, (stationTotals.get(r.station_id) ?? 0) + r.count);
  }
  const topRiskStations: TopRiskStation[] = stations
    .map((s) => ({
      id: s.id,
      name: s.name,
      province: s.province?.name ?? '',
      risk_level: s.risk_level,
      total_crime: stationTotals.get(s.id) ?? 0,
    }))
    .sort((a, b) => {
      const order = { High: 0, Medium: 1, Low: 2 };
      if (order[a.risk_level ?? 'Low'] !== order[b.risk_level ?? 'Low']) {
        return order[a.risk_level ?? 'Low'] - order[b.risk_level ?? 'Low'];
      }
      return b.total_crime - a.total_crime;
    })
    .slice(0, 10);

  return { stats, trend, categoryShare, provinceComparison, topRiskStations, recentHistory: history };
}

// ---------------------------------------------------------------------------
// Prediction request (calls the `predict` Supabase Edge Function, which
// verifies the caller's session and proxies to the ML service -- see
// supabase/functions/predict/index.ts and app/main.py's /predict).
// Direct frontend -> ML service calls were removed: the ML service does no
// auth of its own, so it must never be reachable straight from the browser.
// ---------------------------------------------------------------------------

export async function requestPrediction(
  stationId: string,
  financialYear: string,
  crimeCounts: Record<string, number>,
): Promise<{
  predicted_count: number;
  risk_level: 'Low' | 'Medium' | 'High';
  confidence: number | null;
  drivers: { feature: string; contribution: number }[] | null;
  recommendation: string;
  risk_meta?: RiskMeta;
}> {
  // Look up the station's name - the ML service needs it for its own
  // record-keeping (station_name is a required field on its PredictBody).
  const { data: station } = await supabase.from('stations').select('name').eq('id', stationId).maybeSingle();

  const { data, error } = await supabase.functions.invoke('predict', {
    body: {
      station_id: stationId,
      station_name: station?.name ?? 'Unknown',
      financial_year: financialYear,
      crime_counts: crimeCounts,
    },
  });

  if (error) throw new Error(await describeFunctionError(error, 'Prediction failed'));
  if (typeof data?.predicted_count !== 'number' || !data?.risk_level) {
    throw new Error('Malformed prediction response from ML service.');
  }
  return data;
}

// ---------------------------------------------------------------------------
// Admin: model status (calls the `model-status` edge function -> ML service /health)
// ---------------------------------------------------------------------------

export async function fetchModelStatus(): Promise<{
  status: string;
  model_version: string;
  // Single-model design: one Random Forest regressor only. Risk level is
  // derived from its forecast, not predicted by a separate classifier.
  model_loaded: boolean;
  loaded_at?: string;
}> {
  try {
    const { data, error } = await supabase.functions.invoke('model-status', { method: 'GET' });
    if (error) throw error;
    return data;
  } catch {
    return { status: 'unreachable', model_version: '—', model_loaded: false };
  }
}

export async function requestRetrain(): Promise<{ message: string }> {
  const { data, error } = await supabase.functions.invoke('admin-retrain', { method: 'POST' });
  if (error) throw new Error(await describeFunctionError(error, 'Retrain failed'));
  return data;
}

// ---------------------------------------------------------------------------
// Admin: dataset upload (calls the `admin-dataset` edge function -> ML
// service /ingest-dataset). There was no frontend caller for this before --
// added because the admin dataset-upload UI has nothing else to call.
// ---------------------------------------------------------------------------

export async function uploadDataset(file: File): Promise<{
  rows: number;
  stations_seen: number;
  years_seen: string[];
  population_rows: number;
  warnings: string[];
}> {
  const formData = new FormData();
  formData.set('file', file, file.name);

  const { data, error } = await supabase.functions.invoke('admin-dataset', { body: formData });
  if (error) throw new Error(await describeFunctionError(error, 'Dataset upload failed'));
  return data;
}

// ---------------------------------------------------------------------------
// Every ML-service-backed call above can fail in distinct, user-visible ways
// (not authenticated, not admin, ML service unreachable/timed out, model not
// loaded, unknown station, invalid CSV) -- this reads the edge function's
// JSON error body (set by supabase/functions/_shared/helpers.ts's
// errorResponse, or forwarded verbatim from app/main.py's HTTPException
// detail) so the UI can show the real reason instead of a generic failure.
// ---------------------------------------------------------------------------

async function describeFunctionError(error: unknown, fallback: string): Promise<string> {
  const withContext = error as { context?: Response };
  if (withContext?.context instanceof Response) {
    try {
      const body = await withContext.context.clone().json();
      return body.error ?? body.detail ?? fallback;
    } catch {
      // response body wasn't JSON - fall through to the generic message
    }
  }
  return error instanceof Error ? error.message : fallback;
}
