-- Milestones, waiting items, project/task/file references and the participation
-- log share an event's lifecycle. No cascades into other Orbit modules.
create table public.orbit_events (
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 id text not null check (id='preferences' or id ~ '^[a-f0-9-]{36}$'),
 data jsonb not null check(jsonb_typeof(data)='object' and octet_length(data::text)<=750000),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 primary key(user_id,id),
 constraint event_record_shape check(id='preferences' or data='{}'::jsonb or (
    (data ?& array['id','name','milestones','waiting','zone','status','log']) and data->>'id'=id
    and jsonb_typeof(data->'milestones')='array' and jsonb_typeof(data->'waiting')='array'
    and jsonb_typeof(data->'log')='array'))
);
create index orbit_events_sync on public.orbit_events(user_id,updated_at,id);
create index orbit_events_project on public.orbit_events(user_id,(data->>'project'));
alter table public.orbit_events enable row level security;
revoke all on public.orbit_events from public, anon, authenticated;
grant select,insert,update on public.orbit_events to authenticated;
create policy owner_events on public.orbit_events for all to authenticated
 using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
notify pgrst,'reload schema';
