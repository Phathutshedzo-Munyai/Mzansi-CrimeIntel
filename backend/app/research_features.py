"""
Feature encoding for the research Random Forest regressor
(models/rf_original_columns.joblib, trained in the "Final Model Training"
notebook, Features.ipynb). Kept independent of app/features.py (the
long-format DB pipeline's feature module) so the DB-backed /predict and
/retrain code paths in app/main.py are left untouched.

Design (matches the notebook exactly):
- One row = one station in one financial year (year_n = FY start year).
- Features are that year's own dataset columns: year, frequency-encoded
  local/district municipality, coordinates, and the 32 crime-category
  counts. The station name is an identifier only, never a feature.
- Target is the change in total crime to the NEXT financial year on the log
  scale: log1p(next_count) - log1p(crime_count). A forecast is turned back
  into a count with expm1(predicted_change + log1p(crime_count)).
"""

from __future__ import annotations

import numpy as np
import pandas as pd

from app.research_data import CRIME_CATEGORY_COLS, CRIME_CATEGORY_META

CATEGORICAL_COLS = ["loc_mn", "dc_mn"]
LOCATION_COLS = ["loc_mn_enc", "dc_mn_enc", "longitude", "latitude"]
FEATURE_COLS = ["year_n", *LOCATION_COLS, *CRIME_CATEGORY_COLS]
UNKNOWN_MUNICIPALITY = "unknown"

HUMAN_READABLE_FEATURE_NAMES = {
    "year_n": "Year",
    "loc_mn_enc": "Local municipality",
    "dc_mn_enc": "District municipality",
    "longitude": "Longitude",
    "latitude": "Latitude",
    **{col: CRIME_CATEGORY_META[col][0] for col in CRIME_CATEGORY_COLS},
}


def feature_group(col: str) -> str:
    if col == "year_n":
        return "Year"
    if col in LOCATION_COLS:
        return "Location"
    return "Crime types"


def fit_encoders(train_df: pd.DataFrame) -> dict[str, dict[str, float]]:
    """Frequency-encode loc_mn/dc_mn on the TRAINING rows only:
    category -> share of training rows. Unseen categories fall back to the
    smallest training share (same as the notebook's fillna(freq.min()))."""
    encoders: dict[str, dict[str, float]] = {}
    for col in CATEGORICAL_COLS:
        values = train_df[col].fillna(UNKNOWN_MUNICIPALITY)
        encoders[col] = values.value_counts(normalize=True).to_dict()
    return encoders


def encode_features(row_df: pd.DataFrame, encoders: dict[str, dict[str, float]]) -> pd.DataFrame:
    """Returns the model input frame, columns in FEATURE_COLS order. The
    regressor was fitted on a DataFrame, so names are kept to match."""
    out = pd.DataFrame(index=row_df.index)
    out["year_n"] = row_df["year"].astype(int)
    for col in CATEGORICAL_COLS:
        freq = encoders[col]
        default = min(freq.values())
        out[f"{col}_enc"] = row_df[col].fillna(UNKNOWN_MUNICIPALITY).map(freq).fillna(default).astype(float)
    # Missing coordinates stay NaN: the forest was trained with them as NaN.
    out["longitude"] = pd.to_numeric(row_df["longitude"], errors="coerce")
    out["latitude"] = pd.to_numeric(row_df["latitude"], errors="coerce")
    for col in CRIME_CATEGORY_COLS:
        out[col] = row_df[col]
    return out[FEATURE_COLS]


def change_target(df: pd.DataFrame) -> pd.Series:
    return np.log1p(df["next_count"].astype(float)) - np.log1p(df["crime_count"].astype(float))


def to_count(change: np.ndarray, df: pd.DataFrame) -> np.ndarray:
    return np.expm1(np.asarray(change) + np.log1p(df["crime_count"].astype(float).to_numpy()))
