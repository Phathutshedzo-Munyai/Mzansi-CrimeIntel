-- Crime categories/records, plus station_population: the population figure per
-- station per financial year that risk thresholds are normalised against
-- (crimes per 100,000 residents) instead of raw forecasted count.

create table crime_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  "group" text not null,
  created_at timestamptz not null default now()
);

create table crime_records (
  id uuid primary key default gen_random_uuid(),
  station_id uuid not null references stations(id),
  category_id uuid not null references crime_categories(id),
  financial_year text not null,
  count integer not null check (count >= 0),
  created_at timestamptz not null default now(),
  unique (station_id, category_id, financial_year)
);

-- source distinguishes a genuine per-year figure ("csv_upload") from a value
-- carried forward from an earlier year at prediction time when a station has
-- no population record for the requested year (see app/db.py fetch_population).
create table station_population (
  station_id uuid not null references stations(id),
  financial_year text not null,
  population integer not null check (population > 0),
  source text not null default 'csv_upload',
  created_at timestamptz not null default now(),
  primary key (station_id, financial_year)
);

create index idx_crime_records_station_year on crime_records(station_id, financial_year);
create index idx_crime_records_category on crime_records(category_id);
create index idx_station_population_year on station_population(financial_year);
