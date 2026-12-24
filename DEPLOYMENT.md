# ResearchHub – Deployment & GitHub Sync Guide

## 1. Syncing This Project to GitHub

1. In Google AI Studio, open the **GitHub** integration panel to connect or push this workspace to your repository.
2. If exporting manually as a ZIP archive:
   ```bash
   git init
   git add .
   git status   # Confirm .env, *.pem, *.key, and *service-account*.json are NOT staged!
   git commit -m "ResearchHub Phases 1-7: full portal, Drizzle migrations, and standalone config"
   git branch -M main
   git remote add origin <YOUR_GITHUB_REPO_URL>
   git push -u origin main
   ```

## 2. Docker Build & Public Firebase Configuration

The repository includes `.dockerignore` so `.git`, `node_modules`, `dist`, `.env*`, `*.pem`, `*.key`, and `*service-account*.json` are **never** copied into Docker build layers.

**Required public Firebase config:** The `Dockerfile` verifies that `firebase-applet-config.json` exists before building and fails with a clear error if missing—it never generates fake credentials. Provide only the **public** Web App config fields (`apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`, optional `measurementId`). Never place private service-account keys in `firebase-applet-config.json`.

```bash
docker build -t researchhub:latest .
docker run -p 3000:3000 --env-file .env researchhub:latest
```

To mount a service-account JSON for `firebase-admin` outside Google Cloud (never bake it into the image):

```bash
docker run -p 3000:3000 --env-file .env \
  -v /secure/path/service-account.json:/run/secrets/firebase-sa.json:ro \
  -e GOOGLE_APPLICATION_CREDENTIALS=/run/secrets/firebase-sa.json \
  researchhub:latest
```

## 3. Environment Variables

- **Single-origin AI Studio environment:** Uses `firebase-applet-config.json` and AI Studio's injected `SQL_*`, `PORT`, and `APP_URL` automatically. Only configure:
  - `PUBLIC_APP_URL` (your shared/published URL so invitation links never point to an `ais-dev-` preview host)
  - `INITIAL_ADMIN_EMAIL` (optional — verified email granted the initial `ADMIN` role on sign-in)
- **External / standalone container deployment:** Additionally provide:
  - `NODE_ENV=production`, `PORT=3000`, `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`
  - `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD` (only when running `drizzle-kit migrate` / `push`)
  - Runtime Google ADC identity (or mounted `GOOGLE_APPLICATION_CREDENTIALS`)
- **Optional overrides (leave unset unless needed):** `FIREBASE_PROJECT_ID`, `VITE_FIREBASE_*`, `ALLOWED_ORIGINS`, `VITE_API_BASE_URL`, `ZENODO_ACCESS_TOKEN`.

## 4. Firebase Console Checklist

- Enable **Google** and/or **Email/Password** providers.
- Add your production domain to **Authentication → Settings → Authorized domains**.
- Restrict your public Firebase Web API key to your authorized HTTP referrers in Google Cloud Console if desired.
- Never commit Firebase Admin service-account JSON keys.

## 5. Split-Origin Hosting (Optional)

If deploying the static Vite build (`dist/`) separately from the Express API:
1. Set `VITE_API_BASE_URL=https://api.your-domain.example.edu` before running `npm run build`.
2. Set `ALLOWED_ORIGINS=https://app.your-domain.example.edu` on the Express backend.
