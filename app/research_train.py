"""
Training, evaluation, and persistence for the research Random Forest
regressor. Single regressor only -- no separate classifier is trained here;
risk level is derived from the regressor's own forecast at request time.
Kept independent of app/train.py and app/risk.py (the DB-backed pipeline's
modules, which derive risk from a population-normalised rate) so those
modules and their callers in app/main.py are left untouched.

Risk basis (revised): predicted station-level crime_count directly, never a
population-normalised rate -- crime_data_with_population.csv's population
column is a municipality-year figure duplicated across every station sharing
that municipality, not a station catchment population, so dividing a single
station's forecast by it systematically misclassifies stations in
multi-station municipalities (see the risk-classification diagnosis this was
built against). q33/q66 are plain percentiles of ACTUAL station-level
crime_count from the training split only.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score

from app.research_features import CATEGORICAL_COLS, FEATURE_COLS, encode_features, fit_encoders

MODEL_PATH = Path(__file__).resolve().parent.parent / "models" / "research_model.joblib"


@dataclass
class ResearchModel:
    model_version: str
    loaded_at: str
    training_rows: int
    train_year_range: tuple[int, int]
    regressor: RandomForestRegressor
    encoders: dict
    # Risk thresholds: percentiles of ACTUAL station-level crime_count,
    # computed ONCE from the training split only (never test/future data or
    # predicted values), and fixed after training -- see classify_risk().
    risk_q33: float
    risk_q66: float
    risk_basis: str = "predicted_station_crime_count"
    test_metrics: dict | None = None


def train_research_model(train_df: pd.DataFrame) -> ResearchModel:
    """Fits encoders and the regressor on the training split ONLY (financial
    years 2009-2019). Target is log1p(crime_count); features are exactly
    [year, loc_mn_enc, dc_mn_enc, lag1, rolling_mean_3] -- no station
    feature, per the approved research design."""
    encoders = fit_encoders(train_df[CATEGORICAL_COLS])
    X = encode_features(train_df, encoders)
    y = np.log1p(train_df["crime_count"].astype(float))

    regressor = RandomForestRegressor(
        n_estimators=300, max_depth=None, min_samples_leaf=2, random_state=42, n_jobs=-1,
    )
    regressor.fit(X, y)

    # q33/q66 of ACTUAL (not predicted) station-level crime_count, training
    # split only. No population, no rate, no test/future data.
    risk_q33 = float(np.percentile(train_df["crime_count"], 33))
    risk_q66 = float(np.percentile(train_df["crime_count"], 66))

    return ResearchModel(
        model_version=datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S"),
        loaded_at=datetime.now(timezone.utc).isoformat(),
        training_rows=len(train_df),
        train_year_range=(int(train_df["year"].min()), int(train_df["year"].max())),
        regressor=regressor,
        encoders=encoders,
        risk_q33=risk_q33,
        risk_q66=risk_q66,
    )


def classify_risk(predicted_crime_count: float, q33: float, q66: float) -> str:
    """predicted crime_count < q33 -> Low; q33 <= . < q66 -> Medium;
    . >= q66 -> High. No population/rate involved."""
    if predicted_crime_count < q33:
        return "Low"
    if predicted_crime_count < q66:
        return "Medium"
    return "High"


def _metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict:
    return {
        "mae": float(mean_absolute_error(y_true, y_pred)),
        "rmse": float(mean_squared_error(y_true, y_pred) ** 0.5),
        "r2": float(r2_score(y_true, y_pred)),
    }


def evaluate_research_model(model: ResearchModel, test_df: pd.DataFrame) -> dict:
    """Evaluates on the held-out test split (financial years 2020-2022) on
    the ORIGINAL crime-count scale (expm1 of the log-space prediction), and
    reports the same naive-persistence baseline (predicted = lag1) alongside
    it for comparison -- this does not attempt to make the Random Forest
    look better than the baseline; it reports whatever the numbers are."""
    encoders = model.encoders
    X_test = encode_features(test_df, encoders)
    y_true = test_df["crime_count"].astype(float).to_numpy()

    pred_log = model.regressor.predict(X_test)
    pred_rf = np.expm1(pred_log)

    pred_persistence = test_df["lag1"].astype(float).to_numpy()

    return {
        "random_forest": _metrics(y_true, pred_rf),
        "persistence": _metrics(y_true, pred_persistence),
        "test_rows": len(test_df),
        "test_year_range": (int(test_df["year"].min()), int(test_df["year"].max())),
    }


def save_research_model(model: ResearchModel) -> None:
    MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(model, MODEL_PATH)


def load_research_model_from_disk() -> ResearchModel | None:
    if not MODEL_PATH.exists():
        return None
    return joblib.load(MODEL_PATH)
