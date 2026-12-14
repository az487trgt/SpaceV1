-- ============================================================
-- 028 — Milky Way: anonymous Activity discovery
--
-- Independent top-level section. Activities are NOT tied to
-- Parent Spaces or Activity Spaces. Creator identity is never
-- exposed to clients: base tables get NO select grant — all
-- reads go through security-definer views/RPCs that hide
-- creator_id and null out engagement stats on own activities.
-- Discussion commenters show their real profile (name/avatar).
-- ============================================================

-- ── 1. Tables ────────────────────────────────────────────────

create table if not exists public.mw_activities (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 140),
  description text not null default '' check (char_length(description) <= 5000),
  cover_storage_path text,
  status text not null default 'published' check (status in ('published', 'removed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  edited_at timestamptz
);
create index if not exists idx_mw_activities_feed
  on public.mw_activities (status, created_at desc);

create table if not exists public.mw_activity_media (
  id uuid primary key default gen_random_uuid(),
  activity_id uuid not null references public.mw_activities (id) on delete cascade,
  kind text not null default 'image' check (kind in ('image', 'file')),
  storage_path text not null,
  name text not null default '',
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists idx_mw_media_activity on public.mw_activity_media (activity_id);

create table if not exists public.mw_comments (
  id uuid primary key default gen_random_uuid(),
  activity_id uuid not null references public.mw_activities (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text check (is_deleted = true or (body is not null and char_length(trim(body)) > 0)),
  is_deleted boolean not null default false,
  edited_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_mw_comments_activity on public.mw_comments (activity_id, created_at);

create table if not exists public.mw_hearts (
  activity_id uuid not null references public.mw_activities (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (activity_id, user_id)
);

create table if not exists public.mw_catchups (
  activity_id uuid not null references public.mw_activities (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (activity_id, user_id)
);

create table if not exists public.mw_saved (
  activity_id uuid not null references public.mw_activities (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (activity_id, user_id)
);

create table if not exists public.mw_reports (
  id uuid primary key default gen_random_uuid(),
  activity_id uuid references public.mw_activities (id) on delete cascade,
  comment_id uuid references public.mw_comments (id) on delete cascade,
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  reason text not null check (char_length(trim(reason)) between 1 and 500),
  status text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  created_at timestamptz not null default now(),
  check (activity_id is not null or comment_id is not null)
);

create table if not exists public.mw_moderators (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  granted_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.mw_activity_stats (
  activity_id uuid primary key references public.mw_activities (id) on delete cascade,
  hearts_count int not null default 0,
  catchups_count int not null default 0,
  comments_count int not null default 0,
  views_count int not null default 0,
  updated_at timestamptz not null default now()
);

-- ── 2. Helper functions (security definer — bypass base RLS) ──

create or replace function public.is_mw_moderator()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (select 1 from public.mw_moderators where user_id = auth.uid());
$$;

create or replace function public.mw_activity_published(p_activity_id uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.mw_activities
    where id = p_activity_id and status = 'published'
  );
$$;

create or replace function public.mw_is_own_mw_activity(p_activity_id uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.mw_activities
    where id = p_activity_id and creator_id = auth.uid()
  );
$$;

grant execute on function public.is_mw_moderator() to authenticated;
grant execute on function public.mw_activity_published(uuid) to authenticated;
grant execute on function public.mw_is_own_mw_activity(uuid) to authenticated;

-- ── 3. RLS ───────────────────────────────────────────────────

alter table public.mw_activities enable row level security;
alter table public.mw_activity_media enable row level security;
alter table public.mw_comments enable row level security;
alter table public.mw_hearts enable row level security;
alter table public.mw_catchups enable row level security;
alter table public.mw_saved enable row level security;
alter table public.mw_reports enable row level security;
alter table public.mw_moderators enable row level security;
alter table public.mw_activity_stats enable row level security;

-- Privilege lockdown: NO select on base tables — reads only via
-- the public views / RPCs below. (Supabase default privileges
-- would otherwise expose creator_id.)
revoke all on public.mw_activities from anon, authenticated;
revoke all on public.mw_activity_media from anon, authenticated;
revoke all on public.mw_comments from anon, authenticated;
revoke all on public.mw_hearts from anon, authenticated;
revoke all on public.mw_catchups from anon, authenticated;
revoke all on public.mw_saved from anon, authenticated;
revoke all on public.mw_reports from anon, authenticated;
revoke all on public.mw_moderators from anon, authenticated;
revoke all on public.mw_activity_stats from anon, authenticated;

grant insert, update, delete on public.mw_activities to authenticated;
grant insert, delete on public.mw_activity_media to authenticated;
grant insert, update, delete on public.mw_comments to authenticated;
grant insert, delete on public.mw_hearts to authenticated;
grant insert, delete on public.mw_catchups to authenticated;
grant select, insert, delete on public.mw_saved to authenticated;
grant insert, select on public.mw_reports to authenticated;
-- mw_moderators, mw_activity_stats: no client privileges at all.

create policy "mwa_insert_own" on public.mw_activities for insert to authenticated
  with check (creator_id = auth.uid() and status = 'published');
create policy "mwa_update_own" on public.mw_activities for update to authenticated
  using (creator_id = auth.uid())
  with check (creator_id = auth.uid());
create policy "mwa_delete_own" on public.mw_activities for delete to authenticated
  using (creator_id = auth.uid());

create policy "mwm_insert_own_activity" on public.mw_activity_media for insert to authenticated
  with check (
    exists (select 1 from public.mw_activities a
            where a.id = activity_id and a.creator_id = auth.uid())
  );
create policy "mwm_delete_own_activity" on public.mw_activity_media for delete to authenticated
  using (
    exists (select 1 from public.mw_activities a
            where a.id = activity_id and a.creator_id = auth.uid())
  );

create policy "mwc_insert_member" on public.mw_comments for insert to authenticated
  with check (author_id = auth.uid() and public.mw_activity_published(activity_id));
create policy "mwc_update_own" on public.mw_comments for update to authenticated
  using (author_id = auth.uid() and is_deleted = false)
  with check (author_id = auth.uid());
create policy "mwc_delete_own" on public.mw_comments for delete to authenticated
  using (author_id = auth.uid());

-- Hearts / Catch-ups: self only, never on own activities.
create policy "mwh_insert_self_not_own" on public.mw_hearts for insert to authenticated
  with check (
    user_id = auth.uid()
    and public.mw_activity_published(activity_id)
    and not public.mw_is_own_mw_activity(activity_id)
  );
create policy "mwh_delete_self" on public.mw_hearts for delete to authenticated
  using (user_id = auth.uid());

create policy "mwcu_insert_self_not_own" on public.mw_catchups for insert to authenticated
  with check (
    user_id = auth.uid()
    and public.mw_activity_published(activity_id)
    and not public.mw_is_own_mw_activity(activity_id)
  );
create policy "mwcu_delete_self" on public.mw_catchups for delete to authenticated
  using (user_id = auth.uid());

create policy "mws_insert_self" on public.mw_saved for insert to authenticated
  with check (user_id = auth.uid() and public.mw_activity_published(activity_id));
create policy "mws_select_own" on public.mw_saved for select to authenticated
  using (user_id = auth.uid());
create policy "mws_delete_self" on public.mw_saved for delete to authenticated
  using (user_id = auth.uid());

create policy "mwr_insert_member" on public.mw_reports for insert to authenticated
  with check (reporter_id = auth.uid());
create policy "mwr_select_own_or_mod" on public.mw_reports for select to authenticated
  using (reporter_id = auth.uid() or public.is_mw_moderator());

-- ── 4. Public read views (creator-safe columns only) ────────

create or replace view public.mw_activities_public as
select
  a.id,
  a.title,
  a.description,
  a.cover_storage_path,
  a.created_at,
  a.updated_at,
  a.edited_at,
  (a.creator_id = auth.uid()) as is_mine,
  -- Engagement stats are NULL for the creator — enforced here,
  -- not in the UI.
  case when a.creator_id = auth.uid() then null
       else coalesce(s.hearts_count, 0) end as hearts_count,
  case when a.creator_id = auth.uid() then null
       else coalesce(s.catchups_count, 0) end as catchups_count,
  coalesce(s.comments_count, 0) as comments_count,
  exists (select 1 from public.mw_hearts h
          where h.activity_id = a.id and h.user_id = auth.uid()) as viewer_hearted,
  exists (select 1 from public.mw_catchups cu
          where cu.activity_id = a.id and cu.user_id = auth.uid()) as viewer_catching,
  exists (select 1 from public.mw_saved sv
          where sv.activity_id = a.id and sv.user_id = auth.uid()) as viewer_saved
from public.mw_activities a
left join public.mw_activity_stats s on s.activity_id = a.id
where a.status = 'published';

create or replace view public.mw_comments_public as
select
  c.id,
  c.activity_id,
  c.author_id,
  p.display_name as author_name,
  p.handle as author_handle,
  p.avatar_url as author_avatar,
  p.initials as author_initials,
  p.tone as author_tone,
  c.body,
  c.edited_at,
  c.created_at
from public.mw_comments c
join public.profiles p on p.id = c.author_id
where c.is_deleted = false
  and exists (
    select 1 from public.mw_activities a
    where a.id = c.activity_id and a.status = 'published'
  );

create or replace view public.mw_media_public as
select m.id, m.activity_id, m.kind, m.storage_path, m.name, m.sort_order, m.created_at
from public.mw_activity_media m
join public.mw_activities a on a.id = m.activity_id
where a.status = 'published';

revoke all on public.mw_activities_public from anon;
revoke all on public.mw_comments_public from anon;
revoke all on public.mw_media_public from anon;
grant select on public.mw_activities_public to authenticated;
grant select on public.mw_comments_public to authenticated;
grant select on public.mw_media_public to authenticated;

-- ── 5. Stats triggers ────────────────────────────────────────

create or replace function public.mw_stats_bump(p_activity_id uuid, p_col text, p_delta int)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  insert into public.mw_activity_stats (activity_id, hearts_count, catchups_count, comments_count, updated_at)
  values (p_activity_id, 0, 0, 0, now())
  on conflict (activity_id) do nothing;
  if p_col = 'hearts_count' then
    update public.mw_activity_stats set hearts_count = greatest(0, hearts_count + p_delta), updated_at = now() where activity_id = p_activity_id;
  elsif p_col = 'catchups_count' then
    update public.mw_activity_stats set catchups_count = greatest(0, catchups_count + p_delta), updated_at = now() where activity_id = p_activity_id;
  elsif p_col = 'comments_count' then
    update public.mw_activity_stats set comments_count = greatest(0, comments_count + p_delta), updated_at = now() where activity_id = p_activity_id;
  end if;
end;
$$;

create or replace function public.mw_trg_heart() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if TG_OP = 'INSERT' then perform public.mw_stats_bump(NEW.activity_id, 'hearts_count', 1);
  elsif TG_OP = 'DELETE' then perform public.mw_stats_bump(OLD.activity_id, 'hearts_count', -1); end if;
  return null;
end; $$;

create or replace function public.mw_trg_catchup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if TG_OP = 'INSERT' then perform public.mw_stats_bump(NEW.activity_id, 'catchups_count', 1);
  elsif TG_OP = 'DELETE' then perform public.mw_stats_bump(OLD.activity_id, 'catchups_count', -1); end if;
  return null;
end; $$;

create or replace function public.mw_trg_comment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if TG_OP = 'INSERT' then
    if NEW.is_deleted = false then perform public.mw_stats_bump(NEW.activity_id, 'comments_count', 1); end if;
    return null;
  end if;
  if TG_OP = 'DELETE' then
    if OLD.is_deleted = false then perform public.mw_stats_bump(OLD.activity_id, 'comments_count', -1); end if;
    return null;
  end if;
  -- UPDATE: only is_deleted flips matter for the count
  if OLD.is_deleted is distinct from NEW.is_deleted then
    perform public.mw_stats_bump(NEW.activity_id, 'comments_count', case when NEW.is_deleted then -1 else 1 end);
  end if;
  return null;
end; $$;

drop trigger if exists mw_trg_heart on public.mw_hearts;
create trigger mw_trg_heart after insert or delete on public.mw_hearts
  for each row execute function public.mw_trg_heart();
drop trigger if exists mw_trg_catchup on public.mw_catchups;
create trigger mw_trg_catchup after insert or delete on public.mw_catchups
  for each row execute function public.mw_trg_catchup();
drop trigger if exists mw_trg_comment on public.mw_comments;
create trigger mw_trg_comment after insert or delete or update on public.mw_comments
  for each row execute function public.mw_trg_comment();

-- ── 6. Discovery feed RPC (keyset-paginated, per-user stable) ──

create or replace function public.mw_feed_page(
  p_cursor_score double precision default null,
  p_cursor_id uuid default null,
  p_limit int default 10
)
returns table (
  id uuid,
  title text,
  description text,
  cover_storage_path text,
  created_at timestamptz,
  updated_at timestamptz,
  edited_at timestamptz,
  is_mine boolean,
  hearts_count int,
  catchups_count int,
  comments_count int,
  viewer_hearted boolean,
  viewer_catching boolean,
  viewer_saved boolean,
  feed_score double precision
)
language plpgsql stable security definer
set search_path = public
as $$
begin
  return query
  with scored as (
    select
      a.id, a.title, a.description, a.cover_storage_path,
      a.created_at, a.updated_at, a.edited_at,
      (a.creator_id = auth.uid()) as is_mine,
      case when a.creator_id = auth.uid() then null else coalesce(s.hearts_count, 0) end as hearts_count,
      case when a.creator_id = auth.uid() then null else coalesce(s.catchups_count, 0) end as catchups_count,
      coalesce(s.comments_count, 0) as comments_count,
      exists (select 1 from public.mw_hearts h
              where h.activity_id = a.id and h.user_id = auth.uid()) as viewer_hearted,
      exists (select 1 from public.mw_catchups cu
              where cu.activity_id = a.id and cu.user_id = auth.uid()) as viewer_catching,
      exists (select 1 from public.mw_saved sv
              where sv.activity_id = a.id and sv.user_id = auth.uid()) as viewer_saved,
      (
        (ln(1 + coalesce(s.hearts_count, 0))
         + 2.0 * ln(1 + coalesce(s.catchups_count, 0))
         + 0.5 * ln(1 + coalesce(s.comments_count, 0)))
        * exp(-extract(epoch from (now() - a.created_at)) / 86400.0 / 14.0)
        + case when a.created_at > now() - interval '48 hours' then 2.0 else 0.0 end
        + ((hashtext(auth.uid()::text || ':' || a.id::text) & 2047)::float8 / 2047.0) * 1.5
      ) as score
    from public.mw_activities a
    left join public.mw_activity_stats s on s.activity_id = a.id
    where a.status = 'published'
  )
  select
    sc.id, sc.title, sc.description, sc.cover_storage_path,
    sc.created_at, sc.updated_at, sc.edited_at, sc.is_mine,
    sc.hearts_count, sc.catchups_count, sc.comments_count,
    sc.viewer_hearted, sc.viewer_catching, sc.viewer_saved, sc.score
  from scored sc
  where p_cursor_score is null
     or sc.score < p_cursor_score
     or (sc.score = p_cursor_score and sc.id > p_cursor_id)
  order by sc.score desc, sc.id asc
  limit greatest(1, least(p_limit, 50));
end;
$$;

grant execute on function public.mw_feed_page(double precision, uuid, int) to authenticated;

-- ── 7. Moderation RPCs (definer; is_mw_moderator checked inside) ──

create or replace function public.mw_moderate_activity(p_activity_id uuid, p_action text)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if not public.is_mw_moderator() then raise exception 'Not a Milky Way moderator'; end if;
  if p_action not in ('remove', 'restore') then raise exception 'Invalid action'; end if;
  update public.mw_activities
    set status = case when p_action = 'remove' then 'removed' else 'published' end,
        updated_at = now()
    where id = p_activity_id;
  if not found then raise exception 'Activity not found'; end if;
end;
$$;

create or replace function public.mw_moderate_comment(p_comment_id uuid, p_action text)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if not public.is_mw_moderator() then raise exception 'Not a Milky Way moderator'; end if;
  if p_action not in ('remove', 'restore') then raise exception 'Invalid action'; end if;
  update public.mw_comments
    set is_deleted = (p_action = 'remove'),
        body = case when p_action = 'remove' then null else body end,
        edited_at = now()
    where id = p_comment_id;
  if not found then raise exception 'Comment not found'; end if;
end;
$$;

grant execute on function public.mw_moderate_activity(uuid, text) to authenticated;
grant execute on function public.mw_moderate_comment(uuid, text) to authenticated;

-- ── 8. Realtime for discussion ───────────────────────────────
alter publication supabase_realtime add table public.mw_comments;

-- ── 9. Storage bucket for Milky Way media ────────────────────
insert into storage.buckets (id, name, public)
values ('milkyway-media', 'milkyway-media', true)
on conflict (id) do nothing;

create policy "mwm_media_public_read" on storage.objects for select
  to public using (bucket_id = 'milkyway-media');
create policy "mwm_media_insert_auth" on storage.objects for insert
  to authenticated
  with check (bucket_id = 'milkyway-media' and (storage.foldername(name))[1] = 'mw');
create policy "mwm_media_update_auth" on storage.objects for update
  to authenticated
  using (bucket_id = 'milkyway-media' and (storage.foldername(name))[1] = 'mw');
create policy "mwm_media_delete_auth" on storage.objects for delete
  to authenticated
  using (bucket_id = 'milkyway-media' and (storage.foldername(name))[1] = 'mw');
