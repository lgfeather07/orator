-- Orator: judges offer themselves for tournaments, say which rounds they can judge, and keep a standing
-- judging profile (experience, what they look for in a speech, events, standing conflicts).
-- Run in the Supabase SQL Editor after tournaments.sql and calendar.sql. Safe to run again.
--
-- How it works
-- • A judge account keeps one judging profile on their own profiles row (profiles.judge_profile). Only they
--   can read or change it, like the rest of their profile.
-- • From the tournament list, a judge offers to judge a tournament. That is an ordinary judge request in
--   tournament_members (still 'pending' until the director approves it), with four more things on it:
--     hired             true when they judge independently (hired by the host), false when they judge for a school
--     available_rounds  the preliminary rounds they can judge; null means every round
--     finals_available  whether they can stay for finals and semifinals
--     judge_note        a short note to the director
--   and a copy of their judging profile (judge_paradigm), so the director, who can read the request but
--   not the judge's profile, sees their experience and what they look for.
-- • The judge can change these on their own request at any time, as with conflicts and preferences.
--   Nobody else but the director can read them (same row policies as every request).
-- • The schedule never gives a judge a room in a round they said they can't judge, and never a final
--   or semifinal if they can't stay.

-- ── The judge's standing profile
alter table public.profiles add column if not exists judge_profile jsonb not null default '{}'::jsonb;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_judge_profile_object') then
    alter table public.profiles add constraint profiles_judge_profile_object
      check (jsonb_typeof(judge_profile) = 'object' and pg_column_size(judge_profile) <= 8000);
  end if;
end $$;
grant update (judge_profile) on public.profiles to authenticated;

-- ── What a judge offers a tournament
alter table public.tournament_members add column if not exists hired boolean not null default false;
alter table public.tournament_members add column if not exists available_rounds smallint[];
alter table public.tournament_members add column if not exists finals_available boolean not null default true;
alter table public.tournament_members add column if not exists judge_note text not null default '';
alter table public.tournament_members add column if not exists judge_paradigm jsonb not null default '{}'::jsonb;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'tournament_members_judge_note_length') then
    alter table public.tournament_members add constraint tournament_members_judge_note_length check (char_length(judge_note) <= 300);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'tournament_members_available_rounds_valid') then
    alter table public.tournament_members add constraint tournament_members_available_rounds_valid
      check (available_rounds is null or (cardinality(available_rounds) <= 12 and 0 < all (available_rounds) and 13 > all (available_rounds)));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'tournament_members_judge_paradigm_object') then
    alter table public.tournament_members add constraint tournament_members_judge_paradigm_object
      check (jsonb_typeof(judge_paradigm) = 'object' and pg_column_size(judge_paradigm) <= 8000);
  end if;
end $$;

-- Only judges offer availability: a coach or student row keeps the defaults.
create or replace function public.guard_judge_offer() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.role <> 'judge' then
    new.hired := false; new.available_rounds := null; new.finals_available := true; new.judge_note := ''; new.judge_paradigm := '{}'::jsonb;
  end if;
  new.judge_note := btrim(new.judge_note);
  -- A hired judge isn't tied to a school. (On an update, stamp_member, which runs after this, still keeps
  -- the school the director approved unless the director is the one making the change.)
  if new.role = 'judge' and new.hired then new.school := ''; end if;
  return new;
end;
$$;
revoke all on function public.guard_judge_offer() from public, anon, authenticated;
drop trigger if exists guard_judge_offer on public.tournament_members;
create trigger guard_judge_offer before insert or update on public.tournament_members
  for each row execute function public.guard_judge_offer();
