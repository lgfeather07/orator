/**
 * Team statistics and the team point leaderboard, worked out from PUBLISHED final placings only
 * (the same source as Compare teams): each finalist earns their tournament's team points for their place.
 * Ballots, comments and preliminary ranks are never read here.
 */
import { NSAA_TEAM_POINTS } from './results';
import { sameSchool } from './tournament';
import { newestFirst, seasonOf, WITHHELD, type PublishedResults, type PublishedScoring, type PublishedTournament } from './publicResultsApi';

/** `uncounted`: finals that earned no team points because that tournament didn't count novice finals. */
export type EventStat = { eventId: string; points: number; finals: number; wins: number; best: number | null; uncounted: number };
export type StudentStat = { student: string; points: number; finals: number; wins: number; best: number | null; events: EventStat[]; meets: number; uncounted: number };
export type MeetStat = { tournament: PublishedTournament; points: number; finals: number; place: number | null };
export type TeamStats = { season: string; points: number; finals: number; wins: number; events: EventStat[]; students: StudentStat[]; meets: MeetStat[] };

/** Every season the school has published results in, newest first. */
export function seasonsFor(data: PublishedResults, school: string): string[] {
  const attended = new Set([...data.placings, ...data.teams].filter(row => sameSchool(row.school, school)).map(row => row.tournamentId));
  return [...new Set(data.tournaments.filter(t => attended.has(t.id)).sort(newestFirst).map(seasonOf))];
}

const better = (a: number | null, b: number) => a === null ? b : Math.min(a, b);
const addEvent = (list: Map<string, EventStat>, eventId: string, place: number, points: number, counts: boolean) => {
  const row = list.get(eventId) ?? { eventId, points: 0, finals: 0, wins: 0, best: null, uncounted: 0 };
  row.points += points; row.uncounted += counts ? 0 : 1; row.finals += 1; row.wins += place === 1 ? 1 : 0; row.best = better(row.best, place);
  list.set(eventId, row);
};
const byPoints = <T extends { points: number; finals: number; wins: number }>(a: T, b: T) => b.points - a.points || b.wins - a.wins || b.finals - a.finals;

/**
 * One school's season. Points follow each tournament's own scale (NSAA 20-18-16-14-12-10 when none was published),
 * and novice finals count only where that tournament counted them.
 */
export function teamStats(data: PublishedResults, scoring: PublishedScoring[], school: string, season: string): TeamStats {
  const inSeason = new Map(data.tournaments.filter(t => seasonOf(t) === season).map(t => [t.id, t]));
  const rules = new Map(scoring.map(row => [row.tournamentId, row]));
  const placings = data.placings.filter(row => sameSchool(row.school, school) && inSeason.has(row.tournamentId));
  const events = new Map<string, EventStat>();
  const students = new Map<string, { stat: StudentStat; events: Map<string, EventStat>; meets: Set<string> }>();
  const meetPoints = new Map<string, { points: number; finals: number }>();
  let points = 0, finals = 0, wins = 0;
  placings.forEach(row => {
    const rule = rules.get(row.tournamentId);
    const counts = row.division === 'varsity' || rule?.noviceCounts === true;
    const earned = counts ? (rule?.scale ?? NSAA_TEAM_POINTS)[row.place - 1] ?? 0 : 0;
    points += earned; finals += 1; wins += row.place === 1 ? 1 : 0;
    addEvent(events, row.eventId, row.place, earned, counts);
    const meet = meetPoints.get(row.tournamentId) ?? { points: 0, finals: 0 };
    meet.points += earned; meet.finals += 1; meetPoints.set(row.tournamentId, meet);
    // A name the student or coach withheld from public results still counts for the team, but not on the leaderboard.
    if (row.withheld || row.student === WITHHELD) return;
    const key = row.student.trim().toLowerCase();
    const entry = students.get(key) ?? { stat: { student: row.student.trim(), points: 0, finals: 0, wins: 0, best: null, events: [], meets: 0, uncounted: 0 }, events: new Map(), meets: new Set() };
    entry.stat.points += earned; entry.stat.finals += 1; entry.stat.wins += row.place === 1 ? 1 : 0; entry.stat.best = better(entry.stat.best, row.place); entry.stat.uncounted += counts ? 0 : 1;
    addEvent(entry.events, row.eventId, row.place, earned, counts); entry.meets.add(row.tournamentId);
    students.set(key, entry);
  });
  const teamRows = data.teams.filter(row => sameSchool(row.school, school));
  const meets = [...inSeason.values()].filter(t => meetPoints.has(t.id) || teamRows.some(row => row.tournamentId === t.id)).sort((a, b) => -newestFirst(a, b))
    .map(tournament => ({ tournament, points: meetPoints.get(tournament.id)?.points ?? 0, finals: meetPoints.get(tournament.id)?.finals ?? 0, place: teamRows.find(row => row.tournamentId === tournament.id)?.place ?? null }));
  return {
    season, points, finals, wins, meets,
    events: [...events.values()].sort(byPoints),
    students: [...students.values()].map(({ stat, events: own, meets: attended }) => ({ ...stat, events: [...own.values()].sort(byPoints), meets: attended.size })).sort(byPoints),
  };
}
