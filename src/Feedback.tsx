import { useEffect, useMemo, useState } from 'react';
import { Badge, Button, Icon, Logo } from './ui';
import { supabase, useAuth } from './auth';

/**
 * Judge feedback (supabase/feedback.sql). After submitting a ballot, a judge answers how judging on Orator
 * compared with paper or their usual e-ballot, and what would make it better, with an optional note for the
 * director. The Orator team reads all of it at #/feedback; a director reads their own tournaments'.
 */

export const COMPARED = ['Much harder', 'A bit harder', 'About the same', 'A bit easier', 'Much easier'] as const;
const RUNNING = ['Running on time', 'Rooms were easy to find', 'Schedule was tight', 'Instructions were unclear'];

export type FeedbackInput = { tournamentId: string | null; compared: number | null; improve: string; running: string[]; directorNote: string };
export type FeedbackRow = { id: string; createdAt: string; tournament: string | null; compared: number | null; improve: string; running: string[]; directorNote: string };

const DEMO_KEY = 'orator-demo-feedback';
const demoRows = (): FeedbackRow[] => { try { return JSON.parse(localStorage.getItem(DEMO_KEY) ?? '[]'); } catch { return []; } };
const SAMPLE: FeedbackRow[] = [
  { id: 's1', createdAt: '2026-12-15T15:40:00Z', tournament: 'Sample Invitational', compared: 5, improve: 'Let me see all of the criteria at once.', running: ['Running on time'], directorNote: '' },
  { id: 's2', createdAt: '2026-12-15T15:12:00Z', tournament: 'Sample Invitational', compared: 4, improve: '', running: ['Rooms were easy to find'], directorNote: 'Room 214 needed more chairs.' },
  { id: 's3', createdAt: '2026-12-15T14:55:00Z', tournament: 'Sample Invitational', compared: 3, improve: 'A bigger timer on my phone.', running: [], directorNote: '' }
];

/** Saves one judge's feedback. Signed in: to the database. Demo: in this browser only. */
export async function sendFeedback(input: FeedbackInput, live: boolean): Promise<void> {
  if (!live || !supabase) {
    const row: FeedbackRow = { id: `d${Date.now()}`, createdAt: new Date().toISOString(), tournament: 'Demo tournament', compared: input.compared, improve: input.improve.trim(), running: input.running, directorNote: input.directorNote.trim() };
    try { localStorage.setItem(DEMO_KEY, JSON.stringify([row, ...demoRows()].slice(0, 50))); } catch { /* storage blocked: still thank the judge */ }
    return;
  }
  const { error } = await supabase.from('judge_feedback').insert({ tournament_id: input.tournamentId, compared: input.compared, improve: input.improve.trim().slice(0, 1000), running: input.running, director_note: input.directorNote.trim().slice(0, 1000) });
  if (error) throw new Error(/judge_feedback/.test(error.message) ? 'Feedback needs the latest database update (supabase/all_in_one.sql).' : 'Your feedback didn’t send. Check your connection and try again.');
}

