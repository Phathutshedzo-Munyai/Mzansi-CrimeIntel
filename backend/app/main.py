"""
Mzansi CrimeIntel ML service. Called only by the Supabase edge functions
(predict, admin-retrain, model-status, admin-dataset) - see
supabase/functions/_shared/helpers.ts's getMlServiceUrl(). Endpoint shapes
below match those edge functions' expectations exactly; do not change a
response shape without updating the corresponding edge function.

Run locally:
    pip install -r requirements.txt
    cp .env.example .env   # fill in DATABASE_URL
    cd backend
    uvicorn app.main:app --port 8000 --reload
"""

from __future__ import annotations

import logging
import os
from pathlib import Path

import numpy as np
import pandas as pd
from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from app import db
from app.cleaning import clean_raw_csv
from app.features import FEATURE_COLS, encode_features
from app.risk import band as risk_band
from app.risk import resolve_risk_level
from app.train import HUMAN_READABLE_FEATURE_NAMES, LoadedModels, load_models_from_disk, save_models, train_models

# Research/demo path: reads data/crime_data_with_population.csv directly
# (see app/research_data.py) instead of the long-format DB pipeline above.
# Kept fully separate from MODELS/db so the existing DB-backed endpoints
# below are untouched -- see the project reconciliation report.
from app.research_data import (
    CRIME_CATEGORY_COLS,
    CRIME_CATEGORY_META,
    ResearchPanel,
    all_stations_next_year_frame,
    latest_station_rows,
    load_research_panel,
    next_year_prediction_inputs,
)
from app.research_features import FEATURE_COLS as RESEARCH_FEATURE_COLS
from app.research_features import HUMAN_READABLE_FEATURE_NAMES as RESEARCH_FEATURE_NAMES
from app.research_features import feature_group as research_feature_group
from app.research_train import (
    ResearchModel,
    classify_risk,
    evaluate_research_model,
    load_research_model_from_disk,
    save_research_model,
    train_research_model,
)

load_dotenv()
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("ml-service")

# Comma-separated allowed origins (CORS_ORIGINS env var) -- explicit list
# rather than "*" so production only accepts requests from the actual
# deployed frontend. Defaults to the Vite dev server's own origin so local
# development works with no .env required; set CORS_ORIGINS in the deployed
# backend's environment once the Vercel URL is known, e.g.
#   CORS_ORIGINS=http://localhost:5173,https://your-app.vercel.app
_DEFAULT_CORS_ORIGINS = "http://localhost:5173,http://127.0.0.1:5173"
CORS_ORIGINS = [
    origin.strip()
    for origin in os.environ.get("CORS_ORIGINS", _DEFAULT_CORS_ORIGINS).split(",")
    if origin.strip()
]

app = FastAPI(title="Mzansi CrimeIntel ML Service")
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
)
logger.info("CORS allowed origins: %s", CORS_ORIGINS)

MODELS: LoadedModels | None = None
EARLIEST_FINANCIAL_YEAR = "2008/09"

RESEARCH_PANEL: ResearchPanel | None = None
RESEARCH_MODEL: ResearchModel | None = None


def build_recommendation(risk_level: str, drivers: list[dict]) -> str:
    """Plain-language recommendation text shown alongside a prediction.
    Ported from the original admin-dataset edge function's TS helper so this
    still works when the frontend calls this service directly (no edge
    function in between for local dev)."""
    top = [d["feature"] for d in drivers[:3]]
    driver_text = ", ".join(top) if top else "multiple categories"

    if risk_level == "High":
        return (
            f"This station is classified as HIGH RISK. Predicted crime volume is elevated, "
            f"driven primarily by {driver_text}. Recommend immediate deployment of additional "
            f"patrol resources, targeted intelligence-led operations against the top contributing "
            f"crime categories, and daily monitoring of incident trends. Coordinate with "
            f"specialised units (e.g. VISPOL and detectives) for the identified priority crimes."
        )
    if risk_level == "Medium":
        return (
            f"This station is classified as MEDIUM RISK. Predicted crime is moderate with notable "
            f"contributions from {driver_text}. Recommend maintaining current resource levels with "
            f"focused visibility patrols in hotspot areas, weekly trend reviews, and proactive "
            f"community engagement to prevent escalation."
        )
    return (
        f"This station is classified as LOW RISK. Predicted crime volume is below the national "
        f"medium threshold, with minor contributions from {driver_text}. Recommend sustaining "
        f"baseline patrols, periodic reviews, and allocating spare capacity to support higher-risk "
        f"neighbouring stations."
    )


