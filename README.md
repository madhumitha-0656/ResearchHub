# ResearchHub – Research Management Portal

**ResearchHub** is a full-stack academic research management and collaboration platform built with React, TypeScript, Tailwind CSS, Express, PostgreSQL (Drizzle ORM), and Firebase Authentication.

> **Milestone:** Phases 1–7 implemented. Phase 1 real two-user collaboration was verified live. External repository APIs and unauthenticated authorization boundaries are verified against the running server; full fresh-clone Docker execution and multi-role `ADMIN`/`MENTOR`/`REVIEWER` browser sessions require external configuration (see **Documentation** below).

## Core Capabilities

- **Phase 1 — Multi-User Accounts & Collaboration:** Firebase Auth + server-verified ID tokens, PostgreSQL RBAC (`RESEARCHER`, `MENTOR`, `REVIEWER`, `ADMIN`), researcher directory with privacy controls, email/link invitations (`?invite=<token>` using `PUBLIC_APP_URL`), shared project access, projects, milestones, papers, datasets, submissions, and OpenAIRE/Zenodo Dataset Discovery.
- **Phase 2 — Mentor Verification & Assignments:** Application form with credential document upload/download, 6 verification statuses, public vs private admin remarks, history log, verified-only mentor directory, and researcher mentorship requests.
- **Phase 3 — External Research Library:** Public & authenticated search across **6 genuine repositories** (**OpenAlex, Crossref, OpenAIRE, Europe PMC, arXiv, Zenodo**) with independent timeouts, caching, DOI lookup, open-access/preprint labels, APA & BibTeX citation copy, and personal bookmarks with reading notes.
- **Phase 4 — Researcher Inquiries & Safety:** "Ask Researcher" modal in the directory, 4 inquiry types, Inbox/Sent with unread counts, accept/decline/reply threads, rate limiting, user blocking, and admin moderation reports.
- **Phase 5 — Reviewer Workspace & Structured Feedback:** Role-gated workspace showing only assigned submissions, manuscript download, overall + section-specific comments, suggestions, requested revisions, recommendation, 9 submission statuses, confidential admin remarks (never leaked to researchers), and per-comment author responses.
- **Phase 6 — Two-Way Mentorship & Admin Console:** Project-linked searchable mentor threads, meeting requests (`Pending`/`Accepted`/`Declined`/`Completed`), trackable mentor remarks, global permission-scoped search, notifications, and `ADMIN` dashboard with verification queue, mentor/reviewer assignments, account role/suspension controls, reports, and audit log.
- **Phase 7 — Standalone Readiness:** `docker-compose.yml` (local PostgreSQL 16), `Dockerfile`, environment-driven Firebase/CORS/API base URL overrides, and complete setup guides.

## Documentation

- [LOCAL_SETUP.md](./LOCAL_SETUP.md) — Local clone, Docker Compose PostgreSQL, Firebase ADC, and smoke-test instructions
- [DATABASE_SETUP.md](./DATABASE_SETUP.md) — Schema tables, additive migrations, SSL guidance, and backup/restore
- [DEPLOYMENT.md](./DEPLOYMENT.md) — GitHub sync, Docker/Cloud Run production setup, and split-origin hosting
- [API_DOCS.md](./API_DOCS.md) — Complete REST API & RBAC reference

## Quick Start

```bash
cp .env.example .env
npm install
docker compose up -d postgres
npx drizzle-kit push --config=src/db/drizzle.config.ts
npm run dev
```

Open `http://localhost:3000`.
