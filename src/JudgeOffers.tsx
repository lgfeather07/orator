import { useEffect, useState } from 'react';
import { Avatar, Badge, Button, Icon } from './ui';
import { useAuth } from './auth';
import { useStore } from './store';
import { ballotEvents } from './ballots';
import { availabilityText, type Judge } from './tournament';
import { listPublicTournaments, type Member, type PublicTournament } from './tournamentApi';
import { sampleTournaments } from './Calendar';
import {
  emptyProfile, experienceLabel, experienceText, LOOK_FOR_MAX, NOTE_MAX, offerToJudge, loadJudgeProfile, profileStarted, roundsOrAll,
  saveJudgeProfile, updateOffer, useDemoAvailability, useDemoDirectorOffers, useDemoJudgeProfile, useDemoMyOffers, withdrawOffer,
  type DirectorOffer, type Experience, type JudgeParadigm, type JudgeProfile, type Offer,
} from './judgeProfile';
import './judgeOffers.css';
import { judgeGuideHref } from './JudgeGuide';

/**
 * Judges offer themselves for tournaments, keep a standing judging profile, and say which rounds they can
 * judge. Directors see each offer with its rounds, experience and what the judge looks for, and accept it.
 */

const initials = (name: string) => name.split(/\s+/).filter(Boolean).map(part => part[0]).join('').slice(0, 2).toUpperCase() || '?';
const eventShort = (id: string) => ballotEvents.find(event => event.id === id)?.short ?? id;
const errorText = (caught: unknown) => caught instanceof Error ? caught.message : 'Something went wrong. Try again.';

// ── The judge's standing profile ───────────────────────────────────────────────────────────────
/** The signed-in judge's profile from the database, or the demo judge's from this browser. */
function useJudgeProfile(): { profile: JudgeProfile; save: (next: JudgeProfile) => Promise<void>; state: 'loading' | 'ready' | 'error'; error: string } {
  const { live, myMemberships, tournaments, refresh } = useStore();
  const { profile: account } = useAuth();
  const [demo, setDemo] = useDemoJudgeProfile();
  const [remote, setRemote] = useState<JudgeProfile>(emptyProfile);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>(live ? 'loading' : 'ready');
  const [error, setError] = useState('');
  const userId = account?.id ?? '';
  useEffect(() => {
    if (!live || !userId) return;
    let active = true;
    setState('loading');
    loadJudgeProfile(userId).then(value => { if (active) { setRemote(value); setState('ready'); } }).catch(caught => { if (active) { setError(errorText(caught)); setState('error'); } });
    return () => { active = false; };
  }, [live, userId]);
  if (!live) return { profile: demo, save: async next => setDemo(next), state: 'ready', error: '' };
  const save = async (next: JudgeProfile) => {
    // Copied to requests at tournaments that haven't finished, so directors see the latest.
    const open = myMemberships.filter(member => member.role === 'judge' && tournaments.find(item => item.id === member.tournamentId)?.status !== 'finished');
    await saveJudgeProfile(userId, next, open.map(member => ({ tournamentId: member.tournamentId, clean: member.clean, knows: member.knows })));
    setRemote(next);
    await refresh();
  };
  return { profile: remote, save, state, error };
}

