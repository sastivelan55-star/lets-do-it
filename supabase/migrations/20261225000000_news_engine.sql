-- Server-only. No dependency on user sessions or personal data.
create schema if not exists news_private;
revoke all on schema news_private from public;
create table news_private.jobs (
 id bigint generated always as identity primary key,
 started timestamptz not null default now(), finished timestamptz,
 status text not null default 'running', changed int default 0, health jsonb
);
create table news_private.control (
 singleton boolean primary key default true check(singleton),
 credential uuid not null default gen_random_uuid(),
 lease bigint, next_run timestamptz, success timestamptz,
 providers jsonb not null default '{}'
);
insert into news_private.control default values;
create table news_private.articles (
 id text primary key, revision bigint not null, article jsonb not null,
 published timestamptz, created timestamptz not null default now()
);
create index news_delta on news_private.articles (revision desc,id desc);
create index news_published on news_private.articles (published desc);
create index news_expiry on news_private.articles (created);

create function public.news_claim(token text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c news_private.control; job bigint;
begin
 select * into c from news_private.control where singleton for update;
 if token is distinct from c.credential::text then return null; end if;
 if c.next_run > now() or exists(select from news_private.jobs where id=c.lease and started>now()-interval '4 minutes') then
   return '{"busy":true}'::jsonb;
 end if;
 update news_private.jobs set status='expired',finished=now() where id=c.lease and finished is null;
 insert into news_private.jobs default values returning id into job;
 update news_private.control set lease=job,next_run=date_trunc('minute',now())+interval '5 minutes';
 return jsonb_build_object('job',job,'state',c.providers);
end $$;

create function public.news_commit(job bigint, records jsonb, states jsonb, results jsonb)
returns int language plpgsql security definer set search_path='' as $$
declare n int; healthy boolean; failed boolean;
begin
 perform 1 from news_private.control where lease=job for update;
 if not found then raise exception 'stale news lease'; end if;
 insert into news_private.articles as a(id,revision,article,published)
 select x->>'id',job,x,(x->>'published_at')::timestamptz from jsonb_array_elements(records) x
 on conflict(id) do update set revision=job,
 article=excluded.article || jsonb_build_object('published_at',coalesce(a.article->>'published_at',excluded.article->>'published_at')),
 published=coalesce(a.published,excluded.published)
 where (a.article - 'published_at') is distinct from (excluded.article - 'published_at')
    or (a.published is null and excluded.published is not null);
 get diagnostics n = row_count;
 select bool_or(x->>'status' in ('ok','unchanged')),bool_or(x->>'status'='error')
 into healthy,failed from jsonb_array_elements(results) x;
 update news_private.jobs set finished=now(), changed=n, health=results,
 status=case when healthy and failed then 'partial' when healthy then 'ok' when failed then 'failed' else 'idle' end where id=job;
 update news_private.control set lease=null,providers=states,success=case when healthy then now() else success end;
 delete from news_private.jobs where started<now()-interval '30 days';
 delete from news_private.articles where created<now()-interval '14 days';
 return n;
end $$;

create function public.news_page(since_id bigint, before_id bigint, before_key text)
returns jsonb language sql stable security definer set search_path='' as $$
 with page as (
 select revision,id,article from news_private.articles
 where revision>since_id and (revision,id)<(before_id,before_key)
 order by revision desc,id desc limit 81
 )
 select jsonb_build_object('fetchedAt',success,'revision',coalesce((select max(revision) from news_private.articles),0),
 'items',coalesce((select jsonb_agg(article || jsonb_build_object('revision',revision) order by revision desc,id desc) from page),'[]'::jsonb))
 from news_private.control
$$;
revoke all on function public.news_claim(text),public.news_commit(bigint,jsonb,jsonb,jsonb),public.news_page(bigint,bigint,text) from public,anon,authenticated;
grant execute on function public.news_claim(text),public.news_commit(bigint,jsonb,jsonb,jsonb),public.news_page(bigint,bigint,text) to service_role;
