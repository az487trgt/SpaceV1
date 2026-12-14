-- ============================================================
-- 030 — Milky Way: two-column feed support
--
-- mw_feed_page v2:
--   • p_column seeds the per-user jitter so each column gets an
--     independently ordered discovery sequence.
--   • media jsonb returns each activity's attachments so feed
--     cards can display real materials without N+1 queries.
-- Return type changed → DROP + CREATE (safe: function only).
-- ============================================================

drop function if exists public.mw_feed_page(double precision, uuid, int);

create or replace function public.mw_feed_page(
  p_cursor_score double precision default null,
  p_cursor_id uuid default null,
  p_limit int default 10,
  p_column int default 0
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
  media jsonb,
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
        select coalesce(jsonb_agg(jsonb_build_object(
          'kind', m.kind, 'storage_path', m.storage_path, 'name', m.name
        ) order by m.sort_order), '[]'::jsonb)
        from public.mw_activity_media m
        where m.activity_id = a.id
      ) as media,
      (
        (ln(1 + coalesce(s.hearts_count, 0))
         + 2.0 * ln(1 + coalesce(s.catchups_count, 0))
         + 0.5 * ln(1 + coalesce(s.comments_count, 0)))
        * exp(-extract(epoch from (now() - a.created_at)) / 86400.0 / 14.0)
        + case when a.created_at > now() - interval '48 hours' then 2.0 else 0.0 end
        + ((hashtext(auth.uid()::text || ':' || a.id::text || ':' || p_column::text) & 2047)::float8 / 2047.0) * 1.5
      ) as score
    from public.mw_activities a
    left join public.mw_activity_stats s on s.activity_id = a.id
    where a.status = 'published'
  )
  select
    sc.id, sc.title, sc.description, sc.cover_storage_path,
    sc.created_at, sc.updated_at, sc.edited_at, sc.is_mine,
    sc.hearts_count, sc.catchups_count, sc.comments_count,
    sc.viewer_hearted, sc.viewer_catching, sc.viewer_saved,
    sc.media, sc.score
  from scored sc
  where p_cursor_score is null
     or sc.score < p_cursor_score
     or (sc.score = p_cursor_score and sc.id > p_cursor_id)
  order by sc.score desc, sc.id asc
  limit greatest(1, least(p_limit, 50));
end;
$$;

grant execute on function public.mw_feed_page(double precision, uuid, int, int) to authenticated;