@app.on_event("startup")
async def on_startup() -> None:
    global MODELS, RESEARCH_PANEL, RESEARCH_MODEL
    MODELS = load_models_from_disk()
    if MODELS is None:
        logger.warning(
            "No saved model found on disk. /predict will return 503 until "
            "an admin triggers retraining (Admin -> Model & Retraining)."
        )
    else:
        logger.info("Loaded model version %s (%d training rows).", MODELS.model_version, MODELS.training_rows)

    RESEARCH_PANEL = load_research_panel()
    RESEARCH_MODEL = load_research_model_from_disk(RESEARCH_PANEL.train)
    if RESEARCH_MODEL is None:
        logger.info("No saved research model on disk -- training from data/crime_data_with_population.csv now.")
        RESEARCH_MODEL = train_research_model(RESEARCH_PANEL.train)
        save_research_model(RESEARCH_MODEL)
    # Always scored against the current panel, so the figures shown match
    # the model actually being served.
    RESEARCH_MODEL.test_metrics = evaluate_research_model(RESEARCH_MODEL, RESEARCH_PANEL.test)
    logger.info(
        "Research model version %s ready (%d training rows, years %s).",
        RESEARCH_MODEL.model_version, RESEARCH_MODEL.training_rows, RESEARCH_MODEL.train_year_range,
    )


# ---------------------------------------------------------------------------
# GET /health
# ---------------------------------------------------------------------------

@app.get("/health")
async def health():
    # NOTE: single-model design -- Mzansi CrimeIntel trains one Random
    # Forest regressor only. Risk level (Low/Medium/High) is DERIVED from
    # the regressor's own forecasted count via fixed historical percentile
    # thresholds, not predicted by a separately-trained classifier. This
    # keeps the forecast and its risk label mutually consistent by
    # construction and matches the single-regressor design decided on with
    # the project supervisor.
    return {
        "status": "ok",
        "model_version": MODELS.model_version if MODELS else "none",
        "model_loaded": MODELS is not None,
        "loaded_at": MODELS.loaded_at if MODELS else None,
    }


# ---------------------------------------------------------------------------
# POST /predict
# ---------------------------------------------------------------------------

class PredictBody(BaseModel):
    station_id: str
    station_name: str
    financial_year: str
    crime_counts: dict[str, float]
    user_id: str | None = None


