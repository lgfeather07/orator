import { DirectorCoachJudges } from './CoachJudges';
import { JudgeOffersPanel, availabilityNote } from './JudgeOffers';
import { FollowSetting } from './Follow';
import { useState, type ReactNode } from 'react';
import { Avatar, Badge, Button, Icon, Progress } from './ui';
import { roundSpeakers, tournamentJudges, useStore } from './store';
import { ballotEvents } from './ballots';
import { FeeSettings, PaymentsPanel } from './Payments';
import { RoomsEditor, roomsNeeded } from './Rooms';
import { RoundTimes } from './RoundTimes';
import { StateQualifying } from './StateQualifying';
import { GettingStarted } from './GettingStarted';
import { EntryLimits, WaitlistPanel } from './Waitlist';
import { ListingSettings } from './Calendar';
import { RoundAlertsCard } from './Alerts';
import { availableForRound, defaultFees, divisionOf, entryLoad, isFinal, judgeConflict, loadLabel, roomNeeded, roomsFor, sameSchool, type Section, timeFor } from './tournament';
import { elimRoundLabel } from './semis';
import { AccessRequestsPanel, AccessScheduleSummary, AccessSectionFlag, accessibleSuffix } from './Accessibility';

const steps = ['Details', 'Entries', 'Judges', 'Schedule', 'Review'];
const eventName = (id: string) => ballotEvents.find(event => event.id === id)?.name ?? id;
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** A judge may not hear a speaker from their own school, or from a school they've said they know. */
function useScheduleChecks() {
  const { sections: everySection, entries, judges: judgePool, tournament: current } = useStore();
  // Preliminary rooms only; finals are managed on the Results tab.
  const sections = everySection.filter(section => !isFinal(section, current));
  const conflict = (section: Section) => {
    const judge = judgePool.find(item => item.id === section.judgeId);
    return !!judge && section.entryIds.some(id => { const entry = entries.find(item => item.id === id); return !!entry && judgeConflict(judge, entry.school); });
  };
  const unavailable = (section: Section) => { const judge = judgePool.find(item => item.id === section.judgeId); return !!judge && !availableForRound(judge, section.round); };
  const doubleBooked = (section: Section) => !!section.judgeId && sections.some(other => other.id !== section.id && other.round === section.round && other.judgeId === section.judgeId);
  const problems = sections.filter(section => !section.judgeId || conflict(section) || doubleBooked(section) || unavailable(section));
  return { conflict, doubleBooked, unavailable, problems };
}

/** Five-step tournament setup: details, coach entries, judges, the schedule, then publish and run. */
/** One group of less-used settings: closed until opened, with its current value on the closed row. */
function MoreSettings({ title, summary, children, open }: { title: string; summary: string; children: ReactNode; open?: boolean }) {
  return <details className="setup-more" open={open || undefined}><summary><span><strong>{title}</strong><small>{summary}</small></span><Icon name="chevron" size={16}/></summary><div className="setup-more-body">{children}</div></details>;
}

