"""
Feature encoding for the research Random Forest regressor. Kept independent
of app/features.py (the long-format DB pipeline's feature module) rather than
modified in place, so the existing DB-backed /predict and /retrain code paths
in app/main.py are left completely untouched -- see the project
reconciliation report and the "do not rewrite the ingestion architecture"
instruction this was built against.

FEATURE_COLS is the fixed, ordered list the regressor is fit on. Station is
deliberately NOT a column here -- it is only ever used as a groupby key in
app/research_data.py when building lag1/rolling_mean_3, never encoded or
passed to the model, per the approved research design.
"""

from __future__ import annotations

import numpy as np
import pandas as pd

FEATURE_COLS = ["year", "loc_mn_enc", "dc_mn_enc", "lag1", "rolling_mean_3"]
CATEGORICAL_COLS = ["loc_mn", "dc_mn"]

HUMAN_READABLE_FEATURE_NAMES = {
    "year": "Forecast year",
    "loc_mn_enc": "Local municipality crime pattern",
    "dc_mn_enc": "District municipality crime pattern",
    "lag1": "Prior-year crime count",
    "rolling_mean_3": "3-year rolling average crime count",
}


def fit_encoders(train_df: pd.DataFrame) -> dict[str, dict[str, float]]:
    """Frequency-encode loc_mn/dc_mn: category -> (occurrences / total rows).
    MUST be called on the training split only (see app/research_train.py) --
    fitting on the full panel would leak test-period category frequencies
    into the training features. Unseen categories at test/predict time fall
    back to the minimum observed training frequency via "__default__"."""
    encoders: dict[str, dict[str, float]] = {}
    n = len(train_df)
    for col in CATEGORICAL_COLS:
        freq = train_df[col].value_counts(normalize=True).to_dict()
        encoders[col] = freq
        encoders[col]["__default__"] = min(freq.values()) if freq else 1.0 / max(n, 1)
    return encoders


def encode_features(row_df: pd.DataFrame, encoders: dict[str, dict[str, float]]) -> np.ndarray:
    out = pd.DataFrame(index=row_df.index)
    out["year"] = row_df["year"].astype(float)
    for col in CATEGORICAL_COLS:
        enc = encoders[col]
        out[f"{col}_enc"] = row_df[col].map(lambda v: enc.get(v, enc["__default__"]))
    out["lag1"] = row_df["lag1"].astype(float)
    out["rolling_mean_3"] = row_df["rolling_mean_3"].astype(float)
    return out[FEATURE_COLS].to_numpy()
