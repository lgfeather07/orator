import { useEffect, useState } from 'react';
import { Badge, Button, Icon, Logo } from './ui';
import { ballotEvents } from './ballots';
import { JudgeBallot, type BallotRoom, type OpenBallotRow } from './JudgeBallot';

/**
 * Open ballot (#/open): judge any meet on Orator's NSAA ballot without a tournament or an account.
 * The judge types in their own competitors. Everything stays in this browser (localStorage) and is never sent anywhere;
 * the finished ballot is shown in full so it can be copied onto, or printed alongside, the meet's official ballot.
 */

type Stage = 'prelim' | 'semi' | 'final';
type OpenSpeaker = { code: string; name: string; school: string; title: string };
export type OpenRound = { id: string; meet: string; round: number; stage: Stage; room: string; eventId: string; speakers: OpenSpeaker[]; createdAt: number };

const ROUNDS_KEY = 'orator-open-rounds';
/** The round being judged, so a reload goes straight back to it. */
const ACTIVE_KEY = 'orator-open-active';
const ballotKeyOf = (id: string) => `orator-open-ballot-${id}`;
const readRounds = (): OpenRound[] => { try { const raw = localStorage.getItem(ROUNDS_KEY); return raw ? JSON.parse(raw) as OpenRound[] : []; } catch { return []; } };
const writeRounds = (rounds: OpenRound[]) => { try { localStorage.setItem(ROUNDS_KEY, JSON.stringify(rounds)); return true; } catch { return false; } };
const isFinished = (id: string) => { try { return JSON.parse(localStorage.getItem(ballotKeyOf(id)) ?? '{}').submitted === true; } catch { return false; } };
const roundLabel = (round: Pick<OpenRound, 'round' | 'stage'>) => round.stage === 'semi' ? 'Semifinal' : round.stage === 'final' ? 'Final round' : `Round ${round.round}`;
const eventName = (id: string) => ballotEvents.find(item => item.id === id)?.name ?? 'Event';
const newCode = (taken: OpenSpeaker[]) => { let n = taken.length + 1; while (taken.some(item => item.code === `S${n}`)) n++; return `S${n}`; };
const emptySpeaker = (taken: OpenSpeaker[]): OpenSpeaker => ({ code: newCode(taken), name: '', school: '', title: '' });

export function useOpenBallotRoute(): [boolean, (open: boolean) => void] {
  const read = () => window.location.hash === '#/open';
  const [open, setOpen] = useState(read);
  useEffect(() => { const sync = () => setOpen(read()); window.addEventListener('hashchange', sync); return () => window.removeEventListener('hashchange', sync); }, []);
  const go = (next: boolean) => { if (next) window.location.hash = '#/open'; else { history.replaceState(null, '', window.location.pathname + window.location.search); setOpen(false); } };
  return [open, go];
}

