# ResearchHub – Research Management Portal

**ResearchHub** is a full-stack academic research management portal built to help researchers manage profiles, projects, collaborations, manuscripts, datasets, submissions, reviewer feedback, mentor communication, publications, and open dataset discovery in one centralized workspace.

> **Current Milestone:** Phase 1 complete (awaiting final multi-user live verification with a second researcher account and GitHub handover). Phase 2 has not started.

---

## 1. Project Overview

ResearchHub provides an independent, authenticated workspace for each registered researcher while enforcing server-side access controls, privacy settings, and real database persistence in PostgreSQL. New accounts begin with a clean workspace containing **one clearly labeled demonstration project** (`[Demo] Privacy-Preserving Data Analysis Workflow`) and zero fabricated researcher accounts, papers, datasets, or mentor records.

---

## 2. Main Features Currently Implemented

- **Authentication & Multi-User Accounts:** Firebase Authentication (email/password, Google sign-in, password reset) with server-side ID token verification via `firebase-admin` and automatic PostgreSQL user provisioning.
- **Role-Based Access Control (Backend-Enforced):** Supports `RESEARCHER`, `MENTOR`, `REVIEWER`, and `ADMIN` roles in PostgreSQL. Initial admin bootstrap is controlled strictly via the server-side `INITIAL_ADMIN_EMAIL` environment variable. Suspended accounts are blocked with `403` across protected API routes.
- **Researcher Profile & Qualifications:** Editable academic profile, biography, institution, department, ORCID iD validation, research domains/interests, skills, experience, avatar upload (PNG/JPG/JPEG/WebP, 2 MB limit), and qualifications CRUD.
- **Privacy Controls & Settings:** Configurable `profileVisibility` (`Public`, `Academic Network`, `Private`), `orcidPublicSync`, `showEmailInDirectory` (default `false`), `datasetDefaultAccess`, and notification preferences. New users default to `Private` profile visibility.
- **Researcher Directory:**
  - Authenticated directory (`/api/directory/researchers`) returning only active opted-in `Public` and `Academic Network` profiles.
  - Public directory (`/api/public/researchers`) returning only active opted-in `Public` profiles without requiring sign-in.
  - Respects email and ORCID visibility toggles and never exposes private project details.
- **Collaboration Invitations & Shared Projects:**
  - Direct researcher invitations and email-link invitations (`?invite=<token>`) with 14-day expiry.
  - Safe unauthenticated invitation preview (`/api/public/invitations/:token`) with masked recipient email.
  - Backend-verified accept, decline, and sender withdrawal endpoints.
  - Accepted collaborators gain real shared project access via `project_members.user_id`, can view permitted project info and milestones, and can update **only their own** contribution note. Owner-only operations (edit, archive, delete project, upload supporting documents, add/remove members, delete milestones) remain restricted to the project owner.
- **Research Projects & Milestones:** Create, edit, archive, delete (drafts/archived), milestone tracking, team member management, and supporting document upload/download (PDF/CSV/JSON/TXT/DOCX, 8 MB limit).
- **Papers, Submissions, Feedback & Publications:** Manuscript records with versioned PDF uploads, submission tracking, reviewer feedback responses, and publications list (ready for real researcher data).
- **Datasets & Open Dataset Discovery:** Personal dataset versioning/upload plus public discovery integration against OpenAIRE Graph v2 and Zenodo metadata APIs (clearly separated from user-uploaded datasets).
- **Mentors, Notifications & Analytics:** Module views and PostgreSQL-backed CRUD/API routes ready for real mentor assignment and research activity.

---

## 3. Technology Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons, Recharts |
| Backend | Node.js, Express 4 (`server.ts`), Zod validation, Multer (in-memory upload handling) |
| Database & ORM | PostgreSQL (Google Cloud SQL `asia-southeast1`), `pg`, Drizzle ORM, `drizzle-kit` |
| Authentication | Firebase Authentication (Web SDK) & Firebase Admin SDK token verification |
| External Discovery | OpenAIRE Graph v2 & Zenodo public APIs (optional `ZENODO_ACCESS_TOKEN`) |
| Package Lockfile | `bun.lock` (npm/Node also supported via `package.json`) |