export function JudgeProfileEditor() {
  const { live, entries } = useStore();
  const { profile, save, state, error: loadError } = useJudgeProfile();
  const [draft, setDraft] = useState<JudgeProfile>(profile);
  const [typed, setTyped] = useState('');
  const [status, setStatus] = useState<'saved' | 'dirty' | 'saving' | 'error'>('saved');
  const [error, setError] = useState('');
  useEffect(() => { setDraft(profile); setStatus('saved'); }, [profile]);
  const change = (patch: Partial<JudgeProfile>) => { setDraft(current => ({ ...current, ...patch })); setStatus('dirty'); };
  const known = draft.knows;
  // In the demo the schools at the demo tournament make handy checkboxes; signed in, judges type schools in.
  const schools = live ? [] : [...new Set(entries.map(entry => entry.school))].sort();
  const addSchool = () => { const name = typed.trim(); if (name && !known.some(item => item.toLowerCase() === name.toLowerCase())) change({ clean: false, knows: [...known, name] }); setTyped(''); };
  const submit = async () => {
    setStatus('saving'); setError('');
    try { await save({ ...draft, lookFor: draft.lookFor.trim(), knows: draft.clean ? [] : draft.knows }); setStatus('saved'); }
    catch (caught) { setError(errorText(caught)); setStatus('error'); }
  };
  if (state === 'loading') return <section className="panel jo-panel"><p className="jo-empty"><span className="spinner"/> Loading your judging profile…</p></section>;
  return <section className="panel jo-panel jo-profile" aria-labelledby="jo-profile-title">
    <div className="panel-head"><div><h2 id="jo-profile-title">Your judging profile</h2><p>Saved to your account and shared with the director of every tournament you offer to judge. Your standing conflicts carry into each one.</p></div>
      <Badge tone={profileStarted(draft) ? 'success' : 'neutral'} icon={profileStarted(draft) ? 'check' : undefined}>{profileStarted(draft) ? 'Shared with directors' : 'Not filled in yet'}</Badge></div>
    {state === 'error' && <p className="sync-inline" role="alert"><Icon name="warning" size={14}/> {loadError}</p>}
    <div className="jo-grid">
      <label><span>Experience</span><select value={draft.experience} onChange={event => change({ experience: event.target.value as Experience })}>{(Object.keys(experienceLabel) as Experience[]).map(key => <option key={key} value={key}>{experienceLabel[key]}</option>)}</select></label>
      <label><span>Years judging <small>optional</small></span><input inputMode="numeric" maxLength={2} value={draft.years ?? ''} onChange={event => { const digits = event.target.value.replace(/\D/g, ''); change({ years: digits === '' ? null : Math.min(60, Number(digits)) }); }} placeholder="e.g. 3"/></label>
    </div>
    <fieldset className="jo-events"><legend>Events you’re comfortable judging <small>Directors use this to place you. You can still be placed in any event.</small></legend>
      <div>{ballotEvents.map(event => { const on = draft.events.includes(event.id); return <label key={event.id} className={on ? 'on' : ''}><input type="checkbox" checked={on} onChange={() => change({ events: on ? draft.events.filter(id => id !== event.id) : [...draft.events, event.id] })}/>{event.short}</label>; })}</div>
    </fieldset>
    <label className="jo-lookfor"><span>What you look for in a speech <small>Your judging philosophy, in plain words. Directors see it with your offer.</small></span>
      <textarea value={draft.lookFor} maxLength={LOOK_FOR_MAX} onChange={event => change({ lookFor: event.target.value })} placeholder="e.g. I want a clear thesis early, sources cited out loud, and delivery that feels like a conversation. In interp, I look for clear character choices."/>
      <small className="jo-count">{draft.lookFor.length} / {LOOK_FOR_MAX}</small></label>
    <div className="judge-conflicts jo-standing">
      <div className="judge-conflicts-head"><div><h3>Standing conflicts</h3><p>Added to every tournament you offer to judge. You can add more for one tournament on its Preferences tab.</p></div>{draft.clean ? <Badge tone="success" icon="check">Clean judge</Badge> : <Badge tone="neutral">{known.length ? `Knows ${known.length} ${known.length === 1 ? 'school' : 'schools'}` : 'No schools marked'}</Badge>}</div>
      <label className="check-setting"><input type="checkbox" checked={draft.clean} onChange={event => change({ clean: event.target.checked, knows: event.target.checked ? [] : known })}/><span><strong>I’m usually a clean judge</strong><small>I don’t know any competitors. New offers start as clean; you can change it for one tournament.</small></span></label>
      {!draft.clean && <fieldset className="known-schools"><legend>Schools whose students you know <small>a former team, your children’s school, students you coach privately</small></legend>
        <div>{[...new Set([...schools, ...known])].sort().map(school => { const on = known.some(item => item.toLowerCase() === school.toLowerCase()); return <label key={school} className={on ? 'on' : ''}><input type="checkbox" checked={on} onChange={() => change({ knows: on ? known.filter(item => item.toLowerCase() !== school.toLowerCase()) : [...known, school] })}/>{school}</label>; })}</div>
        <div className="known-add"><input aria-label="Add a school you know" placeholder="Add a school by name" value={typed} onChange={event => setTyped(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addSchool(); } }}/><button type="button" disabled={!typed.trim()} onClick={addSchool}>Add</button></div>
      </fieldset>}
    </div>
    <div className="preference-save"><span><Icon name={status === 'saved' ? 'check' : status === 'error' ? 'warning' : 'clock'}/> {status === 'saved' ? 'Profile saved' : status === 'saving' ? 'Saving…' : status === 'error' ? error : 'Unsaved changes'}</span><Button icon="check" disabled={status === 'saved' || status === 'saving'} onClick={submit}>{status === 'saving' ? 'Saving…' : 'Save profile'}</Button></div>
  </section>;
}

