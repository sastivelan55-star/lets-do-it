-- Only the existing job token may claim and finish a lease. No table access for readers.
alter table news_private.jobs enable row level security;
alter table news_private.control enable row level security;
alter table news_private.articles enable row level security;
revoke all on schema news_private from anon,authenticated,public;
revoke all on all tables in schema news_private from anon,authenticated,public;
create function news_private.dispatch(secret text, batch jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from news_private.control where credential::text=secret) then return null; end if;
 if batch is null then return public.news_claim(secret); end if;
 return to_jsonb(public.news_commit((batch->>'job')::bigint,batch->'records',batch->'states',batch->'results'));
end $$;
revoke all on function news_private.dispatch(text,jsonb) from public,anon,authenticated;
grant usage on schema news_private to anon;
grant execute on function news_private.dispatch(text,jsonb) to anon;
create function public.news_dispatch(secret text, batch jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select news_private.dispatch(secret,batch)
$$;
revoke all on function public.news_dispatch(text,jsonb) from public,authenticated;
grant execute on function public.news_dispatch(text,jsonb) to anon;
grant execute on function public.news_page(bigint,bigint,text) to anon,authenticated;
notify pgrst,'reload schema';
