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
