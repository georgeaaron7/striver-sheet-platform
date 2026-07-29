-- Run this once in Supabase Dashboard -> SQL Editor.
-- It creates one private sync document per authenticated user.
create table if not exists public.user_sync (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.user_sync enable row level security;

revoke all on table public.user_sync from anon;
grant select on table public.user_sync to anon;
grant select, insert, update on table public.user_sync to authenticated;

drop policy if exists "Users can read their own sync data" on public.user_sync;
create policy "Users can read their own sync data"
on public.user_sync for select
to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "Users can create their own sync data" on public.user_sync;
create policy "Users can create their own sync data"
on public.user_sync for insert
to authenticated
with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own sync data" on public.user_sync;
create policy "Users can update their own sync data"
on public.user_sync for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);
