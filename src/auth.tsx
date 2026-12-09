import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { createClient, type Session } from '@supabase/supabase-js';
import { Badge, Button, Icon, Logo, type IconName } from './ui';
import { BUSINESS } from './legal';
import { watchedFetch } from './errorReporting';
import { isConnectionProblem } from './connection';

export type Role = 'student' | 'judge' | 'coach' | 'director';
export const allRoles: Role[] = ['student', 'judge', 'coach', 'director'];

export type Profile = { id: string; name: string; email: string; school: string; roles: Role[]; initials: string };

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

/** Null until a Supabase project is configured in .env.local; the app then runs as a demo without accounts. */
// Failed requests are recorded for the director's status board (errorReporting.ts).
export const supabase = url && key ? createClient(url, key, { global: { fetch: watchedFetch } }) : null;
export const authConfigured = supabase !== null;

type AuthState = {
  loading: boolean;
  profile: Profile | null;
  /** True after the user follows a password-reset email, until they choose a new password. */
  recovering: boolean;
  finishRecovery: () => void;
  signOut: () => Promise<void>;
  /** Reads the profile again (after adding a hat). */
  reloadProfile: () => Promise<void>;
};

const AuthContext = createContext<AuthState>({ loading: false, profile: null, recovering: false, finishRecovery: () => undefined, signOut: async () => undefined, reloadProfile: async () => undefined });
export const useAuth = () => useContext(AuthContext);

const cleanRoles = (value: unknown): Role[] => Array.isArray(value) ? allRoles.filter(role => value.includes(role)) : [];
const initialsOf = (name: string) => name.split(/\s+/).filter(Boolean).map(part => part[0]).join('').slice(0, 2).toUpperCase() || '?';

// The last signed-in profile, kept on this device so a judge stays signed in when the building's wifi drops.
const PROFILE_CACHE = 'orator-profile';
const OFFLINE_PREFIX = 'orator-offline:';
function rememberProfile(profile: Profile | null) {
  try {
    if (profile) { localStorage.setItem(PROFILE_CACHE, JSON.stringify(profile)); return; }
    localStorage.removeItem(PROFILE_CACHE);
    // Signing out also forgets the tournament copy kept for offline use (store.tsx).
    Object.keys(localStorage).filter(item => item.startsWith(OFFLINE_PREFIX)).forEach(item => localStorage.removeItem(item));
  } catch { /* storage off */ }
}
function rememberedProfile(userId?: string): Profile | null {
  try {
    const found = JSON.parse(localStorage.getItem(PROFILE_CACHE) ?? 'null') as Profile | null;
    return found && typeof found.id === 'string' && Array.isArray(found.roles) && (!userId || found.id === userId) ? found : null;
  } catch { return null; }
}

async function loadProfile(session: Session): Promise<Profile> {
  const user = session.user;
  const meta = user.user_metadata ?? {};
  let name: string = meta.full_name || user.email?.split('@')[0] || 'Orator user';
  let school: string = meta.school || '';
  let roles = cleanRoles(meta.roles);
  // The profiles table is the source of truth once supabase/schema.sql has been run.
  const { data, error } = await supabase!.from('profiles').select('full_name, school, roles').eq('id', user.id).maybeSingle();
  // Offline: the copy from this device's last sign-in beats guessing from the sign-up details.
  if (error && isConnectionProblem(error)) { const kept = rememberedProfile(user.id); if (kept) return kept; }
  if (data) { name = data.full_name || name; school = data.school ?? school; roles = cleanRoles(data.roles); }
  return { id: user.id, name, email: user.email ?? '', school, roles: roles.length ? roles : ['student'], initials: initialsOf(name) };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(authConfigured);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [recovering, setRecovering] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    const apply = async (session: Session | null, event?: string, error?: unknown) => {
      let next: Profile | null;
      if (session) next = await loadProfile(session).catch(caught => isConnectionProblem(caught) ? rememberedProfile(session.user.id) : null);
      // No session because the token couldn't be refreshed without a connection: stay signed in on this device.
      // Writes still need the server, and the outbox sends them once the connection (and a fresh token) is back.
      else if (event !== 'SIGNED_OUT' && (isConnectionProblem(error) || (typeof navigator !== 'undefined' && navigator.onLine === false))) next = rememberedProfile();
      else next = null;
      if (!active) return;
      if (next) rememberProfile(next); else if (event === 'SIGNED_OUT' || !isConnectionProblem(error)) rememberProfile(null);
      setProfile(next); setLoading(false);
    };
    supabase.auth.getSession().then(({ data, error }) => apply(data.session, undefined, error)).catch(caught => apply(null, undefined, caught));
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') setRecovering(true);
      // A missing session is only a sign-out when Supabase says so; getSession above settles the first load,
      // and an offline start reports no session without meaning the judge signed out.
      if (!session && event !== 'SIGNED_OUT') return;
      // Defer so we never call back into Supabase from inside its own auth callback.
      setTimeout(() => apply(session, event), 0);
    });
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, []);

  const signOut = async () => { await supabase?.auth.signOut(); rememberProfile(null); setProfile(null); };
  const reloadProfile = async () => { const { data } = await supabase!.auth.getSession(); if (data.session) setProfile(await loadProfile(data.session)); };
  return <AuthContext.Provider value={{ loading, profile, recovering, finishRecovery: () => setRecovering(false), signOut, reloadProfile }}>{children}</AuthContext.Provider>;
}

