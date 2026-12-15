"""
Loading, evaluation and (fallback) training for the research Random Forest
regressor. Single regressor only -- risk level is derived from its own
forecast at request time. Kept independent of app/train.py and app/risk.py
(the DB-backed pipeline's modules).

The served model is models/rf_original_columns.joblib, the artifact saved by
the "Final Model Training" notebook (Features.ipynb), a dict:
    {"model", "features", "encoders", "q33", "q66", "train_start", "target"}
train_research_model() reproduces that notebook's recipe exactly, so the app
can rebuild an equivalent model if the file is missing.

Risk basis: forecast station-level crime count against q33/q66, the 33rd and
66th percentiles of ACTUAL next-year crime counts in the training rows only.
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

from app.research_features import FEATURE_COLS, change_target, encode_features, fit_encoders, to_count

MODEL_PATH = Path(__file__).resolve().parent.parent / "models" / "rf_original_columns.joblib"
TARGET_DESCRIPTION = "log1p(next_count) - log1p(crime_count)"


@dataclass
class ResearchModel:
    model_version: str
    loaded_at: str
    training_rows: int
    train_year_range: tuple[int, int]  # financial years FORECAST in training (FY start years)
    regressor: RandomForestRegressor
    encoders: dict
    risk_q33: float
    risk_q66: float
    risk_basis: str = "predicted_station_crime_count"
    target: str = TARGET_DESCRIPTION
    test_metrics: dict | None = None

    def forecast(self, rows: pd.DataFrame) -> np.ndarray:
        """Next-year crime count for each input row (a station's year t
        figures -> forecast for year t+1)."""
        if rows.empty:
            return np.array([], dtype=float)
        change = self.regressor.predict(encode_features(rows, self.encoders))
        return to_count(change, rows)


def new_rf() -> RandomForestRegressor:
    return RandomForestRegressor(n_estimators=100, min_samples_leaf=2, random_state=42, n_jobs=-1)


def _year_range(train_df: pd.DataFrame) -> tuple[int, int]:
    return int(train_df["next_year"].min()), int(train_df["next_year"].max())


def train_research_model(train_df: pd.DataFrame) -> ResearchModel:
    """Same recipe as the notebook: encoders and thresholds from the training
    rows only, target = log change to next year's total."""
    encoders = fit_encoders(train_df)
    regressor = new_rf().fit(encode_features(train_df, encoders), change_target(train_df))
    now = datetime.now(timezone.utc)
    return ResearchModel(
        model_version=now.strftime("%Y%m%d-%H%M%S"),
        loaded_at=now.isoformat(),
        training_rows=len(train_df),
        train_year_range=_year_range(train_df),
        regressor=regressor,
        encoders=encoders,
        risk_q33=float(np.percentile(train_df["next_count"], 33)),
        risk_q66=float(np.percentile(train_df["next_count"], 66)),
    )


def classify_risk(predicted_crime_count: float, q33: float, q66: float) -> str:
    """predicted < q33 -> Low; q33 <= . < q66 -> Medium; . >= q66 -> High."""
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
    """Held-out test rows (forecasts of 2020/21-2022/23) on the count scale."""
    y_true = test_df["next_count"].astype(float).to_numpy()
    return {
        "random_forest": _metrics(y_true, model.forecast(test_df)),
        "test_rows": len(test_df),
        "test_year_range": _year_range(test_df),
    }


def save_research_model(model: ResearchModel) -> None:
    """Writes the same dict layout the notebook saves."""
    MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(
        {
            "model": model.regressor,
            "features": FEATURE_COLS,
            "encoders": model.encoders,
            "q33": model.risk_q33,
            "q66": model.risk_q66,
            "train_start": model.train_year_range[0],
            "target": model.target,
        },
        MODEL_PATH,
    )


def load_research_model_from_disk(train_df: pd.DataFrame) -> ResearchModel | None:
    """Loads the notebook's artifact. train_df is only used to report the
    training row count/years the artifact was fitted on (it stores
    train_start, and the split is fixed)."""
    if not MODEL_PATH.exists():
        return None
    saved = joblib.load(MODEL_PATH)
    if list(saved["features"]) != FEATURE_COLS:
        raise ValueError(
            f"{MODEL_PATH.name} was trained on different features than app/research_features.py expects: "
            f"{saved['features']}"
        )
    train_rows = train_df[train_df["next_year"] >= int(saved["train_start"])]
    # Copying the file keeps its modified time, i.e. when the notebook saved it.
    modified = datetime.fromtimestamp(MODEL_PATH.stat().st_mtime, timezone.utc)
    return ResearchModel(
        model_version=f"rf_original_columns {modified.strftime('%Y%m%d-%H%M%S')}",
        # The UI shows this as "last trained": use when the notebook saved it.
        loaded_at=modified.isoformat(),
        training_rows=len(train_rows),
        train_year_range=_year_range(train_rows),
        regressor=saved["model"],
        encoders=saved["encoders"],
        risk_q33=float(saved["q33"]),
        risk_q66=float(saved["q66"]),
        target=saved.get("target", TARGET_DESCRIPTION),
    )
