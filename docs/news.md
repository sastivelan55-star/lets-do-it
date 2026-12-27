# News operations

## Deploy

1. Set VITE_SUPABASE_ANON_KEY and VITE_SUPABASE_URL on the Vercel project. Keep the service role out of frontend variables. Deploy the API before scheduling. An installation without its news tables serves a limited on-demand feed with scheduled=false.
2. As database owner apply supabase/migrations/20261225000000_news_engine.sql once. For a different deployment change the target origin in 20261225000100_news_schedule.sql before applying it. Apply the news_access, news_reader, news_guard and news_photos migrations in sequence. Only schedule the production project. Enable pg_cron and pg_net through that migration. Do not point staging at production. The private UUID authorizes only news ticks. It never goes to a reader. Restrict database access to pg_net request tables and rotate the UUID if exposed.
3. Confirm two runs five minutes apart using the queries below, then inspect GET /api/news?stream=1 for scheduled=true and a recent fetchedAt. A successful HTTP response alone does not prove scheduling. The cron job dispatches even if nobody has opened the site. Clock alignment is UTC. Requests may finish later than the scheduled start.

```sql
select jobname, schedule, active from cron.job where jobname='lifeos-news';
select started,finished,status,changed,health from news_private.jobs order by id desc limit 10;
select created,status_code,timed_out,error_msg from net._http_response order by created desc limit 10;
-- Pause only this job if needed
-- select cron.unschedule('lifeos-news');
```

GET /api/news?stream=1&since=0 returns at most 80 records per page. Follow next as cursor with the original since, then save the first page revision for the next poll. Ordering is by change revision and identifier. The reader sorts by known publication date. Missing publication dates remain unknown. Health includes call counts, HTTP status when available, backoff, item counts and elapsed time. The guarded production writer does not purge jobs or stories. Monitor storage and configure retention separately. Successful unchanged responses count as checks. An error never overwrites an article. The previous client snapshot survives network outages. Expiration of the server cache does not purge bookmarks or already open pages.

## Providers

Check .env.example. No paid-provider calls are enabled by default. For each contracted API, set the API_KEY, LICENSED=true and DAILY_REQUESTS under its own prefix. Supply the budget authorized for this installation, allowing headroom for other uses of the account. Daily counters reset at UTC midnight. Provider attempts are counted even on failure, persisted on commit. A worker crash before commit can lose those counters. Use upstream account caps as well. Review content reuse, display, imagery, caching and attribution rights for your deployment before enabling feeds. Quotas and plan terms vary. No publisher paywall is bypassed.

* [GNews](https://gnews.io/), [NewsAPI](https://newsapi.org/pricing), [NewsData](https://newsdata.io/pricing). Development plans can be delayed or restrict production. The API adapters request a single configured country per tick.
* GDELT uses the official lastupdate.txt GKG snapshot every 15 minutes. Titles and social preview URLs come from publisher metadata. The snapshot time is never presented as publication time. NWS uses the active severe/extreme alert feed without a limit query parameter.
* [Global Voices](https://globalvoices.org/about/) headline links, [PIB](https://www.pib.gov.in/content/3604_2_CopyrightPolicy.aspx?lang=1&reg=6), [USGS](https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php), [NASA](https://www.nasa.gov/nasa-brand-center/images-and-media/) and [UK OGL](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). Respect third-party exceptions. Emergency news is informational, not a replacement for official alerts.
* NEWS_LICENSED_FEEDS accepts up to twelve operator-controlled JSON entries with unique name, public HTTPS url, category, language code, location (city, district, state, country) and interval in seconds. For local coverage use category Local. Set interval at least as long as the publisher permits. Never accept user-controlled URLs here. Only one same-origin redirect is followed. Language and place tagging are heuristic. Geographic coverage depends on feeds. Similar headlines are linked without deleting independent reporting.

## Independent local test

Install Node 24 and run npm ci. In one shell run npm run news:worker. This single-process development service owns .news-db and listens only on 127.0.0.1:8787. It uses the same PostgreSQL functions in PGlite and ticks immediately and every 300 seconds. Set NEWS_MAX_RUNS=2 for a bounded check. In another shell set NEWS_LOCAL_WORKER=1 before npm run dev. The dev server forwards feed reads only. Without it Vite uses direct public providers. The existing Python API is available as a fallback via VITE_NEWS_API_URL.

Run npm run test and npm run build. For actual external requests set NEWS_LIVE_TEST=1 before npm run test -- src/tests/newsDatabase.test.ts --reporter=verbose --silent=false. This test uses a disposable local database and public sources, never production data. Provider timeouts should appear in the report while healthy feeds still ingest.

## Personalization

Guest settings stay on the device. Signed-in readers use news_readers with owner-only policies and a local retry copy. The latest preference document wins on conflict. Saved clips retain up to 120 snippets locally per profile. Reading history and recent searches require opt-in. GPS is requested once per click, stays in memory and is used only with event coordinates. Alerts appear inside News only. Trending estimates keyword frequency in loaded articles. For Guardian coverage, set GUARDIAN_LICENSED=true, GUARDIAN_API_KEY and GUARDIAN_DAILY_REQUESTS within your contract. Run node e2e/news-live.mjs with Chrome installed for the 15-minute check.

Photo enrichment checks a maximum of 12 official publisher pages per scheduled run. Missing article images fall back to a publisher icon or initials. Photos are referenced at the original host, so publishers may block or remove them. The interactive node e2e/news-account.mjs test needs two manual sign-ins with the same test account. It checks saved search persistence across separate browser contexts.
