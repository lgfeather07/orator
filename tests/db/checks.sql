-- Database permission checks, run in CI after supabase/all_in_one.sql (twice).
-- Each check raises an error when the rule it describes is broken, which fails the run.
\set ON_ERROR_STOP 1
set client_min_messages = warning;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-0000000000d1', 'director@ci', '{"full_name":"Dana Director","roles":["director"]}'),
  ('00000000-0000-4000-8000-0000000000c1', 'coach@ci', '{"full_name":"Casey Coach","roles":["coach"]}'),
  ('00000000-0000-4000-8000-0000000000c2', 'other@ci', '{"full_name":"Olive Other","roles":["coach"]}'),
  ('00000000-0000-4000-8000-0000000000a1', 'student@ci', '{"full_name":"Sam Speaker","roles":["student"]}');

create function pg_temp.as_user(who text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', case who
    when 'director' then '00000000-0000-4000-8000-0000000000d1' when 'coach' then '00000000-0000-4000-8000-0000000000c1'
    when 'other' then '00000000-0000-4000-8000-0000000000c2' when 'student' then '00000000-0000-4000-8000-0000000000a1' end, false) $$;
-- True when the statement is refused (an error, or no row changed for an update or delete).
create function pg_temp.refused(statement text) returns boolean language plpgsql as $$
declare changed int;
begin
  execute statement; get diagnostics changed = row_count; return changed = 0;
