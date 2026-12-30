import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Avatar, Badge, Button, Icon } from './ui';
import { useStore } from './store';
import { ballotEvents } from './ballots';
import { listMyReleasedBallots } from './ballotApi';
import { pastBallots } from './PastBallots';
import { COACH_PLAN_PRICE } from './CoachPlan';
import { BUSINESS } from './legal';
import * as api from './encoreApi';
import type { Encore, EncoreInput } from './encoreApi';
import './encore.css';

/**
 * Encore: a student's look back at a meet, usually filled in on a phone on the bus. What went well, what the
 * judges suggested, and the one thing they WILL work on, which becomes a practice goal. Their coaches add
 * recommendations. It lives on the season team, so it works after meets that weren't run on Orator.
 */
const eventName = (id: string) => ballotEvents.find(event => event.id === id)?.name ?? id;
const initials = (name: string) => name.split(/\s+/).map(part => part[0]).join('').slice(0, 2).toUpperCase();
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const message = (caught: unknown) => caught instanceof Error ? caught.message : 'Something went wrong. Try again.';

// The demo keeps its Encores in this browser. Reset demo clears this too (store.tsx).
const DEMO_KEY = 'orator-encore-demo';
const DEMO_MEET = 'Fallow Creek';
const DEMO_SEED: Encore[] = [
  { id: 'r1', student: 'Eli Thompson', eventId: 'extemp', tournament: DEMO_MEET, didWell: 'I used all seven minutes and didn’t rush the last point.', judgesSaid: 'Two judges wanted a source for the second point.', willWork: 'Say a source and its date for every point', coachSays: 'Practice with three articles on Tuesday. I’ll time you.', goalId: null, created: 'Oct 17' },
  { id: 'r2', student: 'Nora Patel', eventId: 'persuasive', tournament: DEMO_MEET, didWell: 'The opening story got a reaction in every round.', judgesSaid: 'My ending felt sudden.', willWork: 'Rewrite the ending so it returns to the opening story', coachSays: '', goalId: null, created: 'Oct 17' },
  { id: 'r3', student: 'Maya Rodriguez', eventId: 'info', tournament: 'Thornbury', didWell: 'I held eye contact through the whole introduction.', judgesSaid: 'Slow down on the statistics.', willWork: 'Pause for a full beat after each statistic', coachSays: 'Yes. Mark the pauses in your script.', goalId: null, created: 'Oct 10' },
];
const readDemo = (): Encore[] => { try { const found = JSON.parse(localStorage.getItem(DEMO_KEY) ?? 'null'); return Array.isArray(found) ? found : DEMO_SEED; } catch { return DEMO_SEED; } };

/** Encores for a team, from the database, or from this browser in the demo. `ready` is false until loaded. */
function useEncores(teamId: string | undefined, student: string, school: string) {
  const { live, addGoal, reloadGoals } = useStore();
  const [rows, setRows] = useState<Encore[]>(live ? [] : readDemo);
  const [plan, setPlan] = useState(!live);
  const [ready, setReady] = useState(!live);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    if (!live || !teamId) return;
    try { const [hasPlan, list] = await Promise.all([api.teamHasPlan(teamId), api.listEncores(teamId)]); setPlan(hasPlan); setRows(list); setError(''); setReady(true); }
    catch (caught) { setError(message(caught)); }
  }, [live, teamId]);
  useEffect(() => { void load(); }, [load]);
  const saveDemo = (next: Encore[]) => { setRows(next); try { localStorage.setItem(DEMO_KEY, JSON.stringify(next)); } catch { /* storage off */ } };
  return {
    rows, plan, ready, error, load,
    send: async (input: EncoreInput) => {
      if (live) { await api.sendEncore(teamId!, input); await load(); reloadGoals(); return; }
      saveDemo([{ ...input, id: `r${Date.now()}`, student, coachSays: '', goalId: null, created: new Date().toLocaleDateString([], { month: 'short', day: 'numeric' }) }, ...rows]);
      addGoal({ student, school, eventId: input.eventId, text: input.willWork });
    },
    answer: async (id: string, text: string) => {
      if (live) await api.saveCoachSays(id, text);
      const next = rows.map(row => row.id === id ? { ...row, coachSays: text } : row);
      if (live) setRows(next); else saveDemo(next);
    },
    remove: async (id: string) => {
      if (live) { await api.removeEncore(id); await load(); reloadGoals(); } else saveDemo(rows.filter(row => row.id !== id));
    },
  };
}

