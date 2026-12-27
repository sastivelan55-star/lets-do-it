create or replace function public.news_claim(token text) returns jsonb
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
 update news_private.control set lease=job,next_run=date_trunc('minute',now())+interval '5 minutes' where singleton;
 return jsonb_build_object('job',job,'state',c.providers);
end $$;

create or replace function public.news_commit(job bigint, records jsonb, states jsonb, results jsonb)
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
 update news_private.control set lease=null,providers=states,success=case when healthy then now() else success end where singleton and lease=job;
 return n;
end $$;
