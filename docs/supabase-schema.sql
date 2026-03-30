create table if not exists public.dashboard_state (
  id text primary key,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default timezone('utc', now())
);

create or replace function public.set_dashboard_state_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

drop trigger if exists dashboard_state_set_updated_at on public.dashboard_state;

create trigger dashboard_state_set_updated_at
before update on public.dashboard_state
for each row
execute function public.set_dashboard_state_updated_at();

insert into public.dashboard_state (id, payload)
values ('main', '{}'::jsonb)
on conflict (id) do nothing;

alter table public.dashboard_state enable row level security;

drop policy if exists "Dashboard state read auth" on public.dashboard_state;
drop policy if exists "Dashboard state insert auth" on public.dashboard_state;
drop policy if exists "Dashboard state update auth" on public.dashboard_state;
drop policy if exists "Dashboard state read anon" on public.dashboard_state;
drop policy if exists "Dashboard state insert anon" on public.dashboard_state;
drop policy if exists "Dashboard state update anon" on public.dashboard_state;

create policy "Dashboard state read auth"
on public.dashboard_state
for select
to authenticated
using (id = 'main');

create policy "Dashboard state insert auth"
on public.dashboard_state
for insert
to authenticated
with check (id = 'main');

create policy "Dashboard state update auth"
on public.dashboard_state
for update
to authenticated
using (id = 'main')
with check (id = 'main');

create policy "Dashboard state read anon"
on public.dashboard_state
for select
to anon
using (id = 'main');

create policy "Dashboard state insert anon"
on public.dashboard_state
for insert
to anon
with check (id = 'main');

create policy "Dashboard state update anon"
on public.dashboard_state
for update
to anon
using (id = 'main')
with check (id = 'main');

grant usage on schema public to anon, authenticated;
grant select, insert, update on public.dashboard_state to anon, authenticated;

do $$
begin
  alter publication supabase_realtime add table public.dashboard_state;
exception
  when duplicate_object then null;
end
$$;