@app.post("/predict")
async def predict(body: PredictBody):
    if MODELS is None:
        raise HTTPException(503, "Models not loaded yet. Trigger retraining from Admin -> Model & Retraining.")

    context = await db.fetch_station_context(body.station_id)
    if context is None:
        # Defense in depth - this used to also be checked by the calling edge
        # function before reaching us, but don't trust that blindly.
        raise HTTPException(404, f"Unknown station_id: {body.station_id}")

    year = int(body.financial_year[:4])
    baseline_total = sum(float(v) for v in body.crime_counts.values())
    lag_log_crime_count = float(np.log1p(max(baseline_total, 0)))
    lag_available = 0 if body.financial_year == EARLIEST_FINANCIAL_YEAR else 1

    row = pd.DataFrame([{
        "year": year,
        "station": context["station"],
        "loc_mn": context["loc_mn"],
        "dc_mn": context["dc_mn"],
        "lat_long_imputed": context["lat_long_imputed"],
        "lag_log_crime_count": lag_log_crime_count,
        "lag_available": lag_available,
    }])
    X = encode_features(row, MODELS.encoders)

    predicted_log = float(MODELS.regressor.predict(X)[0])
    predicted_count = float(np.expm1(predicted_log))

    # SINGLE-MODEL DESIGN: risk level is DERIVED from the regressor's own
    # forecasted count, not predicted by a separate classifier. Thresholds
    # are computed ONCE at training time from the training period's own
    # distribution only (never from data the model hasn't seen), and saved
    # alongside the model (see train.py).
    #
    # RESOLVED LIMITATION: this now converts the forecast to a
    # population-normalised rate (crimes per 100k residents) via the
    # station's population for the target financial_year wherever that's
    # available, falling back to raw-count thresholds only when a station
    # has no population record at all -- see app/risk.py. Which basis was
    # actually used is surfaced in risk_meta below rather than silently
    # assumed, since a raw-count fallback is not the same measurement as a
    # population-normalised one.
    population, population_source = await db.fetch_population(body.station_id, body.financial_year)
    risk_level, risk_meta = resolve_risk_level(predicted_count, population, population_source, MODELS)
    q33, q66 = (
        (MODELS.risk_q33, MODELS.risk_q66)
        if risk_meta["thresholds_used"] == "rate"
        else (MODELS.risk_q33_raw, MODELS.risk_q66_raw)
    )

    # Confidence: proportion of the regressor's trees whose individual
    # predictions fall in the same risk band as the ensemble's mean
    # prediction -- a simple, single-model stand-in for the old
    # classifier's predict_proba confidence score. Each tree's prediction is
    # put on the same basis (rate or raw) that risk_level itself was derived
    # from, so the agreement comparison is apples-to-apples.
    tree_preds_log = np.array([t.predict(X)[0] for t in MODELS.regressor.estimators_])
    tree_preds_count = np.expm1(tree_preds_log)
    tree_preds_value = (
        tree_preds_count / population * 100_000 if risk_meta["thresholds_used"] == "rate" else tree_preds_count
    )

    agreeing = sum(1 for v in tree_preds_value if risk_band(v, q33, q66) == risk_level)
    confidence = float(agreeing / len(tree_preds_value) * 100)

    # Global feature importance (computed once at training time, not
    # per-request) replaces the old per-prediction SHAP explanation. This
    # matches the notebook's approach (scikit-learn's built-in
    # feature_importances_) and is far cheaper to compute at request time.
    driver_pairs = list(zip(FEATURE_COLS, MODELS.regressor.feature_importances_))
    driver_pairs.sort(key=lambda p: p[1], reverse=True)
    drivers = [
        {"feature": HUMAN_READABLE_FEATURE_NAMES.get(name, name), "contribution": float(value)}
        for name, value in driver_pairs[:8]
    ]
    recommendation = build_recommendation(risk_level, drivers)

    # Persist. body.user_id is set by the predict edge function from the
    # caller's verified JWT (see supabase/functions/predict), not trusted
    # client input -- this service itself does no auth of its own.
    try:
        await db.insert_prediction_history(
            body.station_id, body.financial_year, body.crime_counts,
            predicted_count, risk_level, confidence, drivers, recommendation, body.user_id,
        )
        await db.upsert_prediction(
            body.station_id, body.financial_year,
            predicted_count, risk_level, confidence, drivers, recommendation, body.user_id,
        )
        await db.insert_audit_log(
            body.user_id, "prediction", body.station_name,
            {"financial_year": body.financial_year, "risk_level": risk_level, **risk_meta},
        )
    except Exception:  # noqa: BLE001 - don't fail the prediction if logging fails
        logger.exception("Failed to persist prediction/audit log")

    return {
        "predicted_count": predicted_count,
        "risk_level": risk_level,
        "confidence": confidence,
        "drivers": drivers,
        "recommendation": recommendation,
        # Additive field, not part of the original frozen contract: lets the
        # UI show whether this risk level came from a population-normalised
        # rate or the raw-count fallback (see app/risk.py). Every existing
        # field above is unchanged so current callers keep working.
        "risk_meta": risk_meta,
    }


