"""
Async Postgres access layer for the ML service. Uses asyncpg directly against
DATABASE_URL (not the Supabase REST client) because fetch_long_crime_records()
and fetch_station_context() need multi-table joins that are awkward over
PostgREST, and this service is trusted backend code, not a browser client --
it connects with a role that bypasses the RLS policies defined in
supabase/migrations/0005_rls.sql (those policies exist for the frontend's
direct Supabase reads, not for this service).

Every function signature here matches how app/main.py already calls it --
main.py is the fixed contract this module was written against.
"""

from __future__ import annotations

import os

import asyncpg
import pandas as pd

_pool: asyncpg.Pool | None = None


async def get_pool() -> asyncpg.Pool:
    global _pool
    if _pool is None:
        database_url = os.environ["DATABASE_URL"]
        _pool = await asyncpg.create_pool(database_url, min_size=1, max_size=10)
    return _pool


# ---------------------------------------------------------------------------
# Station context + population (used by /predict)
# ---------------------------------------------------------------------------

async def fetch_station_context(station_id: str) -> dict | None:
    """Feature-relevant context for a single station, joined through
    municipality -> district municipality. dc_mn falls back to the
    municipality's own name for metro (Category A) municipalities, which
    have no district municipality in the real SA municipal structure."""
    pool = await get_pool()
    row = await pool.fetchrow(
        """
        select
            s.name as station,
            m.name as loc_mn,
            coalesce(dm.name, m.name) as dc_mn,
            s.lat_long_imputed as lat_long_imputed
        from stations s
        join municipalities m on m.id = s.municipality_id
        left join district_municipalities dm on dm.id = m.district_municipality_id
        where s.id = $1::uuid
        """,
        station_id,
    )
    if row is None:
        return None
    return dict(row)


async def fetch_population(station_id: str, financial_year: str) -> tuple[int | None, str]:
    """Population for a station-year, with a documented fallback chain:
    (1) an exact record for that financial_year, (2) the most recent
    earlier record for that station ("carried_forward" -- used when
    forecasting a future year no population figure exists for yet), or
    (3) None ("none") if the station has no population history at all.
    Callers must surface which of these applied -- see app/risk.py -- so a
    raw-count fallback threshold is never silently mistaken for a
    population-normalised one."""
    pool = await get_pool()
    exact = await pool.fetchval(
        "select population from station_population where station_id = $1::uuid and financial_year = $2",
        station_id, financial_year,
    )
    if exact is not None:
        return int(exact), "exact"

    carried = await pool.fetchval(
        """
        select population from station_population
        where station_id = $1::uuid and financial_year < $2
        order by financial_year desc
        limit 1
        """,
        station_id, financial_year,
    )
    if carried is not None:
        return int(carried), "carried_forward"

    any_row = await pool.fetchval(
        "select population from station_population where station_id = $1::uuid order by financial_year limit 1",
        station_id,
    )
    if any_row is not None:
        return int(any_row), "carried_forward"

    return None, "none"


# ---------------------------------------------------------------------------
# Training data
# ---------------------------------------------------------------------------

async def fetch_long_crime_records() -> pd.DataFrame:
    """One row per (station, category, financial_year), left-joined against
    station_population so a nullable population column rides along for
    train_models() to use directly without a second round trip."""
    pool = await get_pool()
    rows = await pool.fetch(
        """
        select
            s.id as station_id,
            s.name as station,
            m.name as loc_mn,
            coalesce(dm.name, m.name) as dc_mn,
            p.name as province,
            s.lat_long_imputed as lat_long_imputed,
            cr.financial_year as financial_year,
            cc.name as category,
            cc."group" as "group",
            cr.count as count,
            sp.population as population
        from crime_records cr
        join stations s on s.id = cr.station_id
        join municipalities m on m.id = s.municipality_id
        left join district_municipalities dm on dm.id = m.district_municipality_id
        join provinces p on p.id = s.province_id
        join crime_categories cc on cc.id = cr.category_id
        left join station_population sp
            on sp.station_id = cr.station_id and sp.financial_year = cr.financial_year
        """
    )
    return pd.DataFrame([dict(r) for r in rows])


# ---------------------------------------------------------------------------
# Prediction persistence (signatures match app/main.py's calls exactly)
# ---------------------------------------------------------------------------

