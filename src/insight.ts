import { ballotEvents, MARK_MAX } from './ballots';

export type MarkRow = { eventId: string; marks: number[]; focus?: number | null };
export type Insight = {
  /** The section to work on first: what judges pick most often as "work on", otherwise the lowest-marked section. */
  weakest: { eventId: string; name: string; average: number | null; count: number; picks: number };
  strongest: { eventId: string; name: string; average: number } | null;
  ballots: number;
  /** How many ballots carried a "work on" pick, in all events. */
  picked: number;
};
/**
 * Where a student should start in practice, across their ballots. A judge's one-tap "work on" pick counts most;
 * section marks (1–10) break ties and fill in when no judge picked. Null when there is neither.
 */
export function weakestSection(rows: MarkRow[]): Insight | null {
  type Item = { eventId: string; name: string; sum: number; count: number; picks: number };
  const totals = new Map<string, Item>();
  const item = (eventId: string, index: number) => { const criteria = ballotEvents.find(event => event.id === eventId)?.criteria ?? []; if (!criteria[index]) return null; const key = `${eventId}|${index}`; const found = totals.get(key) ?? { eventId, name: criteria[index].name, sum: 0, count: 0, picks: 0 }; totals.set(key, found); return found; };
  let picked = 0;
  rows.forEach(row => {
    row.marks.forEach((mark, index) => { if (!mark) return; const found = item(row.eventId, index); if (found) { found.sum += mark; found.count++; } });
    if (row.focus !== null && row.focus !== undefined) { const found = item(row.eventId, row.focus); if (found) { found.picks++; picked++; } }
  });
  const list = [...totals.values()].map(entry => ({ ...entry, average: entry.count ? entry.sum / entry.count : null }));
  const avg = (entry: { average: number | null }) => entry.average ?? 99;
  const byPicks = list.filter(entry => entry.picks > 0).sort((a, b) => b.picks - a.picks || avg(a) - avg(b));
  const marked = list.filter(entry => entry.count > 0).sort((a, b) => avg(a) - avg(b));
  const weakest = byPicks[0] ?? marked[0];
  if (!weakest) return null;
  const top = marked[marked.length - 1];
  const strongest = top && (top.eventId !== weakest.eventId || top.name !== weakest.name) ? { eventId: top.eventId, name: top.name, average: top.average! } : null;
  return { weakest: { eventId: weakest.eventId, name: weakest.name, average: weakest.average, count: weakest.count, picks: weakest.picks }, strongest, ballots: rows.length, picked };
}

/** One sentence on the insight, for a coach ("Judges most often say…") or the student ("Judges most often say your…"). */
export function insightText(insight: Insight, first: string, eventName: (id: string) => string, you = false): string {
  const who = you ? 'your' : `${first}’s`;
  const { weakest, strongest } = insight;
  const lead = weakest.picks > 0
    ? `Judges most often say ${who} ${weakest.name.toLowerCase()} in ${eventName(weakest.eventId)} is the thing to work on (${weakest.picks} of ${insight.picked} ${insight.picked === 1 ? 'ballot' : 'ballots'} that named one).`
    : `Judges mark ${who} ${weakest.name.toLowerCase()} lowest in ${eventName(weakest.eventId)} (${weakest.average!.toFixed(1)} of ${MARK_MAX} across ${weakest.count} ${weakest.count === 1 ? 'ballot' : 'ballots'}).`;
  return strongest ? `${lead} ${strongest.name} in ${eventName(strongest.eventId)} is ${you ? 'your' : 'the'} strongest at ${strongest.average.toFixed(1)}.` : lead;
}

