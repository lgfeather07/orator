-- ── Teams and roles ─────────────────────────────────────────────────────────────────────────
-- A coach's team for the whole season, outside any tournament, so practice goals work before the first
-- tournament. A coach starts a team and shares two codes: one for students, one for other coaches.
-- Students join with the student code under their own account name. Practice goals can belong to a team
-- (practice_goals.team_id); those are read and managed only by the team's coaches and that student.
-- Also: staff accounts (coach, judge, director) can add another of those hats; student accounts stay students.

create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  school text not null check (char_length(btrim(school)) between 1 and 120),
  student_code text not null unique,
  coach_code text not null unique,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.team_members (
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('coach', 'student')),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 120),
  joined_at timestamptz not null default now(),
  primary key (team_id, user_id)
);
create index if not exists team_members_by_user on public.team_members (user_id);

-- The coach's list of students, whether or not they have an account yet.
create table if not exists public.team_roster (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  events text[] not null default '{}',
  added_at timestamptz not null default now()
);
create unique index if not exists team_roster_one_name on public.team_roster (team_id, lower(btrim(name)));

alter table public.practice_goals add column if not exists team_id uuid references public.teams (id) on delete cascade;
create index if not exists practice_goals_by_team on public.practice_goals (team_id);

create or replace function private.team_coach(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select target is not null and exists (select 1 from public.team_members m where m.team_id = target and m.user_id = (select auth.uid()) and m.role = 'coach');
$$;
-- The name the signed-in student joined the team under, or null.
create or replace function private.team_student_name(target uuid) returns text
language sql stable security definer set search_path = '' as $$
  select m.display_name from public.team_members m where m.team_id = target and m.user_id = (select auth.uid()) and m.role = 'student';
$$;
revoke all on function private.team_coach(uuid) from public, anon;
revoke all on function private.team_student_name(uuid) from public, anon;
grant execute on function private.team_coach(uuid) to authenticated;
grant execute on function private.team_student_name(uuid) to authenticated;

-- Whether the team has a coach other than this one (so the last coach can't leave).
create or replace function private.team_other_coach(target uuid, coach uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.team_members m where m.team_id = target and m.role = 'coach' and m.user_id <> coach);
$$;
revoke all on function private.team_other_coach(uuid, uuid) from public, anon;
grant execute on function private.team_other_coach(uuid, uuid) to authenticated;

-- Six characters, without letters and digits that are easy to mix up (0/O, 1/I/L).
create or replace function private.new_team_code() returns text
language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  code text;
begin
  loop
    code := '';
    for i in 1..6 loop code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1); end loop;
    exit when not exists (select 1 from public.teams t where t.student_code = code or t.coach_code = code);
  end loop;
  return code;
end;
$$;
revoke all on function private.new_team_code() from public, anon, authenticated;

create or replace function private.my_name() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(btrim(p.full_name), ''), 'Coach') from public.profiles p where p.id = (select auth.uid());
$$;
revoke all on function private.my_name() from public, anon, authenticated;

-- Tables are read and changed through the functions below, and the roster and members directly under RLS.
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.team_roster enable row level security;
revoke all on public.teams, public.team_members, public.team_roster from anon, authenticated;
grant select, delete on public.team_members to authenticated;
grant select, insert, update, delete on public.team_roster to authenticated;

drop policy if exists "Team members see the team" on public.team_members;
create policy "Team members see the team" on public.team_members for select to authenticated
  using (user_id = (select auth.uid()) or private.team_coach(team_id));
-- A coach can remove anyone from their team; anyone can leave. The last coach cannot leave (the team would be orphaned).
drop policy if exists "Coaches remove members, anyone leaves" on public.team_members;
create policy "Coaches remove members, anyone leaves" on public.team_members for delete to authenticated
  using ((user_id = (select auth.uid()) and role = 'student') or (private.team_coach(team_id) and (role = 'student' or private.team_other_coach(team_id, user_id))));

drop policy if exists "Coaches manage the roster" on public.team_roster;
create policy "Coaches manage the roster" on public.team_roster for all to authenticated
  using (private.team_coach(team_id)) with check (private.team_coach(team_id));