async def insert_prediction_history(
    station_id: str, financial_year: str, crime_counts: dict,
    predicted_count: float, risk_level: str, confidence: float,
    drivers: list[dict], recommendation: str, user_id: str | None,
) -> None:
    pool = await get_pool()
    await pool.execute(
        """
        insert into prediction_history
            (station_id, financial_year, inputs, predicted_count, risk_level, confidence, drivers, recommendation, generated_by)
        values ($1::uuid, $2, $3::jsonb, $4, $5, $6, $7::jsonb, $8, $9::uuid)
        """,
        station_id, financial_year, _to_json(crime_counts), predicted_count,
        risk_level, confidence, _to_json(drivers), recommendation, user_id,
    )


async def upsert_prediction(
    station_id: str, financial_year: str,
    predicted_count: float, risk_level: str, confidence: float,
    drivers: list[dict], recommendation: str, user_id: str | None,
) -> None:
    pool = await get_pool()
    await pool.execute(
        """
        insert into predictions
            (station_id, financial_year, predicted_count, risk_level, confidence, drivers, recommendation, generated_by, generated_at)
        values ($1::uuid, $2, $3, $4, $5, $6::jsonb, $7, $8::uuid, now())
        on conflict (station_id, financial_year) do update set
            predicted_count = excluded.predicted_count,
            risk_level = excluded.risk_level,
            confidence = excluded.confidence,
            drivers = excluded.drivers,
            recommendation = excluded.recommendation,
            generated_by = excluded.generated_by,
            generated_at = now()
        """,
        station_id, financial_year, predicted_count, risk_level, confidence,
        _to_json(drivers), recommendation, user_id,
    )
    # Keep stations.risk_level in sync so /health-independent reads (dashboard
    # stats, map, station lists) see the latest classification without a join.
    await pool.execute(
        "update stations set risk_level = $2 where id = $1::uuid",
        station_id, risk_level,
    )


async def insert_audit_log(user_id: str | None, action: str, target: str, metadata: dict) -> None:
    pool = await get_pool()
    await pool.execute(
        'insert into audit_log (user_id, action, target, metadata) values ($1::uuid, $2, $3, $4::jsonb)',
        user_id, action, target, _to_json(metadata),
    )


# ---------------------------------------------------------------------------
# Dataset upload bookkeeping
# ---------------------------------------------------------------------------

async def create_dataset_upload(filename: str, user_id: str | None) -> str:
    pool = await get_pool()
    upload_id = await pool.fetchval(
        "insert into dataset_uploads (filename, uploaded_by) values ($1, $2::uuid) returning id",
        filename, user_id,
    )
    return str(upload_id)


async def update_dataset_upload(upload_id: str, status: str, rows: int | None) -> None:
    pool = await get_pool()
    await pool.execute(
        """
        update dataset_uploads
        set status = $2, completed_at = now(), summary = coalesce(summary, '{}'::jsonb) || jsonb_build_object('rows', $3::int)
        where id = $1::uuid
        """,
        upload_id, status, rows,
    )