/** What a student wrote and what their coach added, as on the paper sheet. */
function Answers({ encore, showCoach }: { encore: Encore; showCoach: boolean }) {
  return <dl className="enc-answers">
    {encore.didWell && <div><dt>What I did well</dt><dd>{encore.didWell}</dd></div>}
    {encore.judgesSaid && <div><dt>Suggestions from judges</dt><dd>{encore.judgesSaid}</dd></div>}
    {showCoach && encore.coachSays && <div><dt>Recommendations from coaches</dt><dd>{encore.coachSays}</dd></div>}
    <div className="enc-will"><dt>What I WILL work on this week</dt><dd>{encore.willWork}</dd></div>
  </dl>;
}

const EMPTY: EncoreInput = { eventId: '', tournament: '', didWell: '', judgesSaid: '', willWork: '' };
const readDraft = (key: string): Partial<EncoreInput> => { try { const found = JSON.parse(localStorage.getItem(key) ?? 'null'); return found && typeof found === 'object' ? Object.fromEntries(Object.keys(EMPTY).filter(name => typeof found[name] === 'string').map(name => [name, found[name]])) : {}; } catch { return {}; } };

/** The form. Every keystroke is kept on this device until it's sent, because the bus loses signal. */
function EncoreForm({ draftKey, meets, meet, comments, onSend, onClose }: { draftKey: string; meets: string[]; meet: string; comments: { eventId: string; judge: string; text: string }[]; onSend: (input: EncoreInput) => Promise<void>; onClose: () => void }) {
  const [draft, setDraft] = useState<EncoreInput>(() => ({ ...EMPTY, tournament: meet, ...readDraft(draftKey) }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const change = (part: Partial<EncoreInput>) => { const next = { ...draft, ...part }; setDraft(next); try { localStorage.setItem(draftKey, JSON.stringify(next)); } catch { /* storage off */ } };
  const send = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('');
    try { await onSend({ ...draft, tournament: draft.tournament.trim(), didWell: draft.didWell.trim(), judgesSaid: draft.judgesSaid.trim(), willWork: draft.willWork.trim() }); try { localStorage.removeItem(draftKey); } catch { /* storage off */ } onClose(); }
    catch (caught) { setError(message(caught)); setBusy(false); }
  };
  // Judges' comments only belong beside the meet they came from.
  const shown = meet && same(draft.tournament, meet) ? comments.filter(comment => comment.eventId === draft.eventId) : [];
  return <form className="enc-form" onSubmit={send}>
    <div className="enc-pair">
      <label className="field"><span>Tournament</span><input value={draft.tournament} onChange={event => change({ tournament: event.target.value })} maxLength={120} required list="enc-meets" placeholder="Any meet, on Orator or not" autoComplete="off"/></label>
      <datalist id="enc-meets">{meets.map(name => <option key={name} value={name}/>)}</datalist>
      <label className="field"><span>Event</span><select value={draft.eventId} onChange={event => change({ eventId: event.target.value })} required><option value="">Choose your event</option>{ballotEvents.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
    </div>
    <label className="field"><span>What I did well</span><textarea rows={3} maxLength={1000} value={draft.didWell} onChange={event => change({ didWell: event.target.value })}/></label>
    {shown.length > 0 && <div className="enc-comments" role="group" aria-label="Your judges’ comments"><strong>From your ballots</strong>{shown.map((comment, index) => <p key={index}>{comment.text} <small>{comment.judge}</small></p>)}</div>}
    <label className="field"><span>Suggestions from judges</span><textarea rows={3} maxLength={1000} value={draft.judgesSaid} onChange={event => change({ judgesSaid: event.target.value })}/></label>
    <label className="field enc-will-field"><span>What I WILL work on this week</span><small id="enc-will-help">One thing. It goes on your practice goals.</small><textarea rows={2} maxLength={300} required aria-describedby="enc-will-help" value={draft.willWork} onChange={event => change({ willWork: event.target.value })}/></label>
    {error && <p className="sync-inline" role="alert"><Icon name="warning" size={14}/> {error}</p>}
    <div className="enc-actions"><button className="button button-primary" type="submit" disabled={busy || !draft.tournament.trim() || !draft.eventId || !draft.willWork.trim()}><Icon name="check"/><span>{busy ? 'Sending…' : 'Send to my coach'}</span></button><Button variant="ghost" onClick={onClose}>Finish later</Button></div>
  </form>;
}

/** Student: start an Encore, see last week's promise, and look back at earlier ones. */
export function StudentEncore({ student, school, teamId }: { student: string; school: string; teamId?: string }) {
  const store = useStore();
  const { live, tournamentId, tournament } = store;
  const { rows, plan, ready, error, load, send, remove } = useEncores(teamId, student, school);
  const mine = live ? rows : rows.filter(row => same(row.student, student));
  const draftKey = `orator-encore-draft:${teamId ?? 'demo'}|${student.trim().toLowerCase()}`;
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const [removeError, setRemoveError] = useState('');
  const [meets, setMeets] = useState<string[]>(live ? [] : [DEMO_MEET]);
  const [comments, setComments] = useState<{ eventId: string; judge: string; text: string }[]>(() => live ? [] : pastBallots.filter(ballot => ballot.student === student && ballot.meet === DEMO_MEET).map(ballot => ({ eventId: ballot.eventId, judge: ballot.judge, text: ballot.comments })));
  const meet = !live ? DEMO_MEET : tournamentId && (tournament.status === 'running' || tournament.status === 'finished') ? tournament.name : '';
  // Suggestions and ballots only help; the form works without them, so a failed load stays quiet.
  useEffect(() => { if (live && teamId && open) api.recentMeets(teamId).then(setMeets).catch(() => undefined); }, [live, teamId, open]);
  useEffect(() => {
    if (!live || !open || !tournamentId || tournament.status !== 'finished') return;
    let active = true;
    listMyReleasedBallots(tournamentId).then(ballots => active && setComments(ballots.filter(ballot => same(ballot.speaker, student) && ballot.comments.trim()).map(ballot => ({ eventId: ballot.eventId, judge: ballot.judge, text: ballot.comments })))).catch(() => undefined);
    return () => { active = false; };
  }, [live, open, tournamentId, tournament.status, student]);
  const last = mine[0];
  const goal = last && store.practiceGoals.find(item => last.goalId ? item.id === last.goalId : same(item.student, student) && item.text === last.willWork);
  const [half, setHalf] = useState(() => Object.keys(readDraft(draftKey)).length > 0);
  const takeBack = async (id: string) => { setRemoveError(''); try { await remove(id); setSent(false); } catch (caught) { setRemoveError(message(caught)); } };
  // Nothing to offer: the school has no plan and this student has nothing from an earlier one.
  if (ready && !plan && mine.length === 0) return null;
  return <section className="panel encore" aria-labelledby="enc-title">
    <div className="panel-head"><div><h2 id="enc-title">Encore</h2><p>Look back at your meet while it’s fresh. Only you and your coaches see it.</p></div>
      {ready && plan && !open && <Button icon={half ? 'edit' : 'plus'} onClick={() => { setOpen(true); setSent(false); }}>{half ? 'Finish my Encore' : 'Start my Encore'}</Button>}</div>
    {error && <p className="sync-inline" role="alert"><Icon name="warning" size={14}/> {error} <button type="button" className="enc-link" onClick={() => void load()}>Try again</button></p>}
    {!ready && !error && <p className="plan-note">Loading…</p>}
    {sent && <p className="team-note" role="status"><Icon name="check" size={14}/> Sent. It’s on your practice goals now.</p>}
    {last && !sent && <div className="enc-last"><span><small>After {last.tournament}, you said you WILL work on</small><strong>{last.willWork}</strong></span>{goal?.done && <Badge tone="success" icon="check">Done</Badge>}</div>}
    {open && <EncoreForm draftKey={draftKey} meets={meets} meet={meet} comments={comments} onSend={async input => { await send(input); setSent(true); }} onClose={() => { setOpen(false); setHalf(Object.keys(readDraft(draftKey)).length > 0); }}/>}
    {removeError && <p className="sync-inline" role="alert"><Icon name="warning" size={14}/> {removeError}</p>}
    {mine.length > 0 && <ul className="enc-list">{mine.map((encore, index) => <li key={encore.id}><details open={index === 0 && !open}>
      <summary><span><strong>{encore.tournament}</strong><small>{eventName(encore.eventId)}, {encore.created}</small></span>{encore.coachSays ? <Badge tone="success" icon="comment">Coach answered</Badge> : <Badge>With your coach</Badge>}</summary>
      <Answers encore={encore} showCoach/>
      {!encore.coachSays && <button type="button" className="enc-link enc-back" onClick={() => void takeBack(encore.id)}>Take it back</button>}
    </details></li>)}</ul>}
  </section>;
}

/** A coach's recommendations on one Encore. */
function CoachAnswer({ encore, onSave }: { encore: Encore; onSave: (text: string) => Promise<void> }) {
  const [text, setText] = useState(encore.coachSays);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async (event: FormEvent) => { event.preventDefault(); setBusy(true); setError(''); try { await onSave(text.trim()); } catch (caught) { setError(message(caught)); } finally { setBusy(false); } };
  const saved = text.trim() === encore.coachSays;
  return <form className="enc-answer" onSubmit={save}>
    <label className="field"><span>Recommendations from coaches</span><textarea rows={2} maxLength={1000} value={text} onChange={event => setText(event.target.value)}/></label>
    <button className="button button-secondary" type="submit" disabled={busy || saved}><Icon name="check"/><span>{busy ? 'Saving…' : saved && encore.coachSays ? 'Saved' : `Send to ${encore.student.split(' ')[0]}`}</span></button>
    {error && <p className="sync-inline" role="alert"><Icon name="warning" size={14}/> {error}</p>}
  </form>;
}

/** Coach: one meet at a time, who has sent theirs, who hasn't, and a place to answer each. */
export function CoachEncore({ school, students, teamId }: { school: string; students: { name: string }[]; teamId?: string }) {
  const { rows, plan, ready, error, load, answer } = useEncores(teamId, '', school);
  const [chosen, setChosen] = useState('');
  // Newest meet first; names typed with different capitals are one meet.
  const meets = rows.filter((row, index) => rows.findIndex(other => same(other.tournament, row.tournament)) === index).map(row => row.tournament);
  const meet = meets.find(name => name === chosen) ?? meets[0] ?? '';
  const shown = rows.filter(row => same(row.tournament, meet));
  const missing = students.filter(student => !shown.some(row => same(row.student, student.name)));
  if (error) return <section className="panel"><p className="sync-inline enc-pad" role="alert"><Icon name="warning" size={14}/> {error} <button type="button" className="enc-link" onClick={() => void load()}>Try again</button></p></section>;
  if (!ready) return <section className="panel"><p className="plan-note enc-pad">Loading…</p></section>;
  return <section className="panel encore" aria-labelledby="enc-coach-title">
    <div className="panel-head"><div><h2 id="enc-coach-title">Encore</h2><p>After a meet, each student names one thing they WILL work on. It becomes a practice goal, and you add your recommendations.</p></div>
      {meets.length > 1 && <select aria-label="Tournament" value={meet} onChange={event => setChosen(event.target.value)}>{meets.map(name => <option key={name} value={name}>{name}</option>)}</select>}</div>
    {!plan && <p className="plan-note enc-pad">{rows.length ? 'Your coach plan has ended. You can still read and answer these; students can’t send new ones. ' : 'Encore is part of the coach plan. '}The plan is ${COACH_PLAN_PRICE} per school, per season. To add it for {school}, email <a href={`mailto:${BUSINESS.contactEmail}`}>{BUSINESS.contactEmail}</a>.</p>}
    {plan && rows.length === 0 && <p className="plan-note enc-pad">Nothing yet. After your next meet, students open Practice on their phone and start their Encore. It works for any tournament, on Orator or not.</p>}
    {rows.length > 0 && <>
      <p className="enc-count"><strong>{meet}</strong> <span>{shown.length} sent, {shown.filter(row => !row.coachSays).length} to answer</span></p>
      <ul className="enc-list">{shown.map(encore => <li key={encore.id}><article aria-label={`${encore.student}, ${eventName(encore.eventId)}`}>
        <header><Avatar initials={initials(encore.student)} size="sm"/><span><strong>{encore.student}</strong><small>{eventName(encore.eventId)}, {encore.created}</small></span></header>
        <Answers encore={encore} showCoach={false}/><CoachAnswer encore={encore} onSave={text => answer(encore.id, text)}/>
      </article></li>)}</ul>
      {missing.length > 0 && <p className="enc-missing"><strong>Not in for {meet}:</strong> {missing.map(student => student.name).join(', ')}</p>}
    </>}
  </section>;
}
