"""
Model training and persistence. Single Random Forest regressor, per the
project's agreed ML design -- there is no second, separately-trained
classifier anywhere in this module. Risk level is derived from the
regressor's own forecast at request time (see app/risk.py), using fixed
percentile thresholds computed once here, at training time, from the
training period's own distribution only.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor

from app.features import build_training_matrix

MODEL_DIR = Path(os.environ.get("MODEL_DIR", "./models"))
CURRENT_POINTER = MODEL_DIR / "current.txt"

# Below this fraction of training rows having a known population, the
# rate-based thresholds are still computed (there's no better alternative)
# but are flagged as low-confidence via LoadedModels.population_coverage --
# this cutoff is a starting judgment call, not a validated statistic, and
# should be revisited once real dataset coverage is known.
LOW_POPULATION_COVERAGE_THRESHOLD = 0.5

# Maps both raw pre-encoding names and FEATURE_COLS entries to display text
# for the /predict `drivers` list.
HUMAN_READABLE_FEATURE_NAMES = {
    "year": "Forecast year",
    "station_enc": "Station-level historical pattern",
    "loc_mn_enc": "Local municipality crime pattern",
    "dc_mn_enc": "District municipality crime pattern",
    "lat_long_imputed": "Station location precision",
    "lag_log_crime_count": "Recent crime trend at this station",
    "lag_available": "Prior-year data availability",
}


@dataclass
class LoadedModels:
    model_version: str
    loaded_at: str
    training_rows: int
    regressor: RandomForestRegressor
    encoders: dict
    risk_q33: float
    risk_q66: float
    # Additive fallback thresholds (not present in the original main.py
    # contract, which only reads risk_q33/risk_q66) -- used by app/risk.py
    # when a station has no population record at all, so risk can still be
    # derived from the forecast rather than the prediction failing outright.
    risk_q33_raw: float
    risk_q66_raw: float
    population_coverage: float


def train_models(long_df: pd.DataFrame) -> LoadedModels:
    X, y_count, rate, encoders = build_training_matrix(long_df)

    regressor = RandomForestRegressor(
        n_estimators=300, max_depth=None, min_samples_leaf=2, random_state=42, n_jobs=-1,
    )
    regressor.fit(X, np.log1p(y_count))

    coverage = float(rate.notna().mean()) if len(rate) else 0.0
    rate_known = rate.dropna()
    if len(rate_known) >= 2:
        risk_q33 = float(np.percentile(rate_known, 33))
        risk_q66 = float(np.percentile(rate_known, 66))
    else:
        # No population coverage at all yet -- rate thresholds degrade to the
        # raw-count thresholds until an admin uploads population data.
        risk_q33 = float(np.percentile(y_count, 33))
        risk_q66 = float(np.percentile(y_count, 66))

    risk_q33_raw = float(np.percentile(y_count, 33))
    risk_q66_raw = float(np.percentile(y_count, 66))

    return LoadedModels(
        model_version=datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S"),
        loaded_at=datetime.now(timezone.utc).isoformat(),
        training_rows=len(y_count),
        regressor=regressor,
        encoders=encoders,
        risk_q33=risk_q33,
        risk_q66=risk_q66,
        risk_q33_raw=risk_q33_raw,
        risk_q66_raw=risk_q66_raw,
        population_coverage=coverage,
    )


def save_models(models: LoadedModels) -> None:
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    path = MODEL_DIR / f"model_{models.model_version}.joblib"
    joblib.dump(models, path)
    # Plain pointer file rather than a symlink -- symlinks require elevated
    # privileges on Windows by default, which this project may be run under.
    CURRENT_POINTER.write_text(models.model_version, encoding="utf-8")


def load_models_from_disk() -> LoadedModels | None:
    if not CURRENT_POINTER.exists():
        return None
    version = CURRENT_POINTER.read_text(encoding="utf-8").strip()
    path = MODEL_DIR / f"model_{version}.joblib"
    if not path.exists():
        return None
    return joblib.load(path)
