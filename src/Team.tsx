import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Avatar, Badge, Button, Icon } from './ui';
import { useAuth } from './auth';
import { useStore } from './store';
import { ballotEvents } from './ballots';
import { CoachPractice, StudentPractice } from './Practice';
import { CoachEncore, StudentEncore } from './Encore';
import { readNames } from './rosterImport';
import { sameSchool } from './tournament';
import * as teamApi from './teamApi';
import type { RosterStudent, Team, TeamMember } from './teamApi';

const eventName = (id: string) => ballotEvents.find(event => event.id === id)?.name ?? id;
const initials = (name: string) => name.split(/\s+/).map(part => part[0]).join('').slice(0, 2).toUpperCase();
const message = (caught: unknown, fallback: string) => caught instanceof Error ? caught.message : fallback;

/** The signed-in user's season teams. */
export function useMyTeams() {
  const { live } = useStore();
  const [teams, setTeams] = useState<Team[] | null>(live ? null : []);
  const [error, setError] = useState('');
  const reload = useCallback(() => { if (!live) return; teamApi.myTeams().then(rows => { setTeams(rows); setError(''); }).catch(caught => { setTeams([]); setError(message(caught, 'Couldn’t load your team.')); }); }, [live]);
  useEffect(reload, [reload]);
  return { teams, error, reload };
}

/** A code with a copy button. */
function Code({ label, value, note }: { label: string; value: string; note: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* the code is on screen to copy by hand */ } };
  return <div className="team-code"><span><small>{label}</small><strong aria-label={`${label}: ${value.split('').join(' ')}`}>{value}</strong><small>{note}</small></span>
    <Button variant="secondary" icon="file" onClick={copy}>{copied ? 'Copied' : 'Copy'}</Button></div>;
}

/** Start a team, or join another coach's with their coach code. */
function StartTeam({ onDone }: { onDone: (teamId: string) => void }) {
  const { profile } = useAuth();
  const [school, setSchool] = useState(profile?.school ?? '');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'' | 'start' | 'join'>('');
  const [error, setError] = useState('');
  const run = (kind: 'start' | 'join', work: () => Promise<string>) => async (event: FormEvent) => {
    event.preventDefault(); setBusy(kind); setError('');
    try { onDone(await work()); } catch (caught) { setError(message(caught, 'Something went wrong. Try again.')); } finally { setBusy(''); }
  };
  return <section className="panel team-start" aria-labelledby="team-start-title">
    <div className="panel-head"><div><span className="eyebrow">Before the season, or any time</span><h2 id="team-start-title">Set up your team</h2>
      <p>Your team works without a tournament: add your students, set practice goals, and give students a code so they see their goals. When you enter a tournament, everything carries over.</p></div></div>
    <div className="team-start-grid">
      <form onSubmit={run('start', () => teamApi.createTeam(school))}>
        <h3>Start a team</h3>
        <label className="field"><span>School</span><input value={school} onChange={event => setSchool(event.target.value)} maxLength={120} required placeholder="e.g. Gothenburg High School" autoComplete="organization"/></label>
        <Button icon="plus" disabled={!school.trim() || !!busy}>{busy === 'start' ? 'Starting…' : 'Start my team'}</Button>
      </form>
      <form onSubmit={run('join', () => teamApi.joinTeam(code))}>
        <h3>Join a co-coach’s team</h3>
        <label className="field"><span>Coach code</span><input value={code} onChange={event => setCode(event.target.value.toUpperCase())} maxLength={6} required placeholder="6 letters and numbers" autoCapitalize="characters" spellCheck={false}/></label>
        <Button variant="secondary" icon="users" disabled={code.trim().length < 6 || !!busy}>{busy === 'join' ? 'Joining…' : 'Join team'}</Button>
      </form>
    </div>
    {error && <p className="sync-inline" role="alert"><Icon name="warning" size={14}/> {error}</p>}
  </section>;
}