// ── Rounds a judge can make ────────────────────────────────────────────────────────────────────
function RoundPicker({ total, rounds, finals, onChange, hasFinals = true, idPrefix }: { total: number; rounds: number[] | null; finals: boolean; onChange: (rounds: number[] | null, finals: boolean) => void; hasFinals?: boolean; idPrefix: string }) {
  const all = Array.from({ length: total }, (_, i) => i + 1);
  const chosen = rounds ?? all;
  const toggle = (round: number) => { const next = chosen.includes(round) ? chosen.filter(item => item !== round) : [...chosen, round]; onChange(roundsOrAll(next, total), finals); };
  return <fieldset className="jo-rounds" aria-describedby={`${idPrefix}-rounds-text`}><legend>Rounds you can judge</legend>
    <div>{all.map(round => <label key={round} className={chosen.includes(round) ? 'on' : ''}><input type="checkbox" checked={chosen.includes(round)} onChange={() => toggle(round)}/>Round {round}</label>)}
      {hasFinals && <label className={finals ? 'on' : ''}><input type="checkbox" checked={finals} onChange={() => onChange(rounds, !finals)}/>Finals</label>}</div>
    <small id={`${idPrefix}-rounds-text`}>{availabilityText({ rounds, finals }, total, hasFinals)}. You won’t be given a room outside these.</small>
  </fieldset>;
}

/** The signed-in or demo judge's availability at the tournament they're approved for. */
export function MyAvailability() {
  const store = useStore();
  const { profile } = useAuth();
  const [demo, setDemo] = useDemoAvailability();
  const [error, setError] = useState('');
  const t = store.tournament;
  const hasFinals = t.format !== 'prelims';
  const mine = store.live ? store.myMemberships.find(member => member.tournamentId === store.tournamentId && member.role === 'judge' && member.status !== 'declined') : null;
  if (store.live && !mine) return null;
  const rounds = store.live ? mine?.availableRounds ?? null : demo.rounds;
  const finals = store.live ? mine?.finalsAvailable ?? true : demo.finals;
  const built = store.sections.length > 0;
  const set = async (nextRounds: number[] | null, nextFinals: boolean) => {
    setError('');
    if (!store.live) { setDemo({ rounds: nextRounds, finals: nextFinals }); return; }
    try { await updateOffer(store.tournamentId ?? mine?.tournamentId ?? "", profile?.id ?? '', { rounds: nextRounds, finals: nextFinals }); await store.refresh(); } catch (caught) { setError(errorText(caught)); }
  };
  return <section className="judge-conflicts jo-availability" aria-labelledby="jo-availability-title">
    <div className="judge-conflicts-head"><div><h3 id="jo-availability-title">When you can judge at {t.name}</h3><p>The schedule only gives you rooms in these rounds.{built ? ' The schedule is already out: tell the director too, so they can move your rooms.' : ''}</p></div><Badge tone="info" icon="clock">{availabilityText({ rounds, finals }, t.rounds, hasFinals)}</Badge></div>
    <RoundPicker idPrefix="jo-mine" total={t.rounds} rounds={rounds} finals={finals} hasFinals={hasFinals} onChange={set}/>
    {error && <p className="sync-inline" role="alert"><Icon name="warning" size={14}/> {error}</p>}
  </section>;
}