# ---------------------------------------------------------------------------
# POST /retrain
# ---------------------------------------------------------------------------

@app.post("/retrain")
async def retrain(user_id: str | None = None):
    global MODELS
    long_df = await db.fetch_long_crime_records()
    if long_df.empty:
        raise HTTPException(400, "No crime_records in the database yet - upload a dataset first.")

    try:
        new_models = train_models(long_df)
    except Exception as exc:  # noqa: BLE001 - surface the real cause to the admin UI
        logger.exception("Retrain failed")
        raise HTTPException(500, f"Training failed: {exc}") from exc

    save_models(new_models)
    MODELS = new_models
    message = (
        f"Retraining complete. Trained on {new_models.training_rows} station-year records. "
        f"Model version {new_models.model_version}."
    )

    try:
        await db.insert_audit_log(user_id, "retrain", "ml_service", {"message": message})
    except Exception:  # noqa: BLE001
        logger.exception("Failed to write retrain audit log")

    return {"message": message}


# ---------------------------------------------------------------------------
# POST /ingest-dataset
# ---------------------------------------------------------------------------

@app.post("/ingest-dataset")
async def ingest_dataset(file: UploadFile = File(...), user_id: str | None = Form(None)):
    upload_id: str | None = None
    try:
        upload_id = await db.create_dataset_upload(file.filename or "upload.csv", user_id)
    except Exception:  # noqa: BLE001 - don't block ingestion if this bookkeeping fails
        logger.exception("Failed to create dataset_uploads row")

    raw_bytes = await file.read()
    try:
        result = clean_raw_csv(raw_bytes)
        if result.long_df.empty:
            raise ValueError("No usable rows found in the uploaded CSV.")
        summary = await db.ingest_clean_dataset(result)
    except Exception as exc:  # noqa: BLE001
        logger.exception("Dataset ingestion failed")
        if upload_id:
            await db.update_dataset_upload(upload_id, "failed", None)
        raise HTTPException(400, f"Could not parse/clean the uploaded CSV: {exc}") from exc

    if upload_id:
        await db.update_dataset_upload(upload_id, "processed", summary["rows"])
    try:
        await db.insert_audit_log(user_id, "dataset_upload", file.filename or "upload.csv", summary)
    except Exception:  # noqa: BLE001
        logger.exception("Failed to write dataset_upload audit log")

    return summary


# ---------------------------------------------------------------------------
# Research/demo endpoints -- read data/crime_data_with_population.csv
# directly via app/research_data.py, entirely separate from the DB-backed
# endpoints above. Single Random Forest regressor; risk is derived from its
# forecast (app/risk.py, reused unchanged), never a second classifier.
# ---------------------------------------------------------------------------

def _require_research_ready() -> None:
    if RESEARCH_PANEL is None or RESEARCH_MODEL is None:
        raise HTTPException(503, "Research model not ready yet.")


# Fixed, risk-tier-only text -- decision support, not an automated policing
# instruction. Never customised per station beyond which tier it falls in.
RECOMMENDED_ATTENTION = {
    "Low": "The forecast is within the historical range for lower-volume stations. Standard monitoring is appropriate.",
    "Medium": "The forecast is within the historical range associated with closer monitoring. This station may warrant "
               "closer monitoring and further review.",
    "High": "The forecast is above the historical threshold used to identify stations with relatively high expected "
            "crime volumes. This station may warrant closer monitoring and further review.",
}