exception when others then return true;
end $$;
create function pg_temp.check(ok boolean, rule text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAILED: %', rule; end if; raise notice 'ok - %', rule; end $$;
-- The error a statement raises, as "sqlstate hint" ('' when it runs).
create function pg_temp.error_of(statement text) returns text language plpgsql as $$
declare state text; hint text;
begin
  execute statement; return '';
exception when others then get stacked diagnostics state = returned_sqlstate, hint = pg_exception_hint; return btrim(state || ' ' || hint);
end $$;
set client_min_messages = notice;

set role authenticated;

-- ── Setup: a tournament, two coaches, a student
select pg_temp.as_user('director');
insert into tournaments (name, event_ids) values ('CI Invitational', '{info,poetry}');
select id as tid from tournaments where name = 'CI Invitational' \gset
select pg_temp.as_user('coach'); insert into tournament_members (tournament_id, role, school) values (:'tid', 'coach', 'Cedar');
select pg_temp.as_user('other'); insert into tournament_members (tournament_id, role, school) values (:'tid', 'coach', 'Halden');
select pg_temp.as_user('student'); insert into tournament_members (tournament_id, role, school, display_name) values (:'tid', 'student', 'Cedar', 'Sam Speaker');
select pg_temp.as_user('director'); update tournament_members set status = 'approved' where tournament_id = :'tid';
select pg_temp.as_user('coach');
insert into entries (tournament_id, school, student, event_id) values (:'tid', 'Cedar', 'Sam Speaker', 'info'), (:'tid', 'Cedar', 'Sam Speaker', 'poetry'), (:'tid', 'Cedar', 'Ana Able', 'info');

-- ── Entries
select pg_temp.check(pg_temp.refused(format($q$insert into entries (tournament_id, school, student, event_id) values (%L, 'Halden', 'Sneaky', 'info')$q$, :'tid')), 'a coach cannot enter students for another school');
select pg_temp.as_user('student');
select pg_temp.check((select count(*) from entries) = 2, 'a student sees their own entries during registration');
select pg_temp.check(not exists (select 1 from entries where student = 'Ana Able'), 'a student does not see teammates'' entries during registration');
select pg_temp.as_user('other');
select pg_temp.check(not exists (select 1 from entries where school = 'Cedar'), 'another school''s coach does not see Cedar''s entries during registration');

-- ── Settings locks
select pg_temp.as_user('director');
update tournaments set settings = settings || '{"format":"prelims"}' where id = :'tid';
update tournaments set settings = settings || '{"format":"finals"}' where id = :'tid';
select pg_temp.check(true, 'the format can change during registration');
update tournaments set status = 'scheduled' where id = :'tid';
update tournaments set status = 'running' where id = :'tid';
select pg_temp.check(pg_temp.refused(format($q$update tournaments set settings = settings || '{"format":"prelims"}' where id = %L$q$, :'tid')), 'the format is locked once the tournament is running');
update tournaments set settings = settings || '{"roundTimes":["7:30 AM"]}' where id = :'tid';
select pg_temp.check(true, 'other settings still change while running');

-- ── Name privacy and public results
select pg_temp.as_user('coach'); insert into results_privacy (school, student) values ('Cedar', 'Ana Able');
select pg_temp.as_user('other');
select pg_temp.check(pg_temp.refused($q$insert into results_privacy (school, student) values ('Cedar', 'Sam Speaker')$q$), 'a coach cannot withhold another school''s student');
select pg_temp.as_user('director'); update tournaments set status = 'finished' where id = :'tid';
select publish_results(:'tid', '[{"contest":"info","event_id":"info","place":1,"student":"Ana Able","school":"Cedar","qualifier":"state"},{"contest":"info","event_id":"info","place":2,"student":"Sam Speaker","school":"Cedar"}]', '[{"school":"Cedar","points":38,"place":1}]');
select pg_temp.check(pg_temp.refused(format($q$select publish_results(%L, '[{"contest":"info","event_id":"info","place":1,"student":"X","school":"Y","qualifier":"champion"}]', '[]')$q$, :'tid')), 'only state or alternate are accepted as qualifiers');
set role anon;
select pg_temp.check((select student from published_results where place = 1) = 'Name withheld', 'a withheld name never reaches the public table');
select pg_temp.check((select qualifier from published_results where place = 1) = 'state', 'State qualifiers are published');
select pg_temp.check(pg_temp.refused('select * from results_privacy'), 'the public cannot read who withheld their name');
set role authenticated;
select pg_temp.as_user('other');
select pg_temp.check(pg_temp.refused(format($q$select publish_results(%L, '[]', '[]')$q$, :'tid')), 'only the director can publish results');

-- ── Coach plan
select pg_temp.as_user('coach');
insert into coach_plans (school, kind, ends_at) values ('Cedar', 'trial', now() + interval '1 year');
select pg_temp.check((select ends_at - starts_at from coach_plans where school = 'Cedar') = interval '30 days', 'a free trial always lasts 30 days');
select pg_temp.check(pg_temp.refused($q$insert into coach_plans (school, kind, ends_at) values ('Cedar', 'trial', now())$q$), 'one free trial per school');
select pg_temp.check(pg_temp.refused($q$insert into coach_plans (school, kind, ends_at) values ('Cedar', 'paid', '2099-01-01')$q$), 'a coach cannot give themselves a paid plan');
select pg_temp.check(pg_temp.refused($q$insert into coach_plans (school, kind, ends_at) values ('Halden', 'trial', now())$q$), 'a coach cannot start another school''s trial');
select pg_temp.as_user('student');
select pg_temp.check((select count(*) from coach_plans) = 1, 'a student sees their school''s plan');
select pg_temp.as_user('other');
select pg_temp.check((select count(*) from coach_plans) = 0, 'another school cannot see Cedar''s plan');

-- ── Rising Team plans (rising_teams.sql)
select pg_temp.as_user('coach');
insert into rising_team_requests (school, coach_name, team_size, need) values ('Cedar', 'Casey Coach', 12, 'We are a small rural team with no activity budget this year.');
select pg_temp.check((select status from rising_team_requests where school = 'Cedar') = 'pending', 'a coach can apply for a Rising Team plan for their school');
select pg_temp.check(pg_temp.refused($q$insert into rising_team_requests (school, coach_name, team_size, need) values ('Cedar', 'Casey Coach', 12, 'A second application while one is still open.')$q$), 'one open application per school');
select pg_temp.check(pg_temp.refused($q$insert into rising_team_requests (school, coach_name, team_size, need) values ('Halden', 'Casey Coach', 12, 'Applying for a school I do not coach at all.')$q$), 'a coach cannot apply for another school');
select pg_temp.check(pg_temp.refused($q$insert into rising_team_requests (school, coach_name, team_size, need, status) values ('Cedar', 'Casey Coach', 12, 'Trying to approve my own application here.', 'approved')$q$), 'a coach cannot approve their own application');
select pg_temp.check(pg_temp.refused($q$update rising_team_requests set status = 'approved'$q$), 'a coach cannot change an application''s status');
select pg_temp.check(pg_temp.refused($q$insert into coach_plans (school, kind, ends_at) values ('Cedar', 'sponsored', '2099-01-01')$q$), 'a coach cannot give themselves a sponsored plan');
select pg_temp.as_user('other');
select pg_temp.check((select count(*) from rising_team_requests) = 0, 'another coach cannot see Cedar''s application');
select pg_temp.check(pg_temp.refused('select * from rising_team_sponsors'), 'nobody signed in can read the sponsor list');
set role anon;
select pg_temp.check((select sponsored from rising_team_totals()) = 0, 'anyone can see how many teams are sponsored');
set role authenticated;


-- ── The coach plan, enforced by the database (plan_lock.sql)
-- Ballots are fixtures here (triggers off): one submitted ballot at CI Invitational, one at a second
-- tournament no Cedar member joined, and a draft. Cedar has the trial started above; Halden has no plan.
select pg_temp.as_user('director');
insert into tournaments (name, event_ids) values ('Second Invitational', '{info}');
select id as tid2 from tournaments where name = 'Second Invitational' \gset
select id as sam_info from entries where tournament_id = :'tid' and student = 'Sam Speaker' and event_id = 'info' \gset
select id as ana_info from entries where tournament_id = :'tid' and student = 'Ana Able' \gset
reset role;
insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-4000-8000-0000000000e1', 'judge@ci', '{"full_name":"Jo Judge","roles":["judge"]}');
set session_replication_role = replica;
insert into ballots (id, judge_id, tournament, round, room, event_id, status, submitted_at, tournament_id) values
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000e1', 'CI Invitational', 1, '101', 'info', 'submitted', now() - interval '2 days', :'tid'),
  ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000e1', 'Second Invitational', 1, '201', 'info', 'submitted', now() - interval '1 day', :'tid2'),
  ('00000000-0000-4000-8000-0000000000b3', '00000000-0000-4000-8000-0000000000e1', 'CI Invitational', 2, '101', 'info', 'draft', null, :'tid');
insert into ballot_entries (ballot_id, speaker_code, speaker_name, school, present, rank, rating, section_marks) values
  ('00000000-0000-4000-8000-0000000000b1', :'sam_info', 'Sam Speaker', 'Cedar', true, 1, 45, '{9,9,9,9,9}'),
  ('00000000-0000-4000-8000-0000000000b1', :'ana_info', 'Ana Able', 'Cedar', true, 2, 40, '{8,8,8,8,8}'),
  ('00000000-0000-4000-8000-0000000000b1', 'h1', 'Hal Halden', 'Halden', true, 3, 38, '{8,8,8,7,7}'),
  ('00000000-0000-4000-8000-0000000000b2', 'x1', 'Sam Speaker', 'Cedar', true, 2, 42, '{9,9,8,8,8}'),
  ('00000000-0000-4000-8000-0000000000b2', 'h2', 'Hal Halden', 'Halden', true, 1, 47, '{10,10,9,9,9}'),
  ('00000000-0000-4000-8000-0000000000b3', 'x2', 'Sam Speaker', 'Cedar', null, null, null, '{}');
set session_replication_role = origin;
set role authenticated;

-- Free: each tournament's own ballots.
select pg_temp.as_user('coach');
select pg_temp.check((select count(*) from ballot_entries) = 2, 'a coach reads their school''s entries from the tournament they coach (free)');
select pg_temp.check((select count(*) from ballots) = 1, 'a coach reads that tournament''s submitted ballot, not drafts');
select pg_temp.check(not exists (select 1 from ballots where tournament_id = :'tid2'), 'a coach cannot read their school''s ballots from a tournament they don''t coach');
select pg_temp.as_user('other');
update profiles set school = 'Cedar' where id = '00000000-0000-4000-8000-0000000000c2';
select pg_temp.check(not exists (select 1 from ballot_entries where school = 'Cedar'), 'changing the profile school doesn''t open another school''s ballots');
select pg_temp.check((select count(*) from ballot_entries) = 1, 'Halden''s coach reads only Halden''s entry at the tournament they coach');
select pg_temp.as_user('director');
select pg_temp.check((select count(*) from ballot_entries e join ballots b on b.id = e.ballot_id where b.tournament_id = :'tid') = 3, 'the director reads every entry on their tournament''s submitted ballots');
select pg_temp.check(not exists (select 1 from ballots where status = 'draft'), 'the director does not read a judge''s draft');

-- Plan only: the season sweep.
select pg_temp.as_user('other');
select pg_temp.check(pg_temp.error_of($q$select * from season_ballots('Halden')$q$) = '42501 coach_plan_required', 'a coach without a plan gets the coach-plan error from season_ballots');
select pg_temp.check(pg_temp.error_of($q$select * from season_ballots('Cedar')$q$) = '42501', 'another school''s coach cannot read Cedar''s season ballots, plan or not');
select pg_temp.as_user('coach');
select pg_temp.check((select count(*) from season_ballots('Cedar')) = 3, 'with an active trial a coach gets every tournament''s submitted Cedar entries');
select pg_temp.check((select count(*) from season_ballots('cedar ') where tournament = 'Second Invitational') = 1, 'the season includes tournaments the coach didn''t join, matched case-insensitively');
select pg_temp.check(not exists (select 1 from season_ballots('Cedar') where speaker = 'Hal Halden' or rank is null), 'the season holds no other school''s entries and no drafts');
reset role; update coach_plans set ends_at = now() - interval '1 day' where school = 'Cedar'; set role authenticated;
select pg_temp.check(pg_temp.error_of($q$select * from season_ballots('Cedar')$q$) = '42501 coach_plan_required', 'an expired plan blocks season_ballots');
select pg_temp.check((select count(*) from ballot_entries) = 2, 'an expired plan leaves the free per-tournament reads');
reset role; update coach_plans set ends_at = now() + interval '30 days' where school = 'Cedar'; set role authenticated;
select pg_temp.as_user('student');
select pg_temp.check((select count(*) from season_ballots('Cedar')) = 0, 'a student sees no season ballots before their coach releases results');
select pg_temp.as_user('coach'); update tournament_members set results_released = true where tournament_id = :'tid' and role = 'coach';
select pg_temp.as_user('student');
select pg_temp.check((select count(*) from season_ballots('Cedar')) = 1 and not exists (select 1 from season_ballots('Cedar') where speaker <> 'Sam Speaker'), 'a student gets only their own released rows from season_ballots');
select pg_temp.check((select count(*) from ballot_entries) = 1, 'a student still reads their own released entry directly (free)');
select pg_temp.check(pg_temp.error_of($q$select * from season_ballots('Halden')$q$) = '42501', 'a student cannot read another school''s season ballots');
set role anon;
select pg_temp.check(pg_temp.refused($q$select * from season_ballots('Cedar')$q$), 'the public cannot call season_ballots');
set role authenticated;

-- ── Error reports and the status board
select pg_temp.as_user('coach');
insert into app_errors (tournament_id, role, area, kind, message) values (:'tid', 'coach', 'Entries', 'request', 'POST entries failed (403, 42501)');
select pg_temp.check(pg_temp.refused(format($q$insert into app_errors (tournament_id, created_by, role, area, message) values (%L, '00000000-0000-4000-8000-0000000000c2', 'coach', 'Entries', 'Pretending to be Olive')$q$, :'tid')), 'nobody can record an error as someone else');
select pg_temp.check((select count(*) from app_errors) = 0, 'a coach cannot read error reports, even their own');
select pg_temp.check(pg_temp.refused('update app_errors set message = ''changed'''), 'error reports cannot be changed');
select pg_temp.check(pg_temp.refused('delete from app_errors'), 'error reports cannot be deleted');
insert into app_errors (tournament_id, role, area, message) values (:'tid', 'coach', 'Entries', repeat('x', 500));
select pg_temp.as_user('student');
select pg_temp.check((select count(*) from app_errors) = 0, 'a student cannot read error reports');
select pg_temp.as_user('other');
select pg_temp.check((select count(*) from app_errors) = 0, 'another coach cannot read error reports');
reset role;
insert into auth.users (id, email) values ('00000000-0000-4000-8000-0000000000f1', 'stranger@ci');
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000f1', false);
select pg_temp.check(pg_temp.refused(format($q$insert into app_errors (tournament_id, message) values (%L, 'Not my tournament')$q$, :'tid')), 'someone outside a tournament cannot add errors to it');
insert into app_errors (message) values ('An error with no tournament');
select pg_temp.as_user('director');
select pg_temp.check((select count(*) from app_errors where tournament_id = :'tid') = 2, 'the director reads their tournament''s error reports');
select pg_temp.check((select max(char_length(message)) from app_errors) = 300, 'long error messages are cut to 300 characters');
select pg_temp.check((select count(*) from app_errors where tournament_id is null) = 0, 'the director does not see errors from outside their tournament');
select pg_temp.as_user('student');
insert into app_errors (tournament_id, role, area, message) select :'tid', 'student', 'Practice', 'Loop ' || n from generate_series(1, 40) n;
select pg_temp.as_user('director');
select pg_temp.check((select count(*) from app_errors where created_by = '00000000-0000-4000-8000-0000000000a1') = 30, 'one person can add at most 30 error reports in ten minutes');
insert into sections (tournament_id, round, event_id, label, room) values (:'tid', 1, 'info', 'Section A', 'Room 1'), (:'tid', 1, 'info', 'Section B', 'Room 2'), (:'tid', 1, 'poetry', 'Section A', 'Room 3');
reset role;
select pg_temp.as_user('other');
update sections set judge_id = '00000000-0000-4000-8000-0000000000c2' where tournament_id = :'tid';
insert into ballots (judge_id, tournament, round, room, event_id, tournament_id, section_id, status)
  select '00000000-0000-4000-8000-0000000000c2', 'CI Invitational', 1, s.room, s.event_id, s.tournament_id, s.id, 'draft'
  from sections s where s.tournament_id = :'tid' and s.room in ('Room 1', 'Room 2');
-- Mark Room 2's ballot submitted without speakers (skipping the submission checks, which aren't under test here).
set session_replication_role = replica; update ballots set status = 'submitted', submitted_at = now() where room = 'Room 2' and tournament_id = :'tid'; set session_replication_role = origin;
set role authenticated;
select pg_temp.as_user('director');
select pg_temp.check((select string_agg(s.room || ':' || p.status, ',' order by s.room) from ballot_progress(:'tid') p join sections s on s.id = p.section_id) = 'Room 1:draft,Room 2:submitted', 'the director sees which rooms have a draft or a submitted ballot');
select pg_temp.as_user('coach');
select pg_temp.check((select count(*) from ballot_progress(:'tid')) = 0, 'only the director sees ballot progress');