// ── Offering to judge ──────────────────────────────────────────────────────────────────────────
type BoardOffer = { status: 'pending' | 'approved' | 'declined'; offer: Offer; member?: Member };

function useUpcomingTournaments(): { rows: PublicTournament[]; state: 'loading' | 'ready' | 'error'; error: string } {
  const { live } = useStore();
  const [rows, setRows] = useState<PublicTournament[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!live) { setRows(sampleTournaments()); setState('ready'); return; }
    let active = true;
    listPublicTournaments().then(list => { if (active) { setRows(list); setState('ready'); } }).catch(caught => { if (active) { setError(errorText(caught)); setState('error'); } });
    return () => { active = false; };
  }, [live]);
  return { rows: rows.filter(row => row.status !== 'finished'), state, error };
}

export function OfferBoard({ onProfile }: { onProfile: () => void }) {
  const store = useStore();
  const { profile: account } = useAuth();
  const { profile } = useJudgeProfile();
  const { rows, state, error } = useUpcomingTournaments();
  const [myDemoOffers, setMyDemoOffers] = useDemoMyOffers();
  const [open, setOpen] = useState('');
  const offerFor = (id: string): BoardOffer | null => {
    if (!store.live) { const mine = myDemoOffers.find(item => item.tournamentId === id); return mine ? { status: mine.status, offer: mine } : null; }
    const member = store.myMemberships.find(item => item.tournamentId === id && item.role === 'judge');
    return member ? { status: member.status, member, offer: { school: member.school, hired: member.hired ?? false, rounds: member.availableRounds ?? null, finals: member.finalsAvailable ?? true, note: member.judgeNote ?? '' } } : null;
  };
  const send = async (t: PublicTournament, offer: Offer) => {
    if (!store.live) { setMyDemoOffers([...myDemoOffers.filter(item => item.tournamentId !== t.id), { ...offer, tournamentId: t.id, status: 'pending', at: new Date().toISOString() }]); setOpen(''); return; }
    await offerToJudge(t.id, offer, profile);
    await store.refresh();
    setOpen('');
  };
  const withdraw = async (t: PublicTournament) => {
    if (!store.live) { setMyDemoOffers(myDemoOffers.filter(item => item.tournamentId !== t.id)); return; }
    await withdrawOffer(t.id, account?.id ?? '');
    await store.refresh();
  };
  const sent = rows.filter(row => offerFor(row.id));
  return <section className="panel jo-panel jo-board" aria-labelledby="jo-board-title">
    <div className="panel-head"><div><h2 id="jo-board-title">Offer to judge</h2><p>Upcoming tournaments on Orator. Offer to judge for a school or as a hired judge, and say which rounds you can make. The director approves each offer.</p></div>
      <Badge tone={sent.length ? 'info' : 'neutral'} icon="send">{sent.length ? `${sent.length} ${sent.length === 1 ? 'offer' : 'offers'} sent` : 'No offers yet'}</Badge></div>
    {!store.live && <p className="calendar-notice" role="note"><Icon name="info" size={15}/><span><strong>Demo tournaments.</strong> Offers you make here stay in this browser. With accounts connected, the director of each tournament sees your offer on their People tab.</span></p>}
    <p className="jo-nudge"><Icon name="info" size={15}/><span>New to judging, or to an event? <a className="jo-link" href={judgeGuideHref()}>Read the two-minute judge guide</a> before your first round.</span></p>
    {!profileStarted(profile) && <p className="jo-nudge"><Icon name="sparkle" size={15}/><span>Directors pick judges faster when they can see your experience and what you look for. <button type="button" className="jo-link" onClick={onProfile}>Fill in your judging profile</button></span></p>}
    {state === 'loading' ? <p className="jo-empty"><span className="spinner"/> Loading tournaments…</p>
      : state === 'error' ? <p className="sync-inline" role="alert"><Icon name="warning" size={14}/> {error}</p>
      : rows.length === 0 ? <p className="jo-empty">No upcoming tournaments are listed right now. Check back soon.</p>
      : <ul className="jo-list">{rows.map(t => { const mine = offerFor(t.id); return <li key={t.id} className={open === t.id ? 'open' : ''}>
        <div className="jo-row">
          <div className="jo-when"><strong>{(t.startDate ?? '').slice(5).replace('-', '/') || '—'}</strong><small>{t.city || t.host}</small></div>
          <div className="jo-what"><strong>{t.name}</strong><small>{[t.host, `${t.rounds} ${t.rounds === 1 ? 'round' : 'rounds'}`, t.eventIds.slice(0, 5).map(eventShort).join(', ') + (t.eventIds.length > 5 ? ` +${t.eventIds.length - 5}` : '')].filter(Boolean).join(' · ')}</small>
            {mine && <small className="jo-mine">{mine.offer.hired ? 'Hired judge' : mine.offer.school ? `For ${mine.offer.school}` : 'No school'} · {availabilityText(mine.offer, t.rounds)}</small>}</div>
          <div className="jo-act">{mine ? <>
            <Badge tone={mine.status === 'approved' ? 'success' : mine.status === 'declined' ? 'danger' : 'warning'} icon={mine.status === 'approved' ? 'check' : mine.status === 'declined' ? 'close' : 'clock'}>{mine.status === 'approved' ? 'Accepted' : mine.status === 'declined' ? 'Declined' : 'Offer sent'}</Badge>
            {mine.status === 'pending' && <button type="button" className="jo-link" onClick={() => withdraw(t).catch(() => undefined)}>Withdraw</button>}
          </> : <Button variant={open === t.id ? 'secondary' : 'primary'} icon={open === t.id ? 'close' : 'send'} onClick={() => setOpen(open === t.id ? '' : t.id)}>{open === t.id ? 'Cancel' : 'Offer to judge'}</Button>}</div>
        </div>
        {open === t.id && !mine && <OfferForm tournament={t} profile={profile} defaultSchool={account?.school ?? ''} onSend={offer => send(t, offer)}/>}
      </li>; })}</ul>}
  </section>;
}

