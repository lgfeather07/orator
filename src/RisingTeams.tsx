import { useEffect, useState } from 'react';
import { Badge, Button, Icon } from './ui';
import { supabase, useAuth } from './auth';
import { useStore } from './store';
import { COACH_PLAN_PRICE } from './CoachPlan';
import { BUSINESS } from './legal';
import { isConnectionProblem } from './connection';
import './risingTeams.css';

/**
 * Rising Team plans (supabase/rising_teams.sql): a school that can't afford the coach plan applies for a sponsored
 * one, free for the season. Schools can pay for an extra plan to sponsor a team. Orator reviews applications.
 * The demo keeps an application in this browser.
 */
type Application = { status: 'pending' | 'approved' | 'declined'; created: string };
type Totals = { sponsored: number; sponsors: number };

// Reset demo clears this too (store.tsx).
const DEMO_KEY = 'orator-rising-team-demo';
const DEMO_TOTALS: Totals = { sponsored: 7, sponsors: 4 };
const NEED_MIN = 20, NEED_MAX = 1200;
const escape = (text: string) => text.trim().replace(/[\\%_]/g, match => `\\${match}`);
const readDemo = (): Application | null => { try { return JSON.parse(localStorage.getItem(DEMO_KEY) ?? 'null'); } catch { return null; } };
const OFFLINE = 'You’re offline, so this didn’t reach Orator. Try again once you’re connected.';
const SLOW = 'The connection is too slow to reach Orator right now. Try again in a minute.';
// A slow building connection shouldn't leave "Sending…" on screen forever.
const timeout = () => AbortSignal.timeout(20000);
const isTimeout = (error: { message?: string; name?: string } | null | undefined) => !!error && /abort|timeout/i.test(`${error.name ?? ''} ${error.message ?? ''}`);
/** Turns a database answer into something a coach can act on. */
const failWith = (error: { message: string; code?: string; name?: string }): never => {
  const { message, code } = error;
  throw new Error(isTimeout(error) ? SLOW : isConnectionProblem(error) ? OFFLINE
    : code === '23505' || /one_pending|duplicate/.test(message) ? DUPLICATE
    : code === '42501' || /row-level security/.test(message) ? 'Applications can only be for the school on your coach account. Check the school name in your account.'
    : /rising_team/.test(message) ? 'Rising Team plans need the latest database update (supabase/all_in_one.sql).' : message);
};
const DUPLICATE = 'Your school already has an application waiting.';

async function loadApplication(school: string): Promise<Application | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from('rising_team_requests').select('status, created_at').ilike('school', escape(school)).order('created_at', { ascending: false }).limit(1).abortSignal(timeout());
  if (error) failWith(error);
  const row = (data ?? [])[0] as { status: Application['status']; created_at: string } | undefined;
  return row ? { status: row.status, created: row.created_at } : null;
}
async function loadTotals(): Promise<Totals | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('rising_team_totals').abortSignal(timeout());
  if (error) return null;
  const row = (Array.isArray(data) ? data[0] : data) as { sponsored: number; sponsors: number } | undefined;
  return row ? { sponsored: Number(row.sponsored), sponsors: Number(row.sponsors) } : null;
}

const when = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric' });

/** The Rising Team card: apply for a sponsored plan, or sponsor one. */
export function RisingTeams({ school }: { school: string }) {
  const { live } = useStore();
  const { profile } = useAuth();
  const [application, setApplication] = useState<Application | null>(() => live ? null : readDemo());
  const [totals, setTotals] = useState<Totals | null>(live ? null : DEMO_TOTALS);
  const [open, setOpen] = useState<'apply' | 'sponsor' | null>(null);
  const [loadError, setLoadError] = useState('');
  useEffect(() => {
    if (!live || !school) return;
    let active = true;
    const load = () => {
      loadApplication(school).then(found => { if (active) { setApplication(found); setLoadError(''); } })
        .catch(caught => active && setLoadError(caught instanceof Error && caught.message !== OFFLINE ? caught.message : 'You’re offline, so your application’s status can’t be checked right now.'));
      loadTotals().then(found => active && found && setTotals(found));
    };
    load();
    // Wifi back: check again, so an offline message doesn't linger.
    window.addEventListener('online', load);
    return () => { active = false; window.removeEventListener('online', load); };
  }, [live, school]);
  const waiting = application?.status === 'pending';

  return <section className="panel rt-card" aria-labelledby="rt-title">
    <div className="panel-head"><div><span className="eyebrow">Rising Team plans</span><h2 id="rt-title">No team should miss out because of budget</h2>
      <p>Schools short on resources can get the coach plan free for the season, sponsored by other schools and by Orator.</p></div>
      {totals && totals.sponsored > 0 && <Badge tone="pink" icon="sparkle">{totals.sponsored} {totals.sponsored === 1 ? 'team' : 'teams'} sponsored this season</Badge>}</div>
    {loadError && <p className="sync-inline" role="alert"><Icon name="warning" size={14}/> {loadError}</p>}
    {application && <p className={`rt-status ${application.status}`} role="status"><Icon name={application.status === 'approved' ? 'check' : application.status === 'declined' ? 'close' : 'clock'} size={15}/>
      <span>{application.status === 'pending' ? `Your application for ${school} was sent ${when(application.created)}. We usually answer within a week, by email.` : application.status === 'approved' ? `${school}’s application was approved. Your sponsored plan shows on your Student growth tab.` : `${school}’s application wasn’t approved this time. You can apply again next season, or start the free 30-day trial.`}</span></p>}
    <div className="rt-choices">
      <div><h3>Apply for a sponsored plan</h3><p>For teams without an activity budget, or where most students can’t pay fees. Tell us a little about your team; no paperwork needed.</p>
        {!waiting && application?.status !== 'approved' && <Button variant={open === 'apply' ? 'secondary' : 'primary'} icon={open === 'apply' ? 'close' : 'send'} onClick={() => setOpen(open === 'apply' ? null : 'apply')}>{open === 'apply' ? 'Cancel' : 'Apply'}</Button>}</div>
      <div><h3>Sponsor a team</h3><p>Pay ${COACH_PLAN_PRICE} more with your own plan, and a Rising Team gets the coach plan for the season.{totals && totals.sponsors > 0 ? ` ${totals.sponsors} ${totals.sponsors === 1 ? 'school has' : 'schools have'} sponsored one this year.` : ''}</p>
        <Button variant="secondary" icon={open === 'sponsor' ? 'close' : 'sparkle'} onClick={() => setOpen(open === 'sponsor' ? null : 'sponsor')}>{open === 'sponsor' ? 'Close' : 'How to sponsor'}</Button></div>
    </div>
    {open === 'apply' && <ApplyForm school={school} name={profile?.name ?? 'Erin Johnson'} onSent={next => { setApplication(next); setOpen(null); }}/>}
    {open === 'sponsor' && <div className="rt-sponsor">
      <p>Card checkout is coming soon. For now, add ${COACH_PLAN_PRICE} to your coach plan payment by check or purchase order and write “Rising Team” in the memo, or email <a href={`mailto:${BUSINESS.contactEmail}?subject=${encodeURIComponent('Sponsor a Rising Team')}`}>{BUSINESS.contactEmail}</a>.</p>
      <p className="rt-small">We never share which schools sponsor or receive a plan. Only the season totals are shown.</p>
    </div>}
  </section>;
}

