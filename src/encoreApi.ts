import { supabase } from './auth';
import { isConnectionProblem } from './connection';

/** One student's look back at one meet (supabase/encore.sql). `eventId` '' never happens; the form requires one. */
export type Encore = { id: string; student: string; eventId: string; tournament: string; didWell: string; judgesSaid: string; willWork: string; coachSays: string; goalId: string | null; created: string };
export type EncoreInput = Pick<Encore, 'eventId' | 'tournament' | 'didWell' | 'judgesSaid' | 'willWork'>;

const db = () => { if (!supabase) throw new Error('Accounts are not connected.'); return supabase; };
const fail = (error: { message: string; hint?: string | null }): never => {
  if (isConnectionProblem(error)) throw new Error('You’re offline, so this didn’t save. Your words are still here; try again once you’re connected.');
  if (error.hint === 'coach_plan_required') throw new Error('Your team’s coach plan has ended, so this can’t be sent. Ask your coach.');
  if (/encore|team_has_plan|schema cache/i.test(error.message) && /could not find|does not exist|schema cache/i.test(error.message)) throw new Error('Encore needs the latest database update (supabase/all_in_one.sql).');
  throw new Error(error.message);
};

type Row = { id: string; student: string; event_id: string; tournament: string; did_well: string; judges_said: string; will_work: string; coach_says: string; goal_id: string | null; created_at: string };
const toEncore = (row: Row): Encore => ({ id: row.id, student: row.student, eventId: row.event_id, tournament: row.tournament, didWell: row.did_well, judgesSaid: row.judges_said, willWork: row.will_work, coachSays: row.coach_says, goalId: row.goal_id, created: new Date(row.created_at).toLocaleDateString([], { month: 'short', day: 'numeric' }) });

export async function teamHasPlan(teamId: string): Promise<boolean> {
  const { data, error } = await db().rpc('team_has_plan', { target: teamId });
  if (error) fail(error);
  return data === true;
}

/** Newest first: the whole team's for a coach, only their own for a student (the database decides). */
export async function listEncores(teamId: string): Promise<Encore[]> {
  const { data, error } = await db().from('encores').select('*').eq('team_id', teamId).order('created_at', { ascending: false }).limit(1000);
  if (error) fail(error);
  return ((data ?? []) as Row[]).map(toEncore);
}

export async function recentMeets(teamId: string): Promise<string[]> {
  const { data, error } = await db().rpc('encore_meets', { target: teamId });
  if (error) fail(error);
  return (data ?? []) as string[];
}

export async function sendEncore(teamId: string, input: EncoreInput): Promise<void> {
  const { error } = await db().from('encores').insert({ team_id: teamId, event_id: input.eventId, tournament: input.tournament, did_well: input.didWell, judges_said: input.judgesSaid, will_work: input.willWork });
  if (error) fail(error);
}

export async function saveCoachSays(id: string, text: string): Promise<void> {
  const { error } = await db().from('encores').update({ coach_says: text }).eq('id', id);
  if (error) fail(error);
}

export async function removeEncore(id: string): Promise<void> {
  const { data, error } = await db().from('encores').delete().eq('id', id).select('id');
  if (error) fail(error);
  if (!data?.length) throw new Error('Your coach has already answered this one, so it stays.');
}
