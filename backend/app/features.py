"""
Feature engineering shared between training (app/train.py) and live
prediction (app/main.py). FEATURE_COLS is the fixed, ordered list of columns
the regressor is actually fit on -- main.py zips this list against
regressor.feature_importances_ to build the `drivers` list returned by
/predict, so this order must never change independently of train.py.

Categorical columns (station, loc_mn, dc_mn) are frequency-encoded to a
single numeric column each rather than one-hot expanded. This is a deliberate
choice: one-hot expansion would turn each station into its own column,
breaking the 1:1 pairing between FEATURE_COLS and feature_importances_ that
the /predict driver computation relies on.
"""

from __future__ import annotations

import numpy as np
import pandas as pd

FEATURE_COLS = [
    "year",
    "station_enc",
    "loc_mn_enc",
    "dc_mn_enc",
    "lat_long_imputed",
    "lag_log_crime_count",
    "lag_available",
]

CATEGORICAL_COLS = ["station", "loc_mn", "dc_mn"]


def fit_encoders(df: pd.DataFrame) -> dict[str, dict[str, float]]:
    """Frequency-encode each categorical column: category -> (occurrences /
    total rows). Unseen categories at prediction time fall back to the
    minimum observed frequency for that column via the "__default__" key,
    so a station/municipality never seen in training doesn't collapse to 0
    and dominate/vanish in the importance ranking."""
    encoders: dict[str, dict[str, float]] = {}
    n = len(df)
    for col in CATEGORICAL_COLS:
        freq = df[col].value_counts(normalize=True).to_dict()
        encoders[col] = freq
        encoders[col]["__default__"] = min(freq.values()) if freq else 1.0 / max(n, 1)
    return encoders


def encode_features(row_df: pd.DataFrame, encoders: dict[str, dict[str, float]]) -> np.ndarray:
    """Turns a raw feature row (year, station, loc_mn, dc_mn,
    lat_long_imputed, lag_log_crime_count, lag_available) into the numeric
    matrix the regressor expects, in FEATURE_COLS order."""
    out = pd.DataFrame(index=row_df.index)
    out["year"] = row_df["year"].astype(float)
    for col in CATEGORICAL_COLS:
        enc = encoders[col]
        out[f"{col}_enc"] = row_df[col].map(lambda v: enc.get(v, enc["__default__"]))
    out["lat_long_imputed"] = row_df["lat_long_imputed"].astype(float)
    out["lag_log_crime_count"] = row_df["lag_log_crime_count"].astype(float)
    out["lag_available"] = row_df["lag_available"].astype(float)
    return out[FEATURE_COLS].to_numpy()


def build_training_matrix(long_df: pd.DataFrame) -> tuple[np.ndarray, pd.Series, pd.Series, dict]:
    """Aggregates the long (station/category/year) records into one row per
    (station, financial_year) -- summed count across categories -- computes
    the lag features from each station's own prior financial_year, fits the
    categorical encoders on this aggregated set, and returns the matrix
    train_models() fits the regressor on.

    Returns (X, y_count, rate_or_nan, encoders) where rate_or_nan is
    crimes-per-100k for rows with a known population and NaN otherwise (used
    by train.py to compute the population-normalised risk thresholds)."""
    agg = (
        long_df.groupby(["station", "loc_mn", "dc_mn", "financial_year"], as_index=False)
        .agg(count=("count", "sum"), lat_long_imputed=("lat_long_imputed", "first"), population=("population", "first"))
    )
    agg["year"] = agg["financial_year"].str[:4].astype(int)
    agg = agg.sort_values(["station", "year"]).reset_index(drop=True)

    agg["prev_count"] = agg.groupby("station")["count"].shift(1)
    agg["lag_available"] = agg["prev_count"].notna().astype(float)
    agg["lag_log_crime_count"] = np.log1p(agg["prev_count"].fillna(0.0))

    encoders = fit_encoders(agg[CATEGORICAL_COLS])
    X = encode_features(agg, encoders)

    y_count = agg["count"].astype(float)
    rate = agg["count"] / agg["population"] * 100_000
    rate = rate.where(agg["population"].notna())

    return X, y_count, rate, encoders