export function DirectorSetup({ judges }: { judges: ReactNode }) {
  const store = useStore();
  const { tournament, updateTournament, entries, submittedSchools, judges: judgePool } = store;
  const sections = store.sections.filter(section => !isFinal(section, tournament));
  const { conflict, doubleBooked, unavailable, problems } = useScheduleChecks();
  const [step, setStep] = useState(0);
  const [round, setRound] = useState(1);
  const [confirmReopen, setConfirmReopen] = useState(false);
  const [search, setSearch] = useState('');

  const schools = [...new Set(entries.map(entry => entry.school))].sort();
  const waiting = schools.filter(school => !submittedSchools.some(name => sameSchool(name, school)));
  const offered = tournament.eventIds;
  const emptyEvents = offered.filter(id => !entries.some(entry => entry.eventId === id));
  const outsideEvents = entries.filter(entry => !offered.includes(entry.eventId));
  const shown = entries.filter(entry => `${entry.student} ${entry.school} ${eventName(entry.eventId)}`.toLowerCase().includes(search.toLowerCase()));
  const roundSections = sections.filter(section => section.round === round);
  // Count each student once, by how many events they are in.
  const loads = [...new Map(entries.map(entry => [`${entry.school}|${entry.student}`.toLowerCase(), entryLoad(entries, entry.student, entry.school)])).values()];
  const loadCount = (count: number) => loads.filter(load => count === 4 ? load >= 4 : load === count).length;
  const built = sections.length > 0;
  const editable = tournament.status === 'registration';
  // The final-round format is fixed once the tournament starts or any room after the prelims exists (supabase/locks.sql).
  const formatLocked = tournament.status === 'running' || tournament.status === 'finished' || sections.some(section => section.round > tournament.rounds);
  const toggleEvent = (id: string) => updateTournament({ eventIds: offered.includes(id) ? offered.filter(item => item !== id) : ballotEvents.map(event => event.id).filter(item => item === id || offered.includes(item)) });

  const entriesOpen = store.entriesOpen;
  const novices = entries.filter(entry => divisionOf(entry) === 'novice').length;

  return <div className="setup-main">
    <GettingStarted onStep={setStep}/>
    <section className={`entries-switch ${entriesOpen ? 'open' : 'closed'}`} aria-label="Entries">
      <span className="entries-switch-icon"><Icon name={entriesOpen ? 'users' : 'lock'}/></span>
      <div><strong>{entriesOpen ? 'Entries are open' : 'Entries are closed'}</strong><small>{!editable ? 'The schedule is published, so entries stay closed. Reopen registration on the Review step to change them.' : entriesOpen ? `Coaches can add and drop students. ${entries.length} ${entries.length === 1 ? 'entry' : 'entries'} from ${schools.length} ${schools.length === 1 ? 'school' : 'schools'} so far.` : 'Coaches can’t add or drop students. You still can, from the Coach workspace or by reopening.'}</small></div>
      <Button variant={entriesOpen ? 'secondary' : 'primary'} icon={entriesOpen ? 'lock' : 'users'} disabled={!editable} aria-pressed={!entriesOpen} onClick={() => updateTournament({ entriesOpen: !entriesOpen })}>{entriesOpen ? 'Close entries' : 'Open entries'}</Button>
    </section>
    <div className="stepper" role="tablist" aria-label="Tournament setup steps">{steps.map((label, index) => <span className="stepper-item" key={label}>
      {index > 0 && <i/>}
      <button role="tab" aria-selected={step === index} className={step === index ? 'active' : index < step ? 'done' : ''} onClick={() => setStep(index)}><span>{index < step ? <Icon name="check"/> : index + 1}</span><small>{label}</small></button>
    </span>)}</div>

    {step === 0 && <section className="panel setup-step">
      <div className="panel-head"><div><h2>Tournament details</h2><p>The basics every coach, judge, and student sees.</p></div>{store.live ? <Badge tone="success" icon="check">Saved to your account</Badge> : <Button variant="secondary" icon="archive" onClick={() => { store.resetDemo(); setStep(0); }}>Reset demo</Button>}</div>
      <div className="details-grid">
        <label><span>Tournament name</span><input value={tournament.name} onChange={event => updateTournament({ name: event.target.value })}/></label>
        <label><span>Date</span><input value={tournament.date} onChange={event => updateTournament({ date: event.target.value })}/></label>
        <label><span>Host school</span><input value={tournament.host} onChange={event => updateTournament({ host: event.target.value })}/></label>
        <label><span>Most events per student</span><select value={tournament.maxEntries} disabled={!editable} onChange={event => updateTournament({ maxEntries: Number(event.target.value) })}>{[1, 2, 3, 4].map(count => <option key={count} value={count}>{count === 1 ? '1 event' : `${count} events`}</option>)}</select></label>
        <label><span>Final round{formatLocked && <small className="setting-locked"><Icon name="lock" size={12}/> Locked once the tournament starts</small>}</span><select value={tournament.format ?? 'finals'} disabled={formatLocked} onChange={event => updateTournament({ format: event.target.value as 'finals' | 'prelims' })}><option value="finals">Finals: top speakers advance to a final</option><option value="prelims">No finals: place from the preliminary rounds</option></select></label>
        {tournament.format === 'prelims' && <label><span>Places announced in each event</span><select value={tournament.placesAwarded ?? 6} onChange={event => updateTournament({ placesAwarded: Number(event.target.value) })}>{[3, 4, 5, 6, 8, 10].map(count => <option key={count} value={count}>Top {count}</option>)}</select></label>}
        <label><span>Preliminary rounds</span><select value={tournament.rounds} disabled={!editable} onChange={event => updateTournament({ rounds: Number(event.target.value) })}>{[2, 3, 4, 5].map(count => <option key={count} value={count}>{count} rounds</option>)}</select></label>
      </div>
      <div className="events-offered">
        <div className="field-label"><span>Events offered</span><small>{offered.length} of {ballotEvents.length} · official NSAA ballot built in for each</small></div>
        <div className="event-checks">{ballotEvents.map(event => <label key={event.id} className={offered.includes(event.id) ? 'on' : ''}>
          <input type="checkbox" checked={offered.includes(event.id)} disabled={!editable} onChange={() => toggleEvent(event.id)}/>
          <span><strong>{event.name}</strong><small>{event.time.min ? `${clock(event.time.min)}–${clock(event.time.max)}` : `${clock(event.time.max)} max`}{event.time.classAMax ? ` · ${clock(event.time.classAMax)} Class A` : ''}</small></span>
        </label>)}</div>
        {!editable && <p className="setup-locked"><Icon name="lock" size={14}/> Rounds and events are locked once registration closes. Reopen registration on the Review step to change them.</p>}
      </div>
      <div className="setup-more-list">
        <h3>More settings</h3>
        <MoreSettings title="Round times" summary={`Round 1 starts at ${timeFor(tournament, 1)}`}><RoundTimes/></MoreSettings>
        <MoreSettings title="Ballot options" summary={`${tournament.showRating ? 'Judges see a rating' : 'No rating shown to judges'}. Section marks ${tournament.sectionMarks === 'required' ? 'required' : 'optional'}.`}><div className="details-grid">
        <label className="check-setting"><input type="checkbox" checked={tournament.showRating ?? false} onChange={event => updateTournament({ showRating: event.target.checked })}/><span><strong>Show judges a rating</strong><small>Off: judges give section marks and ranks only. Orator still totals the marks for tiebreaks.</small></span></label>
        <label><span>Section marks (1–10) on e-ballots</span><select value={tournament.sectionMarks ?? 'optional'} onChange={event => updateTournament({ sectionMarks: event.target.value as 'optional' | 'required' })}><option value="optional">Optional: judges give a score out of 50</option><option value="required">Required: judges mark every section</option></select></label>
        </div></MoreSettings>
        <MoreSettings title="District contest" summary={tournament.stateQualifying ? `Top ${tournament.stateQualifying.qualifiers} qualify for State, ${tournament.stateQualifying.alternates} ${tournament.stateQualifying.alternates === 1 ? 'alternate' : 'alternates'}` : 'Off: an invitational'}><StateQualifying/></MoreSettings>
        <MoreSettings title="Fees and drops" summary={`$${(tournament.fees ?? defaultFees).entry} per entry, $${(tournament.fees ?? defaultFees).judge} per judge not brought`}><FeeSettings editable={editable}/></MoreSettings>
        <MoreSettings title="Entry limits" summary={tournament.schoolEntryCap || tournament.eventEntryCap ? [tournament.schoolEntryCap && `${tournament.schoolEntryCap} per school`, tournament.eventEntryCap && `${tournament.eventEntryCap} per event`].filter(Boolean).join(', ') : 'No limits'}><EntryLimits editable={editable}/></MoreSettings>
        <MoreSettings title="Public calendar and live page" summary={`${tournament.listed === false ? 'Not listed' : 'Listed on the calendar'}. Live page for parents ${tournament.followLive ? 'on' : 'off'}.`}><ListingSettings editable={editable}/><FollowSetting/></MoreSettings>
      </div>
    </section>}

    {step === 1 && <section className="panel setup-step">
      <div className="panel-head"><div><h2>Entries from coaches</h2><p>{entries.length} {entries.length === 1 ? 'entry' : 'entries'} for {loads.length} {loads.length === 1 ? 'student' : 'students'} from {schools.length} {schools.length === 1 ? 'school' : 'schools'}. Coaches add these from their own workspace.</p></div><span className="panel-head-actions"><Badge tone={entriesOpen ? 'info' : 'success'} icon={entriesOpen ? 'clock' : 'lock'}>{entriesOpen ? 'Entries open' : 'Entries closed'}</Badge>{editable && <Button variant="secondary" icon={entriesOpen ? 'lock' : 'users'} onClick={() => updateTournament({ entriesOpen: !entriesOpen })}>{entriesOpen ? 'Close entries' : 'Open entries'}</Button>}</span></div>
      <div className="school-grid">{schools.map(school => { const count = entries.filter(entry => entry.school === school).length; const done = !waiting.includes(school); return <div key={school} className={done ? '' : 'waiting'}>
        <strong>{school}</strong><span>{count} {count === 1 ? 'entry' : 'entries'}</span><Badge tone={done ? 'success' : 'warning'} icon={done ? 'check' : 'clock'}>{done ? 'Sent' : 'Still editing'}</Badge>
      </div>; })}</div>
      {waiting.length > 0 && <div className="setup-note warn"><Icon name="warning"/><span><strong>{waiting.join(', ')} {waiting.length === 1 ? 'hasn’t' : 'haven’t'} sent final entries.</strong> You can still build the schedule, but late changes will mean rebuilding it. {store.live ? '' : <>Try it: open the <strong>Coach</strong> workspace, add a student under Entries, and send them.</>}</span></div>}
      {outsideEvents.length > 0 && <div className="setup-note warn"><Icon name="warning"/><span><strong>{outsideEvents.length} {outsideEvents.length === 1 ? 'entry is' : 'entries are'} in an event you no longer offer</strong> and will be left off the schedule: {[...new Set(outsideEvents.map(entry => eventName(entry.eventId)))].join(', ')}.</span></div>}
      <div className="load-mix"><span className="eyebrow">Entered in</span>{[[1, 'One event'], [2, 'Double entered'], [3, 'Triple entered'], [4, 'Four events']].map(([count, label]) => <span key={label}><b>{loadCount(count as number)}</b>{label}</span>)}<small>Worked out from the entries. Multi-entered students choose which room to go to first.</small></div>
      <div className="load-mix"><span className="eyebrow">Division</span><span><b>{entries.length - novices}</b>Varsity</span><span><b>{novices}</b>Novice</span><small>Novice and varsity compete in separate rooms and break to separate finals.</small></div>
      <div className="entry-counts">{offered.map(id => { const count = entries.filter(entry => entry.eventId === id).length; const novice = entries.filter(entry => entry.eventId === id && divisionOf(entry) === 'novice').length; const rooms = Math.ceil((count - novice) / tournament.sectionSize) + Math.ceil(novice / tournament.sectionSize); return <span key={id} className={count ? '' : 'empty'}><b>{count}</b>{eventName(id)}<small>{count ? `${novice ? `${count - novice} varsity · ${novice} novice · ` : ''}${rooms} room${rooms > 1 ? 's' : ''}` : 'no entries'}</small></span>; })}</div>
      <WaitlistPanel/>
      <PaymentsPanel/>
      <AccessRequestsPanel director/>
      <div className="entry-browser">
        <label className="search-box"><Icon name="search"/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search student, school, or event"/></label>
        <div className="entry-browser-list" tabIndex={0} role="region" aria-label="All entries">{shown.map(entry => <div key={entry.id}><strong>{entry.student}{entryLoad(entries, entry.student, entry.school) > 1 && <em className="load-tag" title={loadLabel(entryLoad(entries, entry.student, entry.school))}>{entryLoad(entries, entry.student, entry.school)}×</em>}</strong><span>{entry.school}</span><span>{divisionOf(entry) === 'novice' ? 'Novice ' : ''}{eventName(entry.eventId)}</span></div>)}{shown.length === 0 && <p>No entries match “{search}”.</p>}</div>
      </div>
    </section>}

    {step === 2 && <div className="setup-judges"><div className="setup-note"><Icon name="info"/><span><strong>{judgePool.length} {judgePool.length === 1 ? 'judge is' : 'judges are'} available.</strong> {store.live ? 'Judges appear here once you approve them on the People tab. ' : ''}The schedule never gives a judge a room with a speaker from their own school, or from any school they say they know. Clean judges know none of the competitors. Preferences are used for finals only.</span></div>{store.live ? <ul className="judge-roll">{judgePool.map(judge => <li key={judge.id}><Avatar initials={judge.name.split(/\s+/).map(part => part[0]).join('').slice(0, 2).toUpperCase()} size="sm"/><strong>{judge.name}{judge.clean && <Badge tone="success" icon="check">Clean judge</Badge>}</strong><small>{judge.hired ? 'Hired by the host' : judge.school || 'No school affiliation'}{availabilityNote(judge, tournament.rounds, tournament.format !== 'prelims') ? `. ${availabilityNote(judge, tournament.rounds, tournament.format !== 'prelims')}` : ''}{judge.knows?.length ? `. Knows ${judge.knows.join(', ')}` : ''}{(store.judgePreferences[judge.id] ?? []).some(item => item.level === 'top') ? `. Top finals choices: ${ballotEvents.filter(event => (store.judgePreferences[judge.id] ?? []).some(item => item.id === event.id && item.level === 'top')).map(event => event.short).join(', ')}` : '. No finals preferences yet'}</small></li>)}{judgePool.length === 0 && <li className="empty">No approved judges yet. Rooms will be flagged “Needs a judge” until some are approved.</li>}</ul> : judges}<JudgeOffersPanel/>{store.live && <DirectorCoachJudges/>}</div>}

    {step === 3 && <section className="panel setup-step">
      <div className="panel-head"><div><h2>Schedule</h2><p>{built ? `${sections.length} rooms across ${tournament.rounds} rounds` : 'Sort every entry into rooms, rounds, and judges.'}</p></div>
        <span className="panel-head-actions"><label className="inline-select"><span>Most speakers per room</span><select value={tournament.sectionSize} disabled={!editable} onChange={event => updateTournament({ sectionSize: Number(event.target.value) })}>{[5, 6, 7, 8].map(size => <option key={size} value={size}>{size}</option>)}</select></label>
        <Button icon={built ? 'sparkle' : 'plus'} variant={built ? 'secondary' : 'primary'} disabled={entries.length === 0} onClick={() => { store.generateSchedule(); setRound(1); }}>{built ? 'Rebuild' : 'Build schedule'}</Button></span></div>
      <MoreSettings title="Rooms" open={(tournament.rooms ?? []).length < roomsNeeded(tournament, entries)} summary={`${(tournament.rooms ?? []).length} rooms, ${(tournament.accessibleRooms ?? []).length} accessible${(tournament.rooms ?? []).length < roomsNeeded(tournament, entries) ? `. ${roomsNeeded(tournament, entries) - (tournament.rooms ?? []).length} more needed for the busiest round` : ''}`}><RoomsEditor editable/></MoreSettings>
      {!built ? <div className="schedule-empty"><span className="upload-illustration"><Icon name="clock" size={30}/></span><h3>No schedule yet</h3><p>Orator splits each event into rooms of up to {tournament.sectionSize}, spreads teammates across rooms, mixes the rooms each round, and assigns judges with no school conflicts.</p><Button icon="plus" onClick={() => store.generateSchedule()}>Build schedule</Button></div> : <>
        <div className="schedule-tools"><div className="segmented">{Array.from({ length: tournament.rounds }, (_, index) => index + 1).map(number => <button key={number} className={round === number ? 'active' : ''} onClick={() => setRound(number)}>Round {number} · {timeFor(tournament, number)}</button>)}</div>
          <Badge tone={problems.length ? 'warning' : 'success'} icon={problems.length ? 'warning' : 'check'}>{problems.length ? `${problems.length} room${problems.length > 1 ? 's need' : ' needs'} attention` : 'Every room has a judge'}</Badge></div>
        {tournament.status !== 'registration' && <div className="schedule-live"><Icon name="bell" size={16}/><div><strong>The schedule is published. Changes go out right away.</strong><small>Swap a judge below and coaches and judges see “Schedule updated” with what moved.{problems.length ? ' Rooms that need a judge are flagged.' : ''}</small>
          {store.scheduleChanges.some(change => change.kind !== 'entries') && <ul>{store.scheduleChanges.filter(change => change.kind !== 'entries').slice(0, 5).map(change => <li key={change.id}><time>{change.time}</time> {change.text}</li>)}</ul>}</div></div>}
        <AccessScheduleSummary/>
        <p className="schedule-hint"><Icon name="info" size={14}/> Students tagged double or triple entered are in more than one room this round. They choose which to go to first, so judges see the same tag and know to expect them late or let them leave early.</p>
        <div className="section-grid">{roundSections.map(section => {
          const flagged = !section.judgeId || conflict(section) || doubleBooked(section) || unavailable(section);
          return <article key={section.id} className={flagged ? 'flagged' : ''}>
            <header><div><label className="room-pick"><span className="sr-only">Room for {eventName(section.eventId)} {section.label}</span><select className={roomNeeded(section.room) ? 'needed' : ''} value={section.room} onChange={event => store.assignRoom(section.id, event.target.value)}>{[...new Set([section.room, ...roomsFor(tournament)])].map(room => { const taken = roundSections.some(other => other.id !== section.id && other.room === room); return <option key={room} value={room}>{room}{accessibleSuffix(tournament, room)}{taken ? ' (in use)' : ''}</option>; })}</select></label><strong>{eventName(section.eventId)}</strong><small>{section.label} · {section.entryIds.length} speakers</small></div>
              <label><span>Judge</span><select aria-label={`Judge for ${eventName(section.eventId)} ${section.label}`} value={section.judgeId ?? ''} onChange={event => store.assignJudge(section.id, event.target.value || null)}><option value="">Needs a judge</option>{judgePool.map(judge => <option key={judge.id} value={judge.id}>{judge.name}{judge.clean ? ' · clean' : judge.school ? ` · ${judge.school}` : judge.hired ? ' · hired' : ''}{availableForRound(judge, section.round) ? '' : ' · not available this round'}</option>)}</select></label></header>
            {flagged && <p className="section-flag"><Icon name="warning" size={14}/> {!section.judgeId ? 'No judge is free for this room. Pick one or add judges.' : conflict(section) ? 'This judge is from, or knows, the school of a speaker here.' : unavailable(section) ? `This judge said they can’t judge Round ${section.round}.` : 'This judge is already in another room this round.'}</p>}
            <AccessSectionFlag section={section}/>
            <ol>{section.entryIds.map(id => { const entry = entries.find(item => item.id === id); const load = entryLoad(entries, entry?.student ?? '', entry?.school ?? ''); return entry ? <li key={id}><span>{entry.student}</span><small>{entry.school}</small>{load > 1 && <em className="load-tag" title={loadLabel(load)}>{loadLabel(load)}</em>}</li> : null; })}</ol>
          </article>;
        })}</div>
      </>}
    </section>}

    {step === 4 && <section className="panel setup-step">
      <div className="panel-head"><div><h2>Review and run</h2><p>Confirm the setup, publish the schedule, and run the day.</p></div><Badge tone={tournament.status === 'registration' ? 'info' : 'success'} icon={tournament.status === 'registration' ? 'info' : 'check'}>{{ registration: 'Not published yet', scheduled: 'Schedule published', running: 'Tournament running', finished: 'Tournament finished' }[tournament.status]}</Badge></div>
      <div className="review-list">{([
        ['Tournament details', `${tournament.name} · ${tournament.date} · ${tournament.rounds} rounds · ${offered.length} events`, emptyEvents.length === 0, emptyEvents.length ? `${emptyEvents.length} offered event${emptyEvents.length > 1 ? 's have' : ' has'} no entries` : '', 0],
        ['Entries', `${entries.length} entries from ${schools.length} schools`, waiting.length === 0, waiting.length ? `${waiting.length} school${waiting.length > 1 ? 's are' : ' is'} still editing` : '', 1],
        ['Schedule', built ? `${sections.length} rooms across ${tournament.rounds} rounds` : 'Not built yet', built && problems.length === 0, !built ? 'Build the schedule first' : problems.length ? `${problems.length} room${problems.length > 1 ? 's need' : ' needs'} a judge` : '', 3],
      ] as [string, string, boolean, string, number][]).map(([title, detail, ok, note, target]) => <button key={title} onClick={() => setStep(target)}>
        <span className={ok ? 'ok' : 'warn'}><Icon name={ok ? 'check' : 'warning'}/></span><span><strong>{title}</strong><small>{detail}{note ? ` · ${note}` : ''}</small></span><Badge tone={ok ? 'success' : 'warning'}>{ok ? 'Ready' : 'Needs work'}</Badge><Icon name="arrow"/>
      </button>)}</div>

      <div className="run-steps">{([
        ['scheduled', 'Publish the schedule', 'Closes registration. Coaches, judges, and students see rooms and times.'],
        ['running', 'Start the tournament', 'Opens ballots for judges. Students see nothing about results.'],
        ['finished', 'End the tournament', 'Locks every ballot and sends each school its invoice. Coaches can then release results to their students.'],
      ] as ['scheduled' | 'running' | 'finished', string, string][]).map(([target, title, detail], index) => {
        const order = ['registration', 'scheduled', 'running', 'finished']; const at = order.indexOf(tournament.status); const done = at >= index + 1; const next = at === index;
        return <div key={target} className={done ? 'done' : next ? 'next' : ''}><span>{done ? <Icon name="check" size={16}/> : index + 1}</span><div><strong>{title}</strong><small>{detail}</small></div>
          {done ? <Badge tone="success" icon="check">Done</Badge> : <Button disabled={!next || (target === 'scheduled' && !built)} onClick={() => updateTournament({ status: target })}>{title.split(' ')[0]}</Button>}</div>;
      })}
        {tournament.status === 'finished' && <div className="run-after"><Icon name="file" size={16}/><span>Each school can now see its invoice. {store.live ? 'See what each owes' : 'Track what each has paid'} under <strong>Fees and payments</strong> on the Entries step.</span><Button variant="secondary" onClick={() => setStep(1)}>{store.live ? 'See fees' : 'See payments'}</Button></div>}
        {tournament.status !== 'registration' && (confirmReopen
          ? <div className="run-confirm" role="alert"><span><strong>Reopen registration?</strong> {tournament.status === 'finished' ? 'Published results come down and ballots unlock.' : 'Judges lose access to ballots until you publish again.'} Rooms stay as they are.</span><Button variant="secondary" onClick={() => setConfirmReopen(false)}>Keep it as it is</Button><Button onClick={() => { setConfirmReopen(false); updateTournament({ status: 'registration' }); }}>Reopen registration</Button></div>
          : <button className="run-undo" onClick={() => setConfirmReopen(true)}>Reopen registration and start over</button>)}
      </div>

      <div className="visibility">
        <div className="visibility-head"><span className="eyebrow">Who sees what, and when</span><h3>Students see results only when their coach releases them</h3><p>Rankings and judge comments are hidden from students for the whole tournament. Once you end the tournament, each coach decides when to release their own team’s results. Coaches and the tab room see ballots as they are submitted.</p></div>
        {!store.live && <div className="visibility-note"><Icon name="info"/><span>Try it: end the tournament here, open the <strong>Coach</strong> workspace and release results under Ballot review, then look at the <strong>Student</strong> workspace.</span></div>}
      </div>

      <RoundAlertsCard/>
    </section>}

    <div className="setup-nav">
      <Button variant="secondary" disabled={step === 0} onClick={() => setStep(step - 1)}>Back</Button>
      <span>Step {step + 1} of {steps.length} · {steps[step]}</span>
      <Button icon="arrow" disabled={step === steps.length - 1} onClick={() => setStep(step + 1)}>{step === steps.length - 1 ? 'Last step' : `Continue to ${steps[step + 1]}`}</Button>
    </div>
  </div>;
}