---

## 4. Project Folder Structure

```text
.
├── .env.example                 # Safe placeholder environment variables (no secrets)
├── .gitignore                   # Excludes node_modules, dist, .env*, keys, service accounts
├── bun.lock                     # Dependency lockfile
├── firebase-applet-config.json  # Public Firebase Web SDK client configuration (no private keys)
├── index.html                   # Vite HTML entry point & fonts
├── metadata.json                # AI Studio application metadata
├── package.json                 # Dependencies and scripts
├── server.ts                    # Express server + Vite dev middleware / static prod server
├── tsconfig.json                # TypeScript configuration
├── vite.config.ts               # Vite configuration + src/assets copy plugin
└── src/
    ├── App.tsx                  # Auth gate, invite token handling, and view routing
    ├── main.tsx                 # React entry point
    ├── index.css                # Tailwind v4 global styles & design tokens
    ├── assets/images/           # Generated editorial/avatar image assets
    ├── components/
    │   ├── auth/AuthScreen.tsx
    │   ├── layout/AppShell.tsx
    │   ├── ui/Primitives.tsx
    │   └── views/               # 16 portal view modules (Dashboard, Projects, Collaborations,
    │                            # PublicResearchers, Papers, Datasets, DatasetDiscovery, etc.)
    ├── db/
    │   ├── drizzle.config.ts    # drizzle-kit configuration
    │   ├── index.ts             # pg.Pool + Drizzle instance (handles transient disconnects)
    │   ├── schema.ts            # PostgreSQL schema (21 tables)
    │   └── seed.ts              # Clean per-user workspace provisioning & 1 [Demo] project
    ├── lib/
    │   ├── api.ts               # Authenticated fetch helper
    │   ├── firebase.ts          # Firebase client Auth SDK wrapper
    │   └── firebase-admin.ts    # Firebase Admin SDK initializer (projectId only via ADC)
    ├── middleware/auth.ts       # requireAuth (verifyIdToken) & requireRole middleware
    ├── server/
    │   ├── discovery.ts         # OpenAIRE / Zenodo external dataset discovery client
    │   ├── helpers.ts           # Validation, filename sanitization, activity/notification helpers
    │   └── routes.ts            # Express REST API routes
    ├── types/research.ts        # Shared TypeScript interfaces and domain enums
    └── utils/format.ts          # Date and byte formatting utilities
```

---

## 5. Prerequisites

- **Node.js** 20+ (with `npm` or `bun`)
- **PostgreSQL** 14+ (or Google Cloud SQL PostgreSQL)
- **Firebase Project** with Authentication enabled (Email/Password and/or Google provider)
- **Application Default Credentials (ADC)** configured in the server environment so `firebase-admin` can verify ID tokens for your Firebase `projectId`

---

## 6. Installation Instructions

```bash
git clone <YOUR_GITHUB_REPO_URL>
cd <YOUR_REPO_FOLDER>

# Using Bun (matches bun.lock)
bun install

# Or using npm
npm install
```

---

## 7. Environment Variable Configuration

Copy `.env.example` to `.env` and fill in your environment-specific values (never commit `.env`):

```bash
cp .env.example .env
```

| Variable | Required | Purpose |
| --- | --- | --- |
| `SQL_HOST` | Yes | PostgreSQL host (e.g., localhost, TCP host, or Cloud SQL Unix socket path) |
| `SQL_USER` | Yes | Application database username |
| `SQL_PASSWORD` | Yes | Application database password |
| `SQL_DB_NAME` | Yes | PostgreSQL database name |
| `SQL_ADMIN_USER` | For migrations | Elevated PostgreSQL user used by `drizzle-kit` (`src/db/drizzle.config.ts`) |
| `SQL_ADMIN_PASSWORD` | For migrations | Password for `SQL_ADMIN_USER` |
| `PORT` | No | Server port (defaults to `3000`) |
| `APP_URL` | Recommended | Base URL used when generating shareable collaboration invite links |
| `INITIAL_ADMIN_EMAIL` | No | Optional verified email promoted to `ADMIN` server-side on sign-in |
| `ZENODO_ACCESS_TOKEN` | No | Optional server-side Zenodo token for higher discovery rate limits |
| `GEMINI_API_KEY` | No | Reserved runtime variable from `.env.example` (not used in Phase 1 UI) |