export function OpenBallotView({ onClose, dark, setDark }: { onClose: () => void; dark: boolean; setDark: (dark: boolean) => void }) {
  const [rounds, setRounds] = useState<OpenRound[]>(readRounds);
  const [view, setView] = useState<{ kind: 'list' } | { kind: 'setup'; round: OpenRound; isNew: boolean } | { kind: 'judge'; id: string }>(() => {
    try { const id = localStorage.getItem(ACTIVE_KEY); if (id && readRounds().some(round => round.id === id)) return { kind: 'judge', id }; } catch { /* storage blocked */ }
    return { kind: 'list' };
  });
  useEffect(() => { try { if (view.kind === 'judge') localStorage.setItem(ACTIVE_KEY, view.id); else if (view.kind === 'list') localStorage.removeItem(ACTIVE_KEY); } catch { /* storage blocked */ } }, [view]);
  const [storageOk, setStorageOk] = useState(true);
  const save = (next: OpenRound[]) => { setRounds(next); setStorageOk(writeRounds(next)); };
  useEffect(() => { window.scrollTo(0, 0); }, [view.kind]);

  const startNew = () => {
    const last = rounds[0];
    const first = emptySpeaker([]);
    setView({ kind: 'setup', isNew: true, round: { id: `r${Date.now()}`, meet: last?.meet ?? '', round: last && last.stage === 'prelim' ? last.round + 1 : 1, stage: 'prelim', room: '', eventId: last?.eventId ?? 'info', speakers: [first], createdAt: Date.now() } });
  };
  const remove = (round: OpenRound) => {
    if (!window.confirm(`Delete ${roundLabel(round)}, ${eventName(round.eventId)}${round.room ? `, ${round.room}` : ''}? Its ballot is erased from this device.`)) return;
    try { localStorage.removeItem(ballotKeyOf(round.id)); } catch { /* storage blocked */ }
    save(rounds.filter(item => item.id !== round.id));
  };
  const judging = view.kind === 'judge' ? rounds.find(item => item.id === view.id) : undefined;

  return <div className="fb-page ob-page">
    <header className="pr-top">
      <a href="#/open" className="pr-brand" aria-label="Orator open ballot" onClick={event => { event.preventDefault(); setView({ kind: 'list' }); }}><Logo/><span aria-hidden="true">Open ballot</span></a>
      <nav className="pr-top-links" aria-label="Open ballot">
        {view.kind !== 'list' && <a href="#/open" onClick={event => { event.preventDefault(); setView({ kind: 'list' }); }}>All rounds</a>}
        <a href="#" onClick={event => { event.preventDefault(); onClose(); }}>Back to Orator</a>
        <button type="button" className="theme-button pr-theme" aria-label={dark ? 'Use light mode' : 'Use dark mode'} aria-pressed={dark} onClick={() => setDark(!dark)}><Icon name={dark ? 'sun' : 'moon'}/></button>
      </nav>
    </header>
    <main id="main" className="fb-main ob-main">
      {!storageOk && <p className="sync-inline" role="alert"><Icon name="warning" size={14}/> This browser isn’t letting Orator save (a private window, or storage turned off). Use a normal window, or keep a paper ballot as you go.</p>}
      {view.kind === 'list' && <RoundList rounds={rounds} onNew={startNew} onOpen={id => setView({ kind: 'judge', id })} onEdit={round => setView({ kind: 'setup', round, isNew: false })} onDelete={remove}/>}
      {view.kind === 'setup' && <RoundSetup initial={view.round} isNew={view.isNew} onCancel={() => setView(view.isNew ? { kind: 'list' } : { kind: 'judge', id: view.round.id })}
        onSave={round => { save(view.isNew ? [round, ...rounds] : rounds.map(item => item.id === round.id ? round : item)); setView({ kind: 'judge', id: round.id }); }}/>}
      {view.kind === 'judge' && judging && <JudgeRound round={judging} onEdit={() => setView({ kind: 'setup', round: judging, isNew: false })} onList={() => setView({ kind: 'list' })} onNext={startNew}/>}
      {view.kind === 'judge' && !judging && <p className="fb-empty">That round isn’t on this device anymore. <button type="button" className="ob-link" onClick={() => setView({ kind: 'list' })}>See all rounds</button></p>}
    </main>
  </div>;
}

function RoundList({ rounds, onNew, onOpen, onEdit, onDelete }: { rounds: OpenRound[]; onNew: () => void; onOpen: (id: string) => void; onEdit: (round: OpenRound) => void; onDelete: (round: OpenRound) => void }) {
  return <>
    <span className="eyebrow">No account needed</span>
    <h1>Judge any meet on Orator</h1>
    <p className="fb-lede">Type in the competitors in your room, then score, comment, and rank them on the NSAA ballot. Everything saves on this device as you go, so a refresh or a dropped signal loses nothing.</p>
    <p className="fb-demo ob-notice"><Icon name="lock" size={14}/> <span>Nothing here is sent to Orator, the meet, or anyone else. <strong>Still turn in the meet’s official ballot</strong>: your finished Orator ballot shows everything to copy onto it.</span></p>
    <Button icon="plus" onClick={onNew}>{rounds.length ? 'Start the next round' : 'Start a round'}</Button>
    {rounds.length > 0 && <section className="panel ob-rounds" aria-labelledby="ob-rounds-title">
      <div className="panel-head"><div><h2 id="ob-rounds-title">Your rounds on this device</h2><p>Newest first</p></div></div>
      <ul>{rounds.map(round => { const done = isFinished(round.id); return <li key={round.id}>
        <div><strong>{roundLabel(round)} · {eventName(round.eventId)}</strong><small>{[round.meet, round.room, `${round.speakers.length} ${round.speakers.length === 1 ? 'speaker' : 'speakers'}`].filter(Boolean).join(' · ')}</small></div>
        {done ? <Badge tone="success" icon="check">Finished</Badge> : <Badge tone="warning">In progress</Badge>}
        <span className="ob-row-actions">
          <Button variant="secondary" onClick={() => onOpen(round.id)}>{done ? 'View ballot' : 'Keep judging'}</Button>
          <button type="button" className="ob-link" onClick={() => onEdit(round)}>Edit</button>
          <button type="button" className="ob-link ob-danger" onClick={() => onDelete(round)}>Delete</button>
        </span>
      </li>; })}</ul>
    </section>}
  </>;
}