/** Live numbers beside the setup steps. */
export function SetupSummary() {
  const { tournament, entries, issues, sections: everySection } = useStore();
  const sections = everySection.filter(section => !isFinal(section, tournament));
  const { problems } = useScheduleChecks();
  const schools = new Set(entries.map(entry => entry.school)).size;
  const openIssues = issues.filter(issue => issue.status === 'open').length;
  const stage = ['registration', 'scheduled', 'running', 'finished'].indexOf(tournament.status);
  return <aside className="setup-aside">
    <div className="summary-card">
      <span className="eyebrow">{tournament.date}</span><h3>{tournament.name}</h3>
      <div className="summary-stage">{['Registration', 'Published', 'Running', 'Finished'].map((label, index) => <span key={label} className={index < stage ? 'done' : index === stage ? 'now' : ''}>{label}</span>)}</div>
      <dl><div><dt>Entries</dt><dd>{entries.length}</dd></div><div><dt>Schools</dt><dd>{schools}</dd></div><div><dt>Events</dt><dd>{tournament.eventIds.length}</dd></div><div><dt>Rooms / round</dt><dd>{sections.length ? Math.round(sections.length / tournament.rounds) : '—'}</dd></div></dl>
    </div>
    {sections.length > 0 && problems.length > 0 && <div className="alert-card"><span><Icon name="warning"/></span><div><strong>{problems.length} room{problems.length > 1 ? 's need' : ' needs'} a judge</strong><p>Fix these on the Schedule step before you publish.</p></div></div>}
    <div className={`tip-card ${openIssues ? 'has-issues' : ''}`}><Icon name={openIssues ? 'warning' : 'check'}/><div><strong>{openIssues ? `${openIssues} open issue${openIssues > 1 ? 's' : ''}` : 'No open issues'}</strong><p>{openIssues ? 'See the Issues tab for what was reported and where.' : 'Reports from students, judges, and coaches show up on the Issues tab.'}</p></div></div>
  </aside>;
}

