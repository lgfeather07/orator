import { useEffect, useState } from 'react';
import { supabase } from './auth';
import type { Judge } from './tournament';

/**
 * A judge's standing judging profile and the offers they make to tournaments.
 *
 * Signed in, the profile lives on the judge's own profiles row (supabase/judge_offers.sql) and an offer is a
 * judge request in tournament_members with the rounds they can judge. In the demo, both live in this browser.
 */

export type Experience = 'first' | 'parent' | 'competitor' | 'coach';
export const experienceLabel: Record<Experience, string> = {
  first: 'First-time judge',
  parent: 'Parent or community judge',
  competitor: 'Former speech competitor',
  coach: 'Coach or experienced judge',
};

/** What a judge shares with the director of each tournament they offer to judge. */
export type JudgeParadigm = { experience: Experience; years: number | null; events: string[]; lookFor: string };
/** The whole standing profile: the paradigm, plus standing conflicts that carry into every tournament. */
export type JudgeProfile = JudgeParadigm & { clean: boolean; knows: string[] };

export const LOOK_FOR_MAX = 1200;
export const emptyProfile: JudgeProfile = { experience: 'parent', years: null, events: [], lookFor: '', clean: false, knows: [] };

const strings = (value: unknown, max: number) => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string').map(item => item.trim().slice(0, 80)).filter(Boolean).slice(0, max) : [];
/** A paradigm from stored JSON, or null if there's nothing in it. */
export function toParadigm(value: unknown): JudgeParadigm | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const experience = (Object.keys(experienceLabel) as Experience[]).includes(raw.experience as Experience) ? raw.experience as Experience : null;
  if (!experience) return null;
  const years = typeof raw.years === 'number' && Number.isFinite(raw.years) ? Math.max(0, Math.min(60, Math.round(raw.years))) : null;
  return { experience, years, events: strings(raw.events, 20), lookFor: typeof raw.lookFor === 'string' ? raw.lookFor.slice(0, LOOK_FOR_MAX) : '' };
}
export function toProfile(value: unknown): JudgeProfile {
  const paradigm = toParadigm(value);
  if (!paradigm) return emptyProfile;
  const raw = value as Record<string, unknown>;
  const clean = raw.clean === true;
  return { ...paradigm, clean, knows: clean ? [] : strings(raw.knows, 30) };
}
export const paradigmOf = (profile: JudgeProfile): JudgeParadigm => ({ experience: profile.experience, years: profile.years, events: profile.events, lookFor: profile.lookFor.trim() });
/** True once the judge has filled in anything worth sharing. */
export const profileStarted = (profile: JudgeProfile) => profile.lookFor.trim() !== '' || profile.events.length > 0 || profile.years !== null || profile.clean || profile.knows.length > 0;
/** "Coach or experienced judge · 6 years" */
export const experienceText = (paradigm: Pick<JudgeParadigm, 'experience' | 'years'>) => `${experienceLabel[paradigm.experience]}${paradigm.years !== null ? ` · ${paradigm.years === 0 ? 'less than a year' : `${paradigm.years} ${paradigm.years === 1 ? 'year' : 'years'}`} judging` : ''}`;

/** What a judge offers one tournament. `rounds: null` means every preliminary round. */
export type Offer = { school: string; hired: boolean; rounds: number[] | null; finals: boolean; note: string };
export const NOTE_MAX = 300;
/** Every round, as an offer stores it: null. */
export const roundsOrAll = (rounds: number[], total: number) => rounds.length >= total ? null : [...rounds].sort((a, b) => a - b);

