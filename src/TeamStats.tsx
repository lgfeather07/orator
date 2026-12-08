import { useEffect, useMemo, useState } from 'react';
import { Avatar, Badge, Icon } from './ui';
import { authConfigured } from './auth';
import { useStore } from './store';
import { eventName, loadScoring, ordinal } from './teamCompare';
import { loadPublished, type PublishedResults, type PublishedScoring } from './publicResultsApi';
import { seasonsFor, teamStats, type StudentStat, type TeamStats } from './teamStats';
import './teamStats.css';

/**
 * Team statistics (points by event, student vs student) and the team point leaderboard, for coaches.
 * Built from published final placings, like Compare teams. Signed out, the demo shows the sample season.
 */

type Load = { state: 'loading' } | { state: 'failed'; message: string } | { state: 'ready'; data: PublishedResults; scoring: PublishedScoring[] };
const initials = (name: string) => name.split(/\s+/).filter(Boolean).map(part => part[0]).join('').slice(0, 2).toUpperCase();
const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
const bestText = (best: number | null) => best ? ordinal(best) : '—';

function useTeamResults(school: string) {
  const { live, tournament } = useStore();
  const sample = !live;
  const includeDemo = (sample || !authConfigured) && tournament.status === 'finished';
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  useEffect(() => {
    let current = true;
    setLoad({ state: 'loading' });
    Promise.all([loadPublished({ school }, includeDemo, sample), loadScoring(includeDemo, sample)])
      .then(([data, scoring]) => { if (current) setLoad({ state: 'ready', data, scoring }); })
      .catch(caught => { if (current) setLoad({ state: 'failed', message: caught instanceof Error ? caught.message : 'Results could not be loaded.' }); });
    return () => { current = false; };
  }, [school, includeDemo, sample]);
  return load;
}

/** Results for the chosen season, plus the season picker. */
function useSeasonStats(school: string): { load: Load; stats: TeamStats | null; seasons: string[]; season: string; setSeason: (season: string) => void } {
  const load = useTeamResults(school);
  const seasons = useMemo(() => load.state === 'ready' ? seasonsFor(load.data, school) : [], [load, school]);
  const [chosen, setSeason] = useState('');
  const season = seasons.includes(chosen) ? chosen : seasons[0] ?? '';
  const stats = useMemo(() => load.state === 'ready' && season ? teamStats(load.data, load.scoring, school, season) : null, [load, school, season]);
  return { load, stats, seasons, season, setSeason };
}

function SeasonPicker({ id, seasons, season, onChange }: { id: string; seasons: string[]; season: string; onChange: (season: string) => void }) {
  if (seasons.length < 2) return season ? <Badge tone="neutral">{season} season</Badge> : null;
  return <label className="ts-select" htmlFor={id}><span>Season</span><select id={id} value={season} onChange={change => onChange(change.target.value)}>{seasons.map(item => <option key={item} value={item}>{item}</option>)}</select></label>;
}

function Status({ load, empty }: { load: Load; empty: boolean }) {
  if (load.state === 'loading') return <p className="ts-empty"><span className="spinner"/> Loading published results…</p>;
  if (load.state === 'failed') return <p className="sync-inline" role="alert"><Icon name="warning" size={14}/> {load.message}</p>;
  if (empty) return <p className="ts-empty">No published finals for this team yet. Stats appear once tournaments publish their results.</p>;
  return null;
}

/** A horizontal bar with its value printed beside it; the longest bar in the set fills the track. */
function Bar({ value, max, tone = 'a', label }: { value: number; max: number; tone?: 'a' | 'b'; label: string }) {
  return <span className="ts-bar"><i><b className={`ts-fill-${tone}`} style={{ width: `${max ? Math.max(value ? 2 : 0, 100 * value / max) : 0}%` }}/></i><em>{label}</em></span>;
}

// ── Team statistics ──

