-- Orator: Rising Team plans. A school that can't afford the coach plan applies for a sponsored one, free for the
-- season, paid for by schools that chose to sponsor a team and by Orator. Safe to run again.
--
-- Orator reviews applications in the SQL Editor:
--   select * from public.rising_team_requests where status = 'pending' order by created_at;
-- To approve one, mark it and give the school a sponsored plan for the season:
--   update public.rising_team_requests set status = 'approved', decided_at = now() where id = '…';
--   insert into public.coach_plans (school, kind, ends_at) values ('Prairie View High', 'sponsored', '2027-08-01');
-- A school that pays for an extra plan to sponsor a team is recorded the same way as a paid plan, in sponsorships:
--   insert into public.rising_team_sponsors (school) values ('Wrenfield High');

-- Sponsored plans are a third kind of coach plan, alongside the free trial and paid plans.
alter table public.coach_plans drop constraint if exists coach_plans_kind_check;
alter table public.coach_plans add constraint coach_plans_kind_check check (kind in ('trial', 'paid', 'sponsored'));

create table if not exists public.rising_team_requests (
  id uuid primary key default gen_random_uuid(),
  school text not null check (char_length(btrim(school)) between 1 and 120),
  coach_name text not null check (char_length(btrim(coach_name)) between 1 and 120),
  team_size smallint not null check (team_size between 1 and 500),
  -- Optional: the share of students on free or reduced-price lunch, if the coach knows it.
  free_lunch_percent smallint check (free_lunch_percent between 0 and 100),
  need text not null check (char_length(btrim(need)) between 20 and 1200),
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
-- One open application per school at a time.
create unique index if not exists rising_team_one_pending on public.rising_team_requests (lower(btrim(school))) where status = 'pending';

alter table public.rising_team_requests enable row level security;
revoke all on public.rising_team_requests from anon, authenticated;
grant select, insert on public.rising_team_requests to authenticated;

drop policy if exists "Coaches see their own applications" on public.rising_team_requests;
create policy "Coaches see their own applications" on public.rising_team_requests for select to authenticated
  using (created_by = (select auth.uid()));
-- A coach applies for their own school only, and an application always starts as pending.
drop policy if exists "Coaches apply for their school" on public.rising_team_requests;
create policy "Coaches apply for their school" on public.rising_team_requests for insert to authenticated
  with check (created_by = (select auth.uid()) and status = 'pending' and decided_at is null and private.coaches_school(school));

-- Schools that paid for an extra plan to give a Rising Team (recorded by Orator when the payment arrives).
create table if not exists public.rising_team_sponsors (
  id uuid primary key default gen_random_uuid(),
  school text not null check (char_length(btrim(school)) between 1 and 120),
  created_at timestamptz not null default now()
);
alter table public.rising_team_sponsors enable row level security;
revoke all on public.rising_team_sponsors from anon, authenticated;

-- Season totals anyone may see ("12 teams sponsored this season"), without naming any school.
create or replace function public.rising_team_totals() returns table (sponsored bigint, sponsors bigint)
language sql stable security definer set search_path = '' as $$
  select (select count(*) from public.coach_plans where kind = 'sponsored' and ends_at > now()),
         (select count(*) from public.rising_team_sponsors where created_at > now() - interval '1 year');
$$;
revoke all on function public.rising_team_totals() from public;
grant execute on function public.rising_team_totals() to anon, authenticated;