/** Staff hats. One staff account can wear several and switch between them; students have a student account. */
export const hatCards: { id: Exclude<Role, 'student'>; icon: IconName; title: string; description: string }[] = [
  { id: 'coach', icon: 'users', title: 'Coach', description: 'I coach a team' },
  { id: 'judge', icon: 'ballot', title: 'Judge', description: 'I judge rounds' },
  { id: 'director', icon: 'settings', title: 'Director', description: 'I run tournaments' },
];
export type AccountKind = 'student' | 'staff';
/** A student account has only the student role; anything else is a staff account. */
export const isStudentAccount = (roles: Role[]) => !roles.some(role => role !== 'student');

const friendly = (message: string) => {
  if (/invalid login credentials/i.test(message)) return 'That email and password don’t match an account. Check them and try again.';
  if (/email not confirmed/i.test(message)) return 'Confirm your email first. Open the link we sent you, then sign in.';
  if (/already registered|already been registered/i.test(message)) return 'An account with that email already exists. Sign in instead.';
  if (/rate limit|too many/i.test(message)) return 'Too many attempts. Wait a minute and try again.';
  if (/failed to fetch|network/i.test(message)) return 'We couldn’t reach the server. Check your connection and try again.';
  return message;
};

type Mode = 'signin' | 'signup' | 'forgot' | 'sent-confirm' | 'sent-reset' | 'reset';

