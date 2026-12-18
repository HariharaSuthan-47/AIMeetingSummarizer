# AI Meeting Summarizer

Turns meeting recordings into a transcript with speaker labels, a summary, decisions and action items, and a downloadable PDF report.

Thoorigai Infotech Academy internship project (10 days).

## Stack

React, Python FastAPI, Whisper (speech-to-text), a speaker diarization service, Gemini API, Supabase, ReportLab (PDF).

## Team

- Vignesh Waran: frontend
- HariharaSuthan: backend API, database, Gemini summary
- Lingam Moorthi: PDF reports
- Parthiban: audio, Whisper, diarization

## How we work

- Tasks are on the project board (Project 5 in the Thoorigai-Infotech-Academy organisation).
- Work on a branch, open a pull request with "Closes #issue", and ask your lead to review.
- Never push API keys, .env files, real recordings or private data.

## Setup

Setup steps and screenshots will be added here by the team.

### Supabase database setup

1. Create a Supabase project.
2. Open **SQL Editor** and run `supabase/migrations/20261212000000_initial_meetmind_schema.sql`.
3. Set `SUPABASE_URL` and `SUPABASE_KEY` in `.env`. For the FastAPI backend, prefer a service-role key on the server only; never expose it in the React app.
4. Optionally set `SUPABASE_DEFAULT_USER_ID` to an existing auth user UUID. Without it, the backend tries to resolve the first auth user.
5. Run `python -m pytest test_supabase.py -v` to verify that all required tables are reachable.

The migration creates user-scoped tables for meetings, audio chunks, transcripts, bookmarks, summaries, action items, documents, document summaries, reports, and profiles. It also enables RLS and creates private `meeting-audio` and `meetmind-documents` storage buckets.

## Project structure

- `frontend/` contains the React + Vite application and its npm dependencies.
- `backend/` contains the FastAPI package, Python virtual environment, and
  backend requirements.
- Root `.env` and `.env.example` are shared by the local launch scripts.

## React frontend

From the repository root, install dependencies with `npm --prefix frontend install`.
Run `npm --prefix frontend run dev` for the development server, or
`npm --prefix frontend run build` for a production build.

## FastAPI backend

Use `python start_dev.py` from the repository root to start the backend. The
launcher imports `backend.app.main:app` and uses the root `.env` file.

## Vercel frontend + Railway backend

This deployment uses Vercel for the React frontend and Railway for the
persistent FastAPI backend. Railway supports the backend WebSocket and long-running
processing workflows that Vercel serverless functions do not reliably support.

### 1. Prepare Supabase

1. Create a Supabase project.
2. Run `supabase/migrations/20261212000000_initial_meetmind_schema.sql` in the
   Supabase SQL Editor.
3. In **Project Settings → API**, copy the project URL, anon/public key, and
   service-role key.
4. Keep the service-role key private; it is only used by the Railway backend.

### 2. Deploy the backend to Railway

1. Create a new project in Railway and deploy this Git repository.
2. Set the service **Root Directory** to `backend`.
3. Railway uses `backend/railway.json` for the build and start commands.
4. Add these variables in **Railway → Variables**:

   - `SUPABASE_URL=https://<project>.supabase.co`
   - `SUPABASE_KEY=<supabase-service-role-key>`
   - `GEMINI_API_KEY=<gemini-key>`
   - `CORS_ORIGINS=https://<frontend-project>.vercel.app`
   - `APP_ENV=production`
   - `ENVIRONMENT=production`
   - `ENABLE_DIARIZATION=false`
   - `MAX_UPLOAD_MB=50`

5. Generate a public Railway domain under **Settings → Networking**.
6. Deploy the service and verify:

   `https://<railway-domain>/api/v1/health`

The Railway start command is:

```text
uvicorn api.index:app --host 0.0.0.0 --port $PORT
```

The backend uses `backend/requirements.txt` and the persistent process is
configured by `backend/railway.json`.

### 3. Deploy the frontend to Vercel

1. Create a separate Vercel project from the same Git repository.
2. Set the Vercel **Root Directory** to `frontend`.
3. Use these build settings:

   - Framework Preset: Vite
   - Build Command: `npm run build`
   - Output Directory: `dist`

4. Add these variables in **Vercel → Settings → Environment Variables**:

   - `VITE_API_BASE_URL=https://<railway-domain>/api/v1`
   - `VITE_SUPABASE_URL=https://<project>.supabase.co`
   - `VITE_SUPABASE_ANON_KEY=<supabase-anon-key>`

5. Deploy the frontend project. The frontend URL will be similar to:

   `https://<frontend-project>.vercel.app`

The frontend uses `frontend/vercel.json` for SPA rewrites.

### 4. Finish CORS and Supabase URLs

1. In Railway, change `CORS_ORIGINS` to the exact frontend URL:

   `https://<frontend-project>.vercel.app`

2. Redeploy the Railway backend.
3. In Supabase, set **Authentication → URL Configuration → Site URL** to the
   frontend URL.
4. Add `https://<frontend-project>.vercel.app/**` to **Redirect URLs**.
5. Redeploy the Vercel frontend if its environment variables changed.

For custom domains, use comma-separated exact origins in `CORS_ORIGINS`.

### 5. Verify the deployment

Test the backend health endpoint, then open the frontend and verify:

- Supabase login or anonymous authentication
- Meeting creation and listing
- Media upload and processing
- Live recording and WebSocket connection
- Report generation

A `CORS` error usually means `CORS_ORIGINS` does not exactly match the Vercel
frontend URL. A `404` from the backend usually means the Railway Root Directory
is not `backend` or the public domain is incorrect.