function OfferForm({ tournament: t, profile, defaultSchool, onSend }: { tournament: PublicTournament; profile: JudgeProfile; defaultSchool: string; onSend: (offer: Offer) => Promise<void> }) {
  const [hired, setHired] = useState(false);
  const [school, setSchool] = useState(defaultSchool);
  const [rounds, setRounds] = useState<number[] | null>(null);
  const [finals, setFinals] = useState(true);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const none = (rounds?.length === 0) && !finals;
  const submit = async () => {
    setBusy(true); setError('');
    try { await onSend({ school: hired ? '' : school.trim(), hired, rounds, finals, note: note.trim() }); }
    catch (caught) { setError(errorText(caught)); setBusy(false); }
  };
  const id = `jo-${t.id}`;
  return <div className="jo-form">
    <fieldset className="jo-for"><legend>Judging for</legend>
      <label className={!hired ? 'on' : ''}><input type="radio" name={`${id}-for`} checked={!hired} onChange={() => setHired(false)}/><span><strong>A school</strong><small>You count toward that school’s judges and won’t judge its students.</small></span></label>
      <label className={hired ? 'on' : ''}><input type="radio" name={`${id}-for`} checked={hired} onChange={() => setHired(true)}/><span><strong>The host, as a hired judge</strong><small>You’re not tied to a school. The host covers rounds schools are short on.</small></span></label>
    </fieldset>
    {!hired && <label className="jo-school"><span>School <small>optional</small></span><input value={school} onChange={event => setSchool(event.target.value)} placeholder="e.g. Wrenfield High" maxLength={80}/></label>}
    <RoundPicker idPrefix={id} total={t.rounds} rounds={rounds} finals={finals} onChange={(nextRounds, nextFinals) => { setRounds(nextRounds); setFinals(nextFinals); }}/>
    <label className="jo-note"><span>Note to the director <small>optional</small></span><input value={note} maxLength={NOTE_MAX} onChange={event => setNote(event.target.value)} placeholder="e.g. Arriving at 9:15, so I can’t take Round 1."/></label>
    <p className="jo-shared"><Icon name="info" size={14}/><span>{profileStarted(profile) ? <>The director also sees your judging profile: <strong>{experienceText(profile)}</strong>{profile.events.length ? `, comfortable with ${profile.events.map(eventShort).join(', ')}` : ''}{profile.clean ? ', clean judge' : profile.knows.length ? `, knows ${profile.knows.join(', ')}` : ''}.</> : 'Your judging profile is empty, so the director sees only your name and these answers.'}</span></p>
    {error && <p className="sync-inline" role="alert"><Icon name="warning" size={14}/> {error}</p>}
    <div className="jo-form-actions">{none && <small className="jo-warn">Pick at least one round.</small>}<Button icon="send" disabled={busy || none} onClick={submit}>{busy ? 'Sending…' : 'Send offer'}</Button></div>
  </div>;
}