export function AuthPage({ onDemo, initialMode = 'signin', initialKind, notice }: { onDemo?: () => void; initialMode?: 'signin' | 'signup'; initialKind?: AccountKind; notice?: ReactNode }) {
  const { recovering, finishRecovery } = useAuth();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState('');
  const [school, setSchool] = useState('');
  const [kind, setKind] = useState<AccountKind | ''>(initialKind ?? '');
  const [hats, setHats] = useState<Role[]>(['coach']);
  const [agreed, setAgreed] = useState(false);
  const [ageOk, setAgeOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const current: Mode = recovering ? 'reset' : mode;
  const go = (next: Mode) => { setMode(next); setError(''); setPassword(''); };
  const toggleHat = (role: Role) => setHats(list => list.includes(role) ? list.filter(item => item !== role) : [...list, role]);
  const roles: Role[] = kind === 'student' ? ['student'] : hats;
  const startSignup = (next: AccountKind) => { setKind(next); go('signup'); };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    if (!supabase) { setError('Accounts aren’t connected yet. This is the demo, so use “Explore the demo” below.'); return; }
    if (current === 'signup' && !kind) { setError('Choose student or staff first.'); return; }
    if (current === 'signup' && roles.length === 0) { setError('Choose at least one: coach, judge or director.'); return; }
    if (current === 'signup' && (!agreed || !ageOk)) { setError('Please confirm both boxes to create an account.'); return; }
    if ((current === 'signup' || current === 'reset') && password.length < 8) { setError('Use a password with at least 8 characters.'); return; }
    setBusy(true);
    try {
      if (current === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      } else if (current === 'signup') {
        const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: window.location.origin, data: { full_name: name.trim(), school: school.trim(), roles, terms_version: BUSINESS.effective, terms_accepted_at: new Date().toISOString() } } });
        if (error) throw error;
        if (!data.session) go('sent-confirm');
      } else if (current === 'forgot') {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin });
        if (error) throw error;
        go('sent-reset');
      } else if (current === 'reset') {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        finishRecovery();
      }
    } catch (caught) {
      setError(friendly(caught instanceof Error ? caught.message : 'Something went wrong. Try again.'));
    } finally { setBusy(false); }
  };

  const titles: Record<Mode, [string, string]> = {
    signin: ['Sign in to Orator', 'Students and staff sign in here. Your account opens your own workspace.'],
    signup: kind === 'student' ? ['Create your student account', 'For competitors. Your coach gives you a team code to join.'] : kind === 'staff' ? ['Create your staff account', 'For coaches, judges, and directors. Wear as many hats as you need.'] : ['Create your account', 'Which describes you?'],
    forgot: ['Reset your password', 'Enter your email and we’ll send you a reset link.'],
    'sent-confirm': ['Check your email', `We sent a confirmation link to ${email}. Open it to finish creating your account.`],
    'sent-reset': ['Check your email', `If ${email} has an account, a reset link is on its way.`],
    reset: ['Choose a new password', 'You’ll stay signed in after saving it.'],
  };
  const passwordField = (label: string, autoComplete: string) => <label className="auth-field"><span>{label}</span><div className="auth-password"><input type={showPassword ? 'text' : 'password'} value={password} onChange={event => setPassword(event.target.value)} autoComplete={autoComplete} required/><button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Hide password' : 'Show password'}><Icon name="eye" size={16}/>{showPassword ? 'Hide' : 'Show'}</button></div></label>;

  return <div className="signin-page auth-page">
    <header className="signin-header"><Logo/>{!authConfigured && <div><Badge tone="warning" icon="info">Demo mode · accounts not connected</Badge></div>}</header>
    <main id="main" className="auth-main">
      <aside className="auth-pitch">
        <span className="eyebrow">Speech tournament software</span>
        <h2>Compete today. <em>Improve all season.</em></h2>
        <p>Orator runs the tournament day for students, judges, coaches, and directors, built around the NSAA ballot.</p>
        <ul>
          <li><Icon name="check" size={15}/><span>E-ballots with criteria, timing, and ranking built in</span></li>
          <li><Icon name="check" size={15}/><span>Check-in for judges and speakers, live for the tab room</span></li>
          <li><Icon name="check" size={15}/><span>Feedback and growth that follow each student all season</span></li>
        </ul>
      </aside>
      <section className="auth-card">
        <h1>{titles[current][0]}</h1><p className="auth-lead">{titles[current][1]}</p>{notice}
        {current === 'signup' && !kind ? <div className="auth-kinds">
          <button type="button" className="auth-kind" onClick={() => startSignup('student')}><Icon name="growth" size={22}/><span><strong>I’m a student</strong><small>I compete. See my rounds, ballots, practice goals, and growth.</small></span><Icon name="arrow" size={16}/></button>
          <button type="button" className="auth-kind" onClick={() => startSignup('staff')}><Icon name="users" size={22}/><span><strong>I’m a coach, judge or director</strong><small>One account for every hat you wear. Switch between them any time.</small></span><Icon name="arrow" size={16}/></button>
          <div className="auth-links"><span>Already have an account?</span><button type="button" onClick={() => go('signin')}>Sign in</button></div>
        </div> : current === 'sent-confirm' || current === 'sent-reset' ? <div className="auth-sent"><span className="success-icon"><Icon name="check" size={26}/></span><p>Didn’t get it? Check your spam folder, or go back and try again.</p><Button variant="secondary" onClick={() => go('signin')}>Back to sign in</Button></div> : <form onSubmit={submit} noValidate={false}>
          {current === 'signup' && kind && <>
            <div className="auth-kind-chosen"><Icon name={kind === 'student' ? 'growth' : 'users'} size={16}/><span>{kind === 'student' ? 'Student account' : 'Coach, judge or director account'}</span><button type="button" onClick={() => { setKind(''); setError(''); }}>Change</button></div>
            <label className="auth-field"><span>Full name</span><input value={name} onChange={event => setName(event.target.value)} autoComplete="name" required/></label>
            <label className="auth-field"><span>{kind === 'student' ? 'School' : 'School or organization'} <small>Optional</small></span><input value={school} onChange={event => setSchool(event.target.value)} autoComplete="organization"/></label>
            {kind === 'staff' && <fieldset className="auth-roles auth-hats"><legend>Which hats do you wear? <small>Choose all that apply. You can add more later.</small></legend>{hatCards.map(role => <label key={role.id} className={hats.includes(role.id) ? 'on' : ''}><input type="checkbox" checked={hats.includes(role.id)} onChange={() => toggleHat(role.id)}/><Icon name={role.icon} size={18}/><span><strong>{role.title}</strong><small>{role.description}</small></span></label>)}</fieldset>}
          </>}
          {current !== 'reset' && <label className="auth-field"><span>Email</span><input type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="email" required/></label>}
          {current === 'signin' && passwordField('Password', 'current-password')}
          {current === 'signup' && passwordField('Password · at least 8 characters', 'new-password')}
          {current === 'signup' && <div className="auth-consent">
            <label><input type="checkbox" checked={agreed} onChange={event => setAgreed(event.target.checked)} required/><span>I agree to the <a href="/#/terms" target="_blank" rel="noopener">Terms</a> and the <a href="/#/privacy" target="_blank" rel="noopener">Privacy policy</a>.</span></label>
            <label><input type="checkbox" checked={ageOk} onChange={event => setAgeOk(event.target.checked)} required/><span>{kind === 'student' ? 'I’m 13 or older. If I’m under 18, my coach and a parent or guardian know I’m using Orator.' : 'I’m 18 or older, or I’m under 18 and my coach or tournament director knows I’m judging.'}</span></label>
          </div>}
          {current === 'reset' && passwordField('New password · at least 8 characters', 'new-password')}
          {error && <p className="auth-error" role="alert"><Icon name="warning" size={15}/> {error}</p>}
          <button className="button button-primary auth-submit" type="submit" disabled={busy || (current === 'signup' && (!agreed || !ageOk))}>{busy ? 'One moment…' : current === 'signin' ? 'Sign in' : current === 'signup' ? 'Create account' : current === 'forgot' ? 'Send reset link' : 'Save new password'}</button>
          {current === 'signin' && <div className="auth-links"><button type="button" onClick={() => go('forgot')}>Forgot password?</button></div>}
          {current === 'signin' && <div className="auth-new"><span>New to Orator?</span><button type="button" onClick={() => startSignup('student')}><Icon name="growth" size={15}/> Student sign-up</button><button type="button" onClick={() => startSignup('staff')}><Icon name="users" size={15}/> Coach, judge or director sign-up</button></div>}
          {current === 'signup' && <div className="auth-links"><span>Already have an account?</span><button type="button" onClick={() => go('signin')}>Sign in</button></div>}
          {current === 'forgot' && <div className="auth-links"><button type="button" onClick={() => go('signin')}>Back to sign in</button></div>}
        </form>}
      </section>
      <a className="auth-demo auth-results" href="#/results"><Icon name="growth" size={16}/><span><strong>Tournament results</strong><small>Final placings and team points from finished tournaments. No account needed.</small></span><Icon name="arrow" size={16}/></a>
      {onDemo && <button className="auth-demo" onClick={onDemo}><Icon name="sparkle" size={16}/><span><strong>Explore the demo</strong><small>Look around every role with sample data. No account needed.</small></span><Icon name="arrow" size={16}/></button>}
      <a className="auth-demo auth-open" href="#/open"><Icon name="ballot" size={16}/><span><strong>Judging a meet that isn’t on Orator?</strong><small>Type in your competitors and use the Orator ballot. Saved only on this device.</small></span><Icon name="arrow" size={16}/></a>
      <a className="auth-calendar auth-follow" href="#/follow"><Icon name="users" size={16}/><span><strong>Follow a tournament live</strong><small>For parents and spectators: find your student’s rooms and times. No account needed.</small></span><Icon name="arrow" size={16}/></a>
      <a className="auth-calendar" href="#/calendar"><Icon name="clock" size={16}/><span><strong>Tournament calendar</strong><small>See upcoming tournaments and register your school. No account needed to look.</small></span><Icon name="arrow" size={16}/></a>
      <p className="signin-security"><Icon name="lock" size={14}/> Your school and tournament permissions determine what you can access.</p>
    </main>
  </div>;
}