-- ── Teams: practice goals before the season, with no tournament
reset role;
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-0000000000b1', 'precoach@ci', '{"full_name":"Pat Preseason","roles":["coach","judge"]}'),
  ('00000000-0000-4000-8000-0000000000b2', 'prekid@ci', '{"full_name":"Riley Rookie","roles":["student"]}'),
  ('00000000-0000-4000-8000-0000000000b3', 'mixed@ci', '{"full_name":"Mixed Up","roles":["student","coach"]}');
set role authenticated;
select pg_temp.check((select roles from profiles where id = '00000000-0000-4000-8000-0000000000b3') is null, 'a user cannot read another account''s profile');
reset role;
select pg_temp.check((select roles from profiles where id = '00000000-0000-4000-8000-0000000000b3') = '{coach}', 'a new account is a student or staff, never both');
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b2', false);
select pg_temp.check(pg_temp.error_of('select create_team(''Ashland'')') like '42501%', 'a student account cannot start a team');
select pg_temp.check(pg_temp.error_of('select add_my_role(''coach'')') like '42501%', 'a student account cannot add a coach hat');
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b1', false);
select create_team('  Ashland  ') as team \gset
select student_code as scode, coach_code as ccode from my_teams() where id = :'team' \gset
select pg_temp.check((select school from my_teams() where id = :'team') = 'Ashland' and :'scode' ~ '^[A-Z2-9]{6}$' and :'scode' <> :'ccode', 'a coach starts a team with no tournament and gets a student code and a coach code');
select pg_temp.check(pg_temp.refused('select * from teams'), 'teams are read only through my_teams()');
insert into team_roster (team_id, name, events) values (:'team', 'Jordan Junior', '{info}');
insert into practice_goals (team_id, school, student, event_id, goal) values (:'team', 'Wrong School', 'Jordan Junior', 'info', 'Slow the opening');
select pg_temp.check((select school from practice_goals where team_id = :'team') = 'Ashland', 'a coach sets a practice goal before the season, filed under the team''s school');
select pg_temp.check(add_my_role('director') @> '{coach,judge,director}', 'a staff account can add a director hat');
select pg_temp.as_user('coach');
select pg_temp.check((select count(*) from practice_goals where team_id = :'team') = 0, 'a coach from another team cannot read the team''s goals');
select pg_temp.check(pg_temp.refused(format($q$insert into practice_goals (team_id, school, student, goal) values (%L, 'Cedar', 'Jordan Junior', 'Spam')$q$, :'team')), 'a coach cannot add goals to a team they are not on, even for their own school');
select pg_temp.check(pg_temp.refused(format($q$insert into team_roster (team_id, name) values (%L, 'Sneaky')$q$, :'team')), 'a coach cannot add to another team''s roster');
select pg_temp.check(pg_temp.error_of(format('select join_team(%L)', :'scode')) like '42501%', 'a coach account cannot join with the student code');
select pg_temp.check(pg_temp.error_of('select join_team(''ZZZZZZ'')') like 'P0002%', 'a wrong code is refused');
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b2', false);
select pg_temp.check(pg_temp.error_of(format('select join_team(%L)', :'ccode')) like '42501%', 'a student cannot join with the coach code');
select join_team(lower(:'scode'));
select pg_temp.check((select role from my_teams()) = 'student' and (select student_code from my_teams()) is null, 'a student joins with the code and does not see the codes');
select pg_temp.check((select count(*) from practice_goals) = 0, 'a student does not see a teammate''s goals');
select pg_temp.check(pg_temp.refused('select * from team_roster where true limit 1') or (select count(*) from team_roster) = 0, 'a student does not see the roster');
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b1', false);
select pg_temp.check(exists (select 1 from team_roster where team_id = :'team' and name = 'Riley Rookie'), 'a student who joins is added to the roster');
insert into practice_goals (team_id, school, student, goal) values (:'team', 'Ashland', 'riley rookie', 'Memorize the cutting');
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b2', false);
select pg_temp.check((select count(*) from practice_goals) = 1, 'a student reads their own team goals');
update practice_goals set done = true, goal = 'Changed by the student';
select pg_temp.check((select done and goal = 'Memorize the cutting' from practice_goals), 'a student ticks a team goal off but cannot change it');
select pg_temp.check(pg_temp.refused('delete from practice_goals'), 'a student cannot delete a team goal');
select pg_temp.check(pg_temp.refused(format($q$insert into practice_goals (team_id, school, student, goal) values (%L, 'Ashland', 'Riley Rookie', 'Self-set')$q$, :'team')), 'a student cannot add team goals');
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b1', false);
select pg_temp.check(pg_temp.refused('delete from team_members where user_id = ''00000000-0000-4000-8000-0000000000b1'''), 'the last coach cannot leave the team');
select new_team_codes(:'team');
select pg_temp.check((select student_code from my_teams() where id = :'team') <> :'scode', 'a coach can change the team''s codes');
delete from team_members where user_id = '00000000-0000-4000-8000-0000000000b2';
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b2', false);
select pg_temp.check((select count(*) from practice_goals) = 0, 'a student removed from the team no longer sees its goals');

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b1', false);
select create_team('Cedar') as cedar_team \gset
insert into practice_goals (team_id, school, student, goal) values (:'cedar_team', 'Cedar', 'Sam Speaker', 'Project to the back row');
select pg_temp.as_user('student');
select pg_temp.check(exists (select 1 from practice_goals where goal = 'Project to the back row'), 'a student approved at a tournament sees team goals under their name and school');
select pg_temp.as_user('coach');
select pg_temp.check(not exists (select 1 from practice_goals where goal = 'Project to the back row'), 'a tournament coach of the same school does not see another coach''s team goals');