// ── What the director sees ─────────────────────────────────────────────────────────────────────
/** The details of a judge's offer: hired or school, rounds, experience, and what they look for. */
export function OfferDetails({ hired, school, rounds, finals, note, paradigm, clean, knows, totalRounds, hasFinals }: { hired: boolean; school: string; rounds: number[] | null; finals: boolean; note: string; paradigm: JudgeParadigm | null; clean: boolean; knows: string[]; totalRounds: number; hasFinals: boolean }) {
  return <div className="jo-details">
    <div className="jo-tags">
      <Badge tone={hired ? 'pink' : 'neutral'}>{hired ? 'Hired judge' : school ? `For ${school}` : 'No school'}</Badge>
      <Badge tone="info" icon="clock">{availabilityText({ rounds, finals }, totalRounds, hasFinals)}</Badge>
      {clean ? <Badge tone="success" icon="check">Clean judge</Badge> : knows.length > 0 && <Badge tone="neutral">Knows {knows.join(', ')}</Badge>}
    </div>
    {paradigm && <p className="jo-exp">{experienceText(paradigm)}{paradigm.events.length ? ` · Comfortable with ${paradigm.events.map(eventShort).join(', ')}` : ''}</p>}
    {note && <p className="jo-note-text">“{note}”</p>}
    {paradigm?.lookFor && <details className="jo-paradigm"><summary>What they look for in a speech</summary><p>{paradigm.lookFor}</p></details>}
  </div>;
}