function RoundSetup({ initial, isNew, onSave, onCancel }: { initial: OpenRound; isNew: boolean; onSave: (round: OpenRound) => void; onCancel: () => void }) {
  const [round, setRound] = useState(initial);
  const [tried, setTried] = useState(false);
  const set = (patch: Partial<OpenRound>) => setRound(current => ({ ...current, ...patch }));
  const setSpeaker = (code: string, patch: Partial<OpenSpeaker>) => set({ speakers: round.speakers.map(item => item.code === code ? { ...item, ...patch } : item) });
  const move = (index: number, direction: -1 | 1) => { const next = [...round.speakers]; [next[index], next[index + direction]] = [next[index + direction], next[index]]; set({ speakers: next }); };
  const named = round.speakers.filter(item => item.name.trim());
  const pair = round.eventId === 'duet' || round.eventId === 'duo';
  const promptEvent = Boolean(ballotEvents.find(item => item.id === round.eventId)?.titleLabel);
  const stageValue = round.stage === 'prelim' ? String(round.round) : round.stage;
  const submit = () => {
    setTried(true);
    if (!named.length) return;
    onSave({ ...round, meet: round.meet.trim(), room: round.room.trim(), speakers: named.map(item => ({ ...item, name: item.name.trim(), school: item.school.trim(), title: item.title.trim() })) });
  };
  return <div className="ob-setup">
    <span className="eyebrow">{isNew ? 'New round' : 'Edit round'}</span>
    <h1>{isNew ? 'Who’s in your room?' : 'Edit this round'}</h1>
    {!isNew && <p className="fb-lede">Scores and comments you’ve already written stay with each competitor. Removing a competitor erases their scores.</p>}
    <section className="panel ob-fields">
      <label><span>Meet name <small>optional</small></span><input value={round.meet} onChange={change => set({ meet: change.target.value })} placeholder="e.g. Lincoln Invitational" maxLength={80}/></label>
      <label><span>Event</span><select value={round.eventId} onChange={change => set({ eventId: change.target.value })}>{ballotEvents.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label><span>Round</span><select value={stageValue} onChange={change => { const value = change.target.value; set(value === 'semi' || value === 'final' ? { stage: value } : { stage: 'prelim', round: Number(value) }); }}>
        {[1, 2, 3, 4, 5, 6].map(n => <option key={n} value={n}>Round {n}</option>)}<option value="semi">Semifinal</option><option value="final">Final round</option></select></label>
      <label><span>Room <small>optional</small></span><input value={round.room} onChange={change => set({ room: change.target.value })} placeholder="e.g. Room 214" maxLength={40}/></label>
    </section>
    <section className="panel ob-speakers" aria-labelledby="ob-speakers-title">
      <div className="panel-head"><div><h2 id="ob-speakers-title">Competitors, in speaking order</h2><p>{pair ? 'For a pair, type both names, like “Ava Lee & Sam Ortiz”.' : 'Only the name is required.'}</p></div></div>
      <ol>{round.speakers.map((item, index) => <li key={item.code}>
        <span className="ob-num" aria-hidden="true">{index + 1}</span>
        <div className="ob-speaker-fields">
          <label><span>Name</span><input value={item.name} onChange={change => setSpeaker(item.code, { name: change.target.value })} placeholder={pair ? 'Both names' : 'Competitor name'} maxLength={80} aria-invalid={tried && !named.length && index === 0} autoFocus={index === round.speakers.length - 1 && index > 0}/></label>
          <label><span>School or code <small>optional</small></span><input value={item.school} onChange={change => setSpeaker(item.code, { school: change.target.value })} placeholder="e.g. North Star or B12" maxLength={80}/></label>
          <label className="ob-wide"><span>{promptEvent ? 'Question / prompt' : 'Title'} <small>optional</small></span><input value={item.title} onChange={change => setSpeaker(item.code, { title: change.target.value })} placeholder={promptEvent ? 'Add it here or while judging, once they draw' : 'You can also add it while judging'} maxLength={300}/></label>
        </div>
        <span className="ob-speaker-actions">
          <button type="button" aria-label={`Move competitor ${index + 1} up`} disabled={index === 0} onClick={() => move(index, -1)}>↑</button>
          <button type="button" aria-label={`Move competitor ${index + 1} down`} disabled={index === round.speakers.length - 1} onClick={() => move(index, 1)}>↓</button>
          <button type="button" aria-label={`Remove competitor ${index + 1}`} disabled={round.speakers.length === 1} onClick={() => { if (!item.name.trim() || isNew || window.confirm(`Remove ${item.name.trim()}? Any scores for them are erased.`)) set({ speakers: round.speakers.filter(other => other.code !== item.code) }); }}><Icon name="close" size={14}/></button>
        </span>
      </li>)}</ol>
      <div className="ob-add"><Button variant="secondary" icon="plus" onClick={() => set({ speakers: [...round.speakers, emptySpeaker(round.speakers)] })}>Add a competitor</Button></div>
    </section>
    {tried && !named.length && <p className="sync-inline" role="alert"><Icon name="warning" size={14}/> Type at least one competitor’s name.</p>}
    <div className="ob-setup-actions">
      <Button icon="arrow" onClick={submit}>{isNew ? `Start judging${named.length ? ` ${named.length} ${named.length === 1 ? 'competitor' : 'competitors'}` : ''}` : 'Save changes'}</Button>
      <Button variant="ghost" onClick={onCancel}>Cancel</Button>
    </div>
  </div>;
}

function JudgeRound({ round, onEdit, onList, onNext }: { round: OpenRound; onEdit: () => void; onList: () => void; onNext: () => void }) {
  const room: BallotRoom = {
    key: { tournament: round.meet || 'Open ballot', round: round.round, room: round.room }, tournamentId: '', sectionId: round.id, eventId: round.eventId, time: round.meet,
    speakers: round.speakers.map(item => ({ code: item.code, name: item.name, school: item.school, title: item.title || undefined })),
    stage: round.stage, final: round.stage === 'final',
  };
  return <>
    <div className="ob-judge-head">
      <div><span className="eyebrow">{round.meet || 'Open ballot'}</span><h1>{roundLabel(round)} · {eventName(round.eventId)}</h1></div>
      <Button variant="secondary" icon="edit" onClick={onEdit}>Edit competitors</Button>
    </div>
    <div className="ob-ballot embedded-ballot">
      {/* Remount when the list of competitors changes, so the ballot picks up the new list from this device's copy. */}
      <JudgeBallot key={`${round.id}:${round.speakers.map(item => item.code).join(',')}`} room={room}
        open={{ storageKey: ballotKeyOf(round.id), renderDone: (rows, event, reopen) => <FinishedBallot round={round} rows={rows} event={event} reopen={reopen} onList={onList} onNext={onNext}/> }}/>
    </div>
  </>;
}

/** Impromptu ballots record the drawn prompt where other events record a title. */
const titleWord = (round: OpenRound) => ballotEvents.find(item => item.id === round.eventId)?.titleLabel ? 'Prompt' : 'Title';

function ballotText(round: OpenRound, rows: OpenBallotRow[], event: string) {
  const lines = [[round.meet, roundLabel(round), event, round.room].filter(Boolean).join(' · '), ''];
  rows.forEach(row => {
    lines.push(`${row.rank ? `Rank ${row.rank}` : row.present === false ? 'No-show' : 'Not ranked'} · ${row.name}${row.school ? ` (${row.school})` : ''}`);
    if (row.present === false) { lines.push(''); return; }
    if (row.title) lines.push(`${titleWord(round)}: ${row.title}`);
    lines.push(`Score: ${row.score ?? '—'} / 50 · Time: ${row.time || '—'}${row.penalty ? ` (${row.timeNote})` : ''}`);
    if (row.dq.length) lines.push(`Disqualification: ${row.dq.join('; ')}`);
    if (row.comments) lines.push(`Comments: ${row.comments}`);
    if (row.reason) lines.push(`Reason for decision: ${row.reason}`);
    if (row.focus) lines.push(`Work on most: ${row.focus}`);
    lines.push('');
  });
  return lines.join('\n').trim();
}

function FinishedBallot({ round, rows, event, reopen, onList, onNext }: { round: OpenRound; rows: OpenBallotRow[]; event: string; reopen: () => void; onList: () => void; onNext: () => void }) {
  const [copied, setCopied] = useState<'idle' | 'done' | 'failed'>('idle');
  const copy = async () => { try { await navigator.clipboard.writeText(ballotText(round, rows, event)); setCopied('done'); } catch { setCopied('failed'); } };
  return <div className="ob-done">
    <div className="ob-done-head">
      <span className="success-icon"><Icon name="check" size={22}/></span>
      <div><h2>Ballot finished</h2><p>Saved on this device. Copy it onto the meet’s official ballot, then turn that in. You can still change anything.</p></div>
    </div>
    <div className="ob-done-actions">
      <Button icon="file" onClick={() => window.print()}>Print</Button>
      <Button variant="secondary" icon="send" onClick={copy}>{copied === 'done' ? 'Copied' : 'Copy as text'}</Button>
      <Button variant="secondary" icon="edit" onClick={reopen}>Change this ballot</Button>
    </div>
    {copied === 'failed' && <p className="sync-inline" role="alert"><Icon name="warning" size={14}/> This browser blocked copying. Use Print, or copy from the ballot below.</p>}
    <div className="print-doc"><div className="print-page ob-sheet">
      <p className="ob-sheet-title"><strong>{roundLabel(round)} · {event}</strong><span>{[round.meet, round.room].filter(Boolean).join(' · ')}</span></p>
      <ol className="ob-results">{rows.map(row => <li key={row.code} className={row.present === false ? 'no-show' : ''}>
        <div className="ob-result-top">
          <span className="ob-rank">{row.rank ?? '–'}</span>
          <div><strong>{row.name}</strong><small>{[row.school, row.title && `${titleWord(round) === 'Prompt' ? 'Prompt: ' : ''}“${row.title.replace(/^[“"]|[”"]$/g, '')}”`].filter(Boolean).join(' · ')}</small></div>
          {row.present === false ? <Badge tone="neutral">No-show</Badge> : <span className="ob-score"><strong>{row.score ?? '—'}</strong><small>/ 50</small></span>}
        </div>
        {row.present !== false && <dl>
          <div><dt>Time</dt><dd>{row.time || '—'}{row.timeNote && <small className={row.penalty ? 'ob-penalty' : ''}> · {row.timeNote}</small>}</dd></div>
          {row.dq.length > 0 && <div><dt>Disqualification</dt><dd className="ob-penalty">{row.dq.join('; ')}</dd></div>}
          <div><dt>Comments</dt><dd>{row.comments || '—'}</dd></div>
          <div><dt>Reason for decision</dt><dd>{row.reason || '—'}</dd></div>
          {row.focus && <div><dt>Work on most</dt><dd>{row.focus}</dd></div>}
          {row.note && <div className="ob-private"><dt><Icon name="lock" size={12}/> Your private note</dt><dd>{row.note}</dd></div>}
        </dl>}
      </li>)}</ol>
    </div></div>
    <div className="ob-done-actions">
      <Button icon="plus" onClick={onNext}>Start the next round</Button>
      <Button variant="ghost" onClick={onList}>All rounds</Button>
    </div>
  </div>;
}