-- The signed-in user's teams. Coaches also get both codes; students get neither.
create or replace function public.my_teams()
returns table (id uuid, school text, role text, display_name text, student_code text, coach_code text)
language sql stable security definer set search_path = '' as $$
  select t.id, t.school, m.role, m.display_name,
    case when m.role = 'coach' then t.student_code end, case when m.role = 'coach' then t.coach_code end
  from public.team_members m join public.teams t on t.id = m.team_id
  where m.user_id = (select auth.uid()) order by m.joined_at;
$$;

create or replace function public.create_team(team_school text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  made uuid;
begin
  if me is null or private.is_anonymous() then raise exception 'Sign in with a coach account to start a team.' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles p where p.id = me and 'coach' = any (p.roles)) then
    raise exception 'Only coach accounts can start a team.' using errcode = '42501', hint = 'not_coach';
  end if;
  if char_length(btrim(coalesce(team_school, ''))) = 0 then raise exception 'Enter your school''s name.' using errcode = '22023'; end if;
  if (select count(*) from public.teams t where t.created_by = me) >= 5 then
    raise exception 'You can start at most five teams.' using errcode = '54000', hint = 'too_many_teams';
  end if;
  insert into public.teams (school, student_code, coach_code, created_by)
    values (btrim(team_school), private.new_team_code(), private.new_team_code(), me) returning id into made;
  insert into public.team_members (team_id, user_id, role, display_name) values (made, me, 'coach', private.my_name());
  return made;
end;
$$;

