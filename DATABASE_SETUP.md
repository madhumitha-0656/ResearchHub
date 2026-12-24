# ResearchHub – Database Setup, Migrations & Backup Guide

ResearchHub uses **PostgreSQL** with **Drizzle ORM** (`src/db/schema.ts` and `src/db/drizzle.config.ts`). The repository includes a complete generated baseline SQL migration (`drizzle/0000_init_34_tables.sql`) covering all **34 tables**.

## 1. Connection Architecture

- **Runtime pool (`src/db/index.ts`):** Uses `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, and `SQL_DB_NAME`.
- **CLI migrations (`src/db/drizzle.config.ts`):** Uses `SQL_HOST`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`, and `SQL_DB_NAME` (`ssl: false` by default for local Docker / Cloud SQL Auth Proxy).
  - **Managed cloud Postgres (Neon, Supabase, RDS, etc.):** If your provider enforces TLS, enable `ssl: { rejectUnauthorized: true }` in `src/db/index.ts` and `src/db/drizzle.config.ts`.

## 2. All 34 Schema Tables

- **Core & Auth:** `users`, `researcher_profiles`, `academic_qualifications`, `user_settings`, `notifications`, `activity_log`
- **Projects & Collaborations:** `research_projects`, `project_members`, `project_milestones`, `collaborations`, `collaboration_invitations`
- **Papers, Reviews & Datasets:** `research_papers`, `paper_authors`, `paper_versions`, `research_submissions`, `reviewer_assignments`, `reviewer_feedback`, `datasets`, `dataset_versions`, `publications`
- **Mentor Verification & Two-Way Threads (Phases 2 & 6):** `mentor_applications`, `mentor_application_documents`, `mentor_verification_history`, `mentor_assignments`, `mentor_thread_messages`
- **External Research Library (Phase 3):** `saved_external_papers`
- **Inquiries & Safety (Phase 4):** `researcher_inquiries`, `researcher_inquiry_messages`, `user_blocks`, `moderation_reports`
- **Governance (Phase 6):** `admin_audit_log`
- **Legacy Preserved Tables:** `mentors`, `messages`, `research_directory`

> **Security invariant:** `reviewer_feedback.confidential_admin_remarks` and `mentor_verification_history.private_admin_remarks` are stripped from non-admin API responses.

## 3. Initializing a Fresh Database (Safe)

From a **new empty** PostgreSQL database:

```bash
# Option A (recommended): Run Drizzle migrations tracked in __drizzle_migrations
npx drizzle-kit migrate --config=src/db/drizzle.config.ts

# Option B: Apply the baseline SQL file directly
psql -h "$SQL_HOST" -U "$SQL_ADMIN_USER" -d "$SQL_DB_NAME" -f drizzle/0000_init_34_tables.sql

# Option C: Push schema interactively during local development
npx drizzle-kit push --config=src/db/drizzle.config.ts
```

> **IMPORTANT for existing live databases:** Do **NOT** run `0000_init_34_tables.sql` directly against an already-populated database (the live tables already exist). For future schema edits, generate an incremental migration with `npx drizzle-kit generate --config=src/db/drizzle.config.ts --name=<change_name>`, inspect the SQL for safety, and apply only non-destructive updates.

## 4. Generating & Checking Migrations Offline

```bash
# Generate a new SQL migration from src/db/schema.ts
npx drizzle-kit generate --config=src/db/drizzle.config.ts --name=describe_change

# Validate snapshot integrity against schema.ts
npx drizzle-kit check --config=src/db/drizzle.config.ts
```

## 5. Backing Up & Restoring Existing Data

Always back up before upgrading or moving databases:

```bash
# Full logical backup (schema + data, custom compressed format)
pg_dump -h "$SQL_HOST" -U "$SQL_ADMIN_USER" -d "$SQL_DB_NAME" -Fc -f researchhub_backup.dump

# Or plain SQL backup
pg_dump -h "$SQL_HOST" -U "$SQL_ADMIN_USER" -d "$SQL_DB_NAME" > researchhub_backup.sql

# Restore into a NEW empty database (never overwrite live data without a backup)
createdb -h "$SQL_HOST" -U "$SQL_ADMIN_USER" researchhub_restored
pg_restore -h "$SQL_HOST" -U "$SQL_ADMIN_USER" -d researchhub_restored --no-owner researchhub_backup.dump
# (Or for plain SQL: psql -h "$SQL_HOST" -U "$SQL_ADMIN_USER" -d researchhub_restored -f researchhub_backup.sql)
```

Verify table counts after restore:

```sql
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public'
ORDER BY table_name;
```
