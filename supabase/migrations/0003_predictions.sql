-- predictions holds the latest forecast per station/financial_year (upserted);
-- prediction_history is an append-only log of every /predict call, including
-- the raw crime_counts inputs the user supplied.

create table predictions (
  id uuid primary key default gen_random_uuid(),
  station_id uuid not null references stations(id),
  financial_year text not null,
  predicted_count double precision not null,
  risk_level text not null check (risk_level in ('Low', 'Medium', 'High')),
  confidence double precision not null,
  drivers jsonb not null,
  recommendation text,
  generated_by uuid references auth.users(id),
  generated_at timestamptz not null default now(),
  unique (station_id, financial_year)
);

create table prediction_history (
  id uuid primary key default gen_random_uuid(),
  station_id uuid not null references stations(id),
  financial_year text not null,
  inputs jsonb not null,
  predicted_count double precision not null,
  risk_level text not null check (risk_level in ('Low', 'Medium', 'High')),
  confidence double precision not null,
  drivers jsonb not null,
  recommendation text,
  generated_by uuid references auth.users(id),
  generated_at timestamptz not null default now()
);

create index idx_predictions_year on predictions(financial_year);
create index idx_prediction_history_station on prediction_history(station_id, generated_at desc);