-- Join with a code. The student code makes you a student (student accounts only), the coach code a coach
-- (coach accounts only). A student joins under their account name, which is added to the roster if it's new.
create or replace function public.join_team(code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  wanted text := upper(btrim(coalesce(code, '')));
  found public.teams;
  joining text;
  roles text[];
  name text := private.my_name();
begin
  if me is null or private.is_anonymous() then raise exception 'Sign in to join a team.' using errcode = '42501'; end if;
  select * into found from public.teams t where t.student_code = wanted or t.coach_code = wanted;
  if found.id is null then raise exception 'That code doesn''t match a team. Check it with your coach.' using errcode = 'P0002', hint = 'no_team'; end if;
  joining := case when found.coach_code = wanted then 'coach' else 'student' end;
  select p.roles into roles from public.profiles p where p.id = me;
  if not (joining = any (coalesce(roles, '{}'))) then
    raise exception '%', case when joining = 'coach' then 'That''s a coach code. Join with a coach account.' else 'That''s a student code. Students join with a student account.' end
      using errcode = '42501', hint = 'wrong_account';
  end if;
  if exists (select 1 from public.team_members m where m.team_id = found.id and m.user_id = me) then return found.id; end if;
  if joining = 'student' and (select count(*) from public.team_members m where m.team_id = found.id) >= 400 then
    raise exception 'This team is full.' using errcode = '54000';
  end if;
  insert into public.team_members (team_id, user_id, role, display_name) values (found.id, me, joining, name);
  if joining = 'student' then
    insert into public.team_roster (team_id, name) values (found.id, name) on conflict do nothing;
  end if;
  return found.id;
end;
$$;

-- A coach makes new codes, for example after one was shared too widely. People already on the team stay.
create or replace function public.new_team_codes(target uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.team_coach(target) then raise exception 'Only the team''s coaches can change its codes.' using errcode = '42501'; end if;
  update public.teams set student_code = private.new_team_code(), coach_code = private.new_team_code() where id = target;
end;
$$;

revoke all on function public.my_teams(), public.create_team(text), public.join_team(text), public.new_team_codes(uuid) from public, anon;
grant execute on function public.my_teams(), public.create_team(text), public.join_team(text), public.new_team_codes(uuid) to authenticated;

-- ── Team practice goals
-- Goals with a team belong to that team: its coaches manage them, and the student they're for reads them and
-- ticks them off (whether that student joined the team, or was approved under that name at a tournament).
-- The restrictive policies stop tournament coaches of the same school name from reaching into a team's goals.
drop policy if exists "Team goals: coaches and the student read" on public.practice_goals;
create policy "Team goals: coaches and the student read" on public.practice_goals for select to authenticated
  using (team_id is not null and (private.team_coach(team_id) or lower(btrim(student)) = lower(btrim(private.team_student_name(team_id)))));
drop policy if exists "Team goals: coaches set" on public.practice_goals;
create policy "Team goals: coaches set" on public.practice_goals for insert to authenticated with check (team_id is not null and private.team_coach(team_id));
drop policy if exists "Team goals: coaches and the student update" on public.practice_goals;
create policy "Team goals: coaches and the student update" on public.practice_goals for update to authenticated
  using (team_id is not null and (private.team_coach(team_id) or lower(btrim(student)) = lower(btrim(private.team_student_name(team_id)))))
  with check (team_id is not null and (private.team_coach(team_id) or lower(btrim(student)) = lower(btrim(private.team_student_name(team_id)))));
drop policy if exists "Team goals: coaches remove" on public.practice_goals;
create policy "Team goals: coaches remove" on public.practice_goals for delete to authenticated using (team_id is not null and private.team_coach(team_id));

drop policy if exists "Team goals stay with the team (read)" on public.practice_goals;
create policy "Team goals stay with the team (read)" on public.practice_goals as restrictive for select to authenticated
  using (team_id is null or private.team_coach(team_id) or lower(btrim(student)) = lower(btrim(private.team_student_name(team_id))) or private.is_student(school, student));
drop policy if exists "Team goals stay with the team (add)" on public.practice_goals;
create policy "Team goals stay with the team (add)" on public.practice_goals as restrictive for insert to authenticated
  with check (team_id is null or private.team_coach(team_id));
drop policy if exists "Team goals stay with the team (change)" on public.practice_goals;
create policy "Team goals stay with the team (change)" on public.practice_goals as restrictive for update to authenticated
  using (team_id is null or private.team_coach(team_id) or lower(btrim(student)) = lower(btrim(private.team_student_name(team_id))) or private.is_student(school, student))
  with check (team_id is null or private.team_coach(team_id) or lower(btrim(student)) = lower(btrim(private.team_student_name(team_id))) or private.is_student(school, student));
drop policy if exists "Team goals stay with the team (remove)" on public.practice_goals;
create policy "Team goals stay with the team (remove)" on public.practice_goals as restrictive for delete to authenticated
  using (team_id is null or private.team_coach(team_id));

-- A student may only tick a goal off (or back on); everything else stays as the coach wrote it.
-- A team goal's school is always the team's.
create or replace function public.guard_goal() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.school := btrim(new.school); new.student := btrim(new.student); new.goal := btrim(new.goal); new.created_by := auth.uid(); new.created_at := now();
    if new.team_id is not null then new.school := coalesce((select t.school from public.teams t where t.id = new.team_id), new.school); end if;
  else
    new.team_id := old.team_id;
    if not (private.coaches_school(old.school) or private.team_coach(old.team_id)) then
      new.school := old.school; new.student := old.student; new.event_id := old.event_id; new.goal := old.goal;
    end if;
    new.created_by := old.created_by; new.created_at := old.created_at;
  end if;
  return new;
end;
$$;
revoke all on function public.guard_goal() from public, anon, authenticated;

-- ── Hats
-- A staff account adds another hat (coach, judge or director). Student accounts can't.
create or replace function public.add_my_role(new_role text) returns text[]
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  current_roles text[];
begin
  if me is null or private.is_anonymous() then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if new_role is null or new_role not in ('coach', 'judge', 'director') then raise exception 'Choose coach, judge or director.' using errcode = '22023'; end if;
  select p.roles into current_roles from public.profiles p where p.id = me;
  if current_roles is null or not (current_roles && array['coach', 'judge', 'director']) then
    raise exception 'Student accounts stay student accounts. Create a separate coach, judge or director account.' using errcode = '42501', hint = 'student_account';
  end if;
  if not (new_role = any (current_roles)) then
    update public.profiles set roles = current_roles || new_role where id = me returning roles into current_roles;
  end if;
  return current_roles;
end;
$$;
revoke all on function public.add_my_role(text) from public, anon;
grant execute on function public.add_my_role(text) to authenticated;