function ApplyForm({ school, name, onSent }: { school: string; name: string; onSent: (application: Application) => void }) {
  const { live } = useStore();
  const [coach, setCoach] = useState(name);
  const [size, setSize] = useState('');
  const [lunch, setLunch] = useState('');
  const [need, setNeed] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const teamSize = Number(size);
  const lunchShare = lunch === '' ? null : Number(lunch);
  const problem = !school.trim() ? 'Add your school to your account first, so we know which team this is for.' : !coach.trim() ? 'Add your name.' : !Number.isInteger(teamSize) || teamSize < 1 || teamSize > 500 ? 'Add how many students are on your team.'
    : lunchShare !== null && (!Number.isInteger(lunchShare) || lunchShare < 0 || lunchShare > 100) ? 'Free or reduced lunch should be a percentage from 0 to 100.'
    : need.trim().length < NEED_MIN ? `Tell us a little more about your team (at least ${NEED_MIN} characters).` : '';
  const send = async () => {
    if (problem) { setError(problem); return; }
    setBusy(true); setError('');
    const sent: Application = { status: 'pending', created: new Date().toISOString() };
    try {
      if (live && supabase) {
        const { error: failed } = await supabase.from('rising_team_requests').insert({ school: school.trim(), coach_name: coach.trim(), team_size: teamSize, free_lunch_percent: lunchShare, need: need.trim() }).abortSignal(timeout());
        if (failed) {
          // Already waiting (for example, an earlier try went through but its answer was lost): show that application.
          const already = (failed.code === '23505' || /one_pending|duplicate/.test(failed.message)) ? await loadApplication(school).catch(() => null) : null;
          if (already) { onSent(already); return; }
          failWith(failed);
        }
      } else { try { localStorage.setItem(DEMO_KEY, JSON.stringify(sent)); } catch { /* storage off */ } }
      onSent(sent);
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Couldn’t send your application.'); }
    finally { setBusy(false); }
  };
  return <div className="rt-form">
    <p className="rt-small">Applying for <strong>{school}</strong>. Only the Orator team reads applications.</p>
    <div className="rt-grid">
      <label><span>Your name</span><input value={coach} maxLength={120} onChange={event => setCoach(event.target.value)} autoComplete="name"/></label>
      <label><span>Students on your team</span><input inputMode="numeric" value={size} onChange={event => setSize(event.target.value.replace(/\D/g, '').slice(0, 3))} placeholder="e.g. 14"/></label>
      <label><span>Free or reduced lunch <small>optional, %</small></span><input inputMode="numeric" value={lunch} onChange={event => setLunch(event.target.value.replace(/\D/g, '').slice(0, 3))} placeholder="e.g. 62"/></label>
    </div>
    <label className="rt-need"><span>Tell us about your team</span><textarea value={need} maxLength={NEED_MAX} onChange={event => setNeed(event.target.value)} placeholder="e.g. We’re a first-year team of 14 with no activity budget; students pay their own entry fees."/><small>{need.trim().length} / {NEED_MAX}</small></label>
    {error && <p className="sync-inline" role="alert"><Icon name="warning" size={14}/> {error}</p>}
    <div className="rt-actions"><Button icon="send" disabled={busy} onClick={send}>{busy ? 'Sending…' : 'Send application'}</Button>{!live && <small className="rt-small">Demo: kept in this browser.</small>}</div>
  </div>;
}