export function TeamStatsView({ school }: { school: string }) {
  const { load, stats, seasons, season, setSeason } = useSeasonStats(school);
  const students = stats?.students ?? [];
  const [pick, setPick] = useState<[string, string]>(['', '']);
  const a = students.find(row => row.student === pick[0]) ?? students[0];
  const b = students.find(row => row.student === pick[1] && row.student !== a?.student) ?? students.find(row => row.student !== a?.student);
  const maxEvent = Math.max(0, ...(stats?.events ?? []).map(row => row.points));
  return <div className="ts">
    <section className="panel ts-panel">
      <div className="panel-head"><div><h2>Team statistics</h2><p>{school} · team points from published finals</p></div><SeasonPicker id="ts-season" seasons={seasons} season={season} onChange={setSeason}/></div>
      <Status load={load} empty={load.state === 'ready' && !stats?.finals}/>
      {stats && stats.finals > 0 && <>
        <div className="ts-tiles">
          <div><span>Team points</span><strong>{stats.points}</strong><small>{plural(stats.meets.length, 'tournament')}</small></div>
          <div><span>Finals</span><strong>{stats.finals}</strong><small>{plural(students.length, 'student')} made a final</small></div>
          <div><span>Event wins</span><strong>{stats.wins}</strong><small>1st-place finishes</small></div>
          <div><span>Points per tournament</span><strong>{stats.meets.length ? Math.round(stats.points / stats.meets.length) : 0}</strong><small>{stats.meets.filter(meet => meet.place === 1).length ? `${plural(stats.meets.filter(meet => meet.place === 1).length, 'team title')}` : 'Average'}</small></div>
        </div>
        <h3 className="ts-sub" id="ts-events-title">Points by event</h3>
        <ul className="ts-rows" aria-labelledby="ts-events-title">{stats.events.map(row => <li key={row.eventId}>
          <span className="ts-name"><strong>{eventName(row.eventId)}</strong><small>{plural(row.finals, 'final')} · {plural(row.wins, 'win')} · best {bestText(row.best)}{row.uncounted ? ` · ${row.uncounted} novice, no points` : ''}</small></span>
          <Bar value={row.points} max={maxEvent} label={`${row.points} pts`}/>
        </li>)}</ul>
        <h3 className="ts-sub" id="ts-meets-title">Points by tournament</h3>
        <div className="ts-table-wrap"><table className="ts-table" aria-labelledby="ts-meets-title"><thead><tr><th scope="col">Tournament</th><th scope="col">Team place</th><th scope="col">Finals</th><th scope="col">Points</th></tr></thead>
          <tbody>{stats.meets.map(meet => <tr key={meet.tournament.id}><th scope="row">{meet.tournament.name}<small>{meet.tournament.date}</small></th><td>{meet.place ? ordinal(meet.place) : '—'}</td><td>{meet.finals}</td><td><strong>{meet.points}</strong></td></tr>)}</tbody></table></div>
      </>}
    </section>
    {stats && students.length > 1 && a && b && <StudentCompare students={students} a={a} b={b} onPick={(slot, name) => setPick(slot === 0 ? [name, b.student] : [a.student, name])}/>}
    {stats && students.length === 1 && <p className="ts-empty">Comparing students needs two students with published finals.</p>}
  </div>;
}

function StudentCompare({ students, a, b, onPick }: { students: StudentStat[]; a: StudentStat; b: StudentStat; onPick: (slot: 0 | 1, name: string) => void }) {
  const eventIds = [...new Set([...a.events, ...b.events].map(row => row.eventId))];
  const rows = eventIds.map(eventId => ({ eventId, a: a.events.find(row => row.eventId === eventId), b: b.events.find(row => row.eventId === eventId) }))
    .sort((x, y) => ((y.a?.points ?? 0) + (y.b?.points ?? 0)) - ((x.a?.points ?? 0) + (x.b?.points ?? 0)));
  const max = Math.max(0, ...rows.flatMap(row => [row.a?.points ?? 0, row.b?.points ?? 0]));
  const lead = (x: number, y: number) => x > y ? 'ts-lead' : '';
  return <section className="panel ts-panel" aria-labelledby="ts-compare-title">
    <div className="panel-head"><div><h2 id="ts-compare-title">Compare students</h2><p>Two students side by side, this season</p></div></div>
    <div className="ts-pickers">
      {([0, 1] as const).map(slot => { const current = slot === 0 ? a : b; const other = slot === 0 ? b : a; return <label key={slot} className={`ts-select ts-pick-${slot === 0 ? 'a' : 'b'}`}><span><i aria-hidden="true"/>{slot === 0 ? 'Student' : 'Compare with'}</span>
        <select value={current.student} onChange={change => onPick(slot, change.target.value)}>{students.filter(row => row.student !== other.student).map(row => <option key={row.student} value={row.student}>{row.student}</option>)}</select></label>; })}
    </div>
    <div className="ts-table-wrap"><table className="ts-table ts-vs">
      <thead><tr><th scope="col"><span className="sr-only">Measure</span></th><th scope="col"><span className="ts-key ts-key-a" aria-hidden="true"/>{a.student}</th><th scope="col"><span className="ts-key ts-key-b" aria-hidden="true"/>{b.student}</th></tr></thead>
      <tbody>
        <tr><th scope="row">Team points</th><td className={lead(a.points, b.points)}>{a.points}</td><td className={lead(b.points, a.points)}>{b.points}</td></tr>
        <tr><th scope="row">Finals</th><td className={lead(a.finals, b.finals)}>{a.finals}</td><td className={lead(b.finals, a.finals)}>{b.finals}</td></tr>
        <tr><th scope="row">Event wins</th><td className={lead(a.wins, b.wins)}>{a.wins}</td><td className={lead(b.wins, a.wins)}>{b.wins}</td></tr>
        <tr><th scope="row">Best finish</th><td>{bestText(a.best)}</td><td>{bestText(b.best)}</td></tr>
        <tr><th scope="row">Tournaments with a final</th><td>{a.meets}</td><td>{b.meets}</td></tr>
      </tbody>
    </table></div>
    <h3 className="ts-sub" id="ts-vs-events">Points by event</h3>
    <div className="ts-legend" aria-hidden="true"><span><i className="ts-fill-a"/>{a.student}</span><span><i className="ts-fill-b"/>{b.student}</span></div>
    <ul className="ts-rows ts-pairs" aria-labelledby="ts-vs-events">{rows.map(row => <li key={row.eventId}>
      <span className="ts-name"><strong>{eventName(row.eventId)}</strong><small>{row.a && row.b ? 'Both compete' : row.a ? `${a.student.split(' ')[0]} only` : `${b.student.split(' ')[0]} only`}</small></span>
      <span className="ts-pair">
        <Bar value={row.a?.points ?? 0} max={max} tone="a" label={row.a ? `${a.student.split(' ')[0]}: ${row.a.points} pts · ${plural(row.a.finals, 'final')}` : `${a.student.split(' ')[0]}: no finals`}/>
        <Bar value={row.b?.points ?? 0} max={max} tone="b" label={row.b ? `${b.student.split(' ')[0]}: ${row.b.points} pts · ${plural(row.b.finals, 'final')}` : `${b.student.split(' ')[0]}: no finals`}/>
      </span>
    </li>)}</ul>
  </section>;
}