/** The feedback card on a judge's "ballot submitted" screen. */
export function JudgeFeedbackCard({ tournamentId, live }: { tournamentId: string | null; live: boolean }) {
  const [compared, setCompared] = useState<number | null>(null);
  const [improve, setImprove] = useState('');
  const [running, setRunning] = useState<string[]>([]);
  const [directorNote, setDirectorNote] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState('');
  const empty = compared === null && !improve.trim() && running.length === 0 && !directorNote.trim();
  const send = async () => {
    setState('sending'); setError('');
    try { await sendFeedback({ tournamentId, compared, improve, running, directorNote }, live); setState('sent'); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Your feedback didn’t send.'); setState('idle'); }
  };
  if (state === 'sent') return <section className="jb-card jb-experience"><p className="jb-sent" role="status"><Icon name="check" size={15}/> {live ? `Thanks. Your feedback was sent to the Orator team${directorNote.trim() || running.length ? ' and the tournament director' : ''}.` : 'Thanks. In the demo it stays in this browser: see it under Judge feedback at #/feedback.'}</p></section>;
  return <section className="jb-card jb-experience" aria-labelledby="fb-title">
    <div className="field-label"><span id="fb-title">Two quick questions</span><small>Optional · about a minute</small></div>
    <fieldset className="fb-question">
      <legend>Compared with paper ballots or your usual e-ballot, judging on Orator was…</legend>
      <div className="fb-scale">{COMPARED.map((label, index) => <button type="button" key={label} className={compared === index + 1 ? 'on' : ''} aria-pressed={compared === index + 1} onClick={() => setCompared(compared === index + 1 ? null : index + 1)}>{label}</button>)}</div>
    </fieldset>
    <label className="fb-question"><span>What one thing would make Orator better for judges?</span>
      <textarea value={improve} maxLength={1000} onChange={change => setImprove(change.target.value)} placeholder="Anything that was confusing, slow, or missing"/></label>
    <details className="fb-director">
      <summary>Add a note for the tournament director</summary>
      <div className="jb-chips">{RUNNING.map(option => <button type="button" key={option} className={running.includes(option) ? 'on' : ''} aria-pressed={running.includes(option)} onClick={() => setRunning(running.includes(option) ? running.filter(item => item !== option) : [...running, option])}>{option}</button>)}</div>
      <textarea value={directorNote} maxLength={1000} onChange={change => setDirectorNote(change.target.value)} placeholder="Anything the director should change for next time?" aria-label="Note for the director"/>
    </details>
    {error && <p className="sync-inline" role="alert"><Icon name="warning" size={14}/> {error}</p>}
    <div className="fb-send"><Button variant="secondary" icon="send" disabled={empty || state === 'sending'} onClick={send}>{state === 'sending' ? 'Sending…' : 'Send feedback'}</Button>
      <small>{live ? 'Read by the Orator team and this tournament’s director.' : 'Demo: kept in this browser only.'}</small></div>
  </section>;
}

/** The #/feedback route. */
export function useFeedbackRoute(): [boolean, (open: boolean) => void] {
  const read = () => window.location.hash === '#/feedback';
  const [open, setOpen] = useState(read);
  useEffect(() => { const sync = () => setOpen(read()); window.addEventListener('hashchange', sync); return () => window.removeEventListener('hashchange', sync); }, []);
  const go = (next: boolean) => { if (next) window.location.hash = '#/feedback'; else { history.replaceState(null, '', window.location.pathname + window.location.search); setOpen(false); } };
  return [open, go];
}

async function loadFeedback(): Promise<{ rows: FeedbackRow[]; team: boolean }> {
  const [list, team] = await Promise.all([supabase!.rpc('judge_feedback_list'), supabase!.rpc('am_orator_team')]);
  if (list.error) throw new Error(/judge_feedback/.test(list.error.message) ? 'Feedback needs the latest database update (supabase/all_in_one.sql).' : 'Couldn’t load feedback. Try again.');
  type Raw = { id: string; created_at: string; tournament: string | null; compared: number | null; improve: string; running: string[]; director_note: string };
  return { rows: (list.data as Raw[]).map(row => ({ id: row.id, createdAt: row.created_at, tournament: row.tournament, compared: row.compared, improve: row.improve, running: row.running ?? [], directorNote: row.director_note })), team: team.data === true };
}

const when = (iso: string) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/** The review page: totals for the first question, then every comment, filterable by tournament. */
export function FeedbackView({ onClose, dark, setDark }: { onClose: () => void; dark: boolean; setDark: (dark: boolean) => void }) {
  const { profile } = useAuth();
  const live = Boolean(supabase && profile);
  const [data, setData] = useState<{ rows: FeedbackRow[]; team: boolean } | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  useEffect(() => {
    if (!live) { setData({ rows: [...demoRows(), ...SAMPLE], team: false }); return; }
    loadFeedback().then(setData, caught => setError(caught instanceof Error ? caught.message : 'Couldn’t load feedback.'));
  }, [live]);
  const tournaments = useMemo(() => [...new Set((data?.rows ?? []).map(row => row.tournament ?? 'No tournament'))], [data]);
  const rows = (data?.rows ?? []).filter(row => filter === 'all' || (row.tournament ?? 'No tournament') === filter);
  const answered = rows.filter(row => row.compared !== null);
  const counts = COMPARED.map((_, index) => answered.filter(row => row.compared === index + 1).length);
  const easier = answered.length ? Math.round(100 * (counts[3] + counts[4]) / answered.length) : 0;
  const most = Math.max(1, ...counts);
  const comments = rows.filter(row => row.improve);
  const notes = rows.filter(row => row.directorNote || row.running.length);
  return <div className="fb-page">
    <header className="pr-top">
      <a href="#/feedback" className="pr-brand" aria-label="Orator judge feedback" onClick={event => event.preventDefault()}><Logo/><span aria-hidden="true">Feedback</span></a>
      <nav className="pr-top-links" aria-label="Feedback">
        <a href="#" onClick={event => { event.preventDefault(); onClose(); }}>Back to Orator</a>
        <button type="button" className="theme-button pr-theme" aria-label={dark ? 'Use light mode' : 'Use dark mode'} aria-pressed={dark} onClick={() => setDark(!dark)}><Icon name={dark ? 'sun' : 'moon'}/></button>
      </nav>
    </header>
    <main id="main" className="fb-main">
      <span className="eyebrow">{!live ? 'Demo: sample feedback' : data?.team ? 'Orator team: every tournament' : 'Your tournaments'}</span>
      <h1>What judges say about Orator</h1>
      <p className="fb-lede">Asked after each judge submits a ballot. {live && !data?.team ? 'You see feedback from tournaments you direct.' : ''}</p>
      {!live && <p className="fb-demo"><Icon name="info" size={14}/> These are sample answers plus anything sent from the demo ballot in this browser.</p>}
      {error ? <p className="sync-inline" role="alert"><Icon name="warning" size={14}/> {error}</p> : !data ? <p className="fb-lede">Loading…</p> : data.rows.length === 0 ? <p className="fb-empty">No feedback yet. It appears here as judges submit ballots.</p> : <>
        {tournaments.length > 1 && <label className="fb-filter"><span>Tournament</span><select value={filter} onChange={change => setFilter(change.target.value)}><option value="all">All tournaments</option>{tournaments.map(name => <option key={name} value={name}>{name}</option>)}</select></label>}
        <section className="panel fb-summary" aria-labelledby="fb-q1">
          <div className="fb-stat"><strong>{answered.length ? `${easier}%` : '–'}</strong><span>found judging on Orator easier</span><small>{answered.length} of {rows.length} judges answered</small></div>
          <div className="fb-bars"><h2 id="fb-q1">Compared with paper or their usual e-ballot, judging on Orator was…</h2>
            {COMPARED.map((label, index) => <div className="fb-bar" key={label}><span>{label}</span><i><b className={index >= 3 ? 'good' : ''} style={{ width: `${100 * counts[index] / most}%` }}/></i><em>{counts[index]}</em></div>)}
          </div>
        </section>
        <section className="panel fb-list" aria-labelledby="fb-q2"><div className="panel-head"><div><h2 id="fb-q2">What would make it better</h2><p>{comments.length} {comments.length === 1 ? 'comment' : 'comments'}</p></div></div>
          {comments.length ? <ul>{comments.map(row => <li key={row.id}><blockquote>“{row.improve}”</blockquote><small>{row.tournament ?? 'No tournament'} · {when(row.createdAt)}{row.compared ? ` · ${COMPARED[row.compared - 1]}` : ''}</small></li>)}</ul> : <p className="fb-empty">No comments yet.</p>}
        </section>
        <section className="panel fb-list" aria-labelledby="fb-q3"><div className="panel-head"><div><h2 id="fb-q3">Notes for directors</h2><p>How each tournament was running</p></div></div>
          {notes.length ? <ul>{notes.map(row => <li key={row.id}>{row.running.length > 0 && <span className="fb-tags">{row.running.map(tag => <Badge key={tag} tone="neutral">{tag}</Badge>)}</span>}{row.directorNote && <blockquote>“{row.directorNote}”</blockquote>}<small>{row.tournament ?? 'No tournament'} · {when(row.createdAt)}</small></li>)}</ul> : <p className="fb-empty">No notes yet.</p>}
        </section>
        <Button variant="secondary" icon="file" onClick={() => downloadCsv(rows)}>Download as a spreadsheet (CSV)</Button>
      </>}
    </main>
  </div>;
}

function downloadCsv(rows: FeedbackRow[]) {
  const cell = (value: string) => `"${value.replace(/"/g, '""')}"`;
  const lines = [['When', 'Tournament', 'Compared with paper', 'What would make it better', 'How it was running', 'Note for the director'].map(cell).join(',')]
    .concat(rows.map(row => [when(row.createdAt), row.tournament ?? '', row.compared ? COMPARED[row.compared - 1] : '', row.improve, row.running.join('; '), row.directorNote].map(cell).join(',')));
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
  link.download = 'orator-judge-feedback.csv';
  link.click();
  URL.revokeObjectURL(link.href);
}