@app.get("/research/stations")
async def research_list_stations():
    _require_research_ready()
    latest = latest_station_rows(RESEARCH_PANEL).set_index("station")

    # Batch forecast + risk_level for every station in one vectorised pass
    # (same classify_risk() used by /research/predict and /research/model-info)
    # so the map/list can colour every station without 1,151 separate calls.
    frame = all_stations_next_year_frame(RESEARCH_PANEL)
    preds = RESEARCH_MODEL.forecast(frame)
    risk_by_station = {
        st: (float(p), classify_risk(p, RESEARCH_MODEL.risk_q33, RESEARCH_MODEL.risk_q66))
        for st, p in zip(frame["station"], preds)
    }

    rows = []
    for station in sorted(latest.index):
        r = latest.loc[station]
        predicted_crime_count, risk_level = risk_by_station.get(station, (None, None))
        rows.append({
            "station": station,
            "loc_mn": None if pd.isna(r["loc_mn"]) else r["loc_mn"],
            "dc_mn": None if pd.isna(r["dc_mn"]) else r["dc_mn"],
            "province": None if pd.isna(r["province"]) else r["province"],
            "latitude": None if pd.isna(r["latitude"]) else float(r["latitude"]),
            "longitude": None if pd.isna(r["longitude"]) else float(r["longitude"]),
            "latest_year": int(r["year"]),
            "latest_crime_count": float(r["crime_count"]),
            "latest_population": None if pd.isna(r["population"]) else float(r["population"]),
            "latest_crime_rate_per_100k": None if pd.isna(r["crime_rate_per_100k"]) else float(r["crime_rate_per_100k"]),
            "predicted_crime_count": predicted_crime_count,
            "risk_level": risk_level,
        })
    return {"stations": rows}


@app.get("/research/stations/{station}/history")
async def research_station_history(station: str):
    _require_research_ready()
    hist = RESEARCH_PANEL.full[RESEARCH_PANEL.full["station"] == station].sort_values("year")
    if hist.empty:
        raise HTTPException(404, f"Unknown station: {station}")
    last = hist.iloc[-1]
    years = [
        {
            "financial_year": f"{int(row['year'])}/{int(row['year']) + 1}",
            "crime_count": float(row["crime_count"]),
            "population": None if pd.isna(row["population"]) else float(row["population"]),
            "crime_rate_per_100k": None if pd.isna(row["crime_rate_per_100k"]) else float(row["crime_rate_per_100k"]),
        }
        for _, row in hist.iterrows()
    ]
    return {
        "station": station,
        "loc_mn": None if pd.isna(last["loc_mn"]) else last["loc_mn"],
        "dc_mn": None if pd.isna(last["dc_mn"]) else last["dc_mn"],
        "province": None if pd.isna(last["province"]) else last["province"],
        "history": years,
    }


class ResearchPredictBody(BaseModel):
    station: str


@app.post("/research/predict")
async def research_predict(body: ResearchPredictBody):
    _require_research_ready()
    row = next_year_prediction_inputs(RESEARCH_PANEL, body.station)
    if row is None:
        raise HTTPException(404, f"Unknown station: {body.station}")
    last = row.iloc[0]
    last_year = int(last["year"])
    last_count = float(last["crime_count"])

    predicted_crime_count = float(RESEARCH_MODEL.forecast(row)[0])

    # Risk basis: forecast station-level crime count against q33/q66 from
    # ACTUAL next-year counts in the training rows only. No population/rate.
    risk_level = classify_risk(predicted_crime_count, RESEARCH_MODEL.risk_q33, RESEARCH_MODEL.risk_q66)

    # Population/rate kept as informational fields only -- never fed into
    # the risk decision above.
    population = None if pd.isna(last["population"]) else float(last["population"])
    population_source = "carried_forward" if population is not None else "none"
    predicted_crime_rate_per_100k = (predicted_crime_count / population * 100_000) if population else None

    driver_pairs = list(zip(RESEARCH_FEATURE_COLS, RESEARCH_MODEL.regressor.feature_importances_))
    driver_pairs.sort(key=lambda p: p[1], reverse=True)
    drivers = [
        {
            "feature": RESEARCH_FEATURE_NAMES.get(name, name),
            "key": name,
            "group": research_feature_group(name),
            "contribution": float(value),
        }
        for name, value in driver_pairs
    ]

    def _clean(v):
        return None if pd.isna(v) else v

    return {
        "station": body.station,
        "loc_mn": _clean(last["loc_mn"]),
        "dc_mn": _clean(last["dc_mn"]),
        "province": _clean(last["province"]),
        "target_financial_year": f"{last_year + 1}/{last_year + 2}",
        "last_actual_financial_year": f"{last_year}/{last_year + 1}",
        "last_actual_crime_count": last_count,
        "predicted_crime_count": predicted_crime_count,
        "risk_level": risk_level,
        "risk_basis": RESEARCH_MODEL.risk_basis,
        "q33": RESEARCH_MODEL.risk_q33,
        "q66": RESEARCH_MODEL.risk_q66,
        "recommended_attention": RECOMMENDED_ATTENTION[risk_level],
        "drivers": drivers,
        "info": {
            # Informational only -- not used in the risk decision above.
            "population_used": population,
            "population_source": population_source,
            "predicted_crime_rate_per_100k": predicted_crime_rate_per_100k,
            "base_financial_year": f"{last_year}/{last_year + 1}",
            "base_crime_count": last_count,
            "predicted_change_pct": (predicted_crime_count / last_count - 1) * 100 if last_count else None,
        },
    }