// ── Demo storage ────────────────────────────────────────────────────────────────────────────────
const PROFILE_KEY = 'orator-judge-profile-v1';
const MY_OFFERS_KEY = 'orator-judge-my-offers-v1';
const DIRECTOR_OFFERS_KEY = 'orator-judge-offers-v1';
const MY_AVAILABILITY_KEY = 'orator-judge-availability-v1';
const CHANGED = 'orator-judge-offers';
const read = <T,>(key: string, fallback: T): T => { try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) as T : fallback; } catch { return fallback; } };
const write = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage off */ } window.dispatchEvent(new Event(CHANGED)); };
function useStored<T>(key: string, fallback: () => T, clean: (value: unknown) => T): [T, (next: T) => void] {
  const [value, setValue] = useState<T>(() => clean(read<unknown>(key, fallback())));
  useEffect(() => { const sync = () => setValue(clean(read<unknown>(key, fallback()))); window.addEventListener(CHANGED, sync); window.addEventListener('storage', sync); return () => { window.removeEventListener(CHANGED, sync); window.removeEventListener('storage', sync); }; }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return [value, (next: T) => { setValue(next); write(key, next); }];
}

/** The demo judge's starting profile, so the page shows what a filled-in one looks like. */
export const sampleProfile: JudgeProfile = {
  experience: 'competitor', years: 4, events: ['info', 'persuasive', 'extemp', 'entertainment'],
  lookFor: 'I want a clear thesis in the first minute and a preview I can follow. Sources should be current and cited out loud. I reward delivery that feels like a conversation with the room over memorized polish. In extemp, answer the exact question you drew.',
  clean: false, knows: ['Ashgrove'],
};
export function useDemoJudgeProfile(): [JudgeProfile, (next: JudgeProfile) => void] {
  return useStored(PROFILE_KEY, () => sampleProfile, value => value ? toProfile(value) : sampleProfile);
}

/** An offer the demo judge made to a sample tournament on the list. */
export type MyOffer = Offer & { tournamentId: string; status: 'pending' | 'approved' | 'declined'; at: string };
const cleanOffer = (raw: Record<string, unknown>): Offer => ({
  school: typeof raw.school === 'string' ? raw.school.slice(0, 80) : '', hired: raw.hired === true,
  rounds: Array.isArray(raw.rounds) ? raw.rounds.filter((n): n is number => Number.isInteger(n) && n > 0 && n < 13) : null,
  finals: raw.finals !== false, note: typeof raw.note === 'string' ? raw.note.slice(0, NOTE_MAX) : '',
});
export function useDemoMyOffers(): [MyOffer[], (next: MyOffer[]) => void] {
  return useStored<MyOffer[]>(MY_OFFERS_KEY, () => [], value => Array.isArray(value) ? value.filter(item => item && typeof item === 'object' && typeof (item as MyOffer).tournamentId === 'string').map(item => { const raw = item as Record<string, unknown>; return { ...cleanOffer(raw), tournamentId: raw.tournamentId as string, status: raw.status === 'approved' || raw.status === 'declined' ? raw.status : 'pending', at: typeof raw.at === 'string' ? raw.at : '' }; }) : []);
}

/** The demo judge's own availability at the demo tournament. */
export type Availability = { rounds: number[] | null; finals: boolean };
export function useDemoAvailability(): [Availability, (next: Availability) => void] {
  return useStored<Availability>(MY_AVAILABILITY_KEY, () => ({ rounds: null, finals: true }), value => { const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>; const offer = cleanOffer(raw); return { rounds: offer.rounds, finals: offer.finals }; });
}

/** A judge's offer as the demo director sees it. */
export type DirectorOffer = Offer & { id: string; name: string; paradigm: JudgeParadigm; status: 'pending' | 'approved' | 'declined'; clean: boolean; knows: string[] };
export const sampleDirectorOffers: DirectorOffer[] = [
  { id: 'offer-gl', name: 'Grace Lindqvist', school: '', hired: true, rounds: null, finals: true, note: 'Happy to judge all day, including finals. I can bring my own laptop.', status: 'pending', clean: true, knows: [],
    paradigm: { experience: 'coach', years: 9, events: ['oid', 'poi', 'poetry', 'serious', 'humorous', 'duo'], lookFor: 'Interp should feel lived-in, not recited. I look for clear character choices, a purposeful introduction, and a cutting that builds. I note blocking that pulls focus away from the text.' } },
  { id: 'offer-mw', name: 'Marcus Webb', school: 'Halden West', hired: false, rounds: [1, 2], finals: false, note: 'I have to leave by noon for work.', status: 'pending', clean: false, knows: [],
    paradigm: { experience: 'parent', years: 2, events: ['info', 'persuasive', 'entertainment'], lookFor: 'I judge like an audience member. If I can repeat your main points after the round, you did your job. Please speak up; the back row matters.' } },
  { id: 'offer-dk', name: 'Dana Kowalski', school: '', hired: true, rounds: [2, 3], finals: true, note: 'Arriving around 9:15, so I can’t take Round 1.', status: 'pending', clean: false, knows: ['Kestrel Prep'],
    paradigm: { experience: 'competitor', years: 3, events: ['extemp', 'persuasive', 'info'], lookFor: 'Answer the question you drew in the first 30 seconds. I want two or three well-sourced areas of analysis over five thin ones. Fluency matters, but substance wins close rounds.' } },
];
export function useDemoDirectorOffers(): [DirectorOffer[], (next: DirectorOffer[]) => void] {
  return useStored<DirectorOffer[]>(DIRECTOR_OFFERS_KEY, () => sampleDirectorOffers, value => Array.isArray(value) ? value.filter(item => item && typeof item === 'object' && typeof (item as DirectorOffer).id === 'string').map(item => { const raw = item as Record<string, unknown>; const clean = raw.clean === true; return { ...cleanOffer(raw), id: raw.id as string, name: typeof raw.name === 'string' ? raw.name : 'Judge', paradigm: toParadigm(raw.paradigm) ?? paradigmOf(emptyProfile), status: raw.status === 'approved' || raw.status === 'declined' ? raw.status : 'pending', clean, knows: clean ? [] : strings(raw.knows, 30) }; }) : sampleDirectorOffers);
}
/** Approved demo offers, as judges in the pool. */
export const offerJudges = (offers: DirectorOffer[]): Judge[] => offers.filter(offer => offer.status === 'approved').map(offer => ({ id: offer.id, name: offer.name, school: offer.hired ? '' : offer.school, clean: offer.clean, knows: offer.knows, rounds: offer.rounds, finals: offer.finals, hired: offer.hired }));
/** Back to the demo's starting offers and profile. */
export function resetDemoJudgeOffers() { write(DIRECTOR_OFFERS_KEY, sampleDirectorOffers); write(MY_OFFERS_KEY, []); write(PROFILE_KEY, sampleProfile); write(MY_AVAILABILITY_KEY, { rounds: null, finals: true }); }

// ── Signed in ───────────────────────────────────────────────────────────────────────────────────
const db = () => { if (!supabase) throw new Error('Accounts aren’t connected.'); return supabase; };
const failWith = (message: string): never => {
  if (/judge_profile|hired|available_rounds|finals_available|judge_note|judge_paradigm|schema cache|does not exist/i.test(message)) throw new Error('The database needs an update. Run supabase/judge_offers.sql (or the updated all_in_one.sql) in the Supabase SQL Editor.');
  if (/duplicate key/i.test(message)) throw new Error('You have already offered to judge this tournament.');
  if (/row-level security|permission/i.test(message)) throw new Error('You don’t have permission to do that.');
  throw new Error(message);
};

export async function loadJudgeProfile(userId: string): Promise<JudgeProfile> {
  const { data, error } = await db().from('profiles').select('judge_profile').eq('id', userId).maybeSingle();
  if (error) failWith(error.message);
  return toProfile((data as { judge_profile?: unknown } | null)?.judge_profile);
}

/**
 * Saves the standing profile, then copies it to the judge's requests at tournaments that haven't finished:
 * the paradigm replaces the old copy, and standing conflicts are added to each tournament's own list.
 */
export async function saveJudgeProfile(userId: string, profile: JudgeProfile, requests: { tournamentId: string; clean: boolean; knows: string[] }[]): Promise<void> {
  const stored = { ...paradigmOf(profile), clean: profile.clean, knows: profile.clean ? [] : profile.knows };
  const { error } = await db().from('profiles').update({ judge_profile: stored }).eq('id', userId);
  if (error) failWith(error.message);
  for (const request of requests) {
    const knows = request.clean ? request.knows : [...new Set([...request.knows, ...stored.knows].map(name => name.trim()).filter(Boolean))];
    const { error: copyError } = await db().from('tournament_members').update({ judge_paradigm: paradigmOf(profile), known_schools: knows }).eq('tournament_id', request.tournamentId).eq('user_id', userId).eq('role', 'judge');
    if (copyError) failWith(copyError.message);
  }
}

/** Offers to judge a tournament: a judge request with the rounds they can make and a copy of their profile. */
export async function offerToJudge(tournamentId: string, offer: Offer, profile: JudgeProfile): Promise<void> {
  const { error } = await db().from('tournament_members').insert({
    tournament_id: tournamentId, role: 'judge', school: offer.hired ? '' : offer.school.trim(), hired: offer.hired,
    available_rounds: offer.rounds, finals_available: offer.finals, judge_note: offer.note.trim().slice(0, NOTE_MAX),
    judge_paradigm: profileStarted(profile) ? paradigmOf(profile) : {}, clean_judge: profile.clean, known_schools: profile.clean ? [] : profile.knows,
  });
  if (error) failWith(error.message);
}

/** A judge changes the rounds they can judge, or their note, on their own request. */
export async function updateOffer(tournamentId: string, userId: string, change: Partial<Pick<Offer, 'rounds' | 'finals' | 'note'>>): Promise<void> {
  const columns: Record<string, unknown> = {};
  if ('rounds' in change) columns.available_rounds = change.rounds;
  if ('finals' in change) columns.finals_available = change.finals;
  if ('note' in change) columns.judge_note = (change.note ?? '').trim().slice(0, NOTE_MAX);
  const { error } = await db().from('tournament_members').update(columns).eq('tournament_id', tournamentId).eq('user_id', userId).eq('role', 'judge');
  if (error) failWith(error.message);
}

/** A judge withdraws an offer the director hasn't answered yet. */
export async function withdrawOffer(tournamentId: string, userId: string): Promise<void> {
  const { error } = await db().from('tournament_members').delete().eq('tournament_id', tournamentId).eq('user_id', userId).eq('role', 'judge').eq('status', 'pending');
  if (error) failWith(error.message);
}