-- ── Follow a tournament live (parents and spectators, no account)
reset role;
update sections set entry_ids = (select array_agg(id order by student) from entries where tournament_id = :'tid' and event_id = 'info') where tournament_id = :'tid' and room = 'Room 2';
set role anon;
select pg_temp.check(follow_tournament(:'tid') is null, 'the live page is off until the director turns it on');
reset role; set role authenticated;
select pg_temp.as_user('director');
update tournaments set settings = settings || '{"followLive": true}' where id = :'tid';
reset role; set role anon;
select follow_tournament(:'tid') as follow \gset
select pg_temp.check((:'follow'::jsonb -> 'tournament' ->> 'name') = 'CI Invitational', 'anyone can open the live page once it is on');
select pg_temp.check((select string_agg(x ->> 'name', ',') from jsonb_array_elements(:'follow'::jsonb -> 'sections') s, jsonb_array_elements(s -> 'speakers') x) = 'Name withheld,Sam Speaker', 'the live page lists speakers in order, with withheld names hidden');
select pg_temp.check((select bool_and((s ->> 'done')::boolean = (s ->> 'room' = 'Room 2')) from jsonb_array_elements(:'follow'::jsonb -> 'sections') s), 'the live page shows which rooms have a submitted ballot');
select pg_temp.check(:'follow' not like '%judge%' and :'follow' not like '%Olive%', 'the live page never shows judges');
select pg_temp.check(exists (select 1 from followable_tournaments() where id = :'tid'), 'the tournament is listed among live pages');
reset role; set role authenticated;

