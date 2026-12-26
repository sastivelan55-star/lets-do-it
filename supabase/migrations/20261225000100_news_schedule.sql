create extension if not exists pg_cron;
create extension if not exists pg_net;
-- Change this origin for a different installation. Only a news-specific token is sent.
select cron.schedule('lifeos-news', '*/5 * * * *', $job$
  select net.http_post(
    url := 'https://lets-do-it-cr4w.vercel.app/api/news?sync=1',
    headers := jsonb_build_object('Content-Type','application/json','X-News-Token',credential::text),
    body := '{}'::jsonb, timeout_milliseconds := 55000
  ) from news_private.control where singleton;
$job$);
