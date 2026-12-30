import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Avatar, Badge, Button, Icon, Logo, OratorMark, Progress, downloadText, type IconName } from './ui';
import { StoreProvider, useStore } from './store';
import { JudgeBallot, SpeakerCheckIn, type BallotRoom } from './JudgeBallot';
import { ballotRoundLabel } from './semis';
import { MyRooms } from './JudgeRooms';
import { ballotEvents } from './ballots';
import { DirectorSetup, CheckInBoard, SetupSummary } from './DirectorSetup';
import { IssueBoard, ReportIssueModal } from './Issues';
import { StatusBoard } from './StatusBoard';
import { ErrorArea } from './errorReporting';
import { TeamEntries } from './TeamEntries';
import { EntryImport } from './EntryImport';
import { TeamInvoice } from './Payments';
import { CoachDrops } from './Drops';
import { PastBallots } from './PastBallots';
import { listMyReleasedBallots } from './ballotApi';
import { LegalFooter, LegalView, useLegalRoute } from './legal';
import { ResultsBoard } from './Results';
import { BallotEntryBoard } from './PaperBallots';
import { CreateTournamentCard, JoinTournament, PeopleBoard, useAccess } from './Access';
import { StudentGrowth, MyGrowth, finalsBreaks, teamGrowth } from './Growth';
import { pastBallots } from './PastBallots';
import { entryLoadByName, isFinal, loadLabel, roundLabel, sameSchool, timeFor } from './tournament';
import { ballotEvents as nsaaEvents } from './ballots';
import { EventPreferences, JudgeConflicts, toPreferenceList } from './Preferences';
import { JudgeProfileEditor, MyAvailability, OfferBoard } from './JudgeOffers';
import { preferenceFor } from './tournament';
import { eventCodes } from './ballots';
import { HelpModal, type HelpKind } from './HelpModal';
import { CoachPractice, StudentPractice } from './Practice';
import { PrintCenter } from './PrintCenter';
import { TournamentSwitcher } from './TournamentSwitcher';
import { CoachEntryForm } from './EntryForm';
import { TabSheetBoard } from './TabSheet';
import { MyAccessRequest } from './Accessibility';
import { StudentLinks } from './StudentLinks';
import { StudentRecordExtras, ReminderSettings, TeamBallots, ReleaseResults, MyTournamentBallots } from './CoachTools';
import { AuthPage, AuthProvider, authConfigured, hatCards, isStudentAccount, useAuth, type Role } from './auth';
import { addMyRole } from './teamApi';
import { CalendarLink, CalendarView, pendingRegistration, RegistrationNotice, useCalendarRoute, useRegistrationLanding, type CalendarExit } from './Calendar';
import { PublicResultsView, schoolHref, studentHref, usePublicRoute } from './PublicResults';
import { ResultsPrivacy } from './ResultsPrivacy';
import { LiveMyGrowth, LiveStudentGrowth } from './LiveGrowth';
import { PlanGate, RisingTeamsWithPlan } from './CoachPlan';
import { RisingTeams } from './RisingTeams';
import { CoachTeam, StudentTeamPractice } from './Team';
import { CoachEncore, StudentEncore } from './Encore';
import { FollowView, useFollowRoute } from './Follow';
import { FeedbackView, useFeedbackRoute } from './Feedback';
import { OpenBallotView, useOpenBallotRoute } from './OpenBallot';
import { JudgeGuideView, judgeGuideHref, useJudgeGuideRoute } from './JudgeGuide';
import { TeamLeaderboard, TeamStatsView } from './TeamStats';
import { CoachPracticeCalendar, StudentPracticeSignup } from './PracticeCalendar';
import { TeamCompare } from './TeamCompare';
import { AlertSettingsPanel, DirectorAlerts } from './Alerts';
import { CoachJudgesPanel, DirectorCoachJudges, JudgeLinkView, useJudgeLinkRoute } from './CoachJudges';

type Page = 'auth' | 'signin' | 'student' | 'judge' | 'coach' | 'director' | 'components' | 'styles' | 'states';

const NavigationContext = createContext<(page: Page) => void>(() => undefined);

const rolePages: { id: Page; label: string; icon: IconName }[] = [
  { id: 'auth', label: 'Sign in', icon: 'lock' },
  { id: 'signin', label: 'Choose role', icon: 'users' },
  { id: 'student', label: 'Student', icon: 'growth' },
  { id: 'judge', label: 'Judge', icon: 'ballot' },
  { id: 'coach', label: 'Coach', icon: 'users' },
  { id: 'director', label: 'Director', icon: 'settings' },
];

const utilityPages: { id: Page; label: string; description: string }[] = [
  { id: 'components', label: 'Components', description: 'Reusable UI inventory' },
  { id: 'styles', label: 'Styles', description: 'Tokens and typography' },
  { id: 'states', label: 'System states', description: 'Offline, error, and loading' },
];

function PrototypeNav({ page, setPage, dark, setDark }: { page: Page; setPage: (p: Page) => void; dark: boolean; setDark: (v: boolean) => void }) {
  const [moreOpen, setMoreOpen] = useState(false);
  const utilityPage = utilityPages.find(item => item.id === page);
  return <nav className="prototype-nav" aria-label="Orator demo">
    <div className="preview-brand"><span role="img" aria-label="Orator"><OratorMark size={17}/>rator</span><small>Interactive preview</small></div>
    <nav className="preview-roles" aria-label="Preview a role">{rolePages.map(item =>
      <button key={item.id} className={page === item.id ? 'active' : ''} onClick={() => { setPage(item.id); setMoreOpen(false); }}><Icon name={item.icon} size={15}/><span>{item.label}</span></button>
    )}</nav>
    <div className="preview-actions">
      <div className="preview-more"><button className={utilityPage ? 'active' : ''} aria-label={utilityPage?.label || 'More pages'} aria-expanded={moreOpen} onClick={() => setMoreOpen(!moreOpen)}><Icon name="menu" size={16}/><span>{utilityPage?.label || 'More'}</span><Icon name="chevron" size={14}/></button>
        {moreOpen && <div className="preview-menu"><span>Prototype resources</span>{utilityPages.map(item => <button key={item.id} className={page === item.id ? 'active' : ''} onClick={() => { setPage(item.id); setMoreOpen(false); }}><strong>{item.label}</strong><small>{item.description}</small></button>)}</div>}
      </div>
      <button className="theme-button" aria-label="Toggle light or dark theme" onClick={() => setDark(!dark)}><Icon name={dark ? 'sun' : 'moon'}/></button>
    </div>
  </nav>;
}

const WORKSPACE_KEY = 'orator-workspace:';
const rememberWorkspace = (userId: string, role: Role) => { try { localStorage.setItem(WORKSPACE_KEY + userId, role); } catch { /* storage off */ } };
/** Where a signed-in user lands: the workspace they used last on this device, else coach, director, judge, student. */
function homeWorkspace(profile: { id: string; roles: Role[] }): Role {
  let last = '';
  try { last = localStorage.getItem(WORKSPACE_KEY + profile.id) ?? ''; } catch { /* storage off */ }
  if (profile.roles.includes(last as Role)) return last as Role;
  return (['coach', 'director', 'judge', 'student'] as Role[]).find(role => profile.roles.includes(role)) ?? 'student';
}

/** Staff add a hat they don't have yet (coach, judge or director). */
function AddHat({ onAdded }: { onAdded: (role: Role) => void }) {
  const { profile, reloadProfile } = useAuth();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  if (!profile || isStudentAccount(profile.roles)) return null;
  const missing = hatCards.filter(hat => !profile.roles.includes(hat.id));
  if (missing.length === 0) return null;
  const add = async (role: Exclude<Role, 'student'>) => {
    setError('');
    try { await addMyRole(role); await reloadProfile(); setOpen(false); onAdded(role); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Couldn’t add that.'); }
  };
  return <div className="preview-more add-hat"><button aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="plus" size={15}/><span>Add a hat</span></button>
    {open && <div className="preview-menu"><span>Also work as</span>{missing.map(hat => <button key={hat.id} onClick={() => add(hat.id)}><strong>{hat.title}</strong><small>{hat.description}</small></button>)}{error && <small role="alert">{error}</small>}</div>}
  </div>;
}

/** Top bar for signed-in users: only the workspaces their account has, plus sign out. */
function AccountNav({ page, setPage, onHatAdded, dark, setDark }: { page: Page; setPage: (p: Page) => void; onHatAdded: (role: Role) => void; dark: boolean; setDark: (v: boolean) => void }) {
  const { profile, signOut } = useAuth();
  if (!profile) return null;
  const mine = rolePages.filter(item => profile.roles.includes(item.id as Role));
  return <nav className="prototype-nav account-nav" aria-label="Your account">
    <div className="preview-brand"><span role="img" aria-label="Orator"><OratorMark size={17}/>rator</span></div>
    <nav className="preview-roles" aria-label="Your workspaces">{mine.length > 1 && mine.map(item =>
      <button key={item.id} className={page === item.id ? 'active' : ''} aria-current={page === item.id ? 'page' : undefined} onClick={() => setPage(item.id)}><Icon name={item.icon} size={15}/><span>{item.label}</span></button>
    )}<AddHat onAdded={onHatAdded}/></nav>
    <div className="preview-actions">
      <span className="account-name"><Avatar initials={profile.initials} size="sm"/><span>{profile.name}</span></span>
      {profile.roles.includes('director') && <a className="account-signout account-feedback" href="#/feedback">Judge feedback</a>}
      <a className="account-signout account-feedback" href="#/open">Open ballot</a>
      <button className="account-signout" onClick={signOut}>Sign out</button>
      <button className="theme-button" aria-label="Toggle light or dark theme" onClick={() => setDark(!dark)}><Icon name={dark ? 'sun' : 'moon'}/></button>
    </div>
  </nav>;
}

function MobileHeader({ title, subtitle, back, initials = 'JL' }: { title: string; subtitle?: string; back?: boolean; initials?: string }) {
  const navigate = useContext(NavigationContext);
  return <header className="mobile-header">
    <button className="icon-button" aria-label={back ? 'Go back' : 'Choose workspace'} onClick={() => back ? window.history.back() : navigate('signin')}><Icon name={back ? 'chevron' : 'menu'}/></button>
    <div className="mobile-title"><strong>{title}</strong>{subtitle && <span>{subtitle}</span>}</div>
    <Avatar initials={initials} size="sm"/>
  </header>;
}

function Rating({ value, setValue }: { value: number; setValue: (n: number) => void }) {
  return <div className="rating" aria-label="Rating from 1 to 5">{[1,2,3,4,5].map(n =>
    <button key={n} onClick={() => setValue(n)} className={n === value ? 'selected' : ''} aria-label={`Rate ${n}`}>{n}</button>
  )}</div>;
}

function BallotPage({ room }: { room?: BallotRoom }) {
  const { recordRoomResults } = useStore();
  return <MobileFrame>
    <MobileHeader title="Judge Leather" subtitle={room?.key.tournament ?? 'Larkspur Invitational'}/>
    <JudgeBallot key={room?.sectionId ?? 'sample'} room={room} onSubmitted={room ? rows => recordRoomResults(room.sectionId, rows) : undefined}/>
  </MobileFrame>;
}

function MobileFrame({ children }: { children: ReactNode }) {
  return <div className="mobile-stage"><div className="phone-frame">{children}</div></div>;
}

const rounds = [
  { round: 1, time: 'Completed · 8:00 AM', locked: true, chips: ['submitted','submitted','submitted','submitted','submitted','submitted'] },
  { round: 2, time: 'In progress · 9:30 AM', locked: false, chips: ['submitted','submitted','draft','submitted','missing','draft'] },
  { round: 3, time: 'Starts at 11:00 AM', locked: false, chips: ['missing','missing','missing','missing','missing','missing'] },
  { round: 4, time: 'Starts at 1:30 PM', locked: false, chips: ['missing','missing','missing','missing','missing','missing'] },
];

function RoundsPage({ director = false }: { director?: boolean }) {
  const [expanded, setExpanded] = useState(1);
  const navigate = useContext(NavigationContext);
  return <MobileFrame><MobileHeader title={director ? 'Round control' : 'My ballots'} subtitle={director ? 'Larkspur Invitational' : 'Saturday, Oct 19'} initials={director ? 'DD' : 'JL'}/>
    <div className="mobile-page">
      <div className="page-lead"><div><span className="eyebrow">Varsity Informative</span><h1>Four prelim rounds</h1></div><Badge tone="success" icon="check">On track</Badge></div>
      <div className="completion-card"><div className="ring">8<span>/24</span></div><div><strong>Ballots complete</strong><p>2 drafts need your attention</p></div></div>
      <div className="round-list">{rounds.map((item, idx) => <article className={`round-card ${item.locked ? 'locked' : ''}`} key={item.round}>
        <button className="round-head" onClick={() => setExpanded(expanded === idx ? -1 : idx)}>
          <span><span className="round-number">{item.locked ? <Icon name="lock" size={16}/> : item.round}</span><span><strong>Round {item.round}</strong><small>{item.time}</small></span></span>
          <Icon name="chevron"/>
        </button>
        {expanded === idx && <div className="round-body">
          <div className="competitor-grid">{item.chips.map((status, i) => <div className={`competitor ${status}`} key={i}><span>C{i+1}</span><small>{status}</small></div>)}</div>
          {item.locked ? <div className="locked-note"><Icon name="lock"/><span><strong>Round closed</strong><small>Ballots locked by director at 9:20 AM</small></span></div> :
            <Button variant="secondary" icon="edit" className="full" onClick={() => navigate('judge')}>Edit round ballots</Button>}
        </div>}
      </article>)}</div>
    </div>
    {!director && <MobileTab active="ballots"/>}
  </MobileFrame>;
}

function MobileTab({ active }: { active: string }) {
  const navigate = useContext(NavigationContext);
  return <nav className="mobile-tab"><button onClick={() => navigate('judge')}><Icon name="home"/><span>Home</span></button><button className={active === 'ballots' ? 'active' : ''} onClick={() => navigate('judge')}><Icon name="ballot"/><span>Ballots</span></button><button onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}><Icon name="clock"/><span>Schedule</span></button></nav>;
}

