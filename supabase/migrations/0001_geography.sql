-- Geography hierarchy: province -> district municipality -> municipality -> station.
-- district_municipalities is a genuine geography level (not a copy of municipality
-- name) so that municipalities sharing a name across districts/provinces (e.g. two
-- different "Emalahleni" municipalities) can be disambiguated by dc_mn.

create extension if not exists pgcrypto;

create table provinces (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  created_at timestamptz not null default now()
);

create table district_municipalities (
  id uuid primary key default gen_random_uuid(),
  province_id uuid not null references provinces(id),
  code text unique,
  name text not null,
  created_at timestamptz not null default now()
);

-- Metro (Category A) municipalities have no district municipality in the real SA
-- municipal structure, so district_municipality_id is nullable; fetch_station_context
-- falls back to the municipality's own name for dc_mn when it is null.
create table municipalities (
  id uuid primary key default gen_random_uuid(),
  province_id uuid not null references provinces(id),
  district_municipality_id uuid references district_municipalities(id),
  municipality_category char(1) check (municipality_category in ('A', 'B')),
  name text not null,
  code text unique,
  created_at timestamptz not null default now()
);

create table stations (
  id uuid primary key default gen_random_uuid(),
  province_id uuid not null references provinces(id),
  municipality_id uuid not null references municipalities(id),
  name text not null,
  latitude double precision,
  longitude double precision,
  location_unknown boolean not null default false,
  lat_long_imputed boolean not null default false,
  risk_level text check (risk_level in ('Low', 'Medium', 'High')),
  created_at timestamptz not null default now()
);

create index idx_district_municipalities_province on district_municipalities(province_id);
create index idx_municipalities_province on municipalities(province_id);
create index idx_municipalities_district on municipalities(district_municipality_id);
create index idx_stations_province on stations(province_id);
create index idx_stations_municipality on stations(municipality_id);
