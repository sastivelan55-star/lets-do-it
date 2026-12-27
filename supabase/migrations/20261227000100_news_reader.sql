-- Keep each reader's saved items, follows, searches, collections and opt-in signals
-- in a single user-owned document, independent of application-wide settings.
create table public.news_readers (
 user_id uuid primary key references auth.users(id) on delete cascade,
 preferences jsonb not null default '{}' check(jsonb_typeof(preferences)='object' and octet_length(preferences::text)<=1500000),
 updated_at timestamptz not null default now()
);
alter table public.news_readers enable row level security;
revoke all on public.news_readers from anon,public,authenticated;
grant select,insert,update,delete on public.news_readers to authenticated;
create policy own_news_reader on public.news_readers for all to authenticated
 using((select auth.uid())=user_id) with check((select auth.uid())=user_id);

create index news_search_idx on news_private.articles using gin
 (to_tsvector('simple',coalesce(article->>'title','') || ' ' || coalesce(article->>'description','') || ' ' || coalesce(article->>'location','')));
create index news_topic_idx on news_private.articles ((article->>'category'),published desc);
create index news_source_idx on news_private.articles ((article->>'provider'),published desc);
create index news_cluster_idx on news_private.articles ((article->>'cluster_id'));
create index news_coords_idx on news_private.articles
 (((article->>'latitude')::double precision),((article->>'longitude')::double precision)) where article->>'latitude' is not null;

create function public.news_archive(terms text, after_key text default '') returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(a.article || jsonb_build_object('revision',a.revision,'discovered_at',a.created) order by a.id),'[]')
 from (select * from news_private.articles where id>after_key and length(terms) between 2 and 120
 and to_tsvector('simple',coalesce(article->>'title','') || ' ' || coalesce(article->>'description','') || ' ' || coalesce(article->>'location',''))
 @@ plainto_tsquery('simple',terms) order by id limit 40) a
$$;
revoke all on function public.news_archive(text,text) from public;
grant execute on function public.news_archive(text,text) to anon,authenticated;
create or replace function public.news_page(since_id bigint, before_id bigint, before_key text)
returns jsonb language sql stable security definer set search_path='' as $$
 with page as (
 select revision,id,article,created from news_private.articles
 where revision>since_id and (revision,id)<(before_id,before_key)
 order by revision desc,id desc limit 81
 )
 select jsonb_build_object('fetchedAt',success,'revision',coalesce((select max(revision) from news_private.articles),0),
 'items',coalesce((select jsonb_agg(article || jsonb_build_object('revision',revision,'discovered_at',created) order by revision desc,id desc) from page),'[]'::jsonb))
 from news_private.control
$$;
notify pgrst,'reload schema';
