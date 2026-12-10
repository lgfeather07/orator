import { useMemo, useState } from 'react';
import { Badge, Button, Icon } from './ui';
import { useStore } from './store';
import { sameSchool } from './tournament';
import { buildPlan, planText, skillLabel, type PlanGoal } from './practicePlan';
import { addDays, dayText, timeText, todayKey, usePracticeCalendar, weekOf } from './practiceCalendar';
import './practicePlan.css';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const LENGTHS = [15, 30, 45] as const;
type Saved = { weekdays: number[]; length: 15 | 30 | 45; done: string[] };
const keyFor = (school: string, student: string) => `orator-practice-plan:${school.trim().toLowerCase()}|${student.trim().toLowerCase()}`;
// Anything odd in storage (an older format, a hand edit) falls back to the defaults rather than breaking the plan.
const readSaved = (key: string): Saved | null => {
  try {
    const found = JSON.parse(localStorage.getItem(key) ?? 'null') as Partial<Saved> | null;
    if (!found || !Array.isArray(found.weekdays)) return null;
    return {
      weekdays: [...new Set(found.weekdays.filter(day => Number.isInteger(day) && day >= 0 && day <= 6))],
      length: LENGTHS.includes(found.length as Saved['length']) ? found.length as Saved['length'] : 30,
      done: Array.isArray(found.done) ? found.done.filter(day => typeof day === 'string') : [],
    };
  } catch { return null; }
};
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * A week of practice built from a student's open goals: a warm-up, drills for the skill each goal is about, and a
 * timed full run. The days and length are saved on this device; the plan itself is worked out from the goals, so a
 * coach and student who pick the same days see the same plan. Give it a `key` per student: the saved days load once.
 */
export function PracticePlan({ student, school, events = [], audience }: { student: string; school: string; events?: string[]; audience: 'coach' | 'student' }) {
  const store = useStore();
  const { calendar } = usePracticeCalendar();
  const first = student.split(' ')[0];
  const goals: PlanGoal[] = store.practiceGoals.filter(goal => same(goal.student, student) && sameSchool(goal.school, school) && !goal.done).map(goal => ({ id: goal.id, text: goal.text, eventId: goal.eventId }));
  const key = keyFor(school, student);
  const [week, setWeek] = useState<0 | 1>(0);
  const weekStart = addDays(weekOf(todayKey()), week * 7);
  // The demo's practice calendar: days this student signed up for a practice start chosen, and show the time.
  const booked = useMemo(() => store.live ? [] : calendar.slots.filter(slot => slot.signups.includes(student) && slot.date >= weekStart && slot.date < addDays(weekStart, 7)), [store.live, calendar.slots, student, weekStart]);
  const [saved, setSaved] = useState<Saved>(() => readSaved(key) ?? { weekdays: booked.length ? [...new Set(booked.map(slot => (new Date(slot.date + 'T12:00').getDay() + 6) % 7))] : [0, 2, 4], length: 30, done: [] });
  const update = (next: Saved) => { setSaved(next); try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* storage off: lasts until reload */ } };
  const [copied, setCopied] = useState('');
  const plan = buildPlan({ goals, weekStart, weekdays: saved.weekdays, length: saved.length, events });
  const doneCount = plan.filter(day => saved.done.includes(day.date)).length;
  const toggleDay = (day: number) => update({ ...saved, weekdays: saved.weekdays.includes(day) ? saved.weekdays.filter(item => item !== day) : [...saved.weekdays, day] });
  const toggleDone = (date: string) => update({ ...saved, done: saved.done.includes(date) ? saved.done.filter(item => item !== date) : [...saved.done, date] });
  const copy = async () => {
    try { await navigator.clipboard.writeText(planText(student, plan)); setCopied('Plan copied. Paste it into a message or your notes.'); }
    catch { setCopied('Couldn’t copy here. Select the plan and copy it instead.'); }
  };

  return <section className="panel pp-panel" aria-labelledby={`pp-title-${key}`}>
    <div className="panel-head"><div><h2 id={`pp-title-${key}`}>{audience === 'student' ? 'My practice plan' : `${first}’s practice plan`}</h2>
      <p>Built from {audience === 'student' ? 'your' : `${first}’s`} open practice goals: a warm-up, drills for each goal’s skill, and a timed run. {audience === 'student' ? 'Pick the days you can practice.' : 'Pick the days, or let them pick on their own Practice tab.'}</p></div>
      {plan.length > 0 && <Badge tone={doneCount === plan.length ? 'success' : 'info'} icon={doneCount === plan.length ? 'check' : 'clock'}>{doneCount} of {plan.length} days done</Badge>}</div>
    {goals.length === 0 ? <p className="pp-empty"><Icon name="sparkle" size={15}/> {audience === 'student' ? 'Your plan builds itself once your coach sets a practice goal.' : `Add a practice goal for ${first} above, and a week of practice builds itself from it.`}</p> : <>
      <div className="pp-controls">
        <div className="pp-week" role="group" aria-label="Which week">
          <button type="button" className={week === 0 ? 'on' : ''} aria-pressed={week === 0} onClick={() => setWeek(0)}>This week</button>
          <button type="button" className={week === 1 ? 'on' : ''} aria-pressed={week === 1} onClick={() => setWeek(1)}>Next week</button>
        </div>
        <fieldset className="pp-days"><legend>Practice days</legend>
          <div>{WEEKDAYS.map((label, day) => <label key={label} className={saved.weekdays.includes(day) ? 'on' : ''}><input type="checkbox" checked={saved.weekdays.includes(day)} onChange={() => toggleDay(day)}/>{label}</label>)}</div>
        </fieldset>
        <label className="pp-length"><span>Each session</span><select value={saved.length} onChange={event => update({ ...saved, length: Number(event.target.value) as Saved['length'] })}>{LENGTHS.map(length => <option key={length} value={length}>{length} minutes</option>)}</select></label>
      </div>
      {plan.length === 0 ? <p className="pp-empty">Pick at least one practice day.</p> : <ol className="pp-days-list">{plan.map(day => {
        const done = saved.done.includes(day.date);
        const slot = booked.find(item => item.date === day.date);
        return <li key={day.date} className={done ? 'done' : ''}>
          <div className="pp-day-head">
            <span><strong>{dayText(day.date, 'long')}</strong><small>About {day.minutes} minutes{slot ? ` · with ${slot.coach}, ${timeText(slot.start)}, ${slot.place}` : ''}</small></span>
            <label className="pp-done"><input type="checkbox" checked={done} onChange={() => toggleDone(day.date)}/>Done</label>
          </div>
          <ul>{day.items.map((item, index) => <li key={index} className={`pp-item pp-${item.kind}`}>
            <span className="pp-min">{item.drill.minutes}m</span>
            <span><strong>{item.drill.title}</strong>{item.goal && <small className="pp-for">For “{item.goal.text}” · {skillLabel[item.skill!]}</small>}<small>{item.drill.how}</small></span>
          </li>)}</ul>
        </li>;
      })}</ol>}
      {plan.length > 0 && <div className="pp-actions"><span className="pp-note"><Icon name="info" size={14}/> Days and check marks are saved on this device.</span><Button variant="secondary" icon="file" onClick={copy}>Copy plan</Button></div>}
      {copied && <p className="pp-copied" role="status">{copied}</p>}
    </>}
  </section>;
}
