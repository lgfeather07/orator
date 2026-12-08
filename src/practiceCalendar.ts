import { useEffect, useState } from 'react';

/**
 * Practice calendar (demo). Coaches post times they can run practice; students sign up for a time with a coach.
 * The demo keeps everything in this browser, so the coach and student views share it.
 */

/** One practice time a coach is offering. `events` empty means any event. `date` is YYYY-MM-DD, times are HH:MM (24-hour). */
export type PracticeSlot = { id: string; coach: string; date: string; start: string; end: string; place: string; events: string[]; spots: number; note: string; signups: string[] };
export type PracticeCalendar = { coaches: string[]; slots: PracticeSlot[] };

const KEY = 'orator-practice-calendar-v1';
const CHANGED = 'orator-practice-calendar';

// ── Dates (local time, no time zones) ──

const pad = (n: number) => String(n).padStart(2, '0');
export const dateKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export const parseDate = (key: string) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (key: string, days: number) => { const date = parseDate(key); date.setDate(date.getDate() + days); return dateKey(date); };
export const todayKey = () => dateKey(new Date());
/** Monday of the week that holds `key`. */
export const weekOf = (key: string) => { const date = parseDate(key); return addDays(key, -((date.getDay() + 6) % 7)); };
export const minutes = (time: string) => { const [h, m] = time.split(':').map(Number); return h * 60 + m; };
export const timeText = (time: string) => { const [h, m] = time.split(':').map(Number); return `${(h + 11) % 12 + 1}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`; };
export const dayText = (key: string, style: 'short' | 'long' = 'short') => parseDate(key).toLocaleDateString('en-US', style === 'long' ? { weekday: 'long', month: 'long', day: 'numeric' } : { weekday: 'short', month: 'short', day: 'numeric' });
export const overlaps = (a: PracticeSlot, b: PracticeSlot) => a.date === b.date && minutes(a.start) < minutes(b.end) && minutes(b.start) < minutes(a.end);
/** A practice that has already ended can't be signed up for or changed. */
export const isPast = (slot: PracticeSlot) => slot.date < todayKey() || (slot.date === todayKey() && minutes(slot.end) <= new Date().getHours() * 60 + new Date().getMinutes());
export const sortSlots = (a: PracticeSlot, b: PracticeSlot) => a.date.localeCompare(b.date) || minutes(a.start) - minutes(b.start) || a.coach.localeCompare(b.coach);

// ── Sample team: Wrenfield High's two coaches, two weeks of practice times from this week ──

function sample(): PracticeCalendar {
  const monday = weekOf(todayKey());
  const slot = (day: number, coach: string, start: string, end: string, place: string, events: string[], spots: number, signups: string[], note = ''): PracticeSlot =>
    ({ id: `p${day}-${start.replace(':', '')}-${coach.split(' ')[0].toLowerCase()}`, coach, date: addDays(monday, day), start, end, place, events, spots, note, signups });
  return {
    coaches: ['Erin Johnson', 'Omar Khan'],
    slots: [
      slot(0, 'Erin Johnson', '15:30', '16:30', 'Room 118', ['info', 'persuasive'], 4, ['Nora Patel'], 'Bring your current draft.'),
      slot(1, 'Omar Khan', '15:30', '17:00', 'Library', ['extemp'], 3, ['Eli Thompson'], 'Practice rounds with a 30-minute prep.'),
      slot(1, 'Erin Johnson', '07:15', '07:55', 'Room 118', [], 2, []),
      slot(2, 'Erin Johnson', '15:30', '16:30', 'Auditorium', ['poetry', 'serious', 'humorous'], 4, ['Sam Wilson', 'Iris Chen']),
      slot(3, 'Omar Khan', '15:45', '16:45', 'Room 204', ['info', 'persuasive', 'extemp'], 3, []),
      slot(4, 'Erin Johnson', '12:10', '12:40', 'Room 118', [], 1, ['Maya Rodriguez'], 'Lunch run-through.'),
      slot(7, 'Erin Johnson', '15:30', '16:30', 'Room 118', ['info', 'persuasive'], 4, []),
      slot(8, 'Omar Khan', '15:30', '17:00', 'Library', ['extemp'], 3, []),
      slot(9, 'Erin Johnson', '15:30', '16:30', 'Auditorium', ['poetry', 'serious', 'humorous'], 4, ['Sam Wilson']),
      slot(10, 'Omar Khan', '07:20', '07:55', 'Room 204', [], 2, []),
      slot(11, 'Erin Johnson', '15:30', '17:00', 'Auditorium', [], 6, [], 'Full-team showcase before the weekend.'),
    ],
  };
}

