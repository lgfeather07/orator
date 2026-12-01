import { supabase } from './auth';

/** A coach's season team (supabase/teams.sql). Coaches get both join codes; students get neither. */
export type Team = { id: string; school: string; role: 'coach' | 'student'; name: string; studentCode: string | null; coachCode: string | null };
export type RosterStudent = { id: string; name: string; events: string[] };
export type TeamMember = { userId: string; role: 'coach' | 'student'; name: string };

const db = () => { if (!supabase) throw new Error('Accounts are not connected.'); return supabase; };
const fail = (message: string): never => {
  if (/my_teams|create_team|join_team|team_roster|team_members|schema cache/i.test(message) && /could not find|does not exist|schema cache/i.test(message)) throw new Error('Teams need the latest database update (supabase/all_in_one.sql).');
  if (/team_roster_one_name|duplicate key/i.test(message)) throw new Error('That student is already on the roster.');
  throw new Error(message);
};

type TeamRecord = { id: string; school: string; role: 'coach' | 'student'; display_name: string; student_code: string | null; coach_code: string | null };

export async function myTeams(): Promise<Team[]> {
  const { data, error } = await db().rpc('my_teams');
  if (error) fail(error.message);
  return ((data ?? []) as TeamRecord[]).map(row => ({ id: row.id, school: row.school, role: row.role, name: row.display_name, studentCode: row.student_code, coachCode: row.coach_code }));
}

export async function createTeam(school: string): Promise<string> {
  const { data, error } = await db().rpc('create_team', { team_school: school.trim() });
  if (error) fail(error.message);
  return data as string;
}

export async function joinTeam(code: string): Promise<string> {
  const { data, error } = await db().rpc('join_team', { code: code.trim() });
  if (error) fail(error.message);
  return data as string;
}

export async function newTeamCodes(teamId: string): Promise<void> {
  const { error } = await db().rpc('new_team_codes', { target: teamId });
  if (error) fail(error.message);
}

export async function listRoster(teamId: string): Promise<RosterStudent[]> {
  const { data, error } = await db().from('team_roster').select('id, name, events').eq('team_id', teamId).order('name');
  if (error) fail(error.message);
  return ((data ?? []) as RosterStudent[]).map(row => ({ id: row.id, name: row.name, events: row.events ?? [] }));
}

/** Adds students by name, skipping anyone already on the roster (names compared without case). */
export async function addToRoster(teamId: string, students: { name: string; events?: string[] }[], existing: RosterStudent[]): Promise<number> {
  const seen = new Set(existing.map(row => row.name.trim().toLowerCase()));
  const fresh = students.filter(student => { const key = student.name.trim().toLowerCase(); if (!key || seen.has(key)) return false; seen.add(key); return true; });
  if (fresh.length === 0) return 0;
  const { error } = await db().from('team_roster').insert(fresh.map(student => ({ team_id: teamId, name: student.name.trim(), events: student.events ?? [] })));
  if (error) fail(error.message);
  return fresh.length;
}

export async function removeFromRoster(id: string): Promise<void> {
  const { error } = await db().from('team_roster').delete().eq('id', id);
  if (error) fail(error.message);
}

export async function listTeamMembers(teamId: string): Promise<TeamMember[]> {
  const { data, error } = await db().from('team_members').select('user_id, role, display_name').eq('team_id', teamId).order('display_name');
  if (error) fail(error.message);
  return ((data ?? []) as { user_id: string; role: 'coach' | 'student'; display_name: string }[]).map(row => ({ userId: row.user_id, role: row.role, name: row.display_name }));
}

export async function removeTeamMember(teamId: string, userId: string): Promise<void> {
  const { error } = await db().from('team_members').delete().eq('team_id', teamId).eq('user_id', userId);
  if (error) fail(error.message);
}

/** Adds a coach, judge or director hat to a staff account. Returns the account's roles. */
export async function addMyRole(role: 'coach' | 'judge' | 'director'): Promise<string[]> {
  const { data, error } = await db().rpc('add_my_role', { new_role: role });
  if (error) fail(error.message);
  return (data ?? []) as string[];
}
