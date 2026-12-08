import { useState } from 'react';
import { Avatar, Badge, Button, Icon } from './ui';
import { ballotEvents } from './ballots';
import { addDays, dayText, isPast, minutes, overlaps, parseDate, sortSlots, timeText, todayKey, usePracticeCalendar, weekOf, type PracticeSlot } from './practiceCalendar';
import './practiceCalendar.css';

/**
 * Practice calendar. Coaches (and the other coaches on the team) post the times they can run practice;
 * students sign up for a time with a coach from their own page. Demo: kept in this browser.
 */

const initials = (name: string) => name.split(/\s+/).filter(Boolean).map(part => part[0]).join('').slice(0, 2).toUpperCase();
const first = (name: string) => name.split(' ')[0];
const eventShort = (id: string) => ballotEvents.find(event => event.id === id)?.name ?? id;
const eventsText = (ids: string[]) => ids.length ? ids.map(eventShort).join(', ') : 'Any event';
const spotsLeft = (slot: PracticeSlot) => Math.max(0, slot.spots - slot.signups.length);
const rangeText = (slot: PracticeSlot) => `${timeText(slot.start)}–${timeText(slot.end)}`;
const weekText = (monday: string) => { const sunday = addDays(monday, 6); const a = parseDate(monday), b = parseDate(sunday); const month = (d: Date) => d.toLocaleDateString('en-US', { month: 'short' });
  return a.getMonth() === b.getMonth() ? `${month(a)} ${a.getDate()}–${b.getDate()}` : `${month(a)} ${a.getDate()} – ${month(b)} ${b.getDate()}`; };

// ── Coach ──