@app.get("/research/model-info")
async def research_model_info():
    _require_research_ready()

    frame = all_stations_next_year_frame(RESEARCH_PANEL)
    preds = RESEARCH_MODEL.forecast(frame)
    levels = [classify_risk(p, RESEARCH_MODEL.risk_q33, RESEARCH_MODEL.risk_q66) for p in preds]
    n = len(levels)
    counts = {lvl: levels.count(lvl) for lvl in ("Low", "Medium", "High")}
    distribution = {
        lvl: {"count": counts[lvl], "percentage": round(counts[lvl] / n * 100, 2) if n else 0.0}
        for lvl in ("Low", "Medium", "High")
    }

    return {
        "model_version": RESEARCH_MODEL.model_version,
        "loaded_at": RESEARCH_MODEL.loaded_at,
        "training_rows": RESEARCH_MODEL.training_rows,
        "train_year_range": RESEARCH_MODEL.train_year_range,
        "feature_cols": RESEARCH_FEATURE_COLS,
        "target": RESEARCH_MODEL.target,
        "risk_basis": RESEARCH_MODEL.risk_basis,
        "risk_thresholds": {
            "q33": RESEARCH_MODEL.risk_q33,
            "q66": RESEARCH_MODEL.risk_q66,
            "computed_from": (
                f"ACTUAL next-year station crime counts in the training rows only "
                f"(forecast years {RESEARCH_MODEL.train_year_range[0]}-{RESEARCH_MODEL.train_year_range[1]}, "
                f"{RESEARCH_MODEL.training_rows} rows) -- never test years or predicted values."
            ),
        },
        "risk_distribution": distribution,
        "risk_distribution_stations": n,
        "test_metrics": RESEARCH_MODEL.test_metrics,
    }


def _research_scope(province: str | None, station: str | None) -> pd.DataFrame:
    """Panel rows for a whole-country, province or station view. 404s on an
    unknown name rather than returning an empty series the UI could misread
    as zero crime."""
    df = RESEARCH_PANEL.full
    if station:
        df = df[df["station"] == station]
        if df.empty:
            raise HTTPException(404, f"Unknown station: {station}")
    elif province:
        df = df[df["province"] == province]
        if df.empty:
            raise HTTPException(404, f"Unknown province: {province}")
    return df


