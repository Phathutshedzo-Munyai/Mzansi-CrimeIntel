// Types for the /research/* endpoints (app/main.py, app/research_data.py,
// app/research_train.py) -- the FastAPI service's own CSV-backed forecast
// pipeline, called directly (no Supabase in this path). Field names mirror
// the API response exactly; presentation-layer renaming happens only in
// components, never here.

export type RiskLevel = 'Low' | 'Medium' | 'High';

export interface ResearchStation {
  station: string;
  loc_mn: string | null;
  dc_mn: string | null;
  province: string | null;
  latitude: number | null;
  longitude: number | null;
  latest_year: number;
  latest_crime_count: number;
  latest_population: number | null;
  latest_crime_rate_per_100k: number | null;
  predicted_crime_count: number | null;
  risk_level: RiskLevel | null;
}

export interface ResearchStationHistoryYear {
  financial_year: string;
  crime_count: number;
  population: number | null;
  crime_rate_per_100k: number | null;
}

export interface ResearchStationHistory {
  station: string;
  loc_mn: string | null;
  dc_mn: string | null;
  province: string | null;
  history: ResearchStationHistoryYear[];
}

export type ResearchFeatureGroup = 'Year' | 'Location' | 'Crime types';

export interface ResearchDriver {
  /** Readable name, e.g. "Drug-related crime". */
  feature: string;
  /** Column name in FEATURE_COLS, e.g. "drug_crime". */
  key: string;
  group: ResearchFeatureGroup;
  contribution: number;
}

export interface ResearchPrediction {
  station: string;
  loc_mn: string | null;
  dc_mn: string | null;
  province: string | null;
  target_financial_year: string;
  last_actual_financial_year: string;
  last_actual_crime_count: number;
  predicted_crime_count: number;
  risk_level: RiskLevel;
  risk_basis: string;
  q33: number;
  q66: number;
  recommended_attention: string;
  drivers: ResearchDriver[];
  info: {
    population_used: number | null;
    population_source: 'exact' | 'carried_forward' | 'none';
    predicted_crime_rate_per_100k: number | null;
    /** The station's latest recorded year, whose figures are the model's inputs. */
    base_financial_year: string;
    base_crime_count: number;
    predicted_change_pct: number | null;
  };
}

export interface ResearchModelInfo {
  model_version: string;
  loaded_at: string;
  training_rows: number;
  train_year_range: [number, number];
  feature_cols: string[];
  target: string;
  risk_basis: string;
  risk_thresholds: { q33: number; q66: number; computed_from: string };
  risk_distribution: Record<RiskLevel, { count: number; percentage: number }>;
  risk_distribution_stations: number;
  test_metrics: {
    random_forest: { mae: number; rmse: number; r2: number };
    test_rows: number;
    test_year_range: [number, number];
  };
}

export interface ResearchTrends {
  years: {
    financial_year: string;
    recorded: number;
    test_predicted: number | null;
  }[];
  forecast: { financial_year: string; value: number };
}

export interface ResearchCategory {
  key: string;
  label: string;
  group: string;
  /** Looks like a component of another column, so it should not be added to it. */
  overlap: boolean;
  counts: number[];
}

export interface ResearchCategories {
  financial_years: string[];
  categories: ResearchCategory[];
}

export interface ResearchDataset {
  rows: number;
  stations: number;
  first_financial_year: string;
  last_financial_year: string;
  financial_years: number;
  category_columns: number;
  training_rows: number;
  test_rows: number;
  stations_missing_coordinates: number;
  stations_missing_province: number;
}