type Persona = 'student' | 'judge' | 'coach' | 'director';

/** "Good afternoon, Logan" for signed-in users; the demo keeps its sample persona. */
function useGreeting(sampleName: string) {
  const { profile } = useAuth();
  const hour = new Date().getHours();
  const part = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
  return `Good ${profile ? part : 'morning'}, ${profile ? profile.name.split(' ')[0] : sampleName}`;
}

const personaDetails: Record<Persona, { name: string; detail: string; initials: string }> = {
  student: { name: 'Maya Rodriguez', detail: 'Student · Wrenfield HS', initials: 'MR' },
  judge: { name: 'Judge Leather', detail: 'Community judge', initials: 'JL' },
  coach: { name: 'Erin Johnson', detail: 'Head coach · Wrenfield HS', initials: 'EJ' },
  director: { name: 'Dan Miller', detail: 'Tournament director', initials: 'DD' },
};

const sidebarItems: Record<Persona, [IconName, string][]> = {
  student: [['home','Overview'],['sparkle','Practice'],['archive','Past ballots'],['bell','Alerts']],
  judge: [['home','Overview'],['ballot','Ballots'],['archive','Archive'],['bell','Alerts']],
  coach: [['home','Overview'],['users','Entries'],['sparkle','Practice'],['growth','Analytics'],['archive','Past ballots'],['bell','Alerts']],
  director: [['home','Overview'],['settings','Tournament setup']],
};

/** Signed in, only pages backed by real data are listed. */
const liveSidebarItems: Record<Persona, [IconName, string][]> = {
  student: [['home','Overview'],['sparkle','Practice'],['bell','Alerts']],
  judge: [['home','Overview'],['bell','Alerts']],
  coach: [['home','Overview'],['users','Entries'],['sparkle','Practice'],['bell','Alerts']],
  director: [['settings','Tournament setup']],
};

/** Shown in place of a page until the director has approved this person. */
function AccessWait({ role, what }: { role: 'coach' | 'student' | 'judge'; what: string }) {
  const { state } = useAccess(role);
  return <section className="panel access-wait"><Icon name="lock"/><div><strong>{what} once the director approves you</strong><small>{state === 'pending' ? 'Your request is with the director.' : state === 'declined' ? 'The director declined your request. Contact them if that’s a mistake.' : state === 'loading' ? 'Loading…' : 'Ask to join a tournament using the form at the top of this page.'}</small></div></section>;
}

/** The students on a team, each with the events they're entered in. */
const teamStudents = (entries: { student: string; eventId: string }[]) => [...entries.reduce((map, entry) => map.set(entry.student, [...(map.get(entry.student) ?? []), entry.eventId]), new Map<string, string[]>())].map(([name, events]) => ({ name, events })).sort((a, b) => a.name.localeCompare(b.name));

/** The Practice page for a coach: the demo team, or the school the director approved them for. */
function CoachPracticeSection({ bare = false }: { bare?: boolean }) {
  const { entries } = useStore();
  const { state, membership } = useAccess('coach');
  const school = state === 'demo' ? 'Wrenfield High' : state === 'approved' && membership ? membership.school : null;
  const entered = school ? teamStudents(entries.filter(entry => sameSchool(entry.school, school))) : [];
  // Signed in, practice goals live on the coach's season team, so they work before any tournament.
  const practice = state !== 'demo' ? <CoachTeam entryStudents={entered} tournamentSchool={school ?? ''} fallback={school ? <CoachPractice school={school} students={entered}/> : null}/>
    : <CoachPractice school={school!} students={entered}/>;
  return bare ? practice : <div className="role-dashboard">{practice}</div>;
}

/** The Practice page for a student: Maya in the demo, or the name and school they joined with. */
function StudentPracticeSection({ bare = false }: { bare?: boolean }) {
  const { state, membership } = useAccess('student');
  const who = state === 'demo' ? { name: 'Maya Rodriguez', school: 'Wrenfield High' } : state === 'approved' && membership ? { name: membership.rosterName || membership.name, school: membership.school } : null;
  const practice = state !== 'demo' ? <StudentTeamPractice tournamentStudent={who}/> : <StudentPractice student={who!.name} school={who!.school}/>;
  return bare ? practice : <div className="role-dashboard">{practice}</div>;
}

/** The coach's entries: the demo team, or the school the director approved them for. */
function CoachEntries({ onBack, importing = false }: { onBack?: () => void; importing?: boolean }) {
  const { state, membership } = useAccess('coach');
  const school = state === 'demo' ? 'Wrenfield High' : state === 'approved' && membership ? membership.school : null;
  if (school && importing) return <EntryImport school={school} onDone={onBack ?? (() => undefined)}/>;
  if (school) return <><TeamEntries school={school} onBack={onBack}/><CoachDrops school={school}/><CoachEntryForm school={school}/><CoachJudgesPanel school={school}/><TeamInvoice school={school}/></>;
  return <section className="panel access-wait"><Icon name="lock"/><div><strong>Entries open once the director approves you</strong><small>{state === 'none' ? 'Ask to join a tournament using the form at the top of this page.' : state === 'pending' ? 'Your request is with the director.' : state === 'declined' ? 'Your request was declined.' : 'Checking your access…'}</small></div>{onBack && <Button variant="secondary" icon="arrow" onClick={onBack}>Back to overview</Button>}</section>;
}

const hatIcon: Record<Role, IconName> = { coach: 'users', judge: 'ballot', director: 'settings', student: 'growth' };
const hatLabel: Record<Role, string> = { coach: 'Coach', judge: 'Judge', director: 'Director', student: 'Student' };