export function CoachPracticeCalendar({ me = 'Erin Johnson' }: { me?: string }) {
  const { calendar, addSlots, removeSlot, addCoach, removeCoach, reset } = usePracticeCalendar();
  const [week, setWeek] = useState(() => weekOf(todayKey()));
  const [coachFilter, setCoachFilter] = useState('all');
  const [adding, setAdding] = useState(false);
  const [newCoach, setNewCoach] = useState('');
  const today = todayKey();
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const shown = calendar.slots.filter(slot => coachFilter === 'all' || slot.coach === coachFilter);
  const inWeek = shown.filter(slot => slot.date >= week && slot.date <= addDays(week, 6));
  const signedUp = inWeek.reduce((sum, slot) => sum + slot.signups.length, 0);
  const openSpots = inWeek.filter(slot => !isPast(slot)).reduce((sum, slot) => sum + spotsLeft(slot), 0);
  const filter = calendar.coaches.includes(coachFilter) ? coachFilter : 'all';
  const addCoachNow = () => { const name = newCoach.trim().replace(/\s+/g, ' '); if (!name) return; addCoach(name); setNewCoach(''); };

  return <section className="panel pc" aria-labelledby="pc-title">
    <div className="panel-head"><div><h2 id="pc-title">Practice calendar</h2><p>Post the times you and your co-coaches can run practice. Students sign up from their own page.</p></div>
      <Button icon={adding ? 'close' : 'plus'} onClick={() => setAdding(!adding)}>{adding ? 'Close' : 'Add practice time'}</Button></div>

    {adding && <AddPractice coaches={calendar.coaches} me={calendar.coaches.includes(me) ? me : calendar.coaches[0] ?? ''} existing={calendar.slots}
      onAdd={slots => { addSlots(slots); setAdding(false); setWeek(weekOf(slots[0].date)); if (coachFilter !== 'all' && coachFilter !== slots[0].coach) setCoachFilter('all'); }}/>}

    <div className="pc-coaches">
      <span className="pc-label" id="pc-coaches-label">Coaches on this team</span>
      <div className="pc-chips" role="group" aria-labelledby="pc-coaches-label">
        <button type="button" aria-pressed={filter === 'all'} onClick={() => setCoachFilter('all')}>Everyone</button>
        {calendar.coaches.map(coach => <span key={coach} className="pc-chip">
          <button type="button" aria-pressed={filter === coach} onClick={() => setCoachFilter(coach)}><Avatar initials={initials(coach)} size="sm"/>{coach}{coach === me ? ' (you)' : ''}</button>
          {coach !== me && <button type="button" className="pc-chip-x" aria-label={`Remove ${coach} from the team`} onClick={() => { if (window.confirm(`Remove ${coach}? Their upcoming practice times are removed too, and students signed up for them lose those spots.`)) { removeCoach(coach); if (coachFilter === coach) setCoachFilter('all'); } }}><Icon name="close" size={12}/></button>}
        </span>)}
      </div>
      <form className="pc-add-coach" onSubmit={event => { event.preventDefault(); addCoachNow(); }}>
        <label htmlFor="pc-new-coach" className="sr-only">Add a coach by name</label>
        <input id="pc-new-coach" value={newCoach} onChange={change => setNewCoach(change.target.value)} placeholder="Add a coach by name" maxLength={60}/>
        <button type="submit" className="button button-secondary" disabled={!newCoach.trim()}><Icon name="plus"/><span>Add</span></button>
      </form>
    </div>

    <div className="pc-weekbar">
      <div className="pc-weeknav">
        <button type="button" className="icon-button" aria-label="Previous week" onClick={() => setWeek(addDays(week, -7))}><span aria-hidden="true">‹</span></button>
        <strong aria-live="polite">{weekText(week)}</strong>
        <button type="button" className="icon-button" aria-label="Next week" onClick={() => setWeek(addDays(week, 7))}><span aria-hidden="true">›</span></button>
        {week !== weekOf(today) && <button type="button" className="pc-link" onClick={() => setWeek(weekOf(today))}>This week</button>}
      </div>
      <span className="pc-summary">{inWeek.length} {inWeek.length === 1 ? 'practice' : 'practices'} · {signedUp} signed up · {openSpots} open {openSpots === 1 ? 'spot' : 'spots'}</span>
    </div>

    <div className="pc-week">{days.map(day => { const slots = inWeek.filter(slot => slot.date === day).sort(sortSlots); return <div key={day} className={`pc-day ${day === today ? 'today' : ''} ${day < today ? 'past' : ''}`}>
      <h3><span>{parseDate(day).toLocaleDateString('en-US', { weekday: 'short' })}</span> {parseDate(day).getDate()}{day === today && <Badge tone="info">Today</Badge>}</h3>
      {slots.length === 0 ? <p className="pc-none">No practice</p> : slots.map(slot => <article key={slot.id} className={`pc-slot ${isPast(slot) ? 'done' : ''}`} aria-label={`${slot.coach}, ${dayText(slot.date, 'long')}, ${rangeText(slot)}`}>
        <div className="pc-slot-top"><strong>{rangeText(slot)}</strong>{!isPast(slot) && <button type="button" className="pc-slot-x" aria-label={`Remove ${first(slot.coach)}’s ${timeText(slot.start)} practice on ${dayText(slot.date)}`} onClick={() => { if (!slot.signups.length || window.confirm(`Remove this practice? ${slot.signups.join(', ')} ${slot.signups.length === 1 ? 'is' : 'are'} signed up and will lose the spot.`)) removeSlot(slot.id); }}><Icon name="close" size={12}/></button>}</div>
        <span className="pc-coach"><Avatar initials={initials(slot.coach)} size="sm"/>{slot.coach}</span>
        <small>{slot.place || 'Place not set'} · {eventsText(slot.events)}</small>
        <span className={`pc-count ${spotsLeft(slot) === 0 ? 'full' : ''}`}>{slot.signups.length} of {slot.spots} signed up{spotsLeft(slot) === 0 ? ' · full' : ''}</span>
        {slot.signups.length > 0 && <ul className="pc-names">{slot.signups.map(name => <li key={name}>{name}</li>)}</ul>}
        {slot.note && <p className="pc-note">{slot.note}</p>}
      </article>)}
    </div>; })}</div>
    <p className="pc-foot"><Icon name="info" size={14}/> Demo: the calendar is saved in this browser, so the Student view shows the same times. <button type="button" className="pc-link" onClick={() => { if (window.confirm('Put the sample practice calendar back? Times and sign-ups you added are removed.')) reset(); }}>Reset sample calendar</button></p>
  </section>;
}