/** Morning check-in board: which judges have arrived, searchable by judge, room, or event. */
/** Signed in: the tournament's approved judges, where each one is in the chosen round, and who has arrived. */
function LiveCheckInBoard() {
  const { judges, judgeCheckedIn, toggleJudge, sections, tournament } = useStore();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'missing'>('all');
  const rounds = [...new Set(sections.map(section => section.round))].sort((a, b) => a - b);
  const [round, setRound] = useState(rounds[0] ?? 1);
  const roomOf = (id: string) => sections.find(section => section.round === round && section.judgeId === id);
  const arrived = judges.filter(judge => judgeCheckedIn[judge.id]).length;
  const rows = judges.filter(judge => `${judge.name} ${judge.school} ${roomOf(judge.id)?.room ?? ''}`.toLowerCase().includes(query.toLowerCase()) && (filter === 'all' || !judgeCheckedIn[judge.id]));
  return <div className="checkin-layout single">
    <section className="panel">
      <div className="panel-head"><div><h2>Judge check-in</h2><p>Mark each judge as they arrive. Saved for everyone running the tab room.</p></div><Badge tone={judges.length && arrived === judges.length ? 'success' : 'warning'} icon={judges.length && arrived === judges.length ? 'check' : 'clock'}>{arrived} of {judges.length} checked in</Badge></div>
      <div className="checkin-tools">
        <label className="search-box"><Icon name="search"/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search judge, school, or room"/></label>
        {rounds.length > 0 && <label className="inline-select"><span>Rooms for</span><select value={round} onChange={event => setRound(Number(event.target.value))}>{rounds.map(number => <option key={number} value={number}>{number > tournament.rounds ? elimRoundLabel(number, tournament, sections) : `Round ${number}`}</option>)}</select></label>}
        <div className="segmented"><button className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>All judges</button><button className={filter === 'missing' ? 'active' : ''} onClick={() => setFilter('missing')}>Not checked in</button></div>
      </div>
      {judges.length === 0 ? <p className="checkin-empty">No approved judges yet. Approve them on the People tab.</p> : <div className="checkin-list">{rows.map(judge => { const room = roomOf(judge.id); return <div key={judge.id} className={judgeCheckedIn[judge.id] ? 'in' : ''}>
        <Avatar initials={judge.name.split(/\s+/).map(part => part[0]).join('').slice(0, 2).toUpperCase()} size="sm"/>
        <span><strong>{judge.name}</strong><small>{judge.clean ? 'Clean judge' : judge.school || 'No school affiliation'}</small></span>
        <span><strong>{room?.room ?? 'No room'}</strong><small>{room ? `${eventName(room.eventId)} · ${room.label}` : 'Not assigned this round'}</small></span>
        <Badge tone={judgeCheckedIn[judge.id] ? 'success' : 'warning'} icon={judgeCheckedIn[judge.id] ? 'check' : 'clock'}>{judgeCheckedIn[judge.id] ? 'Checked in' : 'Not here yet'}</Badge>
        <button className="checkin-action" onClick={() => toggleJudge(judge.id)}>{judgeCheckedIn[judge.id] ? 'Undo' : 'Check in'}</button>
      </div>; })}{rows.length === 0 && <p className="checkin-empty">No judges match.</p>}</div>}
    </section>
  </div>;
}