/** A hero's key facts as short labeled pairs, instead of one long line joined by dots. Empty values are left out. */
function HeroFacts({ facts }: { facts: [string, ReactNode][] }) {
  return <dl className="hero-facts">{facts.filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

function DesktopShell({ active, children, title, subtitle, persona = 'coach' }: { active: string; children: ReactNode; title: string; subtitle: string; persona?: Persona }) {
  const [section, setSection] = useState(active);
  const [headerPanel, setHeaderPanel] = useState<'search' | 'help' | null>(null);
  const [helpModal, setHelpModal] = useState<HelpKind | null>(null);
  const [reporting, setReporting] = useState(false);
  const navigate = useContext(NavigationContext);
  const { profile: account } = useAuth();
  // Staff switch hats here: the signed-in account's, or coach and judge in the demo.
  const hats: Role[] = account ? account.roles.filter(role => role !== 'student') : persona === 'coach' || persona === 'judge' ? ['coach', 'judge'] : [];
  const { tournament, syncError, clearSyncError, live, scheduleChanges } = useStore();
  // Coaches, judges, and students see what the director moved after publishing, until they dismiss it.
  // Coaches also hear when entries open or close. "Got it" is remembered on this device.
  const seenKey = `orator-seen-update-${persona}`;
  const [seenChange, setSeenChange] = useState(() => { try { return localStorage.getItem(seenKey) ?? ''; } catch { return ''; } });
  const dismiss = (id: string) => { setSeenChange(id); try { localStorage.setItem(seenKey, id); } catch { /* storage off */ } };
  const visibleChanges = persona === 'director' ? [] : scheduleChanges.filter(change => (change.kind ?? 'schedule') === 'entries' ? persona === 'coach' && tournament.status === 'registration' : tournament.status !== 'registration');
  const freshChanges = (seenAt => seenAt === -1 ? visibleChanges : visibleChanges.slice(0, seenAt))(visibleChanges.findIndex(change => change.id === seenChange));
  const updateTitle = freshChanges.every(change => (change.kind ?? 'schedule') === 'schedule') ? 'Schedule updated' : freshChanges.every(change => change.kind === 'entries') ? 'Entries update' : 'Updates from the director';
  const profile = account ? { name: account.name, detail: account.school || `${persona[0].toUpperCase()}${persona.slice(1)}`, initials: account.initials } : personaDetails[persona];
  const showingPrimary = section === active;
  const items = live ? liveSidebarItems[persona] : sidebarItems[persona];
  const sectionSubtitles: Record<string,string> = {
    Overview: 'A live view of today’s tournament activity.',
    Entries: 'Manage students, judges, events, and registration status.',
    Ballots: 'Review assignments, drafts, submissions, and feedback.',
    Analytics: 'Track performance, feedback quality, and tournament trends.',
    Archive: 'Find historical ballots, tournaments, and downloadable records.',
    'Past ballots': persona === 'student' ? 'Your ballots from finished tournaments. Only you and your coach can see them.' : 'Every ballot your team has received at finished tournaments.',
    'Tournament setup': 'Configure events, rounds, rooms, criteria, and permissions.',
    Alerts: 'Get your rooms, ballots, and schedule changes by text or email.',
    Practice: persona === 'student' ? 'What your coach wants you to work on. Tick goals off as you get them.' : 'Set practice goals for each student. They see them on their own Practice tab.',
  };
  return <div className="desktop-shell"><ErrorArea role={persona} area={showingPrimary ? active : section}/>
    <aside className="sidebar" aria-label="Workspace menu"><Logo/><TournamentSwitcher/>
      {hats.length > 1 && hats.includes(persona as Role) && <div className="role-switcher"><span>Working as</span><div>{hats.map(hat => <button key={hat} className={persona === hat ? 'active' : ''} aria-pressed={persona === hat} onClick={() => navigate(hat)}><Icon name={hatIcon[hat]} size={15}/> {hatLabel[hat]}</button>)}</div><small>Switch hats without signing out</small></div>}
      <span className="sidebar-section-label">{hatLabel[persona]} workspace</span>
      <nav>
        {items.map(([icon,label]) =>
          <button key={label} className={section === label ? 'active' : ''} onClick={() => setSection(label)}><Icon name={icon}/><span>{label}</span></button>)}
      </nav>
      <div className="sidebar-bottom"><div className="save-chip"><Icon name="check"/> All changes saved</div><button className="profile" onClick={() => navigate('signin')}><Avatar initials={profile.initials}/><span><strong>{profile.name}</strong><small>{profile.detail}</small></span><Icon name="chevron" size={15}/></button></div>
    </aside>
    <main id="main" className="desktop-main"><header className="desktop-header"><div><span className="workspace-context">{hatLabel[persona]} <Icon name="arrow" size={12}/> {showingPrimary ? active : section}</span><h1>{showingPrimary ? title : section}</h1><p>{showingPrimary ? subtitle : sectionSubtitles[section]}</p></div><div className="header-actions"><button className="header-tool report-tool" aria-label="Report a problem" onClick={() => setReporting(true)}><Icon name="warning"/><span>Report a problem</span></button><button className="header-tool" aria-label="Help" aria-expanded={headerPanel === 'help'} onClick={() => setHeaderPanel(headerPanel === 'help' ? null : 'help')}><Icon name="info"/><span>Help</span></button></div>{headerPanel === 'search' && <div className="header-popover"><label className="search-box"><Icon name="search"/><input autoFocus placeholder="Search this workspace"/></label><span>Try a student, event, ballot, or tournament.</span></div>}{headerPanel === 'help' && <div className="header-popover help-popover"><strong>How can we help?</strong><button onClick={() => { setHeaderPanel(null); setHelpModal('guide'); }}><Icon name="file"/> View quick-start guide</button><button onClick={() => { setHeaderPanel(null); setHelpModal('support'); }}><Icon name="comment"/> Report an issue to the tab room</button></div>}</header>
      <nav className="mobile-workspace-nav" aria-label={`${persona} workspace navigation`}>{items.map(([icon,label]) => <button key={label} className={section === label ? 'active' : ''} onClick={() => setSection(label)}><Icon name={icon}/><span>{label}</span></button>)}{(persona === 'coach' || persona === 'judge') && <button onClick={() => navigate(persona === 'coach' ? 'judge' : 'coach')}><Icon name={persona === 'coach' ? 'ballot' : 'users'}/><span>Switch to {persona === 'coach' ? 'Judge' : 'Coach'}</span></button>}</nav>
      {freshChanges.length > 0 && <div className="schedule-updated" role="status"><Icon name="bell" size={16}/><div><strong>{updateTitle}</strong><ul>{freshChanges.slice(0, 3).map(change => <li key={change.id}><time>{change.time}</time> {change.text}</li>)}</ul>{freshChanges.length > 3 && <small>and {freshChanges.length - 3} more</small>}</div><button onClick={() => dismiss(freshChanges[0].id)}>Got it</button></div>}
      {syncError && <div className="sync-error" role="alert"><Icon name="warning" size={16}/><span>{syncError}</span><button onClick={clearSyncError}>Dismiss</button></div>}
      
      {live && persona !== 'director' && <div className="access-slot"><JoinTournament role={persona}/></div>}
      {persona === 'coach' && showingPrimary && <div className="access-slot coach-calendar-link"><CalendarLink/></div>}
      {showingPrimary ? children : persona === 'coach' && section === 'Entries' ? <div className="role-dashboard"><CoachEntries/></div> : section === 'Practice' ? (persona === 'student' ? <StudentPracticeSection/> : <CoachPracticeSection/>) : section === 'Alerts' && persona !== 'director' ? <div className="role-dashboard"><AlertSettingsPanel role={persona}/></div> : section === 'Past ballots' ? <PastBallots student={persona === 'student' ? 'Maya Rodriguez' : undefined}/> : <SidebarTopicView topic={section} persona={persona} primary={active} onOpenPrimary={() => setSection(active)}/>}</main>
    {helpModal && <HelpModal kind={helpModal} persona={persona} reporter={profile.name} onClose={() => setHelpModal(null)}/>}
    {reporting && <ReportIssueModal reporter={profile.name} role={persona} onClose={() => setReporting(false)}/>}
  </div>;
}

const topicContent: Record<string, { eyebrow: string; title: string; description: string; metrics: [string,string,string,IconName][]; rows: [string,string,string][] }> = {
  Overview: { eyebrow: 'Live tournament', title: 'Everything is on track', description: 'Monitor rounds, rooms, entries, and ballots from one place.', metrics: [['Round','2 of 4','In progress','clock'],['Entries','184','6 events','users'],['Ballots','68%','Submitted','ballot'],['Conflicts','2','Need review','warning']], rows: [['Varsity Informative','Round 2 · 12 ballots','On time'],['Original Oratory','Round 2 · 10 ballots','On time'],['Poetry Interpretation','Round 1 · 2 missing','Review']] },
  Entries: { eyebrow: 'Registration', title: 'Entries and participants', description: 'Search and manage every student, judge, and event registration.', metrics: [['Students','126','4 waitlisted','users'],['Judges','42','39 confirmed','users'],['Schools','18','All checked in','home'],['Imports','12','Ready to review','upload']], rows: [['Maya Rodriguez','Wrenfield HS · Informative','Confirmed'],['Eli Thompson','Wrenfield HS · Extemp','Confirmed'],['Nora Patel','Wrenfield HS · Oratory','Needs form']] },
  Ballots: { eyebrow: 'Ballot control', title: 'Ballots without the paper chase', description: 'Open, review, edit, and follow up on every tournament ballot.', metrics: [['Submitted','82','68% complete','check'],['Drafts','11','Autosaved','edit'],['Missing','4','Need attention','warning'],['Speakers','24','Scored today','users']], rows: [['Round 2 · Informative','Judge Leather · 6 competitors','Open ballot'],['Round 2 · Extemp','Maria Chen · Draft saved','Continue'],['Round 1 · Poetry','David Ross · Submitted','View feedback']] },
  Analytics: { eyebrow: 'Performance', title: 'Trends that lead to better coaching', description: 'Compare event performance across tournaments.', metrics: [['Finals breaks','14','This season','sparkle'],['Avg. rating','43.0','Out of 50','growth'],['Avg. rank','2.6','Last tournament','growth'],['Top event','Informative','4 finals breaks','ballot']], rows: [['Delivery','Average 9.0 of 10','Strongest'],['Organization','Average 8.2 of 10','Improving'],['Thesis','Average 7.4 of 10','Coach next']] },
  Archive: { eyebrow: 'Records', title: 'Every result, ready when you need it', description: 'Search completed tournaments, ballots, and exported records.', metrics: [['Ballots','1,248','Since 2023','archive'],['Tournaments','26','12 wins','ballot'],['Students','84','Historical','users'],['Exports','18','PDF & CSV','download']], rows: [['Halden West Classic','Oct 12 · 48 ballots','Download'],['Brightwater Invitational','Oct 5 · 52 ballots','Open'],['Ashgrove Open','Sep 28 · 44 ballots','Open']] },
  'Tournament setup': { eyebrow: 'Configuration', title: 'Tournament setup', description: 'Keep events, rooms, rounds, and permissions ready for competition.', metrics: [['Events','10','8 complete','ballot'],['Rooms','24','All assigned','home'],['Rounds','4','Published','clock'],['Criteria','4/10','Needs work','settings']], rows: [['Tournament details','Dates, location, contact','Complete'],['Ballot criteria','4 of 10 events configured','Continue setup'],['Judge permissions','42 judges invited','Complete']] },
};

const personaArchives: Partial<Record<Persona, typeof topicContent.Archive>> = {
  student: { eyebrow: 'My history', title: 'Your previous tournaments', description: 'Revisit your ballots, rankings, and feedback from every competition.', metrics: [['Tournaments','8','This season','archive'],['Ballots','32','All available','ballot'],['Finals','6','Personal best','sparkle'],['Feedback','94','Judge comments','comment']], rows: [['Halden West Classic','Informative · 3rd place · Oct 12','View ballots'],['Brightwater Invitational','Informative · 2nd place · Oct 5','View feedback'],['Ashgrove Open','Informative · 1st place · Sep 28','View results']] },
  judge: { eyebrow: 'Judging history', title: 'Tournaments you judged', description: 'Review your submitted ballots and assignments from previous tournaments.', metrics: [['Tournaments','12','This season','archive'],['Ballots','86','Submitted','ballot'],['Events','7','Judged','sparkle'],['On time','98%','Submission rate','check']], rows: [['Halden West Classic','18 ballots · Informative & Extemp','View ballots'],['Brightwater Invitational','16 ballots · Oratory & Poetry','View ballots'],['Ashgrove Open','20 ballots · Informative','View summary']] },
  coach: { eyebrow: 'Team history', title: 'Wrenfield Speech tournament archive', description: 'Find team ballots, results, and exports from every previous tournament.', metrics: [['Tournaments','26','Since 2023','archive'],['Team ballots','1,248','Searchable','ballot'],['Students','84','Historical records','users'],['Team wins','12','Across all events','sparkle']], rows: [['Halden West Classic','18 students · 48 ballots · Oct 12','Download team file'],['Brightwater Invitational','16 students · 52 ballots · Oct 5','Open results'],['Ashgrove Open','14 students · 44 ballots · Sep 28','Open results']] },
};

function SidebarTopicView({ topic, persona, primary, onOpenPrimary }: { topic: string; persona: Persona; primary: string; onOpenPrimary: () => void }) {
  const data = topic === 'Archive' && personaArchives[persona] ? personaArchives[persona]! : topicContent[topic] || topicContent.Overview;
  const [search, setSearch] = useState('');
  const [selectedRecord, setSelectedRecord] = useState<[string,string,string] | null>(null);
  const rows = data.rows.filter(row => row.join(' ').toLowerCase().includes(search.toLowerCase()));
  return <div className="topic-page">
    <section className="topic-hero"><div><span className="eyebrow">{data.eyebrow}</span><h2>{data.title}</h2><p>{data.description}</p></div>{topic === 'Archive' ? <Button icon="download" onClick={() => downloadText(`orator-${persona}-archive.csv`, ['Record,Detail,Status', ...data.rows.map(row => row.map(cell => `"${cell.replace(/"/g, '""')}"`).join(','))].join('\n'))}>Export records</Button>
      : <Button icon="arrow" onClick={onOpenPrimary}>{persona === 'director' ? 'Go to my tournament' : persona === 'judge' ? 'Go to my rooms' : persona === 'coach' ? 'Go to team overview' : `Go to ${primary.toLowerCase()}`}</Button>}</section>
    <div className="metric-grid">{data.metrics.map(([label,value,note,icon]) => <Metric key={label} label={label} value={value} note={note} icon={icon}/>)}</div>
    <section className="panel topic-panel"><div className="panel-head"><div><h2>{topic === 'Overview' ? 'Live event status' : topic}</h2><p>Larkspur Invitational · Updated just now</p></div><label className="search-box"><Icon name="search"/><input value={search} onChange={e => setSearch(e.target.value)} placeholder={`Search ${topic.toLowerCase()}`}/></label></div>
      <div className="topic-list">{rows.map(([name,detail,status]) => <button className="topic-row" key={name} onClick={() => setSelectedRecord([name,detail,status])}><span className="topic-row-icon"><Icon name={topic === 'Entries' ? 'users' : topic === 'Ballots' ? 'ballot' : topic === 'Analytics' ? 'growth' : topic === 'Archive' ? 'archive' : 'settings'}/></span><span><strong>{name}</strong><small>{detail}</small></span><Badge tone={status.includes('missing') || status.includes('Needs') ? 'warning' : 'success'}>{status}</Badge><Icon name="arrow"/></button>)}</div>
      {selectedRecord && <div className="topic-record"><span className="topic-row-icon"><Icon name={topic === 'Archive' ? 'archive' : topic === 'Ballots' ? 'ballot' : 'info'}/></span><div><span className="eyebrow">Selected record</span><strong>{selectedRecord[0]}</strong><p>{selectedRecord[1]}</p></div><Badge tone="success">{selectedRecord[2]}</Badge><Button variant="secondary" icon={topic === 'Archive' ? 'download' : 'edit'} onClick={() => setSelectedRecord(null)}>{topic === 'Archive' ? 'Download record' : 'Done'}</Button></div>}
    </section>
    <div className="desktop-hint"><Icon name="info"/><span>This {topic.toLowerCase()} view is tailored for the {persona} workspace. Use the sidebar to explore another topic.</span></div>
  </div>;
}

function SignInPage() {
  const navigate = useContext(NavigationContext);
  const { profile } = useAuth();
  const [selected, setSelected] = useState<Persona>(profile ? profile.roles[0] : 'coach');
  const destination: Record<Persona, Page> = { student: 'student', judge: 'judge', coach: 'coach', director: 'director' };
  const roles: { id: Persona; icon: IconName; title: string; description: string; name: string; detail: string }[] = [
    { id: 'student', icon: 'growth', title: 'Student', description: 'Rounds, results, feedback, and growth.', name: 'Maya Rodriguez', detail: 'Wrenfield High School' },
    { id: 'judge', icon: 'ballot', title: 'Judge', description: 'Assignments, ballots, and preferences.', name: 'Judge Leather', detail: 'Community judge' },
    { id: 'coach', icon: 'users', title: 'Coach', description: 'Entries, analytics, and team records.', name: 'Erin Johnson', detail: 'Wrenfield High School' },
    { id: 'director', icon: 'settings', title: 'Director', description: 'Tournament setup and operations.', name: 'Dan Miller', detail: 'Larkspur Invitational' },
  ].filter(role => !profile || profile.roles.includes(role.id as Role)).map(role => profile ? { ...role, name: profile.name, detail: profile.school || profile.email } : role) as { id: Persona; icon: IconName; title: string; description: string; name: string; detail: string }[];
  const selectedRole = roles.find(role => role.id === selected)!;
  return <div className="signin-page">
    <header className="signin-header"><Logo/>{!profile && <div><Badge tone="success" icon="check">Demo accounts ready</Badge></div>}</header>
    <main id="main" className="signin-main">
      <section className="signin-intro"><Badge tone="info" icon="sparkle">One account, every tournament role</Badge><h1>How are you joining today?</h1><p>Choose a role to enter the right workspace. You can switch roles later without signing out.</p></section>
      <div className="role-card-grid">{roles.map(role => <button key={role.id} className={`signin-role-card ${selected === role.id ? 'selected' : ''}`} onClick={() => setSelected(role.id)}>
        <span className="signin-role-icon"><Icon name={role.icon} size={24}/></span><span className="role-check">{selected === role.id && <Icon name="check" size={15}/>}</span><strong>{role.title}</strong><p>{role.description}</p><div><Avatar initials={role.name.split(' ').map(part => part[0]).join('').slice(0,2)} size="sm"/><span><strong>{role.name}</strong><small>{role.detail}</small></span></div>
      </button>)}</div>
      {!profile && <section className="multi-role-callout"><span className="multi-role-icon"><Icon name="users" size={25}/></span><div><Badge tone="success" icon="check">Coach + Judge account</Badge><h2>Wearing more than one hat?</h2><p>Erin can coach her team and judge a round at the same tournament. Orator keeps both workspaces separate and lets her switch in one click.</p><div className="mini-role-switch"><span className="active"><Icon name="users"/> Coach workspace</span><Icon name="arrow"/><span><Icon name="ballot"/> Judge workspace</span></div></div></section>}
      <div className="signin-action"><div><span>Continuing as</span><strong>{selectedRole.name} · {selectedRole.title}</strong></div><Button icon="arrow" onClick={() => navigate(destination[selected])}>Continue to {selectedRole.title}</Button></div>
      <p className="signin-security"><Icon name="lock" size={14}/> Your school and tournament permissions determine what you can access.</p>
    </main>
  </div>;
}

function DirectorPage() {
  const [view, setView] = useState<'setup' | 'people' | 'results' | 'ballots' | 'checkin' | 'issues' | 'rounds' | 'alerts' | 'print' | 'tabsheet'>('setup');
  const store = useStore();
  const openIssues = store.issues.filter(issue => issue.status === 'open').length;
  const waiting = store.members.filter(member => member.status === 'pending').length;
  const needsTournament = store.live && store.liveState === 'ready' && !store.isDirector;
  const titles = { setup: ['Tournament setup', 'Details, entries, judges, the schedule, and running the day.'], people: ['People', 'Approve the coaches, judges, and students who ask to join.'], results: ['Results', 'Who breaks to finals, final placings, and team points.'], print: ['Print', 'Postings, paper ballots, judge sheets and room signs from the schedule.'], ballots: ['Ballots', 'Every room’s ballot: what’s in, what’s missing, and tab-room entry of paper ballots.'], checkin: ['Check-in', 'See who has arrived and find any judge, room, or event.'], issues: ['Issues', 'Rooms still out, judges who haven’t started, app errors, and what people at the tournament have reported.'], rounds: ['Round management', 'Monitor ballot completion and make round-level corrections.'], alerts: ['Alerts', 'Send each round’s rooms by text and email, and see what was delivered.'], tabsheet: ['Tab sheet', 'Every contest’s ranks and scores as ballots arrive, current places, and the rooms still out.'] };
  return <DesktopShell active="Tournament setup" title={titles[view][0]} subtitle={titles[view][1]} persona="director">
    <div className="director-workspace"><ErrorArea sub={titles[view][0]}/><div className="role-tabs director-tabs"><button className={view === 'setup' ? 'active' : ''} onClick={() => setView('setup')}>Setup</button>{store.live && <button className={view === 'people' ? 'active' : ''} onClick={() => setView('people')}>People{waiting > 0 && <span className="tab-count">{waiting}</span>}</button>}<button className={view === 'results' ? 'active' : ''} onClick={() => setView('results')}>Results</button><button className={view === 'ballots' ? 'active' : ''} onClick={() => setView('ballots')}>Ballots</button><button className={view === 'tabsheet' ? 'active' : ''} onClick={() => setView('tabsheet')}>Tab sheet</button><button className={view === 'print' ? 'active' : ''} onClick={() => setView('print')}>Print</button><button className={view === 'checkin' ? 'active' : ''} onClick={() => setView('checkin')}>Check-in</button><button className={view === 'issues' ? 'active' : ''} onClick={() => setView('issues')}>Issues{openIssues > 0 && <span className="tab-count">{openIssues}</span>}</button><button className={view === 'alerts' ? 'active' : ''} onClick={() => setView('alerts')}>Alerts</button>{!store.live && <button className={view === 'rounds' ? 'active' : ''} onClick={() => setView('rounds')}>Mobile rounds</button>}</div>
    {store.live && store.liveState !== 'ready' ? <div className="issue-board"><section className="access-banner"><span className="spinner"/><div><strong>{store.liveState === 'failed' ? 'We couldn’t load your tournament. Check your connection and reload.' : 'Loading your tournament…'}</strong></div></section></div> : needsTournament ? <div className="issue-board"><CreateTournamentCard/></div> : view === 'people' ? <PeopleBoard/> : view === 'results' ? <ResultsBoard onOpenSetup={() => setView('setup')}/> : view === 'ballots' ? <BallotEntryBoard/> : view === 'tabsheet' ? <TabSheetBoard audience="director"/> : view === 'print' ? <PrintCenter/> : view === 'rounds' ? <div className="director-rounds"><RoundsPage director/></div> : view === 'checkin' ? <CheckInBoard/> : view === 'issues' ? <><div className="issue-board sb-wrap"><StatusBoard/></div><IssueBoard/></> : view === 'alerts' ? <div className="issue-board"><DirectorAlerts/></div> : <div className="setup-layout">
      <DirectorSetup judges={<JudgeAssignments/>}/>
      <SetupSummary/>
    </div>}
    </div>
  </DesktopShell>;
}

function JudgeAssignments() {
  const store = useStore();
  const judgePool = store.judges;
  const events = toPreferenceList(store.myPreferences);
  const codes = (judgeId: string, level: 'top' | 'avoid') => nsaaEvents.filter(event => preferenceFor(store.judgePreferences[judgeId], event.id) === level).map(event => eventCodes[event.id]).join(' · ') || '—';
  return <><div className="preferences-layout">
      <section className="preference-builder">
        <div className="builder-head"><div><h2>Judge Leather</h2><p>Community judge · finals preferences</p></div><Badge tone="success" icon="check">Preferences complete</Badge></div>
        <div className="preference-note"><Icon name="drag"/><span>Preferences decide which <strong>final</strong> a judge is given. Preliminary rooms are assigned without them.</span></div>
        <EventPreferences events={events} onChange={next => store.savePreferences(next.map(item => ({ id: item.id, level: item.level })))}/>
      </section>
      <section className="assignment-panel">
        <div className="assignment-head"><div><h2>How judges are assigned</h2><p>{judgePool.length} judges in the pool</p></div></div>
        <ul className="assign-rules"><li><strong>Preliminary rounds</strong><span>Any available judge, never with a speaker from their own school or a school they say they know. Preferences aren’t used.</span></li><li><strong>Finals</strong><span>By preference: top choices first, “prefer to avoid” last. Clean judges first among equals. Never the final of an event they judged in prelims, and never a finalist from a school they know.</span></li></ul>
        <div className="assignment-list pref-summary">{judgePool.map(judge => <div className="assignment-row" key={judge.id}><Avatar initials={judge.name.split(' ').map(part => part[0]).join('').slice(0, 2)} size="sm"/><span><strong>{judge.name}{judge.clean && <Badge tone="success" icon="check">Clean</Badge>}</strong><small>{judge.school || 'No school affiliation'}{judge.knows?.length ? ` · knows ${judge.knows.join(', ')}` : ''}</small></span><span className="pref-codes"><small>Top</small><b>{codes(judge.id, 'top')}</b><small>Avoid</small><b>{codes(judge.id, 'avoid')}</b></span></div>)}</div>
      </section>
    </div><DirectorCoachJudges/></>;
}

function CoachPage() {
  const greeting = useGreeting('Erin');
  const { profile: account } = useAuth();
  const teamName = account ? (account.school || 'Your team') : 'Wrenfield Speech';
  // Numbers a coach can act on, worked out from the team's entries and ballots rather than typed in.
  const coachStore = useStore();
  const coachAccess = useAccess('coach');
  const teamSchool = coachAccess.state === 'demo' ? 'Wrenfield High' : coachAccess.membership?.school ?? '';
  const teamEntries = coachStore.entries.filter(entry => sameSchool(entry.school, teamSchool));
  const teamStudents = [...new Set(teamEntries.map(entry => entry.student))];
  const multiEntered = teamStudents.filter(name => teamEntries.filter(entry => entry.student === name).length > 1).length;
  const totalFinals = Object.values(finalsBreaks).reduce((sum, count) => sum + count, 0);
  const finalists = Object.values(finalsBreaks).filter(count => count > 0).length;
  const lastMeet = pastBallots.filter(ballot => ballot.meetOrder === 4);
  const lastMeetRank = (lastMeet.reduce((sum, ballot) => sum + ballot.rank, 0) / lastMeet.length).toFixed(1);
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'team' | 'growth' | 'stats' | 'leaders' | 'compare' | 'ballots' | 'entries' | 'import' | 'student' | 'practice' | 'encore' | 'calendar' | 'tab'>('team');
  const [selectedStudent, setSelectedStudent] = useState('Maya Rodriguez');
  const ballots = [
    ['Maya Rodriguez','Judge Leather','Informative','Larkspur Invitational','1st','Oct 19'],
    ['Eli Thompson','Maria Chen','Extemp','Halden West Classic','3rd','Oct 12'],
    ['Maya Rodriguez','David Ross','Informative','Brightwater Invitational','2nd','Oct 05'],
    ['Nora Patel','Alyssa Ford','Original Oratory','Ashgrove Open','1st','Sep 28'],
  ].filter(row => row.join(' ').toLowerCase().includes(query.toLowerCase()));
  return <DesktopShell active="Overview" title={greeting} subtitle="Your team, ballots, and coaching priorities are ready." persona="coach">
    <div className="role-dashboard">
      <section className="role-hero coach-hero"><div><Badge tone="warning" icon="warning">3 items need attention</Badge><h2>{teamName} is on track</h2><HeroFacts facts={[['Tournament', coachStore.tournament.name], ['Now', 'Round 2 underway'], ['Team', `${teamStudents.length} students, ${teamEntries.length} entries`]]}/><div className="hero-actions"><Button icon="users" onClick={() => setView('entries')}>View team entries</Button><Button variant="secondary" icon="plus" onClick={() => setView('import')}>Add students</Button><a className="button button-secondary" href={schoolHref(account?.school || 'Wrenfield High')}><Icon name="growth"/><span>Season results</span></a></div></div><div className="hero-stat"><span>Finals breaks</span><strong>{totalFinals}</strong><small>this season · {finalists} of {teamGrowth.length} students</small></div></section>
      <div className="metric-grid"><Metric label="Students entered" value={String(teamStudents.length)} note={`${teamEntries.length} entries · ${multiEntered} in more than one event`} icon="users"/><Metric label="Average rank" value={lastMeetRank} note={`Last tournament · ${lastMeet.length} ballots`} icon="growth"/><Metric label="Ballots to review" value={String(pastBallots.length)} note="This season, under Past ballots" icon="ballot"/><Metric label="Next round" value="24m" note="Round 2 · 9:30" icon="clock"/></div>
      <div className="role-tabs"><button className={view === 'team' || view === 'entries' || view === 'import' ? 'active' : ''} onClick={() => setView('team')}>Team overview</button><button className={view === 'growth' ? 'active' : ''} onClick={() => setView('growth')}>Student growth</button><button className={view === 'stats' ? 'active' : ''} onClick={() => setView('stats')}>Team stats</button><button className={view === 'leaders' ? 'active' : ''} onClick={() => setView('leaders')}>Leaderboard</button><button className={view === 'compare' ? 'active' : ''} onClick={() => setView('compare')}>Compare teams</button><button className={view === 'calendar' ? 'active' : ''} onClick={() => setView('calendar')}>Practice calendar</button><button className={view === 'practice' ? 'active' : ''} onClick={() => setView('practice')}>Practice goals</button><button className={view === 'encore' ? 'active' : ''} onClick={() => setView('encore')}>Encore</button><button className={view === 'ballots' ? 'active' : ''} onClick={() => setView('ballots')}>Ballot review</button><button className={view === 'tab' ? 'active' : ''} onClick={() => setView('tab')}>Live tab</button></div>
      {view === 'team' ? <div className="role-grid">
        <section className="panel coach-team-panel"><div className="panel-head"><div><h2>Team at Larkspur</h2><p>Live status across all six events</p></div><Badge tone="success" icon="check">18 checked in</Badge></div>
          <div className="coach-student-list">{[
            ['MR','Maya Rodriguez','Informative · Round 2','Competing','success'],
            ['ET','Eli Thompson','Extemp · Prep room','Preparing','info'],
            ['NP','Nora Patel','Original Oratory · Round 2','Competing','success'],
            ['SW','Sam Wilson','Poetry · Ballot posted','Feedback ready','warning'],
          ].map(([initials,name,detail,status,tone]) => <button key={name} onClick={() => { setSelectedStudent(name); setView('student'); }}><Avatar initials={initials} size="sm"/><span><strong>{name}</strong><small>{detail}</small></span><Badge tone={tone as 'success'|'info'|'warning'}>{status}</Badge><Icon name="arrow"/></button>)}</div>
        </section>
        <aside className="panel coach-priorities"><div className="panel-head"><div><h2>Coach priorities</h2><p>What needs attention now</p></div><Badge tone="warning">3</Badge></div>{[
          ['warning','Review disputed rank','Maya · Round 1 ballot'],
          ['comment','Low-comment ballot','Sam · Poetry'],
          ['plus','Add students','By hand or from a file'],
        ].map(([icon,title,note],i) => <button key={title} onClick={() => i < 2 ? setView('ballots') : setView('import')}><span><Icon name={icon as IconName}/></span><span><strong>{title}</strong><small>{note}</small></span><Icon name="arrow"/></button>)}</aside>
      </div> : view === 'entries' ? <><CoachEntries onBack={() => setView('team')}/><ResultsPrivacy school={teamSchool} students={teamStudents}/></> : view === 'student' ? <section className="panel action-workspace student-record"><div className="panel-head"><div><h2>{selectedStudent}</h2><p>Student record · Wrenfield High School</p></div><Button variant="secondary" icon="arrow" onClick={() => setView('team')}>Back to overview</Button></div><div className="student-record-hero"><Avatar initials={selectedStudent.split(' ').map(part => part[0]).join('')} /><div><Badge tone="success" icon="check">Checked in</Badge><h3>{selectedStudent}</h3><p>Varsity Informative · Code V42 · Junior</p></div><div><strong>43.0</strong><small>Season average / 50</small></div><Button icon="comment" onClick={() => setView('ballots')}>View ballots</Button></div><div className="student-record-grid"><div><span>Next round</span><strong>Round 2 · 9:30 AM</strong><small>Room 214 · Speaks third</small></div><div><span>Season results</span><strong>6 finals · 2 wins</strong><small>8 tournaments entered</small></div><div><span>Coaching focus</span><strong>Delivery & pacing</strong><small>Based on recent ballots</small></div></div><StudentRecordExtras student={selectedStudent}/></section> : view === 'import' ? <CoachEntries importing onBack={() => setView('entries')}/>
       : view === 'compare' ? <TeamCompare school={account?.school || 'Wrenfield High'} rival={account?.school ? undefined : 'Kestrel Prep'}/>
       : view === 'stats' ? <TeamStatsView school={account?.school || 'Wrenfield High'}/>
       : view === 'leaders' ? <TeamLeaderboard school={account?.school || 'Wrenfield High'}/>
       : view === 'calendar' ? <CoachPracticeCalendar me="Erin Johnson"/>
       : view === 'tab' ? <TabSheetBoard audience="coach" school={account?.school || 'Wrenfield High'}/>
       : view === 'encore' ? <CoachEncore school="Wrenfield High" students={teamGrowth}/> : view === 'practice' ? <CoachPracticeSection bare/> : view === 'growth' ? <><StudentGrowth onOpenStudent={name => { setSelectedStudent(name); setView('student'); }}/><RisingTeams school={account?.school || 'Wrenfield High'}/></>
       : <><ReleaseResults/><TeamBallots/><section className="panel archive-panel coach-archive"><div className="panel-head"><div><h2>Ballot review</h2><p>Search feedback, resolve flags, and export team records.</p></div><Button icon="download" variant="secondary" onClick={() => downloadText('orator-ballots.csv','Student,Judge,Event,Rank\nMaya Rodriguez,Judge Leather,Informative,1')}>Export</Button></div>
        <div className="archive-tools"><label className="search-box"><Icon name="search"/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search student, judge, event, or tournament"/></label><select aria-label="Filter by event" onChange={event => setQuery(event.target.value)}><option value="">All events</option>{ballotEvents.slice(0,6).map(event => <option value={event.short} key={event.id}>{event.short}</option>)}</select><select aria-label="Filter by season"><option>This season</option><option>Last season</option><option>All time</option></select></div>
        <div className="archive-table"><div className="archive-head"><span>Student</span><span>Judge</span><span>Event & tournament</span><span>Rank</span><span>Date</span><span/></div>{ballots.map(row => <div className="archive-row clickable" key={row.join()} onClick={() => { setSelectedStudent(row[0]); setView('student'); }}><span><Avatar initials={row[0].split(' ').map(n=>n[0]).join('')} size="sm"/><strong>{row[0]}</strong></span><span>{row[1]}</span><span><strong>{row[2]}</strong><small>{row[3]}</small></span><Badge tone={row[4]==='1st' ? 'success':'neutral'}>{row[4]}</Badge><span>{row[5]}</span><button className="icon-button" aria-label={`Open ${row[0]} record`} onClick={event => { event.stopPropagation(); setSelectedStudent(row[0]); setView('student'); }}><Icon name="arrow"/></button></div>)}</div>
      </section></>}
    </div>
  </DesktopShell>;
}

/** What the student is entered in today. Double and triple entry is worked out from the coach's entries. */
function MyEntries() {
  const { entries, sections, tournament } = useStore();
  const access = useAccess('student');
  // The demo follows Maya; a signed-in student is matched to entries under the name and school they joined with.
  const who = access.state === 'demo' ? { name: 'Maya Rodriguez', school: 'Wrenfield High' } : access.state === 'approved' && access.membership ? { name: access.membership.rosterName || access.membership.name, school: access.membership.school } : null;
  if (!who) return null;
  const mine = entries.filter(entry => entry.student.trim().toLowerCase() === who.name.trim().toLowerCase() && sameSchool(entry.school, who.school));
  const published = tournament.status !== 'registration' && sections.length > 0;
  if (mine.length === 0) return access.state === 'demo' ? null : <section className="my-entries empty"><div><Badge tone="neutral" icon="info">No entries found</Badge><strong>{tournament.status === 'registration' ? 'Your events appear here once the schedule is published.' : `We couldn’t find entries for “${who.name}” at ${who.school}.`}</strong>{tournament.status !== 'registration' && <small>Ask your coach to check the spelling of your name on their entries. It needs to match the name on your account.</small>}</div></section>;
  // Show the next round that hasn't been marked finished; the demo sits in Round 2.
  const round = access.state === 'demo' ? Math.min(2, tournament.rounds) : 1;
  const myRooms = (entryId: string) => sections.filter(section => section.entryIds.includes(entryId)).sort((a, b) => a.round - b.round).filter((section, index, list) => list.findIndex(other => other.round === section.round) === index);
  return <section className="my-entries">
    <div><Badge tone="info" icon="users">{loadLabel(mine.length) || 'One event'}</Badge><strong>{mine.length > 1 ? `You’re in ${mine.length} events${access.state === 'demo' ? ' this round' : ''}. You choose which room to go to first.` : 'You’re in one event.'}</strong>{mine.length > 1 && <small>Tell each judge you’re {loadLabel(mine.length).toLowerCase()} when you arrive. They can see it on their ballot too.</small>}</div>
    <ul>{mine.map(entry => { const rooms = myRooms(entry.id); const shown = access.state === 'demo' ? rooms.filter(section => section.round === round) : rooms; return <li key={entry.id}><strong>{nsaaEvents.find(event => event.id === entry.eventId)?.name}</strong><small>{published && shown.length ? shown.map(section => `${roundLabel(section, tournament)} · ${timeFor(tournament, section.round)} · ${section.room} · speaker ${section.entryIds.indexOf(entry.id) + 1} of ${section.entryIds.length}`).join('  /  ') : 'Room posted when the schedule is published'}</small></li>; })}</ul>
    <MyAccessRequest entries={mine}/>
  </section>;
}

/** Shown to a signed-in, approved student: their released ballots from this tournament. */
function StudentBallots() {
  const access = useAccess('student');
  return access.state === 'approved' ? <MyTournamentBallots/> : null;
}

function StudentPage() {
  const greeting = useGreeting('Maya');
  const [view, setView] = useState<'today' | 'feedback' | 'round' | 'prep' | 'growth' | 'compare' | 'ballots' | 'practice' | 'encore' | 'signup'>('today');
  const [openBallot, setOpenBallot] = useState<string | undefined>(undefined);
  // Each feedback card comes from one of Maya's ballots; clicking it opens that ballot in full.
  const mayaBallots = pastBallots.filter(ballot => ballot.student === 'Maya Rodriguez').sort((a, b) => b.meetOrder - a.meetOrder || a.round - b.round);
  const [prepSection, setPrepSection] = useState('Opening');
  const store = useStore();
  const rankVisible = store.resultsReleased;
  const commentsVisible = store.resultsReleased;
  const coachNote = store.focusNotes[0];
  const [ready, setReady] = useState(false);
  const prepNotes: Record<string,string> = {
    Opening: 'Pause after the opening story.\n\nMake eye contact before stating the thesis.\n\nSlow down on the Nebraska groundwater statistic.',
    Transitions: 'Name the next section before moving.\n\nTake one full beat between the problem and solution.',
    Evidence: 'Emphasize the date and source for each statistic.\n\nConnect the Ogallala example back to the thesis.',
    Closing: 'Return to the image of the empty well.\n\nHold eye contact on the final sentence.',
  };
  return <DesktopShell active="Overview" title={greeting} subtitle="Your rounds, feedback, and progress are ready in one place." persona="student">
    <div className="role-dashboard">
      <section className="role-hero student-hero"><div><Badge tone="info">Round 2 starts in 24 minutes</Badge><h2>Larkspur Invitational</h2><HeroFacts facts={[['School', 'Wrenfield High'], ['Speaker code', 'V42'], ['Today', store.entries.filter(entry => entry.student === 'Maya Rodriguez' && entry.school === 'Wrenfield High').map(entry => nsaaEvents.find(event => event.id === entry.eventId)?.name).join(', ') || 'No events entered']]}/><div className="hero-actions"><Button icon="clock" onClick={() => setView('round')}>View round details</Button><Button variant="secondary" icon="file" onClick={() => setView('prep')}>Open prep notes</Button><a className="button button-secondary" href={studentHref('Wrenfield High', 'Maya Rodriguez')}><Icon name="growth"/><span>Season results</span></a></div></div><div className="hero-stat"><span>Season average</span><strong>43.0</strong><small>out of 50 · up 6.0</small></div></section>
      <div className="metric-grid"><Metric label="Next round" value="9:30" note="Room 214" icon="clock"/><Metric label="Current rank" value={rankVisible ? '2nd' : 'Hidden'} note={rankVisible ? 'Released by your coach' : 'Until your coach releases it'} icon={rankVisible ? 'growth' : 'lock'}/><Metric label="Feedback" value={commentsVisible ? '18' : '94'} note={commentsVisible ? 'New comments released' : 'From past tournaments'} icon="comment"/><Metric label="Season finals" value="6" note="Across 8 tournaments" icon="sparkle"/></div>
      <MyEntries/>
      {store.live && <StudentBallots/>}
      <div className="role-tabs"><button className={view === 'today' || view === 'round' || view === 'prep' ? 'active' : ''} onClick={() => setView('today')}>Today’s schedule</button><button className={view === 'feedback' ? 'active' : ''} onClick={() => setView('feedback')}>Recent feedback</button><button className={view === 'signup' ? 'active' : ''} onClick={() => setView('signup')}>Practice sign-up</button><button className={view === 'practice' ? 'active' : ''} onClick={() => setView('practice')}>Practice goals</button><button className={view === 'encore' ? 'active' : ''} onClick={() => setView('encore')}>Encore</button><button className={view === 'ballots' ? 'active' : ''} onClick={() => { setOpenBallot(undefined); setView('ballots'); }}>My ballots</button><button className={view === 'growth' ? 'active' : ''} onClick={() => setView('growth')}>My growth</button><button className={view === 'compare' ? 'active' : ''} onClick={() => setView('compare')}>Compare teams</button></div>
      {view === 'compare' ? <TeamCompare school="Wrenfield High" rival="Kestrel Prep" student="Maya Rodriguez"/> : view === 'signup' ? <StudentPracticeSignup student="Maya Rodriguez" events={['info', 'persuasive', 'poetry']}/> : view === 'encore' ? <StudentEncore student="Maya Rodriguez" school="Wrenfield High"/> : view === 'practice' ? <StudentPracticeSection bare/> : view === 'growth' ? <><MyGrowth name="Maya Rodriguez"/><ResultsPrivacy school="Wrenfield High" students={['Maya Rodriguez']} self/></> : view === 'ballots' ? <PastBallots key={openBallot ?? 'all'} student="Maya Rodriguez" initialOpen={openBallot}/> : view === 'today' ? <div className="role-grid">
        <section className="panel role-panel"><div className="panel-head"><div><h2>Today’s rounds</h2><p>Larkspur Invitational · Varsity Informative</p></div><Badge tone="success" icon="check">Checked in</Badge></div>
          <div className="timeline-list">{[['8:00 AM','Round 1','Room 108','Completed'],['9:30 AM','Round 2','Room 214','Up next'],['11:00 AM','Round 3','Room 301','Scheduled'],['1:30 PM','Round 4','Room 122','Scheduled']].map(([time,round,room,status],i)=><div className={`timeline-row ${i===1?'current':''}`} key={round}><span className="timeline-dot">{i<1?<Icon name="check" size={14}/>:i+1}</span><span><small>{time}</small><strong>{round}</strong></span><span>{room}</span><Badge tone={i===0?'success':i===1?'info':'neutral'}>{status}</Badge></div>)}</div>
        </section>
        <aside className="panel focus-panel"><div className="panel-head"><div><h2>Coach focus</h2><p>From Erin · {coachNote.sent}</p></div><Avatar initials="EJ" size="sm"/></div><div className="focus-content">{coachNote.urgent ? <Badge tone="danger" icon="bell">Urgent from your coach</Badge> : <span className="state-icon"><Icon name="sparkle"/></span>}<blockquote>“{coachNote.text}”</blockquote><Button variant="secondary" icon="check" disabled={coachNote.seen} onClick={() => store.markNoteSeen(coachNote.id)}>{coachNote.seen ? 'Reviewed. Erin can see this' : 'Mark as reviewed'}</Button></div><div className="focus-checklist"><Button variant="secondary" icon="sparkle" onClick={() => setView('practice')}>{store.practiceGoals.filter(goal => goal.student === 'Maya Rodriguez' && !goal.done).length} practice goals to work on</Button></div></aside>
      </div> : view === 'round' ? <section className="panel action-workspace round-detail"><div className="panel-head"><div><h2>Round 2 details</h2><p>Varsity Informative · Starts at 9:30 AM</p></div><Button variant="secondary" icon="arrow" onClick={() => setView('today')}>Back to schedule</Button></div><div className="round-detail-grid"><div><span><Icon name="clock"/></span><small>Start time</small><strong>9:30 AM</strong><p>Arrive by 9:20 AM</p></div><div><span><Icon name="home"/></span><small>Location</small><strong>Room 214</strong><p>Second floor, east wing</p></div><div><span><Icon name="users"/></span><small>Speaking order</small><strong>Third of six</strong><p>Code V42</p></div><div><span><Icon name="ballot"/></span><small>Event</small><strong>Informative</strong><p>10-minute time limit</p></div></div><div className="round-callout"><Icon name="info"/><span><strong>{ready ? 'You’re checked in and ready.' : 'Check in with your judge when you arrive.'}</strong><small>Your visual aids are already marked as approved.</small></span><Button icon="check" disabled={ready} onClick={() => setReady(true)}>{ready ? 'Ready' : 'I’m ready'}</Button></div><ReminderSettings/>
      </section> : view === 'prep' ? <section className="panel action-workspace prep-notes"><div className="panel-head"><div><h2>Prep notes</h2><p>Private notes for “When the well runs dry”</p></div><Button variant="secondary" icon="close" onClick={() => setView('today')}>Close notes</Button></div><div className="prep-layout"><aside><Badge tone="success" icon="check">Saved</Badge><h3>Round 2 focus</h3><p>Use these reminders during your final preparation.</p>{['Opening','Transitions','Evidence','Closing'].map((item,index) => <button className={prepSection===item?'active':''} key={item} onClick={() => setPrepSection(item)}><span>{index+1}</span>{item}</button>)}</aside><div><label className="field-label"><span>{prepSection} reminders</span><small>Autosaved just now</small></label><textarea key={prepSection} defaultValue={prepNotes[prepSection]}/><div className="prep-footer"><Badge tone="info" icon="lock">Only you and Coach Erin can see this</Badge><Button icon="check" onClick={() => setView('today')}>Done</Button></div></div></div>
      </section> : <section className="panel feedback-desktop"><div className="panel-head"><div><h2>Feedback library</h2><p>Actionable notes from your latest ballots</p></div><Button variant="secondary" icon="download" onClick={() => downloadText('maya-feedback.txt','Orator feedback for Maya Rodriguez\nDelivery: Strong pacing and confidence.\nOrganization: Clarify the transition into point two.')}>Download all</Button></div>
        {!commentsVisible && <div className="held-banner"><Icon name="lock"/><span><strong>Today’s rankings and comments are with your coach</strong><small>You’ll see them when your coach releases them after the tournament, never during it. Your coach can still send you focus notes. Feedback below is from earlier tournaments.</small></span></div>}
        <div className="feedback-columns">{[['Delivery','Your pacing felt confident and natural through the evidence section.','Judge Leather','success'],['Organization','Make the transition into point two more explicit for the audience.','Maria Chen','pink'],['Content','Excellent specificity in the water policy examples.','David Ross','success']].map(([title,text,judge,tone],index)=><button type="button" className="feedback-card" key={title} onClick={() => { setOpenBallot(mayaBallots[index]?.id); setView('ballots'); }} aria-label={`${title} feedback from ${judge}. Open the full ballot`}><Badge tone={tone as 'success'|'pink'} icon={tone==='success'?'check':'growth'}>{tone==='success'?'Strength':'Coaching note'}</Badge><h3>{title}</h3><p>{text}</p><small>{judge} · {commentsVisible ? 'Larkspur Invitational · today' : 'Brightwater Invitational · Oct 5'}</small><span className="feedback-open">Open ballot <Icon name="arrow" size={13}/></span></button>)}</div>
      </section>}
    </div>
  </DesktopShell>;
}

/** The top of a signed-in judge's page: their real next room, rooms, and conflicts. */
function LiveJudgeHead({ onRooms, onPreferences, onOffers, onProfile, action }: { onRooms: () => void; onPreferences: () => void; onOffers: () => void; onProfile: () => void; action: string }) {
  const store = useStore();
  const { profile } = useAuth();
  const { state } = useAccess('judge');
  const rooms = store.sections.filter(section => section.judgeId === profile?.id).sort((a, b) => a.round - b.round);
  const next = rooms[0];
  const top = store.myPreferences.find(item => item.level === 'top');
  const conflicts = store.myJudgeProfile.clean ? 'Clean' : store.myJudgeProfile.knows.length ? `${store.myJudgeProfile.knows.length} known` : 'None set';
  return <>
    <section className="role-hero judge-hero"><div><Badge tone={state === 'approved' ? 'success' : 'neutral'} icon={state === 'approved' ? 'check' : 'clock'}>{state === 'approved' ? 'Approved to judge' : 'Waiting for approval'}</Badge><h2>{next ? next.room || 'Room to be posted' : store.tournament.name}</h2><p>{next ? `Your first room: ${roundLabel(next, store.tournament)}, ${nsaaEvents.find(event => event.id === next.eventId)?.name ?? next.eventId}. Starts at ${timeFor(store.tournament, next.round) || 'the posted time'}.` : state === 'approved' ? 'Your rooms appear here once the director publishes the schedule.' : 'Ask to join above; the director approves judges.'}</p>
      <div className="hero-actions"><Button icon="ballot" onClick={onRooms}>Open my rooms</Button><Button variant="secondary" icon="sparkle" onClick={onPreferences}>Preferences and conflicts</Button></div></div></section>
    <div className="metric-grid"><Metric label="Rooms" value={String(rooms.length)} note={rooms.length ? 'Assigned to you' : 'None yet'} icon="clock"/><Metric label="Finals" value={String(rooms.filter(section => isFinal(section, store.tournament)).length)} note="Assigned by preference" icon="sparkle"/><Metric label="Top finals choice" value={top ? eventCodes[top.id] ?? top.id : '—'} note="Used for finals only" icon="growth"/><Metric label="Who you know" value={conflicts} note="Kept out of those rooms" icon="users"/></div>
    <div className="role-tabs" aria-label="Judge workspace sections"><button className={action === 'assignments' || action === 'mobileBallot' ? 'active' : ''} onClick={onRooms}>My rooms</button><button className={action === 'preferences' ? 'active' : ''} onClick={onPreferences}>Preferences</button><button className={action === 'offers' ? 'active' : ''} onClick={onOffers}>Offer to judge</button><button className={action === 'profile' ? 'active' : ''} onClick={onProfile}>Judging profile</button><a className="role-tab-link" href={judgeGuideHref()}>Judge guide</a></div>
  </>;
}

function JudgePage() {
  const greeting = useGreeting('Judge Leather');
  const store = useStore();
  const judgeAccess = useAccess('judge');
  const [openRoom, setOpenRoom] = useState<BallotRoom | undefined>(undefined);
  const [action, setAction] = useState<'assignments' | 'ballots' | 'preferences' | 'mobileBallot' | 'competitors' | 'offers' | 'profile'>('assignments');
  const [judgeEvents, setJudgeEvents] = useState(() => toPreferenceList(store.myPreferences));
  const [preferencesSaved, setPreferencesSaved] = useState(true);
  return <DesktopShell active="Overview" title={greeting} subtitle={judgeAccess.state === 'demo' ? 'Your assignments and ballots are ready for today.' : judgeAccess.state === 'approved' ? `Your rooms and ballots for ${store.tournament.name}.` : 'Your rooms and ballots appear here once a director approves you.'} persona="judge">
    <div className="role-dashboard">
      {store.live ? <LiveJudgeHead onRooms={() => setAction('assignments')} onPreferences={() => setAction('preferences')} onOffers={() => setAction('offers')} onProfile={() => setAction('profile')} action={action}/> : <><section className="role-hero judge-hero"><div><Badge tone="success" icon="check">Checked in</Badge><h2>Room 214</h2><p>Your next round: Round 2, Varsity Informative. Starts at 9:30 AM.</p><div className="hero-actions"><Button icon="ballot" onClick={() => setAction(judgeAccess.state === 'approved' ? 'assignments' : 'mobileBallot')}>{judgeAccess.state === 'approved' ? 'Open my rooms' : 'Open e-ballot'}</Button><Button variant="secondary" icon="file" onClick={() => setAction('competitors')}>View competitors</Button></div></div><div className="hero-stat"><span>Starts in</span><strong>24m</strong><small>Walk time: 4 minutes</small></div></section>
      <div className="metric-grid"><Metric label="Assignments" value="4" note="Today" icon="clock"/><Metric label="Submitted" value="6" note="All on time" icon="check"/><Metric label="Drafts" value="2" note="Autosaved" icon="edit"/><Metric label="Top finals choice" value={judgeEvents.find(event => event.level === 'top')?.code ?? '—'} note="Used for finals only" icon="sparkle"/></div>
      <div className="role-tabs" aria-label="Judge workspace sections"><button className={action === 'assignments' || action === 'competitors' ? 'active' : ''} onClick={() => setAction('assignments')}>Assignments</button><button className={action === 'ballots' || action === 'mobileBallot' ? 'active' : ''} onClick={() => setAction('ballots')}>Ballot desk</button><button className={action === 'preferences' ? 'active' : ''} onClick={() => setAction('preferences')}>Preferences</button><button className={action === 'offers' ? 'active' : ''} onClick={() => setAction('offers')}>Offer to judge</button><button className={action === 'profile' ? 'active' : ''} onClick={() => setAction('profile')}>Judging profile</button><a className="role-tab-link" href={judgeGuideHref()}>Judge guide</a></div></>}
      {action === 'assignments' && judgeAccess.state === 'demo' && store.sections.some(section => section.judgeId === 'jl') && <div className="demo-rooms"><MyRooms onOpen={room => { setOpenRoom(room); setAction('mobileBallot'); }}/></div>}
      {action === 'assignments' && store.live && judgeAccess.state !== 'approved' ? <AccessWait role="judge" what="Your rooms appear"/> : action === 'assignments' && judgeAccess.state === 'approved' ? <MyRooms onOpen={room => { setOpenRoom(room); setAction('mobileBallot'); }}/> : action === 'assignments' ? <div className="role-grid">
        <section className="panel role-panel"><div className="panel-head"><div><h2>Today’s assignments</h2><p>Preferences and conflicts already checked</p></div><Badge tone="success" icon="check">Great fit</Badge></div>
          <div className="assignment-desktop">{[['8:00 AM','Round 1','Informative','Room 108','Complete'],['9:30 AM','Round 2','Informative','Room 214','Open ballot'],['11:00 AM','Round 3','Extemporaneous','Room 301','Upcoming'],['1:30 PM','Round 4','Persuasive','Room 122','Upcoming']].map(([time,round,event,room,status],i)=><button key={round} className={i===1?'featured':''} onClick={() => i===1 && setAction('mobileBallot')}><span className="event-code">{event.slice(0,3).toUpperCase()}</span><span><strong>{round} · {event}</strong><small>{time} · {room}</small></span><Badge tone={i===0?'success':i===1?'info':'neutral'}>{status}</Badge><Icon name="arrow"/></button>)}</div>
        </section>
        <aside className="panel judge-note"><div className="panel-head"><div><h2>Before you judge</h2><p>A quick Round 2 checklist</p></div></div>{[['check','Ballot autosaves as you go'],['users','No school conflicts found'],['ballot','Criteria updated for INFO'],['check','Judge philosophy shared']].map(([icon,text])=><div key={text}><span><Icon name={icon as IconName}/></span><strong>{text}</strong><Icon name="check" size={16}/></div>)}</aside>
      </div> : action === 'competitors' ? <section className="panel competitor-panel"><div className="panel-head"><div><h2>Round 2 competitors</h2><p>Varsity Informative · Speaking order · Room 214 · Check speakers in as they arrive</p></div><Button variant="secondary" icon="arrow" onClick={() => setAction('assignments')}>Back to assignments</Button></div>
        <div className="competitor-roster">{[
          ['C1','Nora Patel','Ashgrove','“Small acts, lasting change”'],
          ['C2','Eli Thompson','Halden West','“The attention economy”'],
          ['C3','Sam Wilson','Brightwater High','“Beyond the final bell”'],
          ['C4','Maya Rodriguez','Wrenfield High','“When the well runs dry”'],
          ['C5','Iris Chen','Larkspur High','“Designed to disappear”'],
          ['C6','Leo Brooks','Kestrel Prep','“The quiet infrastructure”'],
        ].map(([code,name,school,title],index) => <article key={code}><span className="speaker-order">{index + 1}</span><Avatar initials={name.split(' ').map(part => part[0]).join('')} size="sm"/><span><strong>{name}{loadLabel(entryLoadByName(store.entries, name)) && <Badge tone="info">{loadLabel(entryLoadByName(store.entries, name))}</Badge>}</strong><small>{code} · {school}</small></span><span className="speech-title">{title}</span><SpeakerCheckIn code={code} compact/></article>)}</div>
      </section> : action === 'ballots' ? <section className="panel ballot-desk"><div className="panel-head"><div><h2>Round 2 ballot desk</h2><p>Varsity Informative · 6 competitors · Room 214</p></div><Badge tone="warning" icon="edit">2 drafts</Badge></div>
        <div className="ballot-desk-grid">{['C1','C2','C3','C4','C5','C6'].map((code,i)=><article key={code}><div><span className={`status-dot ${i<3?'complete':''}`}/><Badge tone={i<3?'success':i<5?'warning':'danger'}>{i<3?'Submitted':i<5?'Draft':'Missing'}</Badge></div><strong>{code}</strong><p>{['Nora Patel','Eli Thompson','Sam Wilson','Maya Rodriguez','Iris Chen','Leo Brooks'][i]}</p><Button variant={i<3?'secondary':'primary'} icon={i<3?'archive':'edit'} onClick={() => setAction('mobileBallot')}>{i<3?'View ballot':'Continue ballot'}</Button></article>)}</div>
      </section> : action === 'offers' ? <OfferBoard onProfile={() => setAction('profile')}/> : action === 'profile' ? <JudgeProfileEditor/> : action === 'preferences' ? <section className="panel embedded-preferences"><div className="panel-head"><div><h2>Finals preferences</h2><p>Sort all {nsaaEvents.length} events by which finals you’d most like to judge.</p></div><Badge tone="success" icon="check">Preferences complete</Badge></div>
        {store.tournament.format === 'prelims' && <div className="preference-note"><Icon name="info"/><span><strong>{store.tournament.name} has no final round</strong>, so finals preferences aren’t used at this tournament. Who you know still keeps you out of those rooms.</span></div>}
        <div className="preference-note"><Icon name="drag"/><span>These decide which <strong>final</strong> you’re given: top choices first. Preliminary rooms are assigned without them, and you won’t be given the final of an event you judged in prelims.</span></div>
        <MyAvailability/>
        <JudgeConflicts ownSchool={judgeAccess.state === 'approved' ? judgeAccess.membership?.school || undefined : undefined}/>
        <EventPreferences columns events={judgeEvents} onChange={next => { setJudgeEvents(next); setPreferencesSaved(false); }}/>
        <div className="preference-save"><span><Icon name={preferencesSaved ? 'check' : 'clock'}/> {preferencesSaved ? 'All preferences saved' : 'Unsaved changes'}</span><Button icon="check" disabled={preferencesSaved} onClick={() => { store.savePreferences(judgeEvents.map(item => ({ id: item.id, level: item.level }))); setPreferencesSaved(true); }}>{preferencesSaved ? 'Saved' : 'Save preferences'}</Button></div>
      </section> : <section className="embedded-ballot"><div className="embedded-ballot-head"><div><span className="eyebrow">Judge workspace</span><h2>{openRoom ? `${ballotRoundLabel(openRoom, openRoom.key.round)} · ${openRoom.key.room}` : 'Edit Round 2 ballot'}</h2><p>Changes autosave to your ballot desk.</p></div><Button variant="secondary" icon="arrow" onClick={() => { setAction(openRoom ? 'assignments' : 'ballots'); setOpenRoom(undefined); }}>{openRoom ? 'Back to your rooms' : 'Back to ballot desk'}</Button></div><BallotPage room={openRoom}/></section>}
    </div>
  </DesktopShell>;
}

const statusText = (status: string, entriesOpen: boolean) => ({ registration: entriesOpen ? 'Entries are open' : 'Entries are closed', scheduled: 'Schedule published', running: 'Tournament underway', finished: 'Tournament finished' } as Record<string, string>)[status] ?? '';

/** A signed-in coach: only their real team, entries, practice goals, and ballots. */
function LiveCoachPage() {
  const store = useStore();
  const greeting = useGreeting('Coach');
  const { state, membership } = useAccess('coach');
  const [view, setView] = useState<'entries' | 'import' | 'practice' | 'growth' | 'ballots' | 'compare' | 'tab'>('entries');
  const [practiceFor, setPracticeFor] = useState('');
  const school = state === 'approved' && membership ? membership.school : '';
  const mine = school ? store.entries.filter(entry => sameSchool(entry.school, school)) : [];
  const students = teamStudents(mine);
  const openGoals = school ? store.practiceGoals.filter(goal => sameSchool(goal.school, school) && !goal.done).length : 0;
  const published = store.tournament.status !== 'registration' && store.sections.length > 0;
  const multi = students.filter(student => student.events.length > 1).length;
  return <DesktopShell active="Overview" title={greeting} subtitle={school ? `Coaching ${school}` : 'Your team, entries, practice goals, and ballots.'} persona="coach">
    <div className="role-dashboard">
      {school ? <>
        <section className="role-hero coach-hero"><div><Badge tone="info" icon="clock">{statusText(store.tournament.status, store.entriesOpen)}</Badge><h2>{school} at {store.tournament.name}</h2><HeroFacts facts={[['Date', store.tournament.date], ['Host', store.tournament.host], ['Team', `${students.length} ${students.length === 1 ? 'student' : 'students'}, ${mine.length} ${mine.length === 1 ? 'entry' : 'entries'}`]]}/>
          <div className="hero-actions"><Button icon="plus" disabled={!store.entriesOpen} onClick={() => setView('import')}>Add students</Button><Button variant="secondary" icon="sparkle" onClick={() => setView('practice')}>Practice goals</Button><a className="button button-secondary" href={schoolHref(school)}><Icon name="growth"/><span>Season results</span></a></div></div></section>
        <div className="metric-grid"><Metric label="Students entered" value={String(students.length)} note={`${mine.length} entries${multi ? ` · ${multi} in more than one event` : ''}`} icon="users"/><Metric label="Schedule" value={published ? 'Out' : 'Not yet'} note={published ? 'Rooms and times are below' : 'The director publishes it'} icon="clock"/><Metric label="Practice goals" value={String(openGoals)} note="Still to work on" icon="sparkle"/><Metric label="Results" value={store.resultsReleased ? 'Released' : 'Held'} note={store.resultsReleased ? 'Your students can see them' : 'Release after the tournament'} icon={store.resultsReleased ? 'check' : 'lock'}/></div>
        <div className="role-tabs"><button className={view === 'entries' || view === 'import' ? 'active' : ''} onClick={() => setView('entries')}>Team entries</button><button className={view === 'practice' ? 'active' : ''} onClick={() => setView('practice')}>Practice</button><button className={view === 'growth' ? 'active' : ''} onClick={() => setView('growth')}>Student growth</button><button className={view === 'ballots' ? 'active' : ''} onClick={() => setView('ballots')}>Ballots</button><button className={view === 'compare' ? 'active' : ''} onClick={() => setView('compare')}>Compare teams</button><button className={view === 'tab' ? 'active' : ''} onClick={() => setView('tab')}>Live tab</button></div>
        {view === 'tab' ? <TabSheetBoard audience="coach" school={school}/> : view === 'compare' ? <PlanGate school={school} role="coach" feature="Compare teams"><TeamCompare school={school}/></PlanGate> : view === 'practice' ? <CoachTeam key={practiceFor} entryStudents={students} tournamentSchool={school} practiceFor={practiceFor} fallback={<CoachPractice key={practiceFor} school={school} students={students} initial={practiceFor}/>}/> : view === 'growth' ? <><PlanGate school={school} role="coach" feature="Student growth"><LiveStudentGrowth school={school} onPractice={name => { setPracticeFor(name); setView('practice'); }}/></PlanGate><RisingTeamsWithPlan school={school}/></> : view === 'ballots' ? <><ReleaseResults/><TeamBallots school={school}/></> : <><CoachEntries importing={view === 'import'} onBack={view === 'import' ? () => setView('entries') : undefined}/>{view === 'entries' && <><StudentLinks school={school}/><ResultsPrivacy school={school} students={students.map(student => student.name)}/></>}</>}
      </> : <><CoachTeam/><AccessWait role="coach" what="Tournament entries open"/></>}
    </div>
  </DesktopShell>;
}

/** A signed-in student: their real events, rooms, practice goals, and released ballots. */
function LiveStudentPage() {
  const store = useStore();
  const greeting = useGreeting('Student');
  const { state, membership } = useAccess('student');
  const [view, setView] = useState<'today' | 'practice' | 'growth' | 'ballots' | 'compare'>('today');
  const who = state === 'approved' && membership ? { name: membership.rosterName || membership.name, school: membership.school } : null;
  const mine = who ? store.entries.filter(entry => entry.student.trim().toLowerCase() === who.name.trim().toLowerCase() && sameSchool(entry.school, who.school)) : [];
  const goals = who ? store.practiceGoals.filter(goal => goal.student.trim().toLowerCase() === who.name.trim().toLowerCase() && sameSchool(goal.school, who.school)) : [];
  const published = store.tournament.status !== 'registration' && store.sections.length > 0;
  // A student can't see their coach's release flag, but they can see whether any of their ballots are readable.
  const [released, setReleased] = useState(false);
  useEffect(() => { let active = true; if (who && store.tournamentId && store.tournament.status === 'finished') listMyReleasedBallots(store.tournamentId).then(rows => active && setReleased(rows.length > 0)).catch(() => undefined); return () => { active = false; }; }, [who?.name, store.tournamentId, store.tournament.status]);
  return <DesktopShell active="Overview" title={greeting} subtitle={who ? `${who.school} · ${store.tournament.name}` : 'Your events, practice goals, and ballots.'} persona="student">
    <div className="role-dashboard">
      {who ? <>
        <section className="role-hero student-hero"><div><Badge tone="info">{statusText(store.tournament.status, store.entriesOpen)}</Badge><h2>{store.tournament.name}</h2><HeroFacts facts={[['School', who.school], ['Events', mine.length ? mine.map(entry => nsaaEvents.find(event => event.id === entry.eventId)?.name).join(', ') : 'No events entered yet']]}/>
          <div className="hero-actions"><Button icon="sparkle" onClick={() => setView('practice')}>My practice goals</Button><a className="button button-secondary" href={studentHref(who.school, who.name)}><Icon name="growth"/><span>My season results</span></a></div></div></section>
        <div className="metric-grid"><Metric label="Events" value={String(mine.length)} note={mine.length > 1 ? loadLabel(mine.length) : mine.length ? 'One event' : 'Your coach enters you'} icon="ballot"/><Metric label="Schedule" value={published ? 'Out' : 'Not yet'} note={published ? 'Your rooms are below' : 'Appears once published'} icon="clock"/><Metric label="Practice goals" value={`${goals.filter(goal => goal.done).length}/${goals.length}`} note="Done so far" icon="sparkle"/><Metric label="Results" value={released ? 'Released' : 'Hidden'} note={released ? 'Your ballots are under My ballots' : 'Until your coach releases them'} icon={released ? 'growth' : 'lock'}/></div>
        <div className="role-tabs"><button className={view === 'today' ? 'active' : ''} onClick={() => setView('today')}>My events</button><button className={view === 'practice' ? 'active' : ''} onClick={() => setView('practice')}>Practice</button><button className={view === 'growth' ? 'active' : ''} onClick={() => setView('growth')}>My growth</button><button className={view === 'ballots' ? 'active' : ''} onClick={() => setView('ballots')}>My ballots</button><button className={view === 'compare' ? 'active' : ''} onClick={() => setView('compare')}>Compare teams</button></div>
        {view === 'compare' ? <PlanGate school={who.school} role="student" feature="Compare teams"><TeamCompare school={who.school} student={who.name}/></PlanGate> : view === 'practice' ? <StudentTeamPractice tournamentStudent={who}/> : view === 'growth' ? <PlanGate school={who.school} role="student" feature="My growth"><LiveMyGrowth school={who.school} student={who.name}/></PlanGate> : view === 'ballots' ? <MyTournamentBallots/> : <><MyEntries/><ResultsPrivacy school={who.school} students={[who.name]} self/></>}
      </> : <><StudentTeamPractice/><AccessWait role="student" what="Your tournament events and ballots appear"/></>}
    </div>
  </DesktopShell>;
}

/** One figure in a dashboard's row of numbers: label, value, then a short note. (`icon` is kept for callers but no longer drawn.) */
function Metric({label,value,note}:{label:string;value:string;note:string;icon?:IconName}) {
  return <div className="metric"><div><small>{label}</small><strong>{value}</strong><span>{note}</span></div></div>;
}

function ComponentsPage() {
  const [demoAction, setDemoAction] = useState('Select a component to preview its interaction.');
  return <div className="docs-page"><DocsHeader title="Components" subtitle="Reusable patterns for Orator’s tournament experiences."/>
    <section className="doc-section"><h2>Buttons</h2><div className="component-row"><Button onClick={() => setDemoAction('Primary action selected')}>Primary action</Button><Button variant="secondary" onClick={() => setDemoAction('Secondary action selected')}>Secondary</Button><Button variant="ghost" icon="edit" onClick={() => setDemoAction('Edit action selected')}>Ghost</Button><Button variant="danger" onClick={() => setDemoAction('Destructive action selected')}>Destructive</Button><Button disabled>Disabled</Button><Badge tone="info" icon="info">{demoAction}</Badge></div></section>
    <section className="doc-section"><h2>Status badges</h2><div className="component-row"><Badge tone="success" icon="check">Submitted</Badge><Badge tone="warning" icon="clock">Draft</Badge><Badge tone="danger" icon="warning">Missing</Badge><Badge tone="pink" icon="growth">Coaching note</Badge><Badge tone="info">Round 2</Badge></div></section>
    <section className="doc-section"><h2>Inputs and scoring</h2><div className="component-grid"><div><label className="field-label"><span>Student search</span></label><label className="search-box"><Icon name="search"/><input placeholder="Search by name or code"/></label></div><div><label className="field-label"><span>Rating</span><small>Selected: 4</small></label><Rating value={4} setValue={()=>{}}/></div></div></section>
    <section className="doc-section"><h2>Feedback and alerts</h2><div className="component-grid"><div className="alert-strip warning"><span><Icon name="warning"/></span><div><strong>Action needed</strong><p>Two ballots are missing required comments.</p></div></div><div className="offline-note"><Icon name="wifi"/><span><strong>Saved offline</strong> Changes will sync automatically.</span></div></div></section>
  </div>;
}

function StylesPage() {
  const colors = [['Primary','Indigo'],['Success','Green'],['Constructive','Pink'],['Warning','Amber'],['Surface','Warm white'],['Text','Ink']];
  return <div className="docs-page"><DocsHeader title="Styles" subtitle="Warm, legible foundations designed for high-pressure tournament days."/>
    <section className="doc-section"><h2>Color tokens</h2><div className="swatches">{colors.map(([name,value],i)=><div className={`swatch swatch-${i}`} key={name}><span/><strong>{name}</strong><small>{value}</small></div>)}</div></section>
    <section className="doc-section"><h2>Typography</h2><div className="type-specimens"><div><small>DISPLAY / INTER SEMIBOLD</small><strong className="display-type">Feedback that moves students forward.</strong></div><div><small>HEADING / INTER SEMIBOLD</small><strong className="heading-type">Varsity Informative</strong></div><div><small>BODY / INTER REGULAR</small><p>Clear prompts help judges give specific, actionable feedback even when time and Wi-Fi are limited.</p></div></div></section>
    <section className="doc-section"><h2>Spacing, radius & accessibility</h2><div className="style-cards"><div><span className="radius-demo"/><strong>12–20 radius</strong><small>Friendly, not playful</small></div><div><span className="tap-demo">44</span><strong>44 minimum target</strong><small>Reliable mobile tapping</small></div><div><span className="contrast-demo">Aa</span><strong>WCAG AA</strong><small>4.5:1 body contrast</small></div></div></section>
  </div>;
}

function StatesPage() {
  const navigate = useContext(NavigationContext);
  const [retrying, setRetrying] = useState(false);
  return <div className="docs-page"><DocsHeader title="System states" subtitle="Resilient patterns for weak Wi‑Fi and busy tournament workflows."/>
    <div className="states-grid">
      <section className="state-card"><Badge tone="warning" icon="wifi">Offline</Badge><span className="state-icon amber"><Icon name="wifi" size={28}/></span><h2>Working offline</h2><p>Orator opens without wifi on any device that has used it before. Judges can open their rooms, write ballots and submit; everything sends by itself once the connection is back.</p><Button variant="secondary" onClick={() => navigate('judge')}>Keep judging</Button></section>
      <section className="state-card"><Badge tone={retrying ? 'success' : 'danger'} icon={retrying ? 'check' : 'warning'}>{retrying ? 'Reconnected' : 'Error'}</Badge><span className="state-icon red"><Icon name={retrying ? 'check' : 'warning'} size={28}/></span><h2>{retrying ? 'Upload resumed' : 'Upload paused'}</h2><p>{retrying ? 'Your saved scan is uploading now.' : 'We couldn’t reach the server. Your scan is saved and ready to retry.'}</p><Button disabled={retrying} onClick={() => setRetrying(true)}>{retrying ? 'Uploading' : 'Try again'}</Button></section>
      <section className="state-card"><Badge tone="neutral">Empty</Badge><span className="state-icon"><Icon name="archive" size={28}/></span><h2>No ballots yet</h2><p>Submitted ballots will appear here after your first tournament round.</p><Button variant="secondary" onClick={() => navigate('student')}>View schedule</Button></section>
      <section className="state-card"><Badge tone="info">Loading</Badge><div className="skeleton-state"><i/><i/><i/><i/></div><h2>Loading assignments</h2><p>Finding the best event fit for each judge.</p><Progress value={62}/></section>
    </div>
  </div>;
}

function DocsHeader({title,subtitle}:{title:string;subtitle:string}) {
  return <header className="docs-header"><Logo/><div><span className="eyebrow">Orator design system</span><h1>{title}</h1><p>{subtitle}</p></div></header>;
}

function Workspace() {
  const { loading, profile, recovering } = useAuth();
  const [page, setPage] = useState<Page>('auth');
  // A different workspace starts at its top, not wherever the last one was scrolled to.
  useEffect(() => { window.scrollTo(0, 0); }, [page]);
  const [dark, setDark] = useState(false);
  /** Visitors can explore every role with sample data without an account, even when accounts are connected. */
  const [demo, setDemo] = useState(false);
  const [legal, openLegal] = useLegalRoute();
  const [calendar, openCalendar] = useCalendarRoute();
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [publicRoute, openPublic] = usePublicRoute();
  const [judgeLink, openJudgeLink] = useJudgeLinkRoute();
  const [follow, openFollow] = useFollowRoute();
  const [feedback, openFeedback] = useFeedbackRoute();
  const [openBallot, openOpenBallot] = useOpenBallotRoute();
  const [judgeGuide, openJudgeGuide] = useJudgeGuideRoute();
  const skip = <a className="skip-link" href="#main" onClick={event => { event.preventDefault(); const main = document.getElementById('main'); main?.setAttribute('tabindex', '-1'); main?.focus(); }}>Skip to main content</a>;
  const footer = <LegalFooter onOpen={openLegal}/>;
  const signedIn = authConfigured && profile !== null && !recovering;
  // Signed-in users go straight to a workspace: the one they used last, else their first hat. No role chooser:
  // a student account is only ever a student, and staff switch hats from the top bar.
  const allowed = (target: Page) => !signedIn || profile!.roles.includes(target as Role);
  const home: Page = signedIn ? homeWorkspace(profile!) : 'auth';
  const current = signedIn && (page === 'auth' || !allowed(page)) ? home : page;
  const navigate = (target: Page) => setPage(allowed(target) ? target : home);
  useEffect(() => { if (signedIn && profile!.roles.includes(current as Role)) rememberWorkspace(profile!.id, current as Role); }, [signedIn, current]); // eslint-disable-line react-hooks/exhaustive-deps
  useRegistrationLanding(signedIn, signedIn ? profile!.roles : [], navigate);
  // Leaving the public calendar: to sign up or sign in (registering a school), or into a workspace.
  const leaveCalendar = (target: CalendarExit) => {
    openCalendar(null);
    if (target === 'signin' || target === 'signup') { setAuthMode(target); setDemo(false); setPage('auth'); }
    else if (target === 'coach') { if (!signedIn) setDemo(true); navigate('coach'); }
    else setPage(home);
  };
  const content = useMemo(() => ({
    auth: <AuthPage onDemo={() => { setDemo(true); setPage('signin'); }}/>,
    signin: <SignInPage/>,
    student: signedIn ? <LiveStudentPage/> : <StudentPage/>, judge: <JudgePage/>, coach: signedIn ? <LiveCoachPage/> : <CoachPage/>,
    director: <DirectorPage/>,
    components: <ComponentsPage/>, styles: <StylesPage/>, states: <StatesPage/>
  })[current], [current, signedIn]);
  if (authConfigured && loading) return <div className="app auth-loading"><span className="spinner"/><p>Loading Orator…</p></div>;
  if (legal) return <div className={dark ? 'app dark' : 'app'}>{skip}<LegalView page={legal} onClose={() => openLegal(null)} onOpen={openLegal}/></div>;
  if (calendar) return <div className={dark ? 'app dark' : 'app'}>{skip}<CalendarView route={calendar} go={openCalendar} onExit={leaveCalendar} dark={dark} setDark={setDark}/>{footer}</div>;
  // A judge's private sign-in link (CoachJudges.tsx), and their rooms page afterwards.
  if (judgeLink) return <div className={dark ? 'app dark' : 'app'}>{skip}<JudgeLinkView key={judgeLink.token ?? 'rooms'} route={judgeLink} go={openJudgeLink} dark={dark} setDark={setDark} onExit={() => setPage(home)}/>{footer}</div>;
  // The live page for parents and spectators (Follow.tsx), no account needed.
  if (follow) return <div className={dark ? 'app dark' : 'app'}>{skip}<FollowView route={follow} onClose={() => openFollow(null)} dark={dark} setDark={setDark}/></div>;
  // Judge feedback (Feedback.tsx): the Orator team sees all of it, a director their own tournaments'.
  // Open ballot (OpenBallot.tsx): judge any meet with your own competitors, saved only on this device. No account needed.
  // The judge quick guide (JudgeGuide.tsx): public, so a QR code in a judge packet opens it on any phone.
  if (judgeGuide !== null) return <div className={dark ? 'app dark' : 'app'}>{skip}<JudgeGuideView eventId={judgeGuide} onClose={() => openJudgeGuide(null)} dark={dark} setDark={setDark}/>{footer}</div>;
  if (openBallot) return <div className={dark ? 'app dark' : 'app'}>{skip}<OpenBallotView onClose={() => openOpenBallot(false)} dark={dark} setDark={setDark}/></div>;
  if (feedback) return <div className={dark ? 'app dark' : 'app'}>{skip}<FeedbackView onClose={() => openFeedback(false)} dark={dark} setDark={setDark}/></div>;
  if (publicRoute) return <div className={dark ? 'app dark' : 'app'}>{skip}<PublicResultsView route={publicRoute} onClose={() => openPublic(null)} dark={dark} setDark={setDark}/></div>;
  if (authConfigured && !signedIn && !demo) return <div className={dark ? 'app dark' : 'app'}>{skip}<AuthPage key={authMode} initialMode={authMode} initialKind={pendingRegistration() ? 'staff' : undefined} notice={<RegistrationNotice/>} onDemo={() => { setDemo(true); setPage('signin'); }}/>{footer}</div>;
  return <NavigationContext.Provider value={navigate}><div className={dark ? 'app dark' : 'app'}>{skip}{signedIn ? <AccountNav page={current} setPage={navigate} onHatAdded={role => setPage(role)} dark={dark} setDark={setDark}/> : <PrototypeNav page={current} setPage={navigate} dark={dark} setDark={setDark}/>}{content}{footer}</div></NavigationContext.Provider>;
}

export default function App() {
  return <AuthProvider><StoreProvider><Workspace/></StoreProvider></AuthProvider>;
}