// ── Leaderboard ──

export function TeamLeaderboard({ school }: { school: string }) {
  const { load, stats, seasons, season, setSeason } = useSeasonStats(school);
  const [eventId, setEventId] = useState('all');
  const events = stats?.events ?? [];
  const filter = events.some(row => row.eventId === eventId) ? eventId : 'all';
  const rows = (stats?.students ?? []).map(student => {
    const own = filter === 'all' ? student : student.events.find(row => row.eventId === filter);
    return { student, points: own?.points ?? 0, finals: own?.finals ?? 0, wins: own?.wins ?? 0, best: own?.best ?? null, uncounted: own?.uncounted ?? 0 };
  }).filter(row => row.finals > 0).sort((x, y) => y.points - x.points || y.wins - x.wins || y.finals - x.finals || x.student.student.localeCompare(y.student.student));
  const total = rows.reduce((sum, row) => sum + row.points, 0);
  const max = Math.max(0, ...rows.map(row => row.points));
  // Equal points share a place.
  const placeOf = (index: number) => rows.findIndex(row => row.points === rows[index].points) + 1;
  return <section className="panel ts-panel ts-board" aria-labelledby="ts-board-title">
    <div className="panel-head"><div><h2 id="ts-board-title">Team point leaderboard</h2><p>Who earned {school}’s team points{filter === 'all' ? '' : ` in ${eventName(filter)}`}</p></div>
      <div className="ts-controls">
        {events.length > 1 && <label className="ts-select" htmlFor="ts-board-event"><span>Event</span><select id="ts-board-event" value={filter} onChange={change => setEventId(change.target.value)}><option value="all">All events</option>{events.map(row => <option key={row.eventId} value={row.eventId}>{eventName(row.eventId)}</option>)}</select></label>}
        <SeasonPicker id="ts-board-season" seasons={seasons} season={season} onChange={setSeason}/>
      </div></div>
    <Status load={load} empty={load.state === 'ready' && !rows.length}/>
    {rows.length > 0 && <ol className="ts-leaders">{rows.map((row, index) => { const place = placeOf(index); const top = row.student.events[0]; return <li key={row.student.student} className={place <= 3 ? `ts-top ts-top-${place}` : ''}>
      <span className="ts-place" aria-label={`${ordinal(place)} place`}>{place}</span>
      <Avatar initials={initials(row.student.student)} size="sm"/>
      <span className="ts-name"><strong>{row.student.student}</strong><small>{plural(row.finals, 'final')} · {plural(row.wins, 'win')}{row.uncounted === row.finals ? ' · novice finals, which earned no team points' : filter === 'all' && top?.points ? ` · most points in ${eventName(top.eventId)}` : ` · best ${bestText(row.best)}`}{row.uncounted && row.uncounted < row.finals ? ` · ${row.uncounted} novice, no points` : ''}</small></span>
      <Bar value={row.points} max={max} label={`${row.points} pts${total ? ` · ${Math.round(100 * row.points / total)}%` : ''}`}/>
    </li>; })}</ol>}
    {rows.length > 0 && <p className="ts-note"><Icon name="info" size={14}/> Points use each tournament’s team point scale. Novice finals count only where the tournament counted them.</p>}
  </section>;
}