export function CheckInBoard() {
  const { judgeCheckedIn, toggleJudge, speakerPresence, live } = useStore();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'missing'>('all');
  const arrived = tournamentJudges.filter(judge => judgeCheckedIn[judge.id]).length;
  const rows = tournamentJudges.filter(judge => `${judge.name} ${judge.room} ${judge.event} ${judge.school}`.toLowerCase().includes(query.toLowerCase()) && (filter === 'all' || !judgeCheckedIn[judge.id]));
  const present = roundSpeakers.filter(speaker => speakerPresence[speaker.code] === 'present').length;
  const noShow = roundSpeakers.filter(speaker => speakerPresence[speaker.code] === 'absent');
  if (live) return <LiveCheckInBoard/>;
  return <div className="checkin-layout">
    <section className="panel">
      <div className="panel-head"><div><h2>Judge check-in</h2><p>Round 2 · starts 9:30 AM</p></div><Badge tone={arrived === tournamentJudges.length ? 'success' : 'warning'} icon={arrived === tournamentJudges.length ? 'check' : 'clock'}>{arrived} of {tournamentJudges.length} checked in</Badge></div>
      <div className="checkin-tools">
        <label className="search-box"><Icon name="search"/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search judge, room, or event"/></label>
        <div className="segmented"><button className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>All judges</button><button className={filter === 'missing' ? 'active' : ''} onClick={() => setFilter('missing')}>Not checked in</button></div>
      </div>
      <div className="checkin-list">{rows.map(judge => <div key={judge.id} className={judgeCheckedIn[judge.id] ? 'in' : ''}>
        <Avatar initials={judge.name.split(' ').map(part => part[0]).join('').slice(0, 2)} size="sm"/>
        <span><strong>{judge.name}</strong><small>{judge.school}</small></span>
        <span><strong>{judge.room}</strong><small>{judge.event}</small></span>
        <Badge tone={judgeCheckedIn[judge.id] ? 'success' : 'warning'} icon={judgeCheckedIn[judge.id] ? 'check' : 'clock'}>{judgeCheckedIn[judge.id] ? 'Checked in' : 'Not here yet'}</Badge>
        <button className="checkin-action" onClick={() => toggleJudge(judge.id)}>{judgeCheckedIn[judge.id] ? 'Undo' : 'Check in'}</button>
      </div>)}{rows.length === 0 && <p className="checkin-empty">No judges match “{query}”.</p>}</div>
    </section>
    <aside className="panel checkin-aside">
      <div className="panel-head"><div><h2>Room 214 · Informative</h2><p>Speakers checked in by Judge Leather</p></div></div>
      <div className="checkin-room"><strong>{present} of {roundSpeakers.length}</strong><span>speakers present</span><Progress value={Math.round((present / roundSpeakers.length) * 100)}/></div>
      {roundSpeakers.map(speaker => <div className="checkin-speaker" key={speaker.code}><span>{speaker.code}</span><strong>{speaker.name}</strong><Badge tone={speakerPresence[speaker.code] === 'present' ? 'success' : speakerPresence[speaker.code] === 'absent' ? 'danger' : 'neutral'}>{speakerPresence[speaker.code] === 'present' ? 'Present' : speakerPresence[speaker.code] === 'absent' ? 'No-show' : 'Waiting'}</Badge></div>)}
      {noShow.length > 0 && <div className="checkin-alert"><Icon name="warning"/><span>{noShow.map(speaker => speaker.name).join(', ')} marked no-show.</span></div>}
    </aside>
  </div>;
}
