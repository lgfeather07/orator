-- Orator: judge feedback, asked once a judge submits their ballot. Run after tournaments.sql. Safe to run again.
--
-- Two questions for the Orator team (how judging on Orator compared with paper or their usual e-ballot, and
-- one thing that would make it better), plus an optional note for the tournament's director.
--
-- Who reads it: the judge who wrote it, the director of that tournament, and the Orator team.
-- The Orator team is whoever is listed in private.orator_team. Add yourself once, in the SQL editor:
--   insert into private.orator_team (user_id) select id from auth.users where email = 'you@example.com' on conflict do nothing;

create schema if not exists private;

create table if not exists private.orator_team (
  user_id uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);
revoke all on private.orator_team from public, anon, authenticated;

create or replace function private.is_orator_team() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.orator_team t where t.user_id = (select auth.uid()));
$$;
revoke all on function private.is_orator_team() from public, anon;
grant execute on function private.is_orator_team() to authenticated;

create table if not exists public.judge_feedback (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  tournament_id uuid references public.tournaments (id) on delete set null,
  -- 1 much harder, 2 a bit harder, 3 about the same, 4 a bit easier, 5 much easier
  compared smallint check (compared between 1 and 5),
  improve text not null default '' check (char_length(improve) <= 1000),
  -- For the director: quick picks ("Running on time", …) and a note.
  running text[] not null default '{}' check (cardinality(running) <= 8),
  director_note text not null default '' check (char_length(director_note) <= 1000),
  constraint judge_feedback_says_something check (compared is not null or btrim(improve) <> '' or cardinality(running) > 0 or btrim(director_note) <> '')
);
create index if not exists judge_feedback_tournament on public.judge_feedback (tournament_id);

alter table public.judge_feedback enable row level security;
grant select, insert on public.judge_feedback to authenticated;
revoke update, delete on public.judge_feedback from authenticated;

drop policy if exists "Judges send feedback" on public.judge_feedback;
create policy "Judges send feedback" on public.judge_feedback for insert to authenticated
  with check (user_id = (select auth.uid()) and (tournament_id is null or private.is_approved_member(tournament_id)));

drop policy if exists "Feedback readers" on public.judge_feedback;
create policy "Feedback readers" on public.judge_feedback for select to authenticated
  using (user_id = (select auth.uid()) or private.is_director(tournament_id) or private.is_orator_team());

-- A tournament's name. Used only on feedback rows the caller may already read (below).
create or replace function private.tournament_name(target uuid) returns text
language sql stable security definer set search_path = '' as $$ select t.name from public.tournaments t where t.id = target; $$;
revoke all on function private.tournament_name(uuid) from public, anon;
grant execute on function private.tournament_name(uuid) to authenticated;

-- The tournament's name with each row, for the review page (only rows the caller may read).
create or replace function public.judge_feedback_list()
returns table (id uuid, created_at timestamptz, tournament text, compared smallint, improve text, running text[], director_note text)
language sql stable security invoker set search_path = '' as $$
  select f.id, f.created_at, private.tournament_name(f.tournament_id), f.compared, f.improve, f.running, f.director_note
  from public.judge_feedback f
  order by f.created_at desc;
$$;
revoke all on function public.judge_feedback_list() from public, anon;
grant execute on function public.judge_feedback_list() to authenticated;

-- Whether the signed-in user is on the Orator team (the review page shows everyone's feedback to them).
create or replace function public.am_orator_team() returns boolean
language sql stable security invoker set search_path = '' as $$ select private.is_orator_team(); $$;
revoke all on function public.am_orator_team() from public, anon;
grant execute on function public.am_orator_team() to authenticated;