@app.get("/research/trends")
async def research_trends(province: str | None = None, station: str | None = None):
    """Recorded totals per financial year, plus the model's predictions for the
    held-out test years (each made from that year's actual lag features, so
    these are one-year-ahead tests, not a multi-year forecast) and the single
    next-year forecast. Read-only: nothing here retrains or alters the model."""
    _require_research_ready()
    scope = _research_scope(province, station)
    names = set(scope["station"])

    recorded = scope.groupby("year")["crime_count"].sum()

    # Test rows are keyed by the year being forecast (next_year).
    test = RESEARCH_PANEL.test[RESEARCH_PANEL.test["station"].isin(names)]
    target_years = test["next_year"].astype(int).to_numpy()
    predicted = pd.Series(RESEARCH_MODEL.forecast(test), index=target_years).groupby(level=0).sum()

    frame = all_stations_next_year_frame(RESEARCH_PANEL)
    frame = frame[frame["station"].isin(names)]
    forecast = RESEARCH_MODEL.forecast(frame)
    target_year = int(frame["target_year"].iloc[0])

    return {
        "years": [
            {
                "financial_year": f"{year}/{year + 1}",
                "recorded": float(recorded[year]),
                "test_predicted": float(predicted[year]) if year in predicted.index else None,
            }
            for year in recorded.index.astype(int)
        ],
        "forecast": {"financial_year": f"{target_year}/{target_year + 1}", "value": float(forecast.sum())},
    }


@app.get("/research/categories")
async def research_categories(province: str | None = None, station: str | None = None):
    """Recorded counts per crime category and financial year. Historical
    observations only -- the model uses these categories as inputs but
    forecasts total crime_count only, with no per-category output."""
    _require_research_ready()
    by_year = _research_scope(province, station).groupby("year")[CRIME_CATEGORY_COLS].sum().sort_index()
    return {
        "financial_years": [f"{y}/{y + 1}" for y in by_year.index.astype(int)],
        "categories": [
            {
                "key": col,
                "label": CRIME_CATEGORY_META[col][0],
                "group": CRIME_CATEGORY_META[col][1],
                "overlap": CRIME_CATEGORY_META[col][2],
                "counts": [float(v) for v in by_year[col]],
            }
            for col in CRIME_CATEGORY_COLS
        ],
    }


@app.get("/research/dataset")
async def research_dataset():
    """Facts about the loaded dataset, counted from it rather than restated."""
    _require_research_ready()
    full = RESEARCH_PANEL.full
    latest = latest_station_rows(RESEARCH_PANEL)
    years = sorted(full["year"].astype(int).unique())
    return {
        "rows": len(full),
        "stations": int(full["station"].nunique()),
        "first_financial_year": f"{years[0]}/{years[0] + 1}",
        "last_financial_year": f"{years[-1]}/{years[-1] + 1}",
        "financial_years": len(years),
        "category_columns": len(CRIME_CATEGORY_COLS),
        "training_rows": len(RESEARCH_PANEL.train),
        "test_rows": len(RESEARCH_PANEL.test),
        "stations_missing_coordinates": int(latest[["latitude", "longitude"]].isna().any(axis=1).sum()),
        "stations_missing_province": int(latest["province"].isna().sum()),
    }


# Minimal standalone demo dashboard (vanilla JS, no build step) -- kept as a
# lightweight fallback alongside the real React frontend below.
app.mount("/demo", StaticFiles(directory=str(Path(__file__).resolve().parent / "static"), html=True), name="demo")

# The built React frontend (`npm run build` -> dist/), served by this same
# process so one deployed service covers both the API and the UI -- no
# separate frontend host, no CORS to configure in production. Mounted at "/"
# and LAST so it never shadows the API routes above (Starlette tries routes
# in registration order; the more specific @app.get/@app.post routes already
# registered win before falling through to this catch-all). Guarded by an
# existence check so `uvicorn app.main:app --reload` still works locally
# without running `npm run build` first.
_DIST_DIR = Path(__file__).resolve().parent.parent.parent / "frontend" / "dist"
if _DIST_DIR.is_dir():
    app.mount("/", StaticFiles(directory=str(_DIST_DIR), html=True), name="frontend")
else:
    logger.warning("frontend/dist/ not found -- run `npm run build` in frontend/ to serve the React frontend from this service.")
