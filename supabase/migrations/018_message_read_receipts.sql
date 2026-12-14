-- ============================================================
-- SPACE — Migration 018: message read receipts
-- ============================================================
-- Per-member, per-message read state for Convo receipts.
-- "Delivered" is defined as: the message is stored and visible
-- to the Space's members (it exists in an authorized channel).
-- "Read" requires an actual message_reads row written when a
-- member views the Convo — never inferred from presence.
-- ============================================================

create table if not exists public.message_reads (
  message_id uuid not null references public.messages (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  space_id uuid not null references public.spaces (id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (message_id, user_id)
);

create index if not exists idx_message_reads_space
  on public.message_reads (space_id);

alter table public.message_reads enable row level security;

drop policy if exists "message_reads_select_members" on public.message_reads;
create policy "message_reads_select_members"
  on public.message_reads for select
  to authenticated
  using (public.is_space_member(space_id));

drop policy if exists "message_reads_insert_self" on public.message_reads;
create policy "message_reads_insert_self"
  on public.message_reads for insert
  to authenticated
  with check (user_id = auth.uid() and public.is_space_member(space_id));

-- Members may only ever write their OWN read rows; the RPC below
-- is the normal path and runs as security definer.
drop policy if exists "message_reads_delete_self" on public.message_reads;
create policy "message_reads_delete_self"
  on public.message_reads for delete
  to authenticated
  using (user_id = auth.uid());

-- Mark every Convo message in a Space (not authored by the
-- caller) as read by the caller.  Viewing the Convo tab means
-- the member has seen the full loaded history.
create or replace function public.mark_convo_read(p_space_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if not public.is_space_member(p_space_id) then
    raise exception 'Not a member of this Space';
  end if;
  insert into public.message_reads (message_id, user_id, space_id)
  select m.id, auth.uid(), m.space_id
  from public.messages m
  where m.space_id = p_space_id
    and m.author_id <> auth.uid()
    and m.activity_space_id is null
    and m.is_deleted is not true
  on conflict (message_id, user_id) do nothing;
end;
$$;

grant execute on function public.mark_convo_read(uuid) to authenticated;

-- Realtime: receipt updates propagate to other members.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'message_reads'
  ) then
    alter publication supabase_realtime add table public.message_reads;
  end if;
end $$;