function read(): PracticeCalendar {
  try { const raw = localStorage.getItem(KEY); if (raw) { const saved = JSON.parse(raw) as PracticeCalendar; if (Array.isArray(saved.slots) && Array.isArray(saved.coaches)) return saved; } } catch { /* storage blocked or damaged: start from the sample */ }
  return sample();
}
function write(next: PracticeCalendar) {
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage blocked: changes last until the page reloads */ }
  window.dispatchEvent(new Event(CHANGED));
}

/** The shared calendar, updated live when the coach or a student changes it (here or in another tab). */
export function usePracticeCalendar() {
  const [calendar, setCalendar] = useState(read);
  useEffect(() => {
    const sync = () => setCalendar(read());
    window.addEventListener(CHANGED, sync);
    const fromOtherTab = (event: StorageEvent) => { if (event.key === KEY) sync(); };
    window.addEventListener('storage', fromOtherTab);
    return () => { window.removeEventListener(CHANGED, sync); window.removeEventListener('storage', fromOtherTab); };
  }, []);
  const change = (update: (current: PracticeCalendar) => PracticeCalendar) => { const next = update(read()); setCalendar(next); write(next); };
  return {
    calendar,
    addSlots: (slots: PracticeSlot[]) => change(current => ({ ...current, slots: [...current.slots, ...slots] })),
    removeSlot: (id: string) => change(current => ({ ...current, slots: current.slots.filter(slot => slot.id !== id) })),
    addCoach: (name: string) => change(current => current.coaches.some(coach => coach.toLowerCase() === name.toLowerCase()) ? current : ({ ...current, coaches: [...current.coaches, name] })),
    removeCoach: (name: string) => change(current => ({ coaches: current.coaches.filter(coach => coach !== name), slots: current.slots.filter(slot => slot.coach !== name || isPast(slot)) })),
    /** Returns why the sign-up was refused, or '' when it went through. Checked against the saved copy, so two tabs can't overfill a time. */
    signUp: (id: string, student: string): string => {
      let reason = '';
      change(current => {
        const slot = current.slots.find(item => item.id === id);
        if (!slot) { reason = 'That practice was removed.'; return current; }
        if (slot.signups.includes(student)) return current;
        if (isPast(slot)) { reason = 'That practice has already happened.'; return current; }
        if (slot.signups.length >= slot.spots) { reason = 'That practice just filled up.'; return current; }
        const clash = current.slots.find(other => other.id !== id && other.signups.includes(student) && overlaps(other, slot));
        if (clash) { reason = `You’re already signed up with ${clash.coach} at ${timeText(clash.start)} that day.`; return current; }
        return { ...current, slots: current.slots.map(item => item.id === id ? { ...item, signups: [...item.signups, student] } : item) };
      });
      return reason;
    },
    cancel: (id: string, student: string) => change(current => ({ ...current, slots: current.slots.map(item => item.id === id ? { ...item, signups: item.signups.filter(name => name !== student) } : item) })),
    reset: () => { try { localStorage.removeItem(KEY); } catch { /* storage blocked */ } window.dispatchEvent(new Event(CHANGED)); },
  };
}