function AddPractice({ coaches, me, existing, onAdd }: { coaches: string[]; me: string; existing: PracticeSlot[]; onAdd: (slots: PracticeSlot[]) => void }) {
  const today = todayKey();
  const [coach, setCoach] = useState(me);
  const [date, setDate] = useState(today);
  const [start, setStart] = useState('15:30');
  const [end, setEnd] = useState('16:30');
  const [place, setPlace] = useState('');
  const [spots, setSpots] = useState('4');
  const [events, setEvents] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [weeks, setWeeks] = useState('1');
  const [error, setError] = useState('');
  const submit = () => {
    const count = Number(spots);
    if (!coach) return setError('Add a coach to the team first.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setError('Choose a date.');
    if (date < today) return setError('Choose today or a later date.');
    if (!start || !end || minutes(end) <= minutes(start)) return setError('The end time has to be after the start time.');
    if (date === today && minutes(end) <= new Date().getHours() * 60 + new Date().getMinutes()) return setError('That time has already passed today.');
    if (!Number.isInteger(count) || count < 1 || count > 40) return setError('Spots must be a whole number from 1 to 40.');
    const slots: PracticeSlot[] = Array.from({ length: Number(weeks) }, (_, i) => ({ id: `p${Date.now().toString(36)}${i}${Math.random().toString(36).slice(2, 6)}`, coach, date: addDays(date, 7 * i), start, end, place: place.trim(), events, spots: count, note: note.trim(), signups: [] }));
    const clash = slots.map(slot => existing.find(other => other.coach === coach && overlaps(other, slot))).find(Boolean);
    if (clash) return setError(`${first(coach)} already has a practice ${dayText(clash.date)} from ${rangeText(clash)}.`);
    setError(''); onAdd(slots);
  };
  return <div className="pc-form" role="group" aria-labelledby="pc-form-title">
    <h3 id="pc-form-title">Add a practice time</h3>
    <div className="pc-fields">
      <label><span>Coach</span><select value={coach} onChange={change => setCoach(change.target.value)}>{coaches.map(name => <option key={name} value={name}>{name}</option>)}</select></label>
      <label><span>Date</span><input type="date" value={date} min={today} onChange={change => setDate(change.target.value)}/></label>
      <label><span>Starts</span><input type="time" value={start} step={300} onChange={change => setStart(change.target.value)}/></label>
      <label><span>Ends</span><input type="time" value={end} step={300} onChange={change => setEnd(change.target.value)}/></label>
      <label><span>Where <small>optional</small></span><input value={place} onChange={change => setPlace(change.target.value)} placeholder="e.g. Room 118" maxLength={60}/></label>
      <label><span>Spots</span><input inputMode="numeric" value={spots} onChange={change => setSpots(change.target.value.replace(/\D/g, '').slice(0, 2))}/></label>
      <label><span>Repeat</span><select value={weeks} onChange={change => setWeeks(change.target.value)}><option value="1">Just this date</option>{[2, 3, 4, 6, 8].map(n => <option key={n} value={n}>Same time for {n} weeks</option>)}</select></label>
      <label className="pc-wide"><span>Note for students <small>optional</small></span><input value={note} onChange={change => setNote(change.target.value)} placeholder="e.g. Bring your current draft" maxLength={140}/></label>
    </div>
    <fieldset className="pc-events"><legend>Events <small>none picked means any event</small></legend>
      {ballotEvents.map(event => <label key={event.id}><input type="checkbox" checked={events.includes(event.id)} onChange={() => setEvents(events.includes(event.id) ? events.filter(id => id !== event.id) : [...events, event.id])}/><span>{event.name}</span></label>)}
    </fieldset>
    {error && <p className="sync-inline" role="alert"><Icon name="warning" size={14}/> {error}</p>}
    <div className="pc-form-actions"><Button icon="check" onClick={submit}>{weeks === '1' ? 'Add practice' : `Add ${weeks} practices`}</Button></div>
  </div>;
}

// ── Student ──

export function StudentPracticeSignup({ student, events: myEvents = [] }: { student: string; events?: string[] }) {
  const { calendar, signUp, cancel } = usePracticeCalendar();
  const [coach, setCoach] = useState('all');
  const [mineOnly, setMineOnly] = useState(false);
  const [message, setMessage] = useState<{ id: string; text: string; ok: boolean } | null>(null);
  const upcoming = calendar.slots.filter(slot => !isPast(slot)).sort(sortSlots);
  const mine = upcoming.filter(slot => slot.signups.includes(student));
  const open = upcoming.filter(slot => (coach === 'all' || slot.coach === coach) && (!mineOnly || !slot.events.length || slot.events.some(id => myEvents.includes(id))));
  const days = [...new Set(open.map(slot => slot.date))];
  const join = (slot: PracticeSlot) => { const reason = signUp(slot.id, student); setMessage(reason ? { id: slot.id, text: reason, ok: false } : { id: slot.id, text: `You’re signed up with ${slot.coach}, ${dayText(slot.date)} at ${timeText(slot.start)}.`, ok: true }); };
  return <div className="pc-student">
    <section className="panel pc" aria-labelledby="pc-mine-title">
      <div className="panel-head"><div><h2 id="pc-mine-title">Your practices</h2><p>{mine.length ? `${mine.length} coming up` : 'You haven’t signed up for a practice yet'}</p></div></div>
      {mine.length > 0 ? <ul className="pc-list">{mine.map(slot => <li key={slot.id}>
        <span className="pc-when"><strong>{dayText(slot.date)}</strong><small>{rangeText(slot)}</small></span>
        <span className="pc-what"><span className="pc-coach"><Avatar initials={initials(slot.coach)} size="sm"/>{slot.coach}</span><small>{slot.place || 'Place not set'} · {eventsText(slot.events)}</small>{slot.note && <small className="pc-note">{slot.note}</small>}</span>
        <Button variant="secondary" onClick={() => { cancel(slot.id, student); setMessage({ id: slot.id, text: `Cancelled. Your spot with ${first(slot.coach)} is open again.`, ok: true }); }}>Cancel</Button>
      </li>)}</ul> : <p className="pc-empty">Pick a time below and your coach will see you’re coming.</p>}
    </section>
    <section className="panel pc" aria-labelledby="pc-open-title">
      <div className="panel-head"><div><h2 id="pc-open-title">Sign up for practice</h2><p>Times your coaches can work with you</p></div>
        <div className="pc-filters">
          <label className="pc-select"><span>Coach</span><select value={coach} onChange={change => setCoach(change.target.value)}><option value="all">Any coach</option>{calendar.coaches.map(name => <option key={name} value={name}>{name}</option>)}</select></label>
          {myEvents.length > 0 && <label className="pc-check"><input type="checkbox" checked={mineOnly} onChange={change => setMineOnly(change.target.checked)}/><span>Only my events</span></label>}
        </div></div>
      {message && <p className={message.ok ? 'pc-ok' : 'sync-inline'} role={message.ok ? 'status' : 'alert'}><Icon name={message.ok ? 'check' : 'warning'} size={14}/> {message.text}</p>}
      {days.length === 0 ? <p className="pc-empty">No open practice times match. Try another coach, or check back once your coaches post more.</p>
        : days.map(day => <div key={day} className="pc-daygroup"><h3>{dayText(day, 'long')}{day === todayKey() && <Badge tone="info">Today</Badge>}</h3>
          <ul className="pc-list">{open.filter(slot => slot.date === day).map(slot => { const joined = slot.signups.includes(student); const full = spotsLeft(slot) === 0 && !joined;
            const clash = !joined && mine.find(other => overlaps(other, slot));
            return <li key={slot.id} className={joined ? 'joined' : ''}>
              <span className="pc-when"><strong>{timeText(slot.start)}</strong><small>to {timeText(slot.end)}</small></span>
              <span className="pc-what"><span className="pc-coach"><Avatar initials={initials(slot.coach)} size="sm"/>{slot.coach}</span><small>{slot.place || 'Place not set'} · {eventsText(slot.events)}</small>{slot.note && <small className="pc-note">{slot.note}</small>}</span>
              <span className="pc-act"><small className={full ? 'pc-full' : ''}>{joined ? 'You’re signed up' : full ? 'Full' : `${spotsLeft(slot)} of ${slot.spots} ${slot.spots === 1 ? 'spot' : 'spots'} left`}</small>
                {joined ? <Button variant="secondary" onClick={() => { cancel(slot.id, student); setMessage({ id: slot.id, text: `Cancelled. Your spot with ${first(slot.coach)} is open again.`, ok: true }); }}>Cancel</Button>
                  : <Button icon="check" disabled={full || Boolean(clash)} onClick={() => join(slot)}>Sign up</Button>}
                {clash && <small className="pc-full">Overlaps your {timeText(clash.start)} practice</small>}
              </span>
            </li>; })}</ul></div>)}
    </section>
  </div>;
}