-- ── Judge feedback (after a ballot is submitted)
select pg_temp.as_user('coach');
insert into judge_feedback (tournament_id, compared, improve, running, director_note) values (:'tid', 5, 'Bigger timer', '{"Running on time"}', 'Room 2 was cold');
select pg_temp.check((select count(*) from judge_feedback) = 1, 'a member of the tournament can send feedback and read their own');
select pg_temp.check(pg_temp.refused('update judge_feedback set compared = 1'), 'feedback cannot be changed after it is sent');
select pg_temp.check(pg_temp.refused('insert into judge_feedback (compared) values (null)'), 'empty feedback is refused');
select pg_temp.as_user('director');
select pg_temp.check((select director_note from judge_feedback where tournament_id = :'tid') = 'Room 2 was cold', 'the tournament''s director reads feedback from their tournament');
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b1', false);
select pg_temp.check(pg_temp.refused(format('insert into judge_feedback (tournament_id, compared) values (%L, 1)', :'tid')), 'someone outside the tournament cannot send feedback for it');
select pg_temp.check((select count(*) from judge_feedback) = 0 and not am_orator_team(), 'someone outside the tournament reads no feedback');
reset role;
insert into private.orator_team (user_id) values ('00000000-0000-4000-8000-0000000000b1') on conflict do nothing;
set role authenticated;
select pg_temp.check(am_orator_team() and (select tournament from judge_feedback_list() where improve = 'Bigger timer') = 'CI Invitational', 'the Orator team reads all feedback, with the tournament name');
select pg_temp.check(pg_temp.refused('insert into private.orator_team (user_id) values (''00000000-0000-4000-8000-0000000000c2'')'), 'nobody can add themselves to the Orator team from the app');

