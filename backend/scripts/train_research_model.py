"""
Retrains the research Random Forest regressor from data/crime_data_with_population.csv
with the same recipe as the "Final Model Training" notebook (Features.ipynb), and
saves it to models/rf_original_columns.joblib.

WARNING: this OVERWRITES the model file copied from the notebook. Only run it if
you want the app to serve a model retrained with this environment's scikit-learn.

Run from the project root:
    cd backend && ../.venv/Scripts/python.exe scripts/train_research_model.py
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.research_data import load_research_panel
from app.research_train import evaluate_research_model, save_research_model, train_research_model


def main() -> None:
    panel = load_research_panel()
    print(f"Full panel:  {len(panel.full)} station-year rows, {panel.full['station'].nunique()} stations")
    print(f"Train split: {len(panel.train)} rows, years {panel.train['year'].min()}-{panel.train['year'].max()}")
    print(f"Test split:  {len(panel.test)} rows, years {panel.test['year'].min()}-{panel.test['year'].max()}")

    missing_province = panel.full["province"].isna().sum()
    print(f"Rows with no resolved province: {missing_province} / {len(panel.full)}")

    model = train_research_model(panel.train)
    metrics = evaluate_research_model(model, panel.test)
    model.test_metrics = metrics

    print("\n--- Held-out test evaluation (forecasts of 2020/21-2022/23) ---")
    r = metrics["random_forest"]
    print(f"Random Forest: MAE={r['mae']:.2f}  RMSE={r['rmse']:.2f}  R2={r['r2']:.4f}")

    save_research_model(model)
    print(f"\nSaved model version {model.model_version} -> models/rf_original_columns.joblib")


if __name__ == "__main__":
    main()
