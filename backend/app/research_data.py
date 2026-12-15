"""
Research/demo data-loading path.

Reads the authoritative CSV in data/ directly and builds the station-year
panel the research Random Forest regressor (models/rf_original_columns.joblib,
trained in the "Final Model Training" Features.ipynb notebook) is evaluated
and served on. Deliberately separate from app/db.py and app/cleaning.py (the
long-format DB ingestion pipeline).

Panel construction follows the notebook exactly:
- crime_count = sum of the 32 crime-category columns (per station-year row).
- next_count / next_year = the same station's crime_count / year one
  financial year later. A station's last year has no next year, so it is
  not a training/test row; it is the input for the next-year forecast.
- Chronological split on the year BEING FORECAST (next_year): train =
  2009/10-2019/20, test = 2020/21-2022/23.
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

# Display metadata for CRIME_CATEGORY_COLS, read-only and never used by the
# model. `overlap` marks columns that look like components of another column
# (SAPS publishes aggravated robbery and sexual offences as totals, with these
# as their subcategories), so the category views can say so.
CRIME_CATEGORY_META = {
    "murder": ("Murder", "Contact crime", False),
    "attempted_murder": ("Attempted murder", "Contact crime", False),
    "assault_gbh": ("Assault with intent to cause GBH", "Contact crime", False),
    "common_assault": ("Common assault", "Contact crime", False),
    "common_robbery": ("Common robbery", "Contact crime", False),
    "aggr_robbery": ("Robbery with aggravating circumstances", "Contact crime", False),
    "sexual_offences": ("Sexual offences", "Contact crime", False),
    "rape": ("Rape", "Sexual offence component", True),
    "sexual_assault": ("Sexual assault", "Sexual offence component", True),
    "attempted_sexoff": ("Attempted sexual offences", "Sexual offence component", True),
    "contact_sexoff": ("Contact sexual offences", "Sexual offence component", True),
    "carjacking": ("Carjacking", "Aggravated robbery component", True),
    "truck_hijacking": ("Truck hijacking", "Aggravated robbery component", True),
    "robbery_res": ("Robbery at residential premises", "Aggravated robbery component", True),
    "robbery_nonres": ("Robbery at non-residential premises", "Aggravated robbery component", True),
    "bank_robbery": ("Bank robbery", "Aggravated robbery component", True),
    "cash_transit_robbery": ("Cash-in-transit robbery", "Aggravated robbery component", True),
    "kidnapping": ("Kidnapping", "Contact crime", False),
    "arson": ("Arson", "Contact-related crime", False),
    "malicious_damage": ("Malicious damage to property", "Contact-related crime", False),
    "burglary_res": ("Burglary at residential premises", "Property-related crime", False),
    "burglary_nonres": ("Burglary at non-residential premises", "Property-related crime", False),
    "vehicle_theft": ("Theft of motor vehicle", "Property-related crime", False),
    "theft_from_vehicle": ("Theft out of or from motor vehicle", "Property-related crime", False),
    "stock_theft": ("Stock theft", "Property-related crime", False),
    "other_theft": ("All theft not mentioned elsewhere", "Other serious crime", False),
    "commercial_crime": ("Commercial crime", "Other serious crime", False),
    "shoplifting": ("Shoplifting", "Other serious crime", False),
    "illegal_firearms": ("Illegal possession of firearms and ammunition", "Police-detected crime", False),
    "drug_crime": ("Drug-related crime", "Police-detected crime", False),
    "dui": ("Driving under the influence", "Police-detected crime", False),
    "police_detected_sexoff": ("Sexual offences detected by police", "Police-detected crime", False),
}

# Split on the financial year being forecast (next_year), FY start years.
TRAIN_YEARS = range(2009, 2020)  # forecasts of 2009/10..2019/20
TEST_YEARS = range(2020, 2023)   # forecasts of 2020/21..2022/23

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
    full: pd.DataFrame   # every station-year row, sorted by station/year, with next_count/next_year
    train: pd.DataFrame  # rows whose next_year is in TRAIN_YEARS
    test: pd.DataFrame   # rows whose next_year is in TEST_YEARS


def load_research_panel() -> ResearchPanel:
    df = pd.read_csv(CRIME_CSV)
    df["longitude"] = pd.to_numeric(df["longitude"], errors="coerce")
    df["latitude"] = pd.to_numeric(df["latitude"], errors="coerce")
    df["crime_count"] = df[CRIME_CATEGORY_COLS].sum(axis=1)
    df["year"] = df["year"].str[:4].astype(int)  # FY start year: "2008/2009" -> 2008
    df = df.sort_values(["station", "year"]).reset_index(drop=True)
    df = _attach_province(df)

    by_station = df.groupby("station")
    df["next_count"] = by_station["crime_count"].shift(-1)
    df["next_year"] = by_station["year"].shift(-1)

    modelable = df.dropna(subset=["next_count"])
    train = modelable[modelable["next_year"].isin(TRAIN_YEARS)].reset_index(drop=True)
    test = modelable[modelable["next_year"].isin(TEST_YEARS)].reset_index(drop=True)

    return ResearchPanel(full=df, train=train, test=test)


def latest_station_rows(panel: ResearchPanel) -> pd.DataFrame:
    """One row per station: its most recent actual (station, year) record."""
    return panel.full.sort_values(["station", "year"]).groupby("station", as_index=False).tail(1)


def all_stations_next_year_frame(panel: ResearchPanel) -> pd.DataFrame:
    """One row per station: its most recent actual year, which is the model
    input for forecasting the following year. target_year is that following
    year. Used by every fleet-wide forecast (stations list, model-info,
    trends) so they all agree with /research/predict."""
    last_rows = latest_station_rows(panel).copy()
    last_rows["target_year"] = last_rows["year"] + 1
    return last_rows.reset_index(drop=True)


def next_year_prediction_inputs(panel: ResearchPanel, station: str) -> pd.DataFrame | None:
    """The single input row (the station's most recent actual year) used to
    forecast the station's next financial year, or None if unknown."""
    hist = panel.full[panel.full["station"] == station]
    if hist.empty:
        return None
    return hist.sort_values("year").tail(1).reset_index(drop=True)