/** The roster: add students by typing or pasting, see who has joined with an account, remove anyone. */
function Roster({ team, roster, members, onChange }: { team: Team; roster: RosterStudent[]; members: TeamMember[]; onChange: () => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const names = readNames(text);
  const joined = (name: string) => members.some(member => member.role === 'student' && member.name.trim().toLowerCase() === name.trim().toLowerCase());
  const add = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError(''); setNote('');
    try { const added = await teamApi.addToRoster(team.id, names, roster); setText(''); setNote(added ? `Added ${added} ${added === 1 ? 'student' : 'students'}.` : 'Everyone you listed is already on the roster.'); onChange(); }
    catch (caught) { setError(message(caught, 'Couldn’t add students.')); } finally { setBusy(false); }
  };
  const remove = async (student: RosterStudent) => {
    setError('');
    try { await teamApi.removeFromRoster(student.id); const member = members.find(item => item.role === 'student' && item.name.trim().toLowerCase() === student.name.trim().toLowerCase()); if (member) await teamApi.removeTeamMember(team.id, member.userId); onChange(); }
    catch (caught) { setError(message(caught, 'Couldn’t remove that student.')); }
  };
  const coaches = members.filter(member => member.role === 'coach');
  return <section className="panel team-roster" aria-labelledby="roster-title">
    <div className="panel-head"><div><h2 id="roster-title">Roster</h2><p>{roster.length} {roster.length === 1 ? 'student' : 'students'} · {roster.filter(student => joined(student.name)).length} joined with an account · coaches: {coaches.map(coach => coach.name).join(', ')}</p></div></div>
    <form className="team-add" onSubmit={add}>
      <label className="field"><span>Add students <small>One name per line, or paste rows from a spreadsheet (name first, then events)</small></span>
        <textarea value={text} onChange={event => setText(event.target.value)} rows={3} placeholder={'Avery Lane\nJordan Ruiz\tInformative, Poetry'}/></label>
      <Button icon="plus" disabled={!names.length || busy}>{busy ? 'Adding…' : names.length ? `Add ${names.length} ${names.length === 1 ? 'student' : 'students'}` : 'Add students'}</Button>
    </form>
    {note && <p className="team-note" role="status"><Icon name="check" size={14}/> {note}</p>}
    {error && <p className="sync-inline" role="alert"><Icon name="warning" size={14}/> {error}</p>}
    {roster.length > 0 && <ul className="team-list">{roster.map(student => <li key={student.id}>
      <Avatar initials={initials(student.name)} size="sm"/><span className="who"><strong>{student.name}</strong><small>{student.events.map(eventName).join(', ') || 'No events yet'}</small></span>
      {joined(student.name) ? <Badge tone="success" icon="check">Joined</Badge> : <Badge tone="neutral">No account yet</Badge>}
      <button className="icon-button" aria-label={`Remove ${student.name} from the roster`} onClick={() => remove(student)}><Icon name="close" size={15}/></button>
    </li>)}</ul>}
  </section>;
}

/**
 * A signed-in coach's season team: codes to share, the roster, and practice goals, all without a tournament.
 * `entries` adds students the coach has entered at the tournament showing (when its school matches the team).
 */
