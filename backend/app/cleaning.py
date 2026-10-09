"""
Admin CSV ingestion. No CSV format existed anywhere in the original project,
so this module defines it: one row per station/category/financial_year, in
long format, with an OPTIONAL population column that only needs a value on
one row per station-year (population is per station-year, not per category).

Expected columns (header row, case-insensitive, extra columns ignored):
    province, district_municipality, municipality, municipality_category,
    station, financial_year, category, group, count, population

- province / municipality / station / category / group: free text, used as
  natural keys to upsert dimension rows in app.db.ingest_clean_dataset.
- district_municipality: may be blank for metro (Category A) municipalities.
- municipality_category: "A" (metro) or "B" (local); blank treated as "B".
- financial_year: SA financial-year format "YYYY/YY", e.g. "2019/20".
- count: non-negative integer. Rows that fail to parse are dropped and
  reported in `warnings`, not silently ignored.
- population: optional. When present on more than one row for the same
  (station, financial_year) with different values, the first value is kept
  and a warning is recorded -- population genuinely has one true value per
  station-year, so a conflict means the source data disagrees with itself.
"""

from __future__ import annotations

import io
import re
from dataclasses import dataclass, field

import pandas as pd

FINANCIAL_YEAR_RE = re.compile(r"^\d{4}/\d{2}$")

REQUIRED_COLUMNS = [
    "province", "municipality", "station",
    "financial_year", "category", "group", "count",
]
OPTIONAL_COLUMNS = ["district_municipality", "municipality_category", "population"]


@dataclass
class CleanedDataset:
    long_df: pd.DataFrame
    population_df: pd.DataFrame
    warnings: list[str] = field(default_factory=list)
    rejected_row_count: int = 0


def clean_raw_csv(raw_bytes: bytes) -> CleanedDataset:
    warnings: list[str] = []

    df = pd.read_csv(io.BytesIO(raw_bytes))
    df.columns = [c.strip().lower() for c in df.columns]

    missing = [c for c in REQUIRED_COLUMNS if c not in df.columns]
    if missing:
        raise ValueError(f"Missing required column(s): {', '.join(missing)}")
    for col in OPTIONAL_COLUMNS:
        if col not in df.columns:
            df[col] = None

    for text_col in ["province", "district_municipality", "municipality", "station", "category", "group"]:
        df[text_col] = df[text_col].astype("string").str.strip()

    df["municipality_category"] = (
        df["municipality_category"].astype("string").str.strip().str.upper().replace({"": "B", pd.NA: "B"})
    )
    df.loc[~df["municipality_category"].isin(["A", "B"]), "municipality_category"] = "B"

    valid_year = df["financial_year"].astype("string").str.match(FINANCIAL_YEAR_RE, na=False)
    rejected = (~valid_year).sum()
    if rejected:
        warnings.append(f"Dropped {rejected} row(s) with an invalid financial_year (expected YYYY/YY).")
    df = df[valid_year]

    count_numeric = pd.to_numeric(df["count"], errors="coerce")
    bad_count = count_numeric.isna() | (count_numeric < 0)
    if bad_count.sum():
        warnings.append(f"Dropped {int(bad_count.sum())} row(s) with a missing/negative count.")
    df = df[~bad_count]
    df["count"] = count_numeric[~bad_count].astype(int)

    df = df[df["province"].notna() & df["municipality"].notna() & df["station"].notna()]

    long_df = df[REQUIRED_COLUMNS + ["district_municipality", "municipality_category"]].reset_index(drop=True)

    population_df = _collapse_population(df, warnings)

    total_rejected = int(rejected) + int(bad_count.sum())
    return CleanedDataset(long_df=long_df, population_df=population_df, warnings=warnings, rejected_row_count=total_rejected)


def _collapse_population(df: pd.DataFrame, warnings: list[str]) -> pd.DataFrame:
    pop_numeric = pd.to_numeric(df["population"], errors="coerce")
    pop_rows = df.loc[pop_numeric.notna() & (pop_numeric > 0), ["station", "financial_year"]].copy()
    pop_rows["population"] = pop_numeric[pop_numeric.notna() & (pop_numeric > 0)].astype(int)

    if pop_rows.empty:
        return pop_rows.drop_duplicates(subset=["station", "financial_year"])

    grouped = pop_rows.groupby(["station", "financial_year"])["population"].agg(list).reset_index()
    kept_rows = []
    for _, row in grouped.iterrows():
        values = row["population"]
        if len(set(values)) > 1:
            warnings.append(
                f"Conflicting population for {row['station']} {row['financial_year']}: "
                f"kept {values[0]}, ignored {sorted(set(values[1:]))}."
            )
        kept_rows.append({"station": row["station"], "financial_year": row["financial_year"], "population": values[0]})

    return pd.DataFrame(kept_rows)
