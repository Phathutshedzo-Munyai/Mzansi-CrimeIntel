"""
Derives a risk level from the regressor's own forecast -- never from a
second, separately-trained classifier. This is the population-normalised
risk logic: main.py's earlier version compared predicted_count directly
against MODELS.risk_q33/risk_q66 (raw-count thresholds), which is the
known limitation the project's research methodology flags (station size
alone would bias larger stations toward "High" risk). This module converts
the forecast to a population-normalised rate wherever a population figure
is available, and only falls back to the raw-count thresholds
(risk_q33_raw/risk_q66_raw) when a station has no population record at all
-- and says so explicitly in the returned meta, rather than silently
reusing a rate threshold for an un-normalised number.
"""

from __future__ import annotations

from app.train import LoadedModels


def resolve_risk_level(
    predicted_count: float,
    population: int | None,
    population_source: str,
    models: LoadedModels,
) -> tuple[str, dict]:
    if population is not None:
        value = predicted_count / population * 100_000
        q33, q66 = models.risk_q33, models.risk_q66
        thresholds_used = "rate"
    else:
        value = predicted_count
        q33, q66 = models.risk_q33_raw, models.risk_q66_raw
        thresholds_used = "raw_fallback"

    if value <= q33:
        risk_level = "Low"
    elif value <= q66:
        risk_level = "Medium"
    else:
        risk_level = "High"

    meta = {"population_source": population_source, "thresholds_used": thresholds_used}
    return risk_level, meta


def band(value: float, q33: float, q66: float) -> str:
    """Same banding rule, exposed standalone so the per-tree confidence
    calculation in main.py can reuse it against whichever threshold pair
    (rate or raw fallback) resolve_risk_level actually used."""
    if value <= q33:
        return "Low"
    elif value <= q66:
        return "Medium"
    return "High"
