# ResearchHub – Local Setup Guide

This guide explains how to run **ResearchHub** independently on a fresh computer using a local PostgreSQL 16 database (via Docker Compose) and Firebase Authentication.

> **Note:** Inside the hosted AI Studio single-origin environment, `firebase-applet-config.json` and the injected `SQL_*` / `APP_URL` / `PORT` variables are already active—only `PUBLIC_APP_URL` and `INITIAL_ADMIN_EMAIL` apply there. Follow the steps below when running from a fresh local clone outside AI Studio.

## 1. Prerequisites

- **Node.js 20+** (or **Bun**)
- **Docker Desktop / Docker Engine** (for local PostgreSQL 16) — or a local PostgreSQL 14+ server
- A **Firebase project** with Authentication enabled (Google and/or Email/Password sign-in)

## 2. Clone & Install Dependencies

```bash
git clone <YOUR_GITHUB_REPO_URL>
cd <YOUR_REPO_FOLDER>

# Install using npm (or `bun install` to use bun.lock)
npm install
```

## 3. Provide Public Firebase Client Configuration

ResearchHub requires `firebase-applet-config.json` at the project root (containing only **public** Firebase Web SDK client fields: `apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`, and optional `measurementId`).

- **If cloning a repo that includes `firebase-applet-config.json`:** Keep it as-is for the same Firebase project.
- **If using your own Firebase project:** In **Firebase Console → Project settings → General → Your apps (Web app)**, copy the public Web App config into `firebase-applet-config.json`.
- **Never** place private service-account keys (`private_key`, `client_email`, `adminsdk` JSON) inside `firebase-applet-config.json` or commit them to Git.

## 4. Configure Environment Variables

```bash
cp .env.example .env
```

Edit `.env` (never commit `.env`):
- `PUBLIC_APP_URL="http://localhost:3000"`
- Uncomment and set the local PostgreSQL variables (matching `docker-compose.yml`):
  - `SQL_HOST="localhost"`
  - `SQL_DB_NAME="researchhub"`
  - `SQL_USER="researchhub_app"`
  - `SQL_PASSWORD="<your-local-password>"`
  - `SQL_ADMIN_USER="researchhub_app"`
  - `SQL_ADMIN_PASSWORD="<your-local-password>"`
- `INITIAL_ADMIN_EMAIL="you@university.edu"` (optional — promotes your verified account to `ADMIN` on sign-in)
- `GOOGLE_APPLICATION_CREDENTIALS="/absolute/path/to/service-account.json"` (needed outside Google Cloud for `firebase-admin` token verification; keep this file **outside** the repository)
- Optional overrides (only when needed): `FIREBASE_PROJECT_ID`, `VITE_FIREBASE_*`, `ALLOWED_ORIGINS`, `VITE_API_BASE_URL`, `ZENODO_ACCESS_TOKEN`.

## 5. Configure Firebase Authorized Domains

In **Firebase Console → Authentication → Settings → Authorized domains**, add:
- `localhost`
- `127.0.0.1`
- (and any production domain you deploy to later)

## 6. Start Local PostgreSQL with Docker Compose

```bash
docker compose up -d postgres
docker compose ps
```

Wait until the `postgres` service reports `healthy`.

## 7. Initialize the Fresh Database (34 Tables)

Run the committed Drizzle SQL migration (`drizzle/0000_init_34_tables.sql`) on your **fresh** local database:

```bash
npx drizzle-kit migrate --config=src/db/drizzle.config.ts
```

*(Alternatively, push the schema directly with `npx drizzle-kit push --config=src/db/drizzle.config.ts` or apply `psql -h "$SQL_HOST" -U "$SQL_ADMIN_USER" -d "$SQL_DB_NAME" -f drizzle/0000_init_34_tables.sql`.)*

Do **not** run any fake-data seed script. First sign-in automatically provisions each real user's profile, private default settings, and one clearly labeled `[Demo]` project.

## 8. Run the Application

```bash
# Development (Express API + Vite middleware on http://localhost:3000)
npm run dev
```

Or production build & start:

```bash
npm run build
NODE_ENV=production npm start
```

## 9. Smoke-Test Checklist

```bash
curl http://localhost:3000/api/health
curl "http://localhost:3000/api/library/search?q=privacy&year=2024"
curl "http://localhost:3000/api/library/doi?doi=10.1038/nature12373"
curl -i http://localhost:3000/api/admin/dashboard       # expect 401
curl -i http://localhost:3000/api/reviewer/assignments  # expect 401
curl -i http://localhost:3000/api/inquiries             # expect 401
```
