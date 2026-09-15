"""
Research/demo data-loading path.

Reads the authoritative CSV datasets in data/ directly and builds the
station-year panel the research Random Forest regressor is trained and
evaluated on. This is deliberately separate from app/db.py and
app/cleaning.py (the long-format DB ingestion pipeline) -- see the project
reconciliation report: the DB schema and admin-upload path are out of scope
for this change and are left untouched. This module is the "smallest clean
path" for the approved research methodology to read data/crime_data_with_population.csv
directly.

Feature/target construction follows the approved research design exactly:
- crime_count = sum of the 32 crime-category columns (per station-year row).
- lag1(t) = crime_count(t-1) for the same station.
- rolling_mean_3(t) = mean(crime_count(t-1), crime_count(t-2), crime_count(t-3))
  for the same station -- the current/target year is never included.
- station is used ONLY as the groupby key for lag1/rolling_mean_3, never as
  a feature value (see app/research_features.py).
- Chronological split: train = financial years starting 2009-2019, test =
  financial years starting 2020-2022 (the split already established in the
  project's baseline diagnostic). Rows whose lag1/rolling_mean_3 aren't fully
  known yet (a station's first ~3 years in the panel) are dropped rather than
  imputed, so the effective train range starts a little later than 2009 for
  any given station -- this is a consequence of requiring 3 full prior actual
  years for rolling_mean_3, not a leakage shortcut.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path

import pandas as pd

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
CRIME_CSV = DATA_DIR / "crime_data_with_population.csv"
PROVINCE_MAPPING_CSV = DATA_DIR / "municipality_province_mapping.csv"

CRIME_CATEGORY_COLS = [
    "other_theft", "arson", "assault_gbh", "attempted_murder", "attempted_sexoff",
    "bank_robbery", "burglary_nonres", "burglary_res", "carjacking", "commercial_crime",
    "common_assault", "common_robbery", "contact_sexoff", "dui", "drug_crime",
    "illegal_firearms", "kidnapping", "malicious_damage", "murder", "rape",
    "robbery_nonres", "robbery_res", "cash_transit_robbery", "aggr_robbery",
    "sexual_assault", "sexual_offences", "police_detected_sexoff", "shoplifting",
    "stock_theft", "vehicle_theft", "theft_from_vehicle", "truck_hijacking",
]

TRAIN_YEARS = range(2009, 2020)  # FY start-year 2009..2019 inclusive
TEST_YEARS = range(2020, 2023)   # FY start-year 2020..2022 inclusive

# Genuine municipality renames/spelling differences between
# crime_data_with_population.csv and municipality_province_mapping.csv
# (found during reconciliation) that survive alphanumeric normalization --
# i.e. not just punctuation/spacing noise (that's handled by _norm() below),
# but an actual different name for the same municipality. Keyed on the
# normalized crime-file loc_mn -> normalized mapping-file loc_mn, so the
# province join doesn't silently produce nulls for these rows.
LOC_MN_CROSSWALK = {
    "themsunduzi": "msunduzi",                      # "The Msunduzi" -> "Msunduzi"
    "mafikeng": "mahikeng",                          # pre-2018 spelling -> official name
    "mbizana": "winniemadikizelamandela",            # pre-2016 name -> official rename
    "khima": "khaima",                               # mojibake'd "Khai-Ma" in the crime file
}


def _norm(s: str) -> str:
    """Alphanumeric-only, lowercased key. Resolves the dc_mn spacing/
    punctuation differences between the two files (e.g. "z f mgcawu" vs
    "ZF Mgcawu", "o.r.tambo" vs "OR Tambo") without needing a hand-written
    crosswalk entry for every district municipality."""
    return re.sub(r"[^a-z0-9]", "", str(s).lower())


def _load_province_mapping() -> pd.DataFrame:
    prov = pd.read_csv(PROVINCE_MAPPING_CSV)
    prov["loc_mn_key"] = prov["loc_mn"].map(_norm)
    prov["dc_mn_key"] = prov["dc_mn"].map(_norm)
    # Emalahleni is a genuine duplicate loc_mn (two different real
    # municipalities, Eastern Cape/Chris Hani vs Mpumalanga/Nkangala) -- the
    # natural key is (loc_mn, dc_mn), never loc_mn alone.
    return prov[["loc_mn_key", "dc_mn_key", "province"]].drop_duplicates(subset=["loc_mn_key", "dc_mn_key"])


def _attach_province(df: pd.DataFrame) -> pd.DataFrame:
    prov = _load_province_mapping()
    df = df.copy()
    df["loc_mn_key"] = df["loc_mn"].map(_norm).map(lambda v: LOC_MN_CROSSWALK.get(v, v))
    df["dc_mn_key"] = df["dc_mn"].map(_norm)
    df = df.merge(prov, on=["loc_mn_key", "dc_mn_key"], how="left")
    return df.drop(columns=["loc_mn_key", "dc_mn_key"])


@dataclass
class ResearchPanel:
    full: pd.DataFrame   # every station-year row with engineered columns, sorted by station/year
    train: pd.DataFrame  # year in TRAIN_YEARS and lag1/rolling_mean_3 fully known
    test: pd.DataFrame   # year in TEST_YEARS and lag1/rolling_mean_3 fully known


def load_research_panel() -> ResearchPanel:
    df = pd.read_csv(CRIME_CSV)
    df["crime_count"] = df[CRIME_CATEGORY_COLS].sum(axis=1)
    df["year"] = df["year"].str[:4].astype(int)  # FY start year: "2008/2009" -> 2008
    df = df.sort_values(["station", "year"]).reset_index(drop=True)
    df = _attach_province(df)

    by_station = df.groupby("station")["crime_count"]
    df["lag1"] = by_station.shift(1)
    df["rolling_mean_3"] = by_station.transform(lambda s: s.shift(1).rolling(3).mean())

    modelable = df.dropna(subset=["lag1", "rolling_mean_3"]).reset_index(drop=True)
    train = modelable[modelable["year"].isin(TRAIN_YEARS)].reset_index(drop=True)
    test = modelable[modelable["year"].isin(TEST_YEARS)].reset_index(drop=True)

    return ResearchPanel(full=df, train=train, test=test)


def latest_station_rows(panel: ResearchPanel) -> pd.DataFrame:
    """One row per station: its most recent actual (station, year) record
    from the full panel, used for the station list/history endpoints."""
    return panel.full.sort_values(["station", "year"]).groupby("station", as_index=False).tail(1)


def all_stations_next_year_frame(panel: ResearchPanel) -> pd.DataFrame:
    """Vectorised version of next_year_prediction_inputs for every station at
    once -- one row per station with the feature inputs (year, loc_mn, dc_mn,
    lag1, rolling_mean_3) to forecast the year immediately after its most
    recent actual data. Used for /research/model-info's fleet-wide risk
    distribution, so that endpoint doesn't loop app/main.py's single-station
    prediction path 1,151 times."""
    ordered = panel.full.sort_values(["station", "year"])
    last_rows = ordered.groupby("station", as_index=False).tail(1).copy()
    last3_mean = ordered.groupby("station")["crime_count"].apply(lambda s: s.tail(3).mean())
    last_rows["year"] = last_rows["year"] + 1  # target (forecast) year
    last_rows["lag1"] = last_rows["crime_count"]
    last_rows["rolling_mean_3"] = last_rows["station"].map(last3_mean)
    return last_rows[["station", "loc_mn", "dc_mn", "province", "year", "lag1", "rolling_mean_3"]].reset_index(drop=True)


def next_year_prediction_inputs(panel: ResearchPanel, station: str) -> dict | None:
    """Builds the feature inputs to forecast the financial year immediately
    after a station's most recent actual data: lag1 = last actual
    crime_count, rolling_mean_3 = mean of the last 3 actual crime_counts.
    Every station has a full 15-year history (the crime-category columns are
    never null, only loc_mn/dc_mn/population/coordinates can be), so the
    trailing-3 window is always fully available here -- this never reaches
    into the target year itself."""
    hist = panel.full[panel.full["station"] == station].sort_values("year")
    if hist.empty:
        return None
    last = hist.iloc[-1]
    last3 = hist["crime_count"].tail(3)
    population = last["population"]
    return {
        "station": station,
        "loc_mn": None if pd.isna(last["loc_mn"]) else last["loc_mn"],
        "dc_mn": None if pd.isna(last["dc_mn"]) else last["dc_mn"],
        "province": None if pd.isna(last["province"]) else last["province"],
        "target_year": int(last["year"]) + 1,
        "lag1": float(last["crime_count"]),
        "rolling_mean_3": float(last3.mean()),
        "last_actual_year": int(last["year"]),
        "last_actual_crime_count": float(last["crime_count"]),
        "last_known_population": None if pd.isna(population) else float(population),
    }
