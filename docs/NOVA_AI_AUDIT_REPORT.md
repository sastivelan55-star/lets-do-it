# Technical Audit Report: NOVA AI Execution, Provider Configuration, Task Data & News Grounding

**Date:** 2026-12-07  
**Repository:** `lets-do-it` (`Orbit / Life OS — Tasks & Intelligence`)  
**Scope:** End-to-end technical audit of AI execution, Gemini/OpenAI provider wiring, task database/date queries, news feed ingestion & briefings, conversation memory, and error handling across frontend, dev middleware, and serverless API routes.

---

## 1. Executive Summary

Nova currently exhibits failures across provider calls, task planning/summaries, and news briefings due to **concrete disconnects in the end-to-end pipeline** rather than model intelligence alone:

| Reported Symptom | Primary Root Causes Verified in Code | Primary Evidence |
| :--- | :--- | :--- |
| **Gemini configuration & AI execution failures** | Non-existent Gemini model IDs (`gemini-3.5-flash-lite`, `gemini-3.8-flash`, `gemini-4-hydrogen`); Vite dev middleware does not load `.env`/`.env.local` server vars into `process.env`; `/api/ai` `parse_instruction`/`summarize` hardcodes Gemini even when OpenAI is chosen; `callGeminiApi` collapses all upstream HTTP status codes into generic errors; `HealthPage` posts invalid schema; Guest sessions hit `401` when Supabase env is active | [api/ai.ts](file:///c:/lets%20do%20it/api/ai.ts#L119-L181), [api/ai.ts](file:///c:/lets%20do%20it/api/ai.ts#L706-L734), [vite.config.ts](file:///c:/lets%20do%20it/vite.config.ts#L6-L40), [SettingsPage.tsx](file:///c:/lets%20do%20it/src/pages/SettingsPage.tsx#L1352-L1486), [HealthPage.tsx](file:///c:/lets%20do%20it/src/pages/HealthPage.tsx#L234-L243) |
| **Incorrect task summaries & daily planning** | `sendLiveAiChat` drops `todaysTasks`, `overdueCount`, `today`, `totalTasks`, non-routine backlog, and schedules before calling `/api/ai`; `api/ai.ts` `chat` ignores `body.userContext` & `body.context`; quick prompt `"Plan my day..."` is hijacked by `TASK_CREATE` regex (`\bplan\b`) and saves a fake task; UTC vs local IST date mismatch (`toISOString().slice(0,10)`); `AppContext.overdueTasks` treats empty `dueDate === ''` as overdue | [aiService.ts](file:///c:/lets%20do%20it/src/services/aiService.ts#L421-L470), [api/ai.ts](file:///c:/lets%20do%20it/api/ai.ts#L561-L704), [novaOrchestrator.ts](file:///c:/lets%20do%20it/src/services/novaOrchestrator.ts#L209-L241), [FloatingAiAssistant.tsx](file:///c:/lets%20do%20it/src/components/ai/FloatingAiAssistant.tsx#L103-L109), [AppContext.tsx](file:///c:/lets%20do%20it/src/context/AppContext.tsx#L2196-L2205) |
| **Inaccurate news briefings** | `FloatingAiAssistant` reads orphaned `localStorage` key `'newspro_articles_cache_v2'` that is never written anywhere, so Nova always receives 3 static `DEFAULT_NEWS_STORIES`; `/api/news` has no local Vite dev middleware; `MASTER_NEWS_CATALOG` stamps static historical items with `Date.now()` (`"45 minutes ago"`); `PulseFlowPage` Jarvis prompt asks for 5 fixed categories from 15 `180`-char RSS snippets with `[NO_SEARCH]` | [FloatingAiAssistant.tsx](file:///c:/lets%20do%20it/src/components/ai/FloatingAiAssistant.tsx#L76-L101), [FloatingAiAssistant.tsx](file:///c:/lets%20do%20it/src/components/ai/FloatingAiAssistant.tsx#L236-L267), [PulseFlowPage.tsx](file:///c:/lets%20do%20it/src/pages/PulseFlowPage.tsx#L61-L159), [PulseFlowPage.tsx](file:///c:/lets%20do%20it/src/pages/PulseFlowPage.tsx#L1130-L1145), [vite.config.ts](file:///c:/lets%20do%20it/vite.config.ts#L6-L40) |
| **Incorrect conversational answers & memory** | Module-global `globalSessionMemory` leaks `lastTask` across threads; `api/ai.ts` flattens multi-turn chat history into a single `user` string and labels `system` roles as `User:`; failed `isError` messages remain in prompt history; `TASK_COMPLETE` & `TASK_DELETE` intents have no execution handlers | [novaOrchestrator.ts](file:///c:/lets%20do%20it/src/services/novaOrchestrator.ts#L151-L226), [api/ai.ts](file:///c:/lets%20do%20it/api/ai.ts#L574-L579), [FloatingAiAssistant.tsx](file:///c:/lets%20do%20it/src/components/ai/FloatingAiAssistant.tsx#L415-L417) |

---

## 2. Existing AI & News Architecture (Request Lifecycle)

There are **four distinct AI execution pathways** and **four news ingestion pathways** in the current application:

### 2.1 AI Execution Pathways

1. **Nova Chat Drawer (`FloatingAiAssistant.tsx`) — Primary conversational path**
   - `FloatingAiAssistant` ([src/components/ai/FloatingAiAssistant.tsx](file:///c:/lets%20do%20it/src/components/ai/FloatingAiAssistant.tsx#L414-L440)) → `processNovaMessage()` ([src/services/novaOrchestrator.ts](file:///c:/lets%20do%20it/src/services/novaOrchestrator.ts#L576-L938))
   - **Stage A (Client Intent Intercept):** `detectIntent()` ([L167-L251](file:///c:/lets%20do%20it/src/services/novaOrchestrator.ts#L167-L251)) routes matched phrases locally:
     - `CASUAL_CHAT`, inline Grocery (`appOps.addGroceryItem`) & Note (`appOps.addNote`), `NAVIGATION_HELP`, `TASK_CREATE` (`extractTaskData` → `appOps.addTask` or Google Tasks REST), `TASK_UPDATE` (`appOps.updateTask`), `TASK_LIST` (`req.tasks` filter).
   - **Stage B (Cloud LLM Fallback):** Unmatched prompts (except under `VITEST`) call `sendAiChatMessageLiveAdapter()` → `sendLiveAiChat()` ([src/services/aiService.ts](file:///c:/lets%20do%20it/src/services/aiService.ts#L403-L514)) → `POST /api/ai` (`action: 'chat'`).
   - **Stage C (Backend Dispatch):** In local dev, Vite middleware ([vite.config.ts](file:///c:/lets%20do%20it/vite.config.ts#L9-L39)) calls `handleHttpAiRequest()` in [api/ai.ts](file:///c:/lets%20do%20it/api/ai.ts#L737-L854); in production, Vercel invokes `api/ai.ts` default handler. `handleAiRequest()` routes `'chat'` to `callGeminiApi()` (`generativelanguage.googleapis.com`) and/or `api.openai.com`.

2. **Inline Single-Shot Feature Prompts (`runAiPrompt`)**
   - Used by Home (`PremiumHomeDashboard.tsx` "AI Focus"), Tasks (`ModernTaskManager.tsx` subtask breakdown, `TaskBuilderPage.tsx`), News (`PulseFlowPage.tsx` Jarvis Briefing), Notes (`NotesPage.tsx`), Groceries (`GroceryPage.tsx`), Projects (`ProjectsPage.tsx`), and Roadmap (`RoadmapPage.tsx`).
   - Calls `runAiPrompt()` ([src/services/aiService.ts](file:///c:/lets%20do%20it/src/services/aiService.ts#L327-L398)) → `POST /api/ai` (`action: 'chat'`) prepending `[NO_SEARCH]` unless `options.allowSearch === true`.

3. **Natural Language Structured Task Modal (`AiAssistantModal.tsx`)**
   - `AiAssistantModal` ([src/components/ai/AiAssistantModal.tsx](file:///c:/lets%20do%20it/src/components/ai/AiAssistantModal.tsx#L89-L133)) → `checkAiConfig()` (`GET /api/ai`) & `parseNaturalLanguageTask()` → `POST /api/ai` (`action: 'parse_instruction'`) → JSON `AiTaskAction` → client `executeAiAction()` ([src/services/aiService.ts](file:///c:/lets%20do%20it/src/services/aiService.ts#L185-L302)).

4. **Direct Fetch Legacy Call (`HealthPage.tsx`) & Offline Fallback (`sendAiChatMessage`)**
   - `HealthPage` ([src/pages/HealthPage.tsx](file:///c:/lets%20do%20it/src/pages/HealthPage.tsx#L234-L243)) calls `fetch('/api/ai', ...)` directly with `{ provider, model, instruction }`.
   - `sendAiChatMessage()` ([src/services/aiService.ts](file:///c:/lets%20do%20it/src/services/aiService.ts#L652-L703)) tries `/api/ai` with a `2,500 ms` timeout and falls back to `generateContextualAiResponse()` (deterministic templates). Currently only exercised by `liveAiAssistant.test.ts` / `aiChatAssistant.test.ts`.

### 2.2 News Aggregation & Briefing Pathways

- **News Page (`PulseFlowPage.tsx`):** Calls `Promise.allSettled([fetchVercelLiveNews(), fetchBackendNews(), fetchNewsDataLatest()])` ([L770-L785](file:///c:/lets%20do%20it/src/pages/PulseFlowPage.tsx#L770-L785)), merges results, or falls back to in-file `MASTER_NEWS_CATALOG` ([L61+](file:///c:/lets%20do%20it/src/pages/PulseFlowPage.tsx#L61-L159)). Generates Jarvis Briefing client-side via `runAiPrompt()` ([L1138-L1145](file:///c:/lets%20do%20it/src/pages/PulseFlowPage.tsx#L1138-L1145)).
- **Floating Assistant News Cache:** Reads `localStorage.getItem('newspro_articles_cache_v2')` ([FloatingAiAssistant.tsx](file:///c:/lets%20do%20it/src/components/ai/FloatingAiAssistant.tsx#L239-L262)) and defaults to `DEFAULT_NEWS_STORIES` ([L76-L101](file:///c:/lets%20do%20it/src/components/ai/FloatingAiAssistant.tsx#L76-L101)).

---

## 3. Root Cause Analysis: Provider & Configuration Errors

### RC-1.1 Invalid / Non-Existent Gemini Model Identifiers
- **Backend ([api/ai.ts](file:///c:/lets%20do%20it/api/ai.ts#L119-L124), [L600](file:///c:/lets%20do%20it/api/ai.ts#L600), [L691](file:///c:/lets%20do%20it/api/ai.ts#L691), [L721](file:///c:/lets%20do%20it/api/ai.ts#L721)):** `callGeminiApi` attempts:
  - `'gemini-3.5-flash-lite'`
  - `'gemini-3.8-flash'`
  - `'gemini-4-hydrogen'`
- **Frontend Settings UI ([SettingsPage.tsx](file:///c:/lets%20do%20it/src/pages/SettingsPage.tsx#L1354-L1486)) & Client Service ([aiService.ts](file:///c:/lets%20do%20it/src/services/aiService.ts#L373), [L481](file:///c:/lets%20do%20it/src/services/aiService.ts#L481), [L686](file:///c:/lets%20do%20it/src/services/aiService.ts#L686)):** Expose `'gemini-3.5-flash-lite'`, `'gemini-3.8-flash'`, and `'gemini-4-hydrogen'` as the only selectable Gemini options.
- **Conflicting Defaults:**
  - [src/types/index.ts:486](file:///c:/lets%20do%20it/src/types/index.ts#L486) defines `DEFAULT_AI_SETTINGS.model = 'gemini-2.0-flash'`.
  - [AiAssistantModal.tsx:74](file:///c:/lets%20do%20it/src/components/ai/AiAssistantModal.tsx#L74) and [HealthPage.tsx:239](file:///c:/lets%20do%20it/src/pages/HealthPage.tsx#L239) fall back to deprecated `'gemini-1.5-flash'`.
- **Impact:** Calling Google's `v1beta/models/{model}:generateContent` endpoint with non-existent model IDs (`gemini-3.5-flash-lite`, `gemini-3.8-flash`, `gemini-4-hydrogen`) or retired `1.5` aliases causes HTTP `404` failures across every fallback step in `callGeminiApi()`.

### RC-1.2 Vite Local Dev Middleware Does Not Load `.env` / `.env.local` into `process.env`
- [api/ai.ts:454-457](file:///c:/lets%20do%20it/api/ai.ts#L454-L457) and [L533-L534](file:///c:/lets%20do%20it/api/ai.ts#L533-L534) read `process.env.GEMINI_API_KEY` and `process.env.OPENAI_API_KEY` inside Node.
- [vite.config.ts:6-40](file:///c:/lets%20do%20it/vite.config.ts#L6-L40) executes `handleHttpAiRequest` inside `configureServer`, **without calling Vite's `loadEnv()`** to populate server-side keys from `.env` or `.env.local` (Vite intentionally restricts `.env` auto-injection to `import.meta.env` for `VITE_`-prefixed keys only).
- **Impact:** Although `.env` and `.env.local` exist locally, running `npm run dev` without manually exporting `GEMINI_API_KEY` in the shell results in `providerConfigured: { gemini: false, openai: false }`, triggering `"AI Provider (gemini) is not configured."` and `"Missing API Key in Vercel Env"`.

### RC-1.3 Opaque Upstream Error Swallowing in `callGeminiApi` & OpenAI Fallback
- [api/ai.ts:145-181](file:///c:/lets%20do%20it/api/ai.ts#L145-L181) collapses all HTTP `res.ok === false` status codes (`400`, `401`, `403`, `404`, `429`) and JSON error messages into a single generic string: `'AI service returned an error response. Please try again.'`.
- [api/ai.ts:611-647](file:///c:/lets%20do%20it/api/ai.ts#L611-L647) silently drops any OpenAI error if fallback fails (`return { success: false, error: geminiResult.error }`), while [L603-L608](file:///c:/lets%20do%20it/api/ai.ts#L603-L608) omits `provider` and `model` from the JSON response body, causing `aiService.ts` to report inaccurate model names (e.g. reporting `'gemini-3.5-flash-lite'` even if OpenAI handled the request).
- **Grounding Tool Rejection Coupling:** [api/ai.ts:140-164](file:///c:/lets%20do%20it/api/ai.ts#L140-L164) injects `tools: [{ google_search: {} }]` purely based on `systemInstruction.includes('LIVE DATE & REAL-TIME GROUNDING')`. Only HTTP `400` matching `'tool' | 'search'` retries without tools; other tool rejection status/error formats fail the model attempt.

### RC-1.4 `parse_instruction` and `summarize` Hardcode Gemini and Ignore OpenAI Selection
- [api/ai.ts:706-734](file:///c:/lets%20do%20it/api/ai.ts#L706-L734) bypasses `preferredProvider` and `body.model` entirely, unconditionally invoking `callGeminiApi(geminiKey, populatedSystemPrompt, promptText, 'gemini-3.5-flash-lite')`.
- **Impact:**
  1. Selecting OpenAI when only `OPENAI_API_KEY` is configured passes line 549's guard and then fails inside `callGeminiApi('', ...)` with an empty key.
  2. Sending `action: 'summarize'` executes `parse_instruction`'s task-action JSON schema prompt (`SYSTEM_PROMPT`) instead of producing a `summary` string (`AiApiResponse.summary`).

### RC-1.5 Broken Direct Request Payload in `HealthPage.tsx` & Settings State Drift
- [HealthPage.tsx:234-252](file:///c:/lets%20do%20it/src/pages/HealthPage.tsx#L234-L252) posts `{ provider, model, instruction }` with **no `action`** and checks `data.interpretation`. `validateAiRequestPayload` rejects it immediately (`400 Invalid or missing AI action.`), and no auth header is sent (`getAiAuthHeaders()` skipped).
- [SettingsPage.tsx:1352-1384](file:///c:/lets%20do%20it/src/pages/SettingsPage.tsx#L1352-L1384) initializes `provider`/`model` once at mount without syncing if `settings` hydrates asynchronously, drops `gemini-2.0-flash` from `<select>`, and auto-switches `provider` in local UI state during `runCheck()` without saving to `AppContext`.

### RC-1.6 Authenticated AI Requirement Blocks Guest Mode Sessions
- [api/ai.ts:798-807](file:///c:/lets%20do%20it/api/ai.ts#L798-L807) rejects any `POST /api/ai` without a verified Supabase Bearer token (`401 Unauthorized`) whenever `SUPABASE_URL` & `SUPABASE_ANON_KEY` exist in server env. Guest Mode (`isGuest = true`) has no Supabase session ([aiService.ts:73-80](file:///c:/lets%20do%20it/src/services/aiService.ts#L73-L80)), so live AI always fails with `401` for guest users on deployed environments.

---

## 4. Root Cause Analysis: Incorrect Information, Task Planning & Data Retrieval

### RC-2.1 Live LLM Chat Receives Zero Non-Routine Tasks, Schedules, or Overdue Details
Tracing the **"Plan My Day"** / **"Summarize Pending Tasks"** / general workspace Q&A path reveals three compounding breaks:
1. [FloatingAiAssistant.tsx:210-218](file:///c:/lets%20do%20it/src/components/ai/FloatingAiAssistant.tsx#L210-L218) sets `userContext` to `{ today, totalTasks, todaysTasks: [{ title, priority, status }], overdueCount }`. Missing: `dueDate`, `plannedStartTime`, `scheduledDate`, `estimatedMinutes`, `lifeArea`, pending backlog tasks beyond today, overdue task titles/dates, scheduled calendar events, and notes.
2. [aiService.ts:421-456](file:///c:/lets%20do%20it/src/services/aiService.ts#L421-L456) (`sendLiveAiChat`) **never serializes `userContext.todaysTasks`, `userContext.overdueCount`, `userContext.today`, or `userContext.totalTasks`** into `extraParts` (`[LIFE OS WORKSPACE CONTEXT]`). Only `routines`, `projects`, and `milestones` are injected into the prompt text!
3. [api/ai.ts:561-704](file:///c:/lets%20do%20it/api/ai.ts#L561-L704) (`action: 'chat'`) **ignores both `body.userContext` and `body.context`**, never inserting workspace tasks into `systemPromptChat` or `conversationPrompt`.
- **Result:** Any live LLM query asking about pending tasks, overdue tasks, or daily planning receives only routines/projects/milestones and has zero visibility into actual tasks—leading to hallucinated plans or false claims that no pending tasks exist.

### RC-2.2 Destructive Intent Hijacking & Unimplemented Handlers in `novaOrchestrator.ts`
- **Quick-Prompt Self-Sabotage (`\bplan\b` → `TASK_CREATE`):** [FloatingAiAssistant.tsx:104](file:///c:/lets%20do%20it/src/components/ai/FloatingAiAssistant.tsx#L104) sends `"Plan my day based on my pending tasks, daily routines, and schedule"`. `detectIntent()` ([novaOrchestrator.ts:235](file:///c:/lets%20do%20it/src/services/novaOrchestrator.ts#L235)) matches `/\b(add|create|make|set up|schedule|remind me to|book|plan|new task)\b/i` and routes it to **`TASK_CREATE`** instead of planning, inserting a literal task titled `"Plan my day based on my pending tasks, daily routines, and schedule"` into Life OS! The same false-positive bug affects any question containing `"plan"`, `"make"`, `"create"`, `"add"`, or `"schedule"`.
- **Narrow `TASK_LIST` Match:** [novaOrchestrator.ts:210](file:///c:/lets%20do%20it/src/services/novaOrchestrator.ts#L210) only matches `show|list|view|what are`, missing `"summarize"`, `"what do I have"`, `"prioritize"`, or `"plan my day"`. When `TASK_LIST` does match, [L860-L872](file:///c:/lets%20do%20it/src/services/novaOrchestrator.ts#L860-L872) dumps a flat `.slice(0, 10)` un-prioritized list.
- **Unimplemented Intents:** `TASK_COMPLETE` ([L219](file:///c:/lets%20do%20it/src/services/novaOrchestrator.ts#L219)) and `TASK_DELETE` ([L224](file:///c:/lets%20do%20it/src/services/novaOrchestrator.ts#L224)) are detected by `detectIntent()` but have **no execution handlers** inside `processNovaMessage()`, silently falling through to cloud LLM chat.
- **Unsafe `TASK_UPDATE` Fallback:** [novaOrchestrator.ts:777-844](file:///c:/lets%20do%20it/src/services/novaOrchestrator.ts#L777-L844) only edits `plannedStartTime`, cannot update dates/priorities/titles, and at [L798](file:///c:/lets%20do%20it/src/services/novaOrchestrator.ts#L798) falls back to mutating the first uncompleted task in the list if no keyword matches.
- **Extraction Quirks:** `extractTaskData()` ([novaOrchestrator.ts:398-415](file:///c:/lets%20do%20it/src/services/novaOrchestrator.ts#L398-L415)) defaults explicit dates without a year to `currentYear` (even if mentioning January while in December), and [L480-L487](file:///c:/lets%20do%20it/src/services/novaOrchestrator.ts#L480-L487) maps `"personal"` → `'career'` and `"shopping"/"groceries"` → `'creativity'`.

### RC-2.3 UTC vs Local/IST Date Bugs & Divergent Task Queries
- **UTC Truncation:** `new Date().toISOString().slice(0, 10)` is used in [FloatingAiAssistant.tsx:212](file:///c:/lets%20do%20it/src/components/ai/FloatingAiAssistant.tsx#L212), [aiService.ts:360](file:///c:/lets%20do%20it/src/services/aiService.ts#L360), [novaOrchestrator.ts:878](file:///c:/lets%20do%20it/src/services/novaOrchestrator.ts#L878), [api/ai.ts:707](file:///c:/lets%20do%20it/api/ai.ts#L707), and [taskService.ts:39](file:///c:/lets%20do%20it/src/services/taskService.ts#L39). Between `00:00` and `05:29` IST (UTC+5:30), UTC date strings lag 1 day behind `today()` ([src/utils/dates.ts:3-5](file:///c:/lets%20do%20it/src/utils/dates.ts#L3-L5)).
- **Undated Tasks Falsely Marked Overdue in `AppContext`:** [AppContext.tsx:2200-2205](file:///c:/lets%20do%20it/src/context/AppContext.tsx#L2200-L2205) computes `overdueTasks` using `t.dueDate < currentDate` **without checking `t.dueDate !== ''`** (unlike [recurringEngine.ts:105-111](file:///c:/lets%20do%20it/src/utils/recurringEngine.ts#L105-L111)). Undated tasks created via Nova (`dueDate: ''`) compare `"" < "YYYY-MM-DD" === true` and inflate `overdueCount`.
- **Cloud Reload Coerces Undated Tasks to Today:** [taskService.ts:39](file:///c:/lets%20do%20it/src/services/taskService.ts#L39) (`dbRowToTask`) assigns `row.due_date ?? new Date().toISOString().slice(0, 10)`, overwriting null/empty due dates with UTC today upon Supabase sync.
- **Dashboard vs AI Task Divergence:** Home Dashboard (`useDailyExecution` + `occurrenceEngine.getTasksForDate`, [occurrenceEngine.ts:20-87](file:///c:/lets%20do%20it/src/services/occurrenceEngine.ts#L20-L87)) evaluates `scheduledDate || targetDate || dueDate`, `shouldRunOnDate()`, `isRoutineActive`, and the `daily_task_completions` table. Meanwhile, `AppContext.todaysTasks` ([AppContext.tsx:2196-2198](file:///c:/lets%20do%20it/src/context/AppContext.tsx#L2196-L2198)) ignores `scheduledDate` and recurring schedules, and `novaOrchestrator.ts:884` checks only `task.lastCompletedDate === todayStr` (UTC). Consequently, Nova's routine completion state and today's task list diverge from the Home Dashboard UI.
- **Modal Task Context Truncation:** `parseNaturalLanguageTask()` ([aiService.ts:148](file:///c:/lets%20do%20it/src/services/aiService.ts#L148)) sends `.slice(0, 20)` without filtering `!t.isDeleted`, and [api/ai.ts:718](file:///c:/lets%20do%20it/api/ai.ts#L718) slices further to `15`, omitting existing tasks from AI matching.

---

## 5. Root Cause Analysis: News Briefing Inaccuracies

### RC-3.1 Orphaned Cache Key Severs Live News from Nova Assistant
- [FloatingAiAssistant.tsx:239-265](file:///c:/lets%20do%20it/src/components/ai/FloatingAiAssistant.tsx#L239-L265) reads `localStorage.getItem('newspro_articles_cache_v2')` and listens only for cross-tab `window.addEventListener('storage', loadNews)`.
- **No module in `src/` or `api/` ever writes `'newspro_articles_cache_v2'`** (`newsService.ts` writes `'life_os_backend_news_cache_v2'` and `'life_os_fallback_open_channels'`).
- **Impact:** Nova Assistant **permanently displays and summarizes 3 hardcoded dummy placeholder stories (`DEFAULT_NEWS_STORIES` at [L76-L101](file:///c:/lets%20do%20it/src/components/ai/FloatingAiAssistant.tsx#L76-L101))** regardless of live news loaded in `PulseFlowPage`.

### RC-3.2 Missing `/api/news` Dev Middleware & Misleading Offline Catalog Timestamps
- [vite.config.ts](file:///c:/lets%20do%20it/vite.config.ts#L9-L40) mounts `/api/ai` but **does not mount `/api/news`**. Under `npm run dev`, `fetchVercelLiveNews()` ([newsService.ts:107](file:///c:/lets%20do%20it/src/services/newsService.ts#L107)) fetches SPA HTML (`index.html`), fails `res.json()`, and returns `null`.
- When live feeds fail or fallback triggers, `PulseFlowPage.tsx` uses `MASTER_NEWS_CATALOG` ([PulseFlowPage.tsx:61-159](file:///c:/lets%20do%20it/src/pages/PulseFlowPage.tsx#L61-L159)), whose static/historical headlines compute `timestamp: Date.now() - ...` and display labels like `"45 minutes ago"`, presenting stale catalog stories as breaking real-time events to both users and the Jarvis briefing prompt.

### RC-3.3 Rigid Briefing Prompt vs Partial Feed & Snippet Truncation
- `handleLoadBriefing()` ([PulseFlowPage.tsx:1130-1145](file:///c:/lets%20do%20it/src/pages/PulseFlowPage.tsx#L1130-L1145)) sends 15 truncated snippets (`description.slice(0, 180)`) with `[NO_SEARCH]` and requires **exactly 5 fixed category bullets** (`India`, `Tamil Nadu/Local`, `Tech & AI`, `Markets/Economy`, `Global`).
- **Impact:** When the user's loaded slice lacks one or more regions (e.g. while filtered to `Sports` or `Technology`, or when feeds partially fail), the model is pressured to fill all 5 slots from insufficient snippets, increasing extrapolation/hallucination risk.
- Additionally, [newsService.ts:286](file:///c:/lets%20do%20it/src/services/newsService.ts#L286) embeds `NEWSDATA_API_KEY` directly in client JS, creating shared quota exhaustion risk.

---

## 6. Root Cause Analysis: Conversation Memory, Formatting & Test Gaps

- **Cross-Thread Singleton Memory Leak ([novaOrchestrator.ts:151-163](file:///c:/lets%20do%20it/src/services/novaOrchestrator.ts#L151-L163)):** `globalSessionMemory` is shared across all chats; switching conversations preserves `lastTask` from a prior thread.
- **Multi-Turn Role Flattening ([api/ai.ts:574-578](file:///c:/lets%20do%20it/api/ai.ts#L574-L578)):** `rawMessages` is joined into one user text string instead of Gemini multi-turn `contents` objects (`user`/`model`), and any `system` role message is prefixed `'User:'`.
- **Error Turn Pollution ([FloatingAiAssistant.tsx:415-417](file:///c:/lets%20do%20it/src/components/ai/FloatingAiAssistant.tsx#L415-L417)):** Assistant error messages (`isError: true`) are included in subsequent `chatHistory` payloads sent to the model.
- **Hardcoded Offline Tech Fabrications & Test Blind Spots ([aiService.ts:605-607](file:///c:/lets%20do%20it/src/services/aiService.ts#L605-L607), [L664](file:///c:/lets%20do%20it/src/services/aiService.ts#L664), [novaOrchestrator.ts:876-877](file:///c:/lets%20do%20it/src/services/novaOrchestrator.ts#L876-L877)):** `sendAiChatMessage` aborts `/api/ai` after `2,500 ms` and outputs fabricated percentages (`"cutting inference overhead by over 40%"`) inside `generateContextualAiResponse()`. Meanwhile `processNovaMessage` returns an offline mock path whenever `import.meta.env.VITEST` is truthy, preventing tests from detecting real `/api/ai` or model regressions.

---

## 7. Recommended Fixes (Next Implementation Phase)

1. **Fix Gemini Model IDs & Provider Routing (`api/ai.ts`, `SettingsPage.tsx`, `AiAssistantModal.tsx`, `HealthPage.tsx`, `types/index.ts`, `aiService.ts`):**
   - Standardize on valid, active Google Gemini API models (`gemini-2.5-flash`, `gemini-2.5-flash-lite`, `gemini-2.0-flash`) across defaults, dropdowns, and backend fallbacks.
   - Load server-only `.env` / `.env.local` values safely inside `vite.config.ts` dev middleware (using `loadEnv(mode, process.cwd(), '')` strictly on the Node server side, never leaking non-`VITE_` keys to client bundles) and mount `/api/news` middleware in `vite.config.ts` as well.
   - Preserve structured provider error diagnostics (distinguishing missing key, invalid API key `401/403`, invalid model `404`, quota/rate limit `429`, and grounding tool fallback) and return actual `provider` & `model` in `AiApiResponse`.
   - Honor `preferredProvider` (`openai` vs `gemini`) and `body.model` for `parse_instruction` and `summarize`, implementing dedicated summarization handling when `action === 'summarize'`.
   - Fix `HealthPage.tsx` to call `runAiPrompt(...)` instead of raw `fetch('/api/ai')` with missing `action`.

2. **Fix Workspace Context Hydration, Dates & Planning Accuracy (`FloatingAiAssistant.tsx`, `aiService.ts`, `novaOrchestrator.ts`, `AppContext.tsx`, `api/ai.ts`, `taskService.ts`):**
   - Use local `today()` ([src/utils/dates.ts](file:///c:/lets%20do%20it/src/utils/dates.ts#L3-L5)) consistently instead of UTC `toISOString().slice(0, 10)`, and prevent `dbRowToTask()` from fabricating today's due date for undated DB rows (`due_date: null`).
   - Guard `AppContext.overdueTasks` with `Boolean(t.dueDate)` and reuse `occurrenceEngine.getTasksForDate()` + `dailyCompletionService` completions when constructing Nova's `todaysTasks` and `routines` snapshot.
   - Inject structured pending tasks, today's scheduled occurrences (with times/priorities/durations), overdue task titles, routines completion state, and schedules into `sendLiveAiChat()` AND into `api/ai.ts` (`action: 'chat'`) system context — explicitly instructing Nova to ground task summaries and daily schedules strictly on provided IDs/titles/dates without inventing tasks.
   - Refine `detectIntent()` in `novaOrchestrator.ts` so planning/summarizing prompts (`"Plan my day..."`, `"Summarize pending tasks..."`) route to planning/chat rather than `TASK_CREATE`, scope `memory` per `conversationId`, filter `isError` messages out of API history, pass multi-turn Gemini `contents` cleanly, and implement or delegate `TASK_COMPLETE` / `TASK_DELETE` / full `TASK_UPDATE` safely.

3. **Fix News Grounding Pipeline (`PulseFlowPage.tsx`, `FloatingAiAssistant.tsx`, `newsService.ts`):**
   - Share live fetched articles through a single canonical cache key + same-tab custom event (`lifeos:news-updated`) so `FloatingAiAssistant` reads actual fetched news instead of static `DEFAULT_NEWS_STORIES`, clearly flagging offline/cached status instead of pretending stale `MASTER_NEWS_CATALOG` entries happened `"45 minutes ago"`.
   - Ground `handleLoadBriefing()` strictly in whichever articles are actually present in `pool` (allowing omitted sections when categories aren't in the feed rather than forcing 5 fixed slots).
   - Move `NewsData.io` key access server-side into `api/news.ts` in a follow-up hardening change.

---

## 8. Testing Requirements for Implementation Verification

Before approving the follow-up implementation as complete, verify with:
1. **Unit Tests:**
   - `api/ai.ts`: valid Gemini model ID list; OpenAI execution on `parse_instruction` and `summarize`; `chat` context injection (`todaysTasks`, `overdueTasks`, `today`); HTTP error differentiation (`401`/`403` vs `404` vs `429`) without leaking secrets; multi-turn Gemini `contents` role mapping.
   - `novaOrchestrator.ts`: `"Plan my day..."` and `"Summarize my pending tasks..."` do **not** create bogus tasks (`TASK_CREATE`); per-conversation `memory` isolation; year rollover date parsing.
   - `AppContext` / `dates.ts`: undated tasks (`dueDate === ''`) never appear in `overdueTasks`; local `today()` matches IST midnight–05:30 AM correctly.
   - `newsService.ts` / cache sync: canonical cache sync updates `FloatingAiAssistant` articles in the same tab without `DEFAULT_NEWS_STORIES` overwriting live feeds.
2. **Integration Tests (Mocked HTTP + Local Dev Middleware):**
   - `vite.config.ts` dev middleware serves both `/api/ai` (loading server env safely via `loadEnv` without client leakage) and `/api/news` returning JSON.
   - `HealthPage` AI reflection prompt sends valid schema (`action: 'chat'` via `runAiPrompt`).
   - `npm run build`, `npm run lint`, and full `vitest run` pass cleanly with explicit verification of live `/api/ai` failure diagnostics.
