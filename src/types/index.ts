// Types mirror the exact columns src/lib/api.ts selects from Supabase --
// keep both in sync. Field names match the database schema
// (supabase/migrations) verbatim, not a frontend naming convention.

export type RiskLevel = 'Low' | 'Medium' | 'High';

export interface Province {
  id: string;
  code: string;
  name: string;
}

export interface Municipality {
  id: string;
  province_id: string;
  name: string;
}

export interface Station {
  id: string;
  province_id: string;
  municipality_id: string;
  name: string;
  latitude: number | null;
  longitude: number | null;
  location_unknown: boolean;
  risk_level: RiskLevel | null;
  province?: Province;
  municipality?: Municipality;
}

export interface CrimeCategory {
  id: string;
  name: string;
  group: string;
}

export interface CrimeRecord {
  id: string;
  station_id: string;
  category_id: string;
  financial_year: string;
  count: number;
  station?: Pick<Station, 'id' | 'name' | 'province_id' | 'risk_level'>;
  category?: CrimeCategory;
}

// Additive, not part of the original frozen /predict contract: surfaces
// whether a prediction's risk_level came from a population-normalised rate
// or the raw-count fallback (see app/risk.py). Optional so older stored
// predictions (persisted before this field existed) still type-check.
export interface RiskMeta {
  population_source: 'exact' | 'carried_forward' | 'none';
  thresholds_used: 'rate' | 'raw_fallback';
}

export interface Prediction {
  id: string;
  station_id: string;
  financial_year: string;
  predicted_count: number;
  risk_level: RiskLevel;
  confidence: number;
  drivers: { feature: string; contribution: number }[];
  recommendation: string;
  risk_meta?: RiskMeta;
  generated_by: string | null;
  generated_at: string;
  station?: Station;
}

export interface PredictionHistoryEntry {
  id: string;
  station_id: string;
  financial_year: string;
  inputs: Record<string, number>;
  predicted_count: number;
  risk_level: RiskLevel;
  confidence: number;
  drivers: { feature: string; contribution: number }[];
  recommendation: string;
  risk_meta?: RiskMeta;
  generated_by: string | null;
  generated_at: string;
  station?: Pick<Station, 'id' | 'name'>;
}

export interface DashboardStats {
  totalStations: number;
  averageCrimeCount: number;
  highRisk: number;
  mediumRisk: number;
  lowRisk: number;
  predictionRequests: number;
  latestYear: string;
}

export interface TrendPoint {
  financial_year: string;
  total: number;
}

export interface CategoryShare {
  category: string;
  group: string;
  total: number;
}

export interface ProvinceComparison {
  province: string;
  total: number;
}

export interface TopRiskStation {
  id: string;
  name: string;
  province: string;
  risk_level: RiskLevel | null;
  total_crime: number;
}
