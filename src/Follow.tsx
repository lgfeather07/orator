import { useEffect, useMemo, useState } from 'react';
import { Badge, Icon, Logo } from './ui';
import { supabase, authConfigured } from './auth';
import { useStore } from './store';
import { ballotEvents } from './ballots';
import { LegalFooter } from './legal';
import { divisionOf, roundTimes, type Division, type Section, type Tournament } from './tournament';

/**
 * Follow a tournament live: a page for parents and spectators, no account needed (supabase/follow.sql).
 * Once the director publishes the schedule: who speaks where and when, round by round, and which rooms are done.
 * A parent searches for their student and stars them, and the page keeps that student's rooms at the top.
 */

export type FollowRoute = { id: string | null };
export const followHref = (id?: string) => `#/follow${id ? `/${encodeURIComponent(id)}` : ''}`;

function readRoute(): FollowRoute | null {
  const [head, id] = window.location.hash.replace(/^#\/?/, '').split('/');
  if (head !== 'follow') return null;
  try { return { id: id ? decodeURIComponent(id) : null }; } catch { return { id: null }; }
}

export function useFollowRoute(): [FollowRoute | null, (route: FollowRoute | null) => void] {
  const [route, setRoute] = useState<FollowRoute | null>(readRoute);
  useEffect(() => {
    const sync = () => { setRoute(readRoute()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  const go = (next: FollowRoute | null) => {
    if (!next) { history.replaceState(null, '', window.location.pathname + window.location.search); setRoute(null); return; }
    window.location.hash = followHref(next.id ?? undefined).slice(1);
  };
  return [route, go];
}

type Speaker = { name: string; school: string };
type Room = { round: number; stage: 'prelim' | 'semi' | 'final'; eventId: string; division: Division; label: string; room: string; done: boolean; speakers: Speaker[] };
type Schedule = { name: string; date: string; host: string; city: string; status: string; rounds: number; times: string[]; rooms: Room[] };
type Listing = { id: string; name: string; date: string; host: string; city: string; status: string };

const eventName = (id: string) => ballotEvents.find(event => event.id === id)?.name ?? id;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const ordinal = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10 > 3 ? 0 : n % 10]}`;
const roundName = (room: Room) => room.stage === 'semi' ? 'Semifinal' : room.stage === 'final' ? 'Final' : `Round ${room.round}`;
const roundKey = (room: Room) => `${room.stage}-${room.round}`;
const timeOf = (schedule: Schedule, round: number) => schedule.times[round - 1]?.trim() || roundTimes[round - 1] || '';
const contestName = (room: Room) => `${room.division === 'novice' ? 'Novice ' : ''}${eventName(room.eventId)}`;
const statusText: Record<string, string> = { scheduled: 'Schedule posted', running: 'Underway', finished: 'Finished' };

// ── Data: the database for a real tournament, or the demo's own schedule.

type Record_ = { tournament: { name: string; date: string; host: string; city: string | null; status: string; rounds: number; round_times: string[] }; sections: { round: number; stage: string | null; event_id: string; division: string; label: string; room: string; done: boolean; speakers: Speaker[] }[] };

async function loadSchedule(id: string): Promise<Schedule | null> {
  const { data, error } = await supabase!.rpc('follow_tournament', { target: id });
  if (error) throw new Error(/follow_tournament/.test(error.message) ? 'This page needs the latest database update.' : error.message);
  if (!data) return null;
  const record = data as Record_;
  const rounds = record.tournament.rounds;
  return { name: record.tournament.name, date: record.tournament.date, host: record.tournament.host, city: record.tournament.city ?? '', status: record.tournament.status, rounds,
    times: Array.isArray(record.tournament.round_times) ? record.tournament.round_times : [],
    rooms: record.sections.map(section => ({ round: section.round, stage: (section.stage as Room['stage']) ?? (section.round > rounds ? 'final' : 'prelim'), eventId: section.event_id, division: section.division === 'novice' ? 'novice' : 'varsity', label: section.label, room: section.room, done: section.done, speakers: section.speakers })) };
}

async function loadListings(): Promise<Listing[]> {
  const { data, error } = await supabase!.rpc('followable_tournaments');
  if (error) throw new Error(/followable_tournaments/.test(error.message) ? 'This page needs the latest database update.' : error.message);
  return ((data ?? []) as (Listing & { city: string | null })[]).map(row => ({ ...row, city: row.city ?? '' }));
}

/** The demo tournament as a spectator would see it, from the schedule built on the director's Schedule tab. */
function demoSchedule(tournament: Tournament, sections: Section[], entries: { id: string; student: string; school: string }[], finished: (id: string) => boolean): Schedule {
  const rooms = sections.map(section => ({ round: section.round, stage: section.stage ?? (section.round > tournament.rounds ? 'final' : 'prelim'), eventId: section.eventId, division: divisionOf(section), label: section.label, room: section.room, done: finished(section.id),
    speakers: section.entryIds.map(id => entries.find(entry => entry.id === id)).filter((entry): entry is { id: string; student: string; school: string } => !!entry).map(entry => ({ name: entry.student, school: entry.school })) } as Room));
  return { name: tournament.name, date: tournament.date, host: tournament.host, city: tournament.city ?? '', status: tournament.status, rounds: tournament.rounds, times: tournament.roundTimes ?? [], rooms };
}

// ── Starred students, kept on this device per tournament.
const STAR_KEY = 'orator-follow:';
const readStars = (id: string): Speaker[] => { try { return JSON.parse(localStorage.getItem(STAR_KEY + id) ?? '[]') as Speaker[]; } catch { return []; } };
const writeStars = (id: string, stars: Speaker[]) => { try { localStorage.setItem(STAR_KEY + id, JSON.stringify(stars)); } catch { /* storage off */ } };

/** One student's rooms through the day. */
function StudentDay({ schedule, who, onRemove }: { schedule: Schedule; who: Speaker; onRemove: () => void }) {
  const mine = schedule.rooms.filter(room => room.speakers.some(speaker => same(speaker.name, who.name) && same(speaker.school, who.school)));
  const next = mine.find(room => !room.done);
  return <article className="fl-student">
    <header><span><strong>{who.name}</strong><small>{who.school}</small></span><button type="button" className="fl-unstar" aria-label={`Stop following ${who.name}`} onClick={onRemove}><Icon name="close" size={14}/></button></header>
    {mine.length === 0 ? <p className="fl-muted">Not in any posted room yet.</p> : <ol>{mine.map(room => { const place = room.speakers.findIndex(speaker => same(speaker.name, who.name) && same(speaker.school, who.school)) + 1;
      return <li key={`${roundKey(room)}-${room.eventId}-${room.label}`} className={room === next ? 'next' : room.done ? 'done' : ''}>
        <span className="fl-when"><strong>{roundName(room)}</strong><small>{timeOf(schedule, room.round)}</small></span>
        <span className="fl-where"><strong>{room.room || 'Room to be posted'}</strong><small>{contestName(room)} · speaks {ordinal(place)} of {room.speakers.length}</small></span>
        {room.done ? <Badge tone="success" icon="check">Done</Badge> : room === next ? <Badge tone="info" icon="clock">Next</Badge> : null}
      </li>; })}</ol>}
  </article>;
}

function SchedulePage({ id }: { id: string }) {
  const store = useStore();
  const demo = !authConfigured || id === 'demo';
  const [schedule, setSchedule] = useState<Schedule | null | undefined>(undefined);
  const [error, setError] = useState('');
  const [updated, setUpdated] = useState<Date | null>(null);
  const [query, setQuery] = useState('');
  const [stars, setStars] = useState<Speaker[]>(() => readStars(id));
  const demoData = useMemo(() => demo ? demoSchedule(store.tournament, store.sections, store.entries, section => store.roomResults.some(result => result.sectionId === section)) : null, [demo, store.tournament, store.sections, store.entries, store.roomResults]);
  useEffect(() => {
    if (demo) return;
    let active = true;
    const load = () => loadSchedule(id).then(data => { if (active) { setSchedule(data); setError(''); setUpdated(new Date()); } }).catch(caught => { if (active) { setError(caught instanceof Error ? caught.message : 'Couldn’t load the schedule.'); setSchedule(current => current === undefined ? null : current); } });
    load();
    const timer = window.setInterval(load, 60_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [id, demo]);
  const data = demo ? (demoData && demoData.rooms.length > 0 && demoData.status !== 'registration' ? demoData : null) : schedule;
  const rounds = useMemo(() => data ? [...new Map(data.rooms.map(room => [roundKey(room), room])).values()].sort((a, b) => a.round - b.round || (a.stage === 'semi' ? -1 : 1)) : [], [data]);
  const current = data ? rounds.find(round => data.rooms.some(room => roundKey(room) === roundKey(round) && !room.done)) ?? rounds[rounds.length - 1] : undefined;
  const [roundChoice, setRoundChoice] = useState('');
  const shownRound = rounds.find(round => roundKey(round) === roundChoice) ?? current;
  useEffect(() => { if (data) document.title = `${data.name} · Follow live · Orator`; }, [data?.name]); // eslint-disable-line react-hooks/exhaustive-deps

  if (data === undefined) return <section className="panel fl-empty"><span className="spinner"/><p>Loading the schedule…</p></section>;
  if (!data) return <section className="panel fl-empty"><Icon name="clock" size={26}/><h1>Nothing to follow yet</h1>
    <p>{error || (demo ? 'In the demo, build and publish the schedule on the Director’s Schedule and Review steps, then come back.' : 'The schedule appears here once the director publishes it and turns on the live page.')}</p>
    <a className="button button-secondary" href={followHref()}>All live tournaments</a></section>;

  const toggleStar = (speaker: Speaker) => { const has = stars.some(star => same(star.name, speaker.name) && same(star.school, speaker.school)); const next = has ? stars.filter(star => !(same(star.name, speaker.name) && same(star.school, speaker.school))) : [...stars, speaker]; setStars(next); writeStars(id, next); };
  const starred = (speaker: Speaker) => stars.some(star => same(star.name, speaker.name) && same(star.school, speaker.school));
  const q = query.trim().toLowerCase();
  const people = q.length >= 2 ? [...new Map(data.rooms.flatMap(room => room.speakers).filter(speaker => speaker.name !== 'Name withheld' && (speaker.name.toLowerCase().includes(q) || speaker.school.toLowerCase().includes(q))).map(speaker => [`${speaker.name.toLowerCase()}|${speaker.school.toLowerCase()}`, speaker])).values()].sort((a, b) => a.name.localeCompare(b.name)).slice(0, 30) : [];
  const roundRooms = shownRound ? data.rooms.filter(room => roundKey(room) === roundKey(shownRound)) : [];
  const roundDone = roundRooms.filter(room => room.done).length;
  const byContest = [...new Map(roundRooms.map(room => [`${room.division}|${room.eventId}`, room])).values()].map(first => ({ name: contestName(first), rooms: roundRooms.filter(room => room.eventId === first.eventId && room.division === first.division) }));

  return <div className="fl-layout">
    <section className="fl-hero">
      <span className="eyebrow">Follow live</span>
      <h1>{data.name}</h1>
      <p>{[data.date, data.host && `hosted by ${data.host}`, data.city].filter(Boolean).join(' · ')}</p>
      <div className="fl-hero-meta"><Badge tone={data.status === 'finished' ? 'success' : 'info'} icon={data.status === 'finished' ? 'check' : 'clock'}>{statusText[data.status] ?? data.status}</Badge>
        {!demo && updated && <small>Updated {updated.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · refreshes every minute</small>}
        {data.status === 'finished' && <a href={`#/results/${demo ? '' : encodeURIComponent(id)}`}>See results</a>}</div>
      {error && <p className="sync-inline" role="alert"><Icon name="warning" size={14}/> {error} Showing the last schedule we loaded.</p>}
    </section>

    <section className="panel fl-find" aria-labelledby="fl-find-title">
      <div className="panel-head"><div><h2 id="fl-find-title">Find your student</h2><p>Search by name or school, then star them to keep their rooms at the top. Stars stay on this device.</p></div></div>
      <label className="fl-search"><Icon name="search" size={16}/><span className="sr-only">Student or school</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Student or school name"/></label>
      {q.length >= 2 && (people.length === 0 ? <p className="fl-muted" role="status">No one matches “{query.trim()}”.</p> : <ul className="fl-people" aria-label="Matching students">{people.map(person => <li key={`${person.name}|${person.school}`}>
        <span><strong>{person.name}</strong><small>{person.school}</small></span>
        <button type="button" className={starred(person) ? 'on' : ''} aria-pressed={starred(person)} onClick={() => toggleStar(person)}><Icon name={starred(person) ? 'check' : 'plus'} size={14}/>{starred(person) ? 'Following' : 'Follow'}</button>
      </li>)}</ul>)}
      {stars.length > 0 && <div className="fl-students">{stars.map(star => <StudentDay key={`${star.name}|${star.school}`} schedule={data} who={star} onRemove={() => toggleStar(star)}/>)}</div>}
    </section>

    <section className="panel fl-rounds" aria-labelledby="fl-rounds-title">
      <div className="panel-head"><div><h2 id="fl-rounds-title">Every room</h2><p>Speakers in speaking order. A room shows Done once its judge sends in the ballot.</p></div></div>
      <div className="role-tabs fl-tabs" role="tablist" aria-label="Rounds">{rounds.map(round => <button key={roundKey(round)} role="tab" aria-selected={shownRound === round} className={shownRound === round ? 'active' : ''} onClick={() => setRoundChoice(roundKey(round))}>{roundName(round)}<small>{timeOf(data, round.round)}</small></button>)}</div>
      {shownRound && <p className="fl-progress" role="status"><strong>{roundName(shownRound)}</strong> · starts {timeOf(data, shownRound.round)} · {roundDone} of {roundRooms.length} rooms done</p>}
      {byContest.map(contest => <div key={contest.name} className="fl-contest"><h3>{contest.name}</h3>
        <div className="fl-grid">{contest.rooms.map(room => <article key={`${room.label}-${room.room}`} className={`fl-room${room.done ? ' done' : ''}`}>
          <header><span><strong>{room.room || 'Room to be posted'}</strong><small>{room.label}</small></span>{room.done && <Badge tone="success" icon="check">Done</Badge>}</header>
          <ol>{room.speakers.map((speaker, index) => <li key={index} className={starred(speaker) ? 'starred' : ''}><span className="fl-order">{index + 1}</span><span><strong>{speaker.name}</strong><small>{speaker.school}</small></span></li>)}</ol>
        </article>)}</div></div>)}
    </section>
    <p className="fl-privacy"><Icon name="lock" size={14}/> Judges, scores and ranks are never shown here. Names a family or coach asked to keep private show as “Name withheld”.</p>
  </div>;
}

function Listings() {
  const store = useStore();
  const [rows, setRows] = useState<Listing[] | null>(authConfigured ? null : []);
  const [error, setError] = useState('');
  useEffect(() => { if (authConfigured) loadListings().then(setRows).catch(caught => { setRows([]); setError(caught instanceof Error ? caught.message : 'Couldn’t load tournaments.'); }); }, []);
  const demoRow: Listing[] = !authConfigured ? [{ id: 'demo', name: store.tournament.name, date: store.tournament.date, host: store.tournament.host, city: store.tournament.city ?? '', status: store.tournament.status }] : [];
  const list = [...demoRow, ...(rows ?? [])];
  useEffect(() => { document.title = 'Follow a tournament live · Orator'; }, []);
  return <div className="fl-layout">
    <section className="fl-hero"><span className="eyebrow">For parents and spectators</span><h1>Follow a tournament live</h1><p>See where your student speaks, when, and in what order, round by round. No account needed.</p></section>
    {error && <p className="sync-inline" role="alert"><Icon name="warning" size={14}/> {error}</p>}
    {rows === null ? <section className="panel fl-empty"><span className="spinner"/><p>Loading…</p></section>
      : list.length === 0 ? <section className="panel fl-empty"><Icon name="clock" size={26}/><h2>No tournaments to follow right now</h2><p>A tournament appears here once its director publishes the schedule and turns on the live page.</p></section>
      : <ul className="fl-list">{list.map(row => <li key={row.id}><a href={followHref(row.id)}><span><strong>{row.name}</strong><small>{[row.date, row.host, row.city].filter(Boolean).join(' · ')}</small></span><Badge tone={row.status === 'running' ? 'info' : row.status === 'finished' ? 'success' : 'neutral'}>{statusText[row.status] ?? 'Not started'}</Badge><Icon name="arrow" size={16}/></a></li>)}</ul>}
  </div>;
}

export function FollowView({ route, onClose, dark, setDark }: { route: FollowRoute; onClose: () => void; dark: boolean; setDark: (dark: boolean) => void }) {
  return <div className="pr-page fl-page">
    <header className="pr-top">
      <a href={followHref()} className="pr-brand" aria-label="Orator: follow a tournament live"><Logo/><span aria-hidden="true">Live</span></a>
      <nav className="pr-top-links" aria-label="Follow live">
        {route.id && <a href={followHref()}>All live tournaments</a>}
        <a href="#/results">Results</a>
        <a href="#" onClick={event => { event.preventDefault(); onClose(); }}>Open Orator</a>
        <button type="button" className="theme-button pr-theme" aria-label="Toggle light or dark theme" onClick={() => setDark(!dark)}><Icon name={dark ? 'sun' : 'moon'}/></button>
      </nav>
    </header>
    <main id="main" className="pr-body">{route.id ? <SchedulePage key={route.id} id={route.id}/> : <Listings/>}</main>
    <LegalFooter onOpen={page => { window.location.hash = `/${page}`; }}/>
  </div>;
}

/** The director's switch for the live page, with the link to share. */
export function FollowSetting() {
  const { tournament, updateTournament, live, tournamentId } = useStore();
  const on = tournament.followLive ?? false;
  const link = `${window.location.origin}/${followHref(live && tournamentId ? tournamentId : 'demo')}`;
  return <div className="listing-settings fl-setting">
    <div className="field-label"><span>Live page for parents and spectators</span><small>{on ? <a href={followHref(live && tournamentId ? tournamentId : 'demo')}>Open it</a> : 'Off'}</small></div>
    <label className="check-setting"><input type="checkbox" checked={on} onChange={event => updateTournament({ followLive: event.target.checked })}/><span><strong>Let anyone follow the tournament live</strong><small>Once you publish the schedule, anyone with the link sees each room’s speakers in order, by name and school, and which rooms are done. Judges, scores and ranks are never shown, and withheld names stay hidden.</small></span></label>
    {on && <div className="gs-link"><input aria-label="Live page link" readOnly value={link} onFocus={event => event.target.select()}/></div>}
  </div>;
}

