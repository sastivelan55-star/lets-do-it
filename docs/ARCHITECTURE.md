# NOVA — Life OS Tasks & Intelligence: Architecture & Engineering Guide

## 1. Project Structure
- `src/` — React 19 + TypeScript + Vite frontend:
  - `src/pages/` — Top-level application views (Home, Tasks, Schedules, Notes, Projects, Roadmap, Health, PulseFlow, Settings, etc.)
  - `src/components/` — Reusable UI components, modals, dashboard widgets, and Nova AI chat drawer
  - `src/context/` — `AuthContext`, `AppContext`, `ThemeContext`
  - `src/services/` — Supabase data services, AI client (`aiService.ts`), news service (`newsService.ts`), upload/vault/sync services
  - `src/utils/` — Pure domain engines (`streakEngine`, `habitStreakEngine`, `urlSanitizer`, `nanoid`)
  - `src/tests/` — Vitest unit, integration, reliability, and security test suites
- `api/` — Vercel Serverless Functions (`api/ai.ts`, `api/news.ts`)
- `supabase/migrations/` — Ordered, reversible PostgreSQL/Supabase migrations
- `docs/` — Engineering, security, AI audit, and backup/recovery documentation

## 2. API Architecture
- `POST /api/ai` ([api/ai.ts](file:///c:/lets%20do%20it/api/ai.ts)):
  - Authenticates requests via Supabase JWT (`verifySupabaseSessionToken`).
  - Enforces per-user/IP rate limiting (`checkAiRateLimit`, 20 req/min) and payload/prompt/message size limits (`MAX_AI_RAW_PAYLOAD_CHARS`, `MAX_AI_PROMPT_CHARS`).
  - Routes AI execution to Gemini or OpenAI with explicit, transparent fallback only when configured.
  - Emits `X-Request-Id` and structured JSON logs.
- `GET /api/news` ([api/news.ts](file:///c:/lets%20do%20it/api/news.ts)):
  - Fetches live RSS feeds strictly from `ALLOWED_RSS_FEEDS` (SSRF-safe allowlist).
  - Enforces explicit trusted-origin CORS (`resolveAllowedCorsOrigin`), per-IP rate limiting (`checkNewsRateLimit`, 30 req/min), and query parameter length/allowlist validation.

## 3. Environment Configuration
- See [.env.example](file:///c:/lets%20do%20it/.env.example) for required variables:
  - Client-safe (`VITE_*`): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
  - Server-only (never prefixed with `VITE_`): `GEMINI_API_KEY`, `OPENAI_API_KEY`, `NEWSDATA_API_KEY`, `ALLOWED_ORIGINS`

## 4. Database Structure
- Managed in Supabase PostgreSQL via `supabase/migrations/*.sql`.
- All user-owned tables (`tasks`, `schedules`, `notes`, `projects`, `daily_records`, `user_settings`, `user_uploads`, `vault_*`, `grocery_*`, `custom_task_lists`, `daily_task_completions`) are indexed by `user_id` and protected by Row-Level Security (RLS).

## 5. Authentication Flow
- Supabase Auth (`@supabase/supabase-js`) in [supabaseClient.ts](file:///c:/lets%20do%20it/src/services/supabaseClient.ts) and [AuthContext.tsx](file:///c:/lets%20do%20it/src/context/AuthContext.tsx) with `persistSession: true` and `autoRefreshToken: true`.
- `signOut()` clears `localStorage` auth keys and local IndexedDB (`clearAllData()`).

## 6. AI Provider Configuration
- Server-side `GEMINI_API_KEY` and `OPENAI_API_KEY` in `api/ai.ts`.
- Supports `status`, `test`, `parse_instruction`, `summarize`, and `chat` actions with structured error codes (`missing_key`, `invalid_key`, `rate_limit`, `timeout`, `model_not_found`, `provider_error`).

## 7. Testing Procedures
- `npm run build` — TypeScript (`tsc -b`) + Vite production bundle
- `npm run test` — Vitest suite (`src/tests/*.test.ts`)
- `npm run lint` — Oxlint static analysis

## 8. Deployment Requirements
- Deployed on Vercel (`vercel.json`) with strict security headers (`Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Strict-Transport-Security`, `Permissions-Policy`).
- Run `npm audit` in CI or a networked environment before release.