-- ── Encore (b1 coaches a new team; b2 is a student on it, b9 a teammate; no tournament involved)
reset role;
insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-4000-8000-0000000000b9', 'teammate@ci', '{"full_name":"Toni Teammate","roles":["student"]}');
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b1', false);
select create_team('Birchwood') as rteam \gset
select student_code as rcode from my_teams() where id = :'rteam' \gset
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b9', false);
select join_team(:'rcode');
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b2', false);
select join_team(:'rcode');
select format($q$insert into encores (team_id, event_id, tournament, did_well, judges_said, will_work) values (%L, 'info', ' SpeechWire Classic ', 'Strong opening', 'Slow down', ' Pause between points ')$q$, :'rteam') as encore \gset
select pg_temp.check(pg_temp.error_of(:'encore') = '42501 coach_plan_required', 'sending an Encore needs the coach plan');
select pg_temp.check(not team_has_plan(:'rteam'), 'a team without the coach plan is told so');
reset role; insert into coach_plans (school, kind, ends_at) values ('birchwood', 'paid', now() + interval '1 day'); set role authenticated;
select pg_temp.check(team_has_plan(:'rteam'), 'the coach plan reaches a team with no tournament');
select pg_temp.check(pg_temp.error_of(:'encore') = '', 'a student on a team with the plan sends an Encore');
select pg_temp.check((select student || '|' || tournament from encores) = (select display_name from team_members where user_id = auth.uid() and team_id = :'rteam') || '|SpeechWire Classic', 'an Encore carries the student''s own team name');
select pg_temp.check((select count(*) from practice_goals where goal = 'Pause between points' and team_id = :'rteam') = 1, 'what the student WILL work on becomes their practice goal');
select pg_temp.check(pg_temp.refused('update encores set coach_says = ''Great job, me'''), 'a student cannot write the coach''s recommendations');
select pg_temp.check(pg_temp.error_of(format($q$insert into encores (team_id, event_id, tournament, will_work, coach_says) values (%L, 'info', 'X', 'Y', 'Z')$q$, :'rteam')) like '42501%', 'a student cannot send one with recommendations filled in');
select pg_temp.check(pg_temp.error_of(format($q$insert into encores (team_id, user_id, event_id, tournament, will_work) values (%L, '00000000-0000-4000-8000-0000000000b9', 'info', 'X', 'Y')$q$, :'rteam')) like '42501%', 'a student cannot send one as someone else');
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b9', false);
select pg_temp.check((select count(*) from encores) = 0, 'a teammate does not see another student''s Encore');
select pg_temp.check((select string_agg(m, ',') from encore_meets(:'rteam') m) = 'SpeechWire Classic', 'a teammate is offered the tournament''s name');
select pg_temp.as_user('other');
select pg_temp.check((select count(*) from encores) = 0 and (select count(*) from encore_meets(:'rteam')) = 0 and team_has_plan(:'rteam') is null, 'another school''s coach sees nothing of the team''s Encores');
select pg_temp.check(pg_temp.refused('update encores set coach_says = ''hi''') and pg_temp.refused('delete from encores') and pg_temp.refused(:'encore'), 'another school''s coach cannot change, remove or send one');
reset role; set role anon;
select pg_temp.check(pg_temp.refused('select * from encores'), 'nobody reads Encores signed out');
reset role; set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b2', false);
delete from encores;
select pg_temp.check(not exists (select 1 from practice_goals where goal = 'Pause between points'), 'a student can take back an unanswered Encore, and its goal goes too');
select pg_temp.check(pg_temp.error_of(:'encore') = '', 'and send it again');
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b1', false);
update encores set coach_says = 'Mark the pauses in your script';
select pg_temp.check((select coach_says from encores) = 'Mark the pauses in your script', 'the coach reads it and adds recommendations');
select pg_temp.check(pg_temp.refused('update encores set will_work = ''Something else'''), 'a coach cannot rewrite what the student wrote');
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b2', false);
select pg_temp.check((select coach_says from encores) = 'Mark the pauses in your script', 'the student sees the recommendations');
select pg_temp.check(pg_temp.refused('delete from encores'), 'a student cannot remove one their coach has answered');
reset role; update coach_plans set ends_at = now() - interval '1 minute' where school = 'birchwood'; set role authenticated;
select pg_temp.check((select count(*) from encores) = 1 and pg_temp.error_of(:'encore') = '42501 coach_plan_required', 'after the plan ends, old ones stay readable and new ones are refused');
delete from team_members where user_id = auth.uid() and team_id = :'rteam';
select pg_temp.check((select count(*) from encores) = 0, 'a student who leaves the team no longer reads its Encores');

\echo All database checks passed.