export function CoachTeam({ entryStudents = [], tournamentSchool = '', initialView = 'practice', practiceFor = '', fallback }: { entryStudents?: { name: string; events: string[] }[]; tournamentSchool?: string; initialView?: 'practice' | 'roster'; practiceFor?: string; fallback?: ReactNode }) {
  const { teams, error, reload } = useMyTeams();
  const [chosenId, setChosenId] = useState('');
  const [view, setView] = useState<'practice' | 'encore' | 'roster'>(initialView);
  const [roster, setRoster] = useState<RosterStudent[]>([]);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [listError, setListError] = useState('');
  const coachTeams = (teams ?? []).filter(team => team.role === 'coach');
  const team = coachTeams.find(item => item.id === chosenId) ?? coachTeams.find(item => tournamentSchool && sameSchool(item.school, tournamentSchool)) ?? coachTeams[0];
  const loadLists = useCallback(() => {
    if (!team) return;
    Promise.all([teamApi.listRoster(team.id), teamApi.listTeamMembers(team.id)]).then(([rows, people]) => { setRoster(rows); setMembers(people); setListError(''); }).catch(caught => setListError(message(caught, 'Couldn’t load the roster.')));
  }, [team?.id]);
  useEffect(loadLists, [loadLists]);
  const [codesBusy, setCodesBusy] = useState(false);
  if (teams === null) return <section className="panel"><p className="plan-note">Loading your team…</p></section>;
  // Without a team, a coach at a tournament still sets goals for the students they entered.
  if (!team) return <>{fallback}{error && <p className="sync-inline" role="alert"><Icon name="warning" size={14}/> {error}</p>}<StartTeam onDone={id => { setChosenId(id); reload(); }}/></>;
  // Practice covers the roster plus anyone entered at the tournament showing, for the same school.
  const matching = tournamentSchool && sameSchool(team.school, tournamentSchool);
  const students = [...roster.map(student => ({ name: student.name, events: student.events }))];
  if (matching) entryStudents.forEach(student => { const found = students.find(item => item.name.trim().toLowerCase() === student.name.trim().toLowerCase()); if (found) found.events = [...new Set([...found.events, ...student.events])]; else students.push(student); });
  students.sort((a, b) => a.name.localeCompare(b.name));
  const shown = students.length === 0 ? 'roster' : view;
  const changeCodes = async () => { setCodesBusy(true); try { await teamApi.newTeamCodes(team.id); reload(); } catch (caught) { setListError(message(caught, 'Couldn’t change the codes.')); } finally { setCodesBusy(false); } };
  return <div className="team-home">
    <section className="panel team-head" aria-labelledby="team-title">
      <div className="panel-head"><div><span className="eyebrow">Your team · works all year, no tournament needed</span><h2 id="team-title">{team.school}</h2>
        <p>Students join with the student code to see their practice goals. Give the coach code only to your assistant coaches.</p></div>
        {coachTeams.length > 1 && <select aria-label="Team" value={team.id} onChange={event => setChosenId(event.target.value)}>{coachTeams.map(item => <option key={item.id} value={item.id}>{item.school}</option>)}</select>}</div>
      <div className="team-codes">
        {team.studentCode && <Code label="Student code" value={team.studentCode} note="Students: sign up as a student, then enter it on Practice"/>}
        {team.coachCode && <Code label="Coach code" value={team.coachCode} note="Assistant coaches only"/>}
        <button type="button" className="gs-hide" disabled={codesBusy} onClick={changeCodes}>{codesBusy ? 'Changing…' : 'Make new codes'}</button>
      </div>
    </section>
    <div className="role-tabs" role="tablist" aria-label="Team"><button role="tab" aria-selected={shown === 'practice'} className={shown === 'practice' ? 'active' : ''} disabled={students.length === 0} onClick={() => setView('practice')}>Practice goals</button><button role="tab" aria-selected={shown === 'encore'} className={shown === 'encore' ? 'active' : ''} disabled={students.length === 0} onClick={() => setView('encore')}>Encore</button><button role="tab" aria-selected={shown === 'roster'} className={shown === 'roster' ? 'active' : ''} onClick={() => setView('roster')}>Roster <span className="tab-count">{roster.length}</span></button></div>
    {listError && <p className="sync-inline" role="alert"><Icon name="warning" size={14}/> {listError}</p>}
    {shown === 'roster' ? <Roster team={team} roster={roster} members={members} onChange={() => { setView('roster'); loadLists(); }}/>
      : shown === 'encore' ? <CoachEncore key={team.id} school={team.school} students={roster} teamId={team.id}/>
      : <CoachPractice key={practiceFor} school={team.school} students={students} initial={practiceFor} teamId={team.id}/>}
  </div>;
}

/** A student enters their coach's student code. */
export function JoinTeam({ onJoined, compact = false }: { onJoined: () => void; compact?: boolean }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const join = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('');
    try { await teamApi.joinTeam(code); setCode(''); onJoined(); } catch (caught) { setError(message(caught, 'Couldn’t join. Try again.')); } finally { setBusy(false); }
  };
  return <section className={`panel team-join${compact ? ' compact' : ''}`} aria-labelledby="join-title">
    <div className="panel-head"><div><h2 id="join-title">{compact ? 'Have a team code?' : 'Join your team'}</h2><p>Your coach gives you a 6-character student code. Join once to see your practice goals all year, before and between tournaments.</p></div></div>
    <form className="team-join-form" onSubmit={join}>
      <label className="field"><span>Student code</span><input value={code} onChange={event => setCode(event.target.value.toUpperCase())} maxLength={6} required placeholder="e.g. K7P2QX" autoCapitalize="characters" spellCheck={false}/></label>
      <Button icon="users" disabled={code.trim().length < 6 || busy}>{busy ? 'Joining…' : 'Join team'}</Button>
    </form>
    {error && <p className="sync-inline" role="alert"><Icon name="warning" size={14}/> {error}</p>}
  </section>;
}

/**
 * A signed-in student's practice goals. With a tournament approval, goals under that name; otherwise (or as
 * well) from the season team they joined. Offers the code form until they're on a team.
 */
export function StudentTeamPractice({ tournamentStudent }: { tournamentStudent?: { name: string; school: string } | null }) {
  const { teams, reload } = useMyTeams();
  const { reloadGoals } = useStore();
  const team = (teams ?? []).find(item => item.role === 'student');
  if (teams === null) return <section className="panel"><p className="plan-note">Loading…</p></section>;
  const who = tournamentStudent ?? (team ? { name: team.name, school: team.school } : null);
  const joined = () => { reload(); reloadGoals(); };
  return <>
    {team && <StudentEncore key={team.id} student={team.name} school={team.school} teamId={team.id}/>}
    {who && <StudentPractice student={who.name} school={who.school}/>}
    {team && tournamentStudent && !sameSchool(team.school, tournamentStudent.school) && <StudentPractice student={team.name} school={team.school}/>}
    {!team && <JoinTeam onJoined={joined} compact={!!who}/>}
  </>;
}
