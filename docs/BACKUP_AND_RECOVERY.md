# NOVA — Backup, Recovery & Rollback Procedures

## 1. Database Backup Strategy (Supabase / PostgreSQL)
- **Automated Daily Backups**: Enable Supabase automated daily backups (minimum 7-day retention on Pro; 30-day retention recommended for production).
- **Point-in-Time Recovery (PITR)**: Enable PITR for production workloads to recover to any second within the retention window.
- **Client-Side Full Export**: NOVA supports user-initiated full JSON backup export and import (verified by `src/tests/fullBackup.test.ts` and `src/tests/backupImport.test.ts`).

## 2. Backup Restoration Testing
- Periodically restore a snapshot to a staging Supabase project and verify row counts across `tasks`, `schedules`, `notes`, `projects`, `daily_records`, and `user_settings`.
- Do not assume backups are healthy without an end-to-end restore test.

## 3. Safe Migration & Rollback Procedures
- All migrations in `supabase/migrations/` use `IF NOT EXISTS` / `IF EXISTS` and avoid destructive `DROP TABLE` or `TRUNCATE` statements.
- Every new migration includes explicit rollback SQL comments at the top of the file (e.g., `DROP INDEX IF EXISTS ...`).

## 4. Deployment Rollback (Vercel)
- Use Vercel's instant deployment rollback in the Vercel Dashboard (`Deployments -> Promote to Production`) if a release introduces regressions.
