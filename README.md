# Mzansi CrimeIntel

Crime analysis and forecasting for South African police stations. A single Random Forest
regressor forecasts station-level `crime_count` from historical patterns (see
`app/research_train.py` / `app/research_data.py` for the research methodology); risk level
(Low/Medium/High) is derived from that forecast against fixed, training-only thresholds.

## Repository layout

```
backend/    FastAPI API + ML model (app/, data/, models/, scripts/, supabase/, requirements.txt)
frontend/   React + TypeScript + Vite app (src/, dist/, package.json)
```

## Architecture

```
Vercel
  |  React + TypeScript + Vite (frontend/src/, built to frontend/dist/)
  v
FastAPI  (backend/app/main.py)
  |  /research/* endpoints
  v
Random Forest research model (app/research_train.py, app/research_data.py)
  reads data/crime_data_with_population.csv directly
```

The frontend and backend are deployed **separately**: Vercel serves the built React app,
and calls the FastAPI backend over HTTPS via `VITE_API_BASE_URL`. FastAPI's CORS is
restricted to explicit allowed origins (`CORS_ORIGINS`), never `*`, in production.

Note: `app/main.py` also has a legacy long-format, Supabase/Postgres-backed data path
(`/predict`, `/retrain`, `/ingest-dataset`, `app/db.py`, `supabase/`) from an earlier phase
of this project. It's left in place and untouched, but is dormant — no database is
provisioned, and the deployed frontend only calls the `/research/*` endpoints described
above.

## Local development

1. Create and activate a Python virtual environment, then install backend dependencies:
   ```
   python -m venv .venv
   .venv/Scripts/activate        # Windows
   pip install -r backend/requirements.txt
   ```
2. Install frontend dependencies:
   ```
   cd frontend
   npm install
   ```
3. Configure environment variables: copy `backend/.env.example` to `backend/.env` and
   `frontend/.env.example` to `frontend/.env`, and set whatever's relevant. For local development, `.env` can stay empty/unset — both the
   backend's `CORS_ORIGINS` and the frontend's `VITE_API_BASE_URL` already default to
   the right local values with nothing configured (see below).
4. Start FastAPI (from `backend/`):
   ```
   cd backend
   uvicorn app.main:app --port 8000 --reload
   ```
5. Start the Vite dev server (from `frontend/`):
   ```
   cd frontend
   npm run dev
   ```
6. Open `http://localhost:5173`.

## Environment variables

Names only -- see `backend/.env.example` and `frontend/.env.example` for details. Never commit real values.

| Variable | Used by | Purpose |
|---|---|---|
| `VITE_API_BASE_URL` | frontend | Backend URL the frontend calls. Leave empty locally (the Vite dev server proxies `/research/*` to `http://127.0.0.1:8000`); **required** in Vercel, set to the deployed FastAPI URL. |
| `CORS_ORIGINS` | backend | Comma-separated allowed origins. Empty locally (defaults to `http://localhost:5173`); set to include the Vercel domain in production. |
| `DATABASE_URL` | backend | Only needed by the dormant legacy DB-backed endpoints. Not required for `/research/*`. |
| `MODEL_DIR` | backend | Only used by the legacy DB-backed training path. |
| `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` | frontend | Only used by the unused legacy Supabase data layer (`src/lib/api.ts`). |

## Data and model files

- `backend/data/*.csv` are tracked in git (a few MB total) and required at runtime.
- `backend/models/research_model.joblib` is **not** committed (~117MB, gitignored). The backend
  trains it automatically at startup if it isn't already on disk (a few seconds, from
  `data/crime_data_with_population.csv`) -- no persistent disk is required on the
  deployment host.

## Production deployment

- The GitHub repository is private.
- The frontend deploys to Vercel (Framework preset: Vite; root directory: `frontend`;
  build command: `npm run build`; output directory: `dist`). `frontend/vercel.json` adds the SPA
  rewrite React Router needs so routes like `/stations` don't 404 on direct load.
- FastAPI deploys separately (see `render.yaml`, which sets `rootDir: backend`) -- Vercel does not host the Python
  backend.
- Vercel talks to FastAPI over `VITE_API_BASE_URL`, configured in the Vercel project's
  environment variables once the backend has a live URL.
- FastAPI's CORS allows exactly the Vercel origin (and `localhost:5173` for local dev)
  via `CORS_ORIGINS`, never a wildcard.
- Pushing to the main branch triggers a Vercel deployment automatically once the GitHub
  repo is connected (and, separately, a Render deployment if auto-deploy is enabled
  there too).

This describes the intended deployment; as of this commit the project has not yet been
pushed to GitHub or connected to Vercel/Render.