/** Judges' offers on the director's Judges step: the demo's sample offers, or real pending judge requests. */
export function JudgeOffersPanel() {
  const store = useStore();
  const [demoOffers, setDemoOffers] = useDemoDirectorOffers();
  const [busy, setBusy] = useState('');
  const t = store.tournament;
  const hasFinals = t.format !== 'prelims';
  if (store.live) {
    const offers = store.members.filter(member => member.role === 'judge' && member.status === 'pending' && !member.coachJudgeId);
    const decide = async (member: Member, status: 'approved' | 'declined') => { setBusy(member.userId); await store.decideMember(member, status); setBusy(''); };
    return <section className="panel jo-panel jo-director" aria-labelledby="jo-director-title">
      <div className="panel-head"><div><h2 id="jo-director-title">Offers to judge</h2><p>Judges who offered to judge {t.name}. Accepted judges join the pool, and the schedule keeps to the rounds they can make.</p></div><Badge tone={offers.length ? 'warning' : 'success'} icon={offers.length ? 'clock' : 'check'}>{offers.length ? `${offers.length} waiting` : 'None waiting'}</Badge></div>
      {offers.length === 0 ? <p className="jo-empty">No offers waiting. Judges find your tournament on the calendar and offer from their judge workspace.</p>
        : <ul className="jo-offers">{offers.map(member => <li key={member.userId}>
          <Avatar initials={initials(member.name)} size="sm"/>
          <div><strong>{member.name || 'Judge'}</strong><OfferDetails hired={member.hired ?? false} school={member.school} rounds={member.availableRounds ?? null} finals={member.finalsAvailable ?? true} note={member.judgeNote ?? ''} paradigm={member.paradigm ?? null} clean={member.clean} knows={member.knows} totalRounds={t.rounds} hasFinals={hasFinals}/></div>
          <span className="people-actions"><Button variant="secondary" disabled={busy === member.userId} onClick={() => decide(member, 'declined')}>Decline</Button><Button icon="check" disabled={busy === member.userId} onClick={() => decide(member, 'approved')}>Accept</Button></span>
        </li>)}</ul>}
    </section>;
  }
  const pending = demoOffers.filter(offer => offer.status === 'pending');
  const decided = demoOffers.filter(offer => offer.status !== 'pending');
  const set = (offer: DirectorOffer, status: DirectorOffer['status']) => setDemoOffers(demoOffers.map(item => item.id === offer.id ? { ...item, status } : item));
  const row = (offer: DirectorOffer) => <li key={offer.id} className={offer.status}>
    <Avatar initials={initials(offer.name)} size="sm"/>
    <div><strong>{offer.name}</strong><OfferDetails hired={offer.hired} school={offer.school} rounds={offer.rounds} finals={offer.finals} note={offer.note} paradigm={offer.paradigm} clean={offer.clean} knows={offer.knows} totalRounds={t.rounds} hasFinals={hasFinals}/></div>
    {offer.status === 'pending' ? <span className="people-actions"><Button variant="secondary" onClick={() => set(offer, 'declined')}>Decline</Button><Button icon="check" onClick={() => set(offer, 'approved')}>Accept</Button></span>
      : <span className="people-actions"><Badge tone={offer.status === 'approved' ? 'success' : 'danger'} icon={offer.status === 'approved' ? 'check' : 'close'}>{offer.status === 'approved' ? 'In the pool' : 'Declined'}</Badge><button type="button" className="people-undo" onClick={() => set(offer, 'pending')}>Undo</button></span>}
  </li>;
  return <section className="panel jo-panel jo-director" aria-labelledby="jo-director-title">
    <div className="panel-head"><div><h2 id="jo-director-title">Offers to judge</h2><p>Hired and school judges who offered to judge {t.name}. Accepted judges join the pool, and the schedule keeps to the rounds they can make.</p></div><Badge tone={pending.length ? 'warning' : 'success'} icon={pending.length ? 'clock' : 'check'}>{pending.length ? `${pending.length} waiting` : 'None waiting'}</Badge></div>
    {pending.length > 0 && <ul className="jo-offers">{pending.map(row)}</ul>}
    {decided.length > 0 && <><h3 className="people-heading">Answered</h3><ul className="jo-offers">{decided.map(row)}</ul></>}
    {store.sections.length > 0 && decided.some(offer => offer.status === 'approved') && <p className="jo-hint"><Icon name="info" size={14}/> The schedule is already built. Rebuild it on the Schedule step to give accepted judges rooms.</p>}
  </section>;
}

/** One line for the judge roll: a judge's rounds, if they aren't available for all of them. */
export const availabilityNote = (judge: Judge, rounds: number, hasFinals: boolean) => { const text = availabilityText(judge, rounds, hasFinals); return text === 'Every round' ? '' : text; };
