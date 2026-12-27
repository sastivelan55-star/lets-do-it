-- Photo lookups run alongside ingestion. Only a successful photo changes the feed revision.
alter table news_private.articles add column photo_checked timestamptz;
create index news_photo_queue on news_private.articles(photo_checked nulls first, created desc)
 where coalesce(article->>'image_url','')='' and article->>'domain' in
 ('pib.gov.in','www.pib.gov.in','www.gov.uk','www.nasa.gov','science.nasa.gov','globalvoices.org');

create or replace function news_private.dispatch(secret text, batch jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare claim jsonb; n int; tick bigint; incoming jsonb; enriched int;
begin
 if not exists(select from news_private.control where credential::text=secret) then return null; end if;
 if batch is null then
  claim:=public.news_claim(secret);
  if claim ? 'busy' then return claim; end if;
  return claim || jsonb_build_object('photos',coalesce((select jsonb_agg(row) from (
    select id,article->>'url' url from news_private.articles
    where coalesce(article->>'image_url','')='' and article->>'domain' in
    ('pib.gov.in','www.pib.gov.in','www.gov.uk','www.nasa.gov','science.nasa.gov','globalvoices.org')
    and (photo_checked is null or photo_checked < now()-interval '24 hours')
    order by photo_checked nulls first,created desc limit 12
  ) row),'[]'::jsonb));
 end if;
 tick:=(batch->>'job')::bigint;
 select coalesce(jsonb_agg(case when coalesce(x->>'image_url','')='' and coalesce(a.article->>'image_url','')<>''
 then x||jsonb_build_object('image_url',a.article->>'image_url') else x end),'[]'::jsonb)
 into incoming from jsonb_array_elements(batch->'records') x left join news_private.articles a on a.id=x->>'id';
 n:=public.news_commit(tick,incoming,batch->'states',batch->'results');
 with photos as (
   select x->>'id' id,case when x->>'image' like 'https://%' and length(x->>'image')<=2048 then x->>'image' end image
   from jsonb_array_elements(batch->'photos') x limit 12
 ), changed as (
   update news_private.articles a set photo_checked=now(),
     article=case when p.image is null then a.article else a.article||jsonb_build_object('image_url',p.image) end,
     revision=case when p.image is null then a.revision else tick end
   from photos p where a.id=p.id and coalesce(a.article->>'image_url','')=''
   returning p.image
 ) select count(image) into enriched from changed;
 if enriched>0 then update news_private.jobs set changed=n+enriched where id=tick; end if;
 return to_jsonb(n+enriched);
end $$;
