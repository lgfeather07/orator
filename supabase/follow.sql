-- ── Follow a tournament live ─────────────────────────────────────────────────────────────────
-- A page for parents and spectators, no account needed: once the director publishes the schedule, who speaks
-- where and when, round by round, and which rooms are finished. Off unless the director turns it on
-- (settings.followLive). Names a coach or student asked to keep off public pages show as "Name withheld";
-- judges, ballots, scores and ranks are never shown. Safe to run again.

create or replace function private.follow_open(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.tournaments t where t.id = target
    and coalesce(t.settings ->> 'followLive', 'false') = 'true' and t.status in ('scheduled', 'running', 'finished'));
$$;
revoke all on function private.follow_open(uuid) from public, anon, authenticated;

-- Tournaments with a live page: published, running, or finished in the last week.
create or replace function public.followable_tournaments()
returns table (id uuid, name text, date text, start_date date, host text, city text, status text)
language sql stable security definer set search_path = '' as $$
  select t.id, t.name, t.date, t.start_date, t.host, t.city, t.status from public.tournaments t
  where private.follow_open(t.id) and (t.status <> 'finished' or t.start_date is null or t.start_date >= current_date - 7)
  order by t.start_date nulls last, t.name;
$$;

-- One tournament's public schedule, or null if its live page is off.
create or replace function public.follow_tournament(target uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when not private.follow_open(target) then null else jsonb_build_object(
    'tournament', (select jsonb_build_object('name', t.name, 'date', t.date, 'host', t.host, 'city', t.city, 'status', t.status, 'rounds', t.rounds,
        'event_ids', t.event_ids, 'round_times', coalesce(t.settings -> 'roundTimes', '[]'::jsonb))
      from public.tournaments t where t.id = target),
    'sections', coalesce((select jsonb_agg(jsonb_build_object(
        'round', s.round, 'stage', s.stage, 'event_id', s.event_id, 'division', s.division, 'label', s.label, 'room', s.room,
        'done', exists (select 1 from public.ballots b where b.section_id = s.id and b.status = 'submitted'),
        'speakers', coalesce((select jsonb_agg(jsonb_build_object(
            'name', case when private.name_withheld(e.school, e.student) then 'Name withheld' else e.student end,
            'school', e.school) order by array_position(s.entry_ids, e.id))
          from public.entries e where e.id = any (s.entry_ids)), '[]'::jsonb))
        order by s.round, s.event_id, s.division, s.position, s.label)
      from public.sections s where s.tournament_id = target), '[]'::jsonb))
  end;
$$;

revoke all on function public.followable_tournaments(), public.follow_tournament(uuid) from public;
grant execute on function public.followable_tournaments(), public.follow_tournament(uuid) to anon, authenticated;