async def ingest_clean_dataset(result) -> dict:
    """Upserts dimension rows (province/district/municipality/station/category)
    by natural key to resolve UUIDs, then bulk-upserts crime_records and
    station_population. `result` is a cleaning.CleanedDataset. Returns the
    summary dict that becomes both the /ingest-dataset response body and the
    dataset_uploads.summary column."""
    pool = await get_pool()
    long_df = result.long_df
    population_df = result.population_df

    async with pool.acquire() as conn:
        async with conn.transaction():
            province_ids = await _upsert_natural_key(conn, "provinces", "name", long_df["province"].unique())
            district_ids: dict[str, str] = {}
            for province_name, district_name in (
                long_df[["province", "district_municipality"]].drop_duplicates().itertuples(index=False)
            ):
                # district_name is pandas <NA> for metro (Category A) rows --
                # `if not district_name` would raise (bool(pd.NA) is
                # ambiguous), so check emptiness explicitly instead.
                if pd.isna(district_name) or not str(district_name).strip():
                    continue
                district_ids[district_name] = await _upsert_district(conn, district_name, province_ids[province_name])

            municipality_ids: dict[str, str] = {}
            for province_name, district_name, muni_name, muni_category in (
                long_df[["province", "district_municipality", "municipality", "municipality_category"]]
                .drop_duplicates().itertuples(index=False)
            ):
                municipality_ids[muni_name] = await _upsert_municipality(
                    conn, muni_name, province_ids[province_name],
                    district_ids.get(district_name), muni_category,
                )

            station_ids: dict[str, str] = {}
            for muni_name, province_name, station_name in (
                long_df[["municipality", "province", "station"]].drop_duplicates().itertuples(index=False)
            ):
                station_ids[station_name] = await _upsert_station(
                    conn, station_name, province_ids[province_name], municipality_ids[muni_name],
                )

            category_ids = await _upsert_categories(conn, long_df[["category", "group"]].drop_duplicates())

            for row in long_df.itertuples(index=False):
                await conn.execute(
                    """
                    insert into crime_records (station_id, category_id, financial_year, count)
                    values ($1::uuid, $2::uuid, $3, $4)
                    on conflict (station_id, category_id, financial_year) do update set count = excluded.count
                    """,
                    station_ids[row.station], category_ids[row.category], row.financial_year, int(row.count),
                )

            population_rows = 0
            for row in population_df.itertuples(index=False):
                sid = station_ids.get(row.station)
                if sid is None:
                    continue
                await conn.execute(
                    """
                    insert into station_population (station_id, financial_year, population, source)
                    values ($1::uuid, $2, $3, 'csv_upload')
                    on conflict (station_id, financial_year) do update set population = excluded.population, source = 'csv_upload'
                    """,
                    sid, row.financial_year, int(row.population),
                )
                population_rows += 1

    return {
        "rows": len(long_df),
        "stations_seen": len(station_ids),
        "years_seen": sorted(long_df["financial_year"].unique().tolist()),
        "population_rows": population_rows,
        "warnings": result.warnings,
    }


# ---------------------------------------------------------------------------
# Internal upsert-by-natural-key helpers
# ---------------------------------------------------------------------------

async def _upsert_natural_key(conn, table: str, name_col: str, names) -> dict[str, str]:
    ids: dict[str, str] = {}
    for name in names:
        row_id = await conn.fetchval(f"select id from {table} where {name_col} = $1", name)
        if row_id is None:
            row_id = await conn.fetchval(f"insert into {table} ({name_col}) values ($1) returning id", name)
        ids[name] = str(row_id)
    return ids


async def _upsert_district(conn, name: str, province_id: str) -> str:
    row_id = await conn.fetchval(
        "select id from district_municipalities where name = $1 and province_id = $2::uuid", name, province_id,
    )
    if row_id is None:
        row_id = await conn.fetchval(
            "insert into district_municipalities (name, province_id) values ($1, $2::uuid) returning id",
            name, province_id,
        )
    return str(row_id)


async def _upsert_municipality(conn, name: str, province_id: str, district_id: str | None, category: str | None) -> str:
    row_id = await conn.fetchval(
        "select id from municipalities where name = $1 and province_id = $2::uuid", name, province_id,
    )
    if row_id is None:
        row_id = await conn.fetchval(
            """
            insert into municipalities (name, province_id, district_municipality_id, municipality_category)
            values ($1, $2::uuid, $3::uuid, $4) returning id
            """,
            name, province_id, district_id, category or None,
        )
    return str(row_id)


async def _upsert_station(conn, name: str, province_id: str, municipality_id: str) -> str:
    row_id = await conn.fetchval(
        "select id from stations where name = $1 and municipality_id = $2::uuid", name, municipality_id,
    )
    if row_id is None:
        row_id = await conn.fetchval(
            "insert into stations (name, province_id, municipality_id) values ($1, $2::uuid, $3::uuid) returning id",
            name, province_id, municipality_id,
        )
    return str(row_id)


async def _upsert_categories(conn, category_group_pairs) -> dict[str, str]:
    ids: dict[str, str] = {}
    for category, group in category_group_pairs.itertuples(index=False):
        row_id = await conn.fetchval('select id from crime_categories where name = $1', category)
        if row_id is None:
            row_id = await conn.fetchval(
                'insert into crime_categories (name, "group") values ($1, $2) returning id', category, group,
            )
        ids[category] = str(row_id)
    return ids


def _to_json(value) -> str:
    import json
    return json.dumps(value)