---

## 8. Database Setup Instructions

1. Ensure your PostgreSQL database exists and `.env` contains `SQL_HOST`, `SQL_DB_NAME`, `SQL_ADMIN_USER`, and `SQL_ADMIN_PASSWORD`.
2. Push the Drizzle schema:
   ```bash
   npx drizzle-kit push --config=src/db/drizzle.config.ts
   ```
3. Note: There is **no manual fake-data seed script to run**. When a real user signs in for the first time, `src/db/seed.ts` automatically creates their `users`, `researcher_profiles`, `user_settings` (defaulting to `Private`), and one clearly labeled `[Demo]` project.

---

## 9. Firebase Authentication Setup

1. Create or open a Firebase project and enable **Authentication** (Email/Password and Google sign-in as desired).
2. Add your local/deployed domain under **Firebase Console → Authentication → Settings → Authorized domains**.
3. `firebase-applet-config.json` contains **only public client-side Firebase Web SDK configuration** (`projectId`, `appId`, `apiKey`, `authDomain`, `storageBucket`, `messagingSenderId`, `measurementId`, `oAuthClientId`, `recaptchaSiteKey`). It contains **no** private keys or service-account credentials.
   - To use your own Firebase project, replace `firebase-applet-config.json` with your own Web App config (or keep it excluded if your organization prefers injecting config externally).
4. On the backend, `src/lib/firebase-admin.ts` initializes `firebase-admin` using `projectId` and expects Google **Application Default Credentials** (for example, `GOOGLE_APPLICATION_CREDENTIALS` pointing to an untracked service-account JSON file outside the repo, or Cloud Run's attached runtime identity). **Never commit service-account JSON files.**

---

## 10. Running Frontend and Backend

Both the Express API (`/api/*`) and the Vite frontend are served from a single process via `server.ts` on port `3000`:

- **Development:**
  ```bash
  npm run dev
  ```
- **Production build & start:**
  ```bash
  npm run build
  NODE_ENV=production npm start
  ```

---

## 11. Build and Verification Commands

```bash
# TypeScript type-checking
npm run lint

# Vite production build (outputs to dist/ and copies src/assets/)
npm run build

# Health check (when server is running)
curl http://localhost:3000/api/health
```

> **Note:** Fresh-clone setup and standalone external deployment (outside the hosted AI Studio runtime) have **not yet been tested end-to-end**. Verify database connectivity (`ssl` setting in `src/db/drizzle.config.ts` / `src/db/index.ts` if connecting to a TLS-enforced host) and `firebase-admin` ADC credentials when running locally or on another host.

---

## 12. Current Limitations & Planned Later Phases

- **Fresh-clone verification pending:** End-to-end startup from a blank external clone (separate PostgreSQL + Firebase project) has not yet been tested.
- **No Phase 2 UI yet:** Admin management dashboard, formal peer-review workflow screens, and real mentor account assignment UI are intentionally deferred to later phases.
- **Mentors view is empty by default:** No fake mentor record is inserted; real mentor accounts/assignments will be added in a later phase.
- **Dashboard & Analytics scope:** Summary KPIs currently count projects *owned* by the signed-in user; accepted shared projects appear under **My Research Projects → Shared With You** and **Collaborations**.
- **Directory project counts:** Researcher profile responses include a numeric `sharedProjectsCount` (total memberships count only; private project titles/details are never exposed).
- **Email delivery:** Collaboration invitations generate shareable links (`?invite=<token>`) to send manually rather than dispatching automated SMTP emails.
- **External file storage:** Uploaded documents, PDFs, datasets, and avatars are stored in PostgreSQL as base64 columns (8 MB max upload, 2 MB max avatar) in the current Phase 1 runtime.
