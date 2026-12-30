-- ── Encore ───────────────────────────────────────────────────────────────────────────
-- After a meet, a student writes what went well, what the judges suggested, and the one thing they WILL work on
-- this week. Their coaches add recommendations. It belongs to the season team (teams.sql), and the student types the
-- tournament's name, so it works after any meet, including ones that weren't run on Orator.
-- Part of the coach plan: sending one needs a plan running for the team's school. What was already sent stays
-- readable after a plan ends. Run after teams.sql and plan_lock.sql. Safe to run again.
--
-- To give a team the plan, use the school name exactly as the coach typed it when starting the team:
--   select id, school, created_at from public.teams order by created_at desc;
--   insert into public.coach_plans (school, kind, ends_at) select school, 'paid', '2027-08-01' from public.teams where id = '…';

create table if not exists public.encores (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  student text not null,       -- the name they joined the team under; set by the trigger below
  event_id text not null check (char_length(btrim(event_id)) between 1 and 40),
  tournament text not null check (char_length(btrim(tournament)) between 1 and 120),
  did_well text not null default '' check (char_length(did_well) <= 1000),
  judges_said text not null default '' check (char_length(judges_said) <= 1000),
  will_work text not null check (char_length(btrim(will_work)) between 1 and 300),
  coach_says text not null default '' check (char_length(coach_says) <= 1000),
  goal_id uuid references public.practice_goals (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists encores_by_team on public.encores (team_id, created_at desc);
create index if not exists encores_by_user on public.encores (user_id);
create index if not exists encores_by_goal on public.encores (goal_id);

-- Whether the team's school has the coach plan. Only the team's own members may ask (null for anyone else).
create or replace function public.team_has_plan(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.has_active_plan(t.school) from public.teams t
  where t.id = target and exists (select 1 from public.team_members m where m.team_id = t.id and m.user_id = (select auth.uid()));
$$;

-- Tournament names teammates have used in the last two weeks, offered as suggestions so one meet keeps one name.
create or replace function public.encore_meets(target uuid) returns setof text
language sql stable security definer set search_path = '' as $$
  select min(btrim(r.tournament)) from public.encores r
  where r.team_id = target and r.created_at > now() - interval '14 days'
    and exists (select 1 from public.team_members m where m.team_id = target and m.user_id = (select auth.uid()))
  group by lower(btrim(r.tournament)) order by max(r.created_at) desc limit 10;
$$;
revoke all on function public.team_has_plan(uuid), public.encore_meets(uuid) from public, anon;
grant execute on function public.team_has_plan(uuid), public.encore_meets(uuid) to authenticated;

-- Fills in the student's name and turns "What I WILL work on" into a practice goal, in one step with the save.
create or replace function private.start_encore() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.student := private.team_student_name(new.team_id);
  if new.student is null then raise exception 'Join your team as a student first.' using errcode = '42501', hint = 'not_on_team'; end if;
  if public.team_has_plan(new.team_id) is not true then
    raise exception 'Encore is part of the coach plan.' using errcode = '42501', hint = 'coach_plan_required';
  end if;
  new.tournament := btrim(new.tournament); new.will_work := btrim(new.will_work);
  insert into public.practice_goals (team_id, school, student, event_id, goal)
    select t.id, t.school, new.student, new.event_id, new.will_work from public.teams t where t.id = new.team_id
    returning id into new.goal_id;
  return new;
end;
$$;
revoke all on function private.start_encore() from public, anon, authenticated;
drop trigger if exists start_encore on public.encores;
create trigger start_encore before insert on public.encores for each row execute function private.start_encore();

-- Removing one takes its goal along, unless the goal is already done.
create or replace function private.end_encore() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.practice_goals g where g.id = old.goal_id and not g.done;
  return null;
end;
$$;
revoke all on function private.end_encore() from public, anon, authenticated;
drop trigger if exists end_encore on public.encores;
create trigger end_encore after delete on public.encores for each row execute function private.end_encore();

alter table public.encores enable row level security;
revoke all on public.encores from anon, authenticated;
grant select, delete on public.encores to authenticated;
-- Column by column: a student never writes the coach's part, and a coach never writes the student's.
grant insert (team_id, event_id, tournament, did_well, judges_said, will_work) on public.encores to authenticated;
grant update (coach_says) on public.encores to authenticated;

drop policy if exists "The student and their coaches read" on public.encores;
create policy "The student and their coaches read" on public.encores for select to authenticated
  using (private.team_coach(team_id) or (user_id = (select auth.uid()) and private.team_student_name(team_id) is not null));
drop policy if exists "Students send their own" on public.encores;
create policy "Students send their own" on public.encores for insert to authenticated
  with check (user_id = (select auth.uid()) and private.team_student_name(team_id) is not null);
drop policy if exists "Coaches add recommendations" on public.encores;
create policy "Coaches add recommendations" on public.encores for update to authenticated
  using (private.team_coach(team_id)) with check (private.team_coach(team_id));
-- A student can take one back and redo it until a coach has answered.
drop policy if exists "Coaches remove, students until answered" on public.encores;
create policy "Coaches remove, students until answered" on public.encores for delete to authenticated
  using (private.team_coach(team_id) or (user_id = (select auth.uid()) and private.team_student_name(team_id) is not null and coach_says = ''));
