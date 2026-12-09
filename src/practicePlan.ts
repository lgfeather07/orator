/**
 * Weekly practice plans built from a student's open practice goals. Rule-based, no AI: each goal is matched to the
 * ballot skill it is about (the NSAA criteria names, or words like "pacing" or "blocking"), and each practice day
 * gets a warm-up, drills for those skills, and a timed full run at the end of the week.
 */
import { ballotEvents } from './ballots';
import { addDays, parseDate, weekOf } from './practiceCalendar';

export type Skill = 'thesis' | 'organization' | 'content' | 'style' | 'vocal' | 'physical' | 'analysis' | 'justification'
  | 'selection' | 'understanding' | 'characterization' | 'ensemble' | 'presentation' | 'overall' | 'timing' | 'memorization' | 'general';
export type Drill = { title: string; minutes: number; how: string };

export const skillLabel: Record<Skill, string> = {
  thesis: 'Thesis', organization: 'Organization', content: 'Content and evidence', style: 'Style and language', vocal: 'Vocal delivery',
  physical: 'Physical delivery', analysis: 'Analysis', justification: 'Justification and significance', selection: 'Selection and cutting',
  understanding: 'Understanding the text', characterization: 'Characterization', ensemble: 'Ensemble work', presentation: 'Presentation',
  overall: 'Overall effectiveness', timing: 'Timing', memorization: 'Memorization', general: 'Polish',
};

/** Two or three drills per skill, rotated through the week so the same day never repeats. */
export const DRILLS: Record<Skill, Drill[]> = {
  thesis: [
    { title: 'One-breath thesis', minutes: 8, how: 'Say your thesis in one breath, ten times, trimming a word each time it feels loose. Write the final version at the top of your script.' },
    { title: 'Thesis check-in', minutes: 10, how: 'Run the speech and stop after every main point. Say out loud how that point proves the thesis. Rewrite any point you can’t connect.' },
  ],
  organization: [
    { title: 'Signpost run', minutes: 10, how: 'Run only your preview, transitions and conclusion, back to back. A listener should be able to name all your points from that alone.' },
    { title: 'Outline from memory', minutes: 8, how: 'Without your script, write your structure on one index card. Compare it with the script and fix the spots you forgot: those are the weak transitions.' },
  ],
  content: [
    { title: 'Source audit', minutes: 12, how: 'List every source you cite with its date and why it’s credible. Replace anything older than you can defend, and say each citation out loud once.' },
    { title: 'Example swap', minutes: 10, how: 'Pick your weakest example. Find or write one that is more specific (a name, a number, a place) and run that section both ways.' },
  ],
  style: [
    { title: 'Word sharpen', minutes: 10, how: 'Circle every “very”, “really” and “things” in your script. Replace each with a more exact word, then read the section aloud.' },
    { title: 'Read for rhythm', minutes: 8, how: 'Read your script aloud slowly and mark any sentence you trip on. Shorten or reorder those sentences.' },
  ],
  vocal: [
    { title: 'Pause marking', minutes: 10, how: 'Mark three places where a full two-second pause lets an idea land. Run the section and actually count the pauses.' },
    { title: 'Pace ladder', minutes: 10, how: 'Run one minute too slow, one too fast, then one at the speed that felt clearest. Record the last one and listen back.' },
    { title: 'Volume and emphasis', minutes: 8, how: 'Pick the one word in each sentence that matters most. Run a section hitting only those words, then run it naturally.' },
  ],
  physical: [
    { title: 'Mirror or video check', minutes: 10, how: 'Record two minutes on your phone with the sound off. Note every gesture that repeats or doesn’t mean anything, and cut it.' },
    { title: 'Planted feet', minutes: 8, how: 'Run a section without moving your feet. Add back only the movements that mark a new idea or scene.' },
  ],
  analysis: [
    { title: 'Three-question sprint', minutes: 12, how: 'Draw three practice topics or prompts. Give yourself two minutes each to say a clear answer and two reasons, out loud.' },
    { title: 'Answer first', minutes: 10, how: 'Give a practice speech where your answer comes in the first 30 seconds. Have someone tell you when they first knew your answer.' },
  ],
  justification: [
    { title: '“So what?” drill', minutes: 10, how: 'After each point in a practice speech, ask yourself “so what?” and answer in one sentence. Build those answers into the speech.' },
  ],
  selection: [
    { title: 'Cutting check', minutes: 12, how: 'Read your cutting and mark the moment each scene or section earns its place. Cut or tighten anything you can’t justify.' },
    { title: 'Intro rewrite', minutes: 10, how: 'Rewrite your introduction so a stranger knows the title, author and why this piece matters, in under 45 seconds.' },
  ],
  understanding: [
    { title: 'Subtext pass', minutes: 10, how: 'For one section, write what the character or speaker actually wants under each line. Run it playing the want, not the words.' },
  ],
  characterization: [
    { title: 'Character switch', minutes: 10, how: 'Run only the lines of two characters back to back. Each needs its own voice, posture and focus point; fix any that blur together.' },
    { title: 'Hot seat', minutes: 8, how: 'Answer five questions as your character (what do they want, what are they afraid of). Then run a scene and keep that answer in mind.' },
  ],
  ensemble: [
    { title: 'Focus points', minutes: 10, how: 'With your partner, run a scene and freeze at every line. Check that both of you are looking at the same off-stage spot.' },
    { title: 'Listening run', minutes: 10, how: 'Run a scene where you react to every one of your partner’s lines before you speak. Keep the reactions you liked.' },
  ],
  presentation: [
    { title: 'Narrator versus character', minutes: 10, how: 'Run the piece marking each switch between narration and character. Each switch needs a clear change in voice or body.' },
  ],
  overall: [
    { title: 'Mood map', minutes: 10, how: 'Label each section of your piece with one mood word. Run it and make each mood obviously different from the one before.' },
    { title: 'Audience of one', minutes: 10, how: 'Perform for one friend or family member and ask them what the piece was about. If it isn’t what you intended, find the section that lost them.' },
  ],
  timing: [
    { title: 'Section timing', minutes: 12, how: 'Time each section separately and write the times in your script. Cut or slow down the section that is furthest off.' },
  ],
  memorization: [
    { title: 'First-word recall', minutes: 10, how: 'Write only the first word of each sentence on a card. Run the speech from the card, then from memory.' },
    { title: 'Start anywhere', minutes: 8, how: 'Have someone call out a random section. Start from there with no script. Repeat until every section starts cleanly.' },
  ],
  general: [
    { title: 'Focused section run', minutes: 10, how: 'Run the section this goal is about three times, recording the last one. Listen back and note one thing that improved.' },
  ],
};

export const WARM_UP: Drill = { title: 'Warm-up', minutes: 3, how: 'Tongue twisters, a few deep breaths and shoulder rolls. Read your first paragraph aloud at half speed.' };

/** Words in a goal that point at each skill. More specific skills are checked first. */
const KEYWORDS: [Skill, string[]][] = [
  ['memorization', ['memor', 'line', 'forgot', 'manuscript', 'off book', 'off-book']],
  ['timing', ['time', 'overtime', 'under time', 'minutes', 'too long', 'too short']],
  ['justification', ['justif', 'significance', 'so what', 'why it matters']],
  ['analysis', ['analysis', 'prompt', 'question', 'answer']],
  ['ensemble', ['ensemble', 'partner', 'focal', 'offstage', 'off-stage', 'together']],
  ['characterization', ['character']],
  ['understanding', ['understand', 'subtext', 'meaning', 'author’s purpose', "author's purpose"]],
  ['presentation', ['presentation', 'narrat']],
  ['physical', ['physical', 'gesture', 'movement', 'blocking', 'eye contact', 'posture', 'stance', 'body', 'hands']],
  ['vocal', ['vocal', 'voice', 'pace', 'pacing', 'pause', 'volume', 'slow', 'fast', 'rate', 'inflection', 'emphasis', 'projection', 'deliver']],
  ['selection', ['selection', 'cutting', 'cut ', 'script', 'program', 'teaser', 'piece']],
  ['thesis', ['thesis', 'claim', 'argument']],
  ['organization', ['organiz', 'structure', 'transition', 'preview', 'signpost', 'intro', 'conclusion', 'ending', 'outline']],
  ['content', ['content', 'evidence', 'source', 'example', 'support', 'research', 'citation', 'statistic']],
  ['style', ['style', 'language', 'word', 'vocab', 'grammar']],
  ['overall', ['overall', 'mood', 'emotion', 'energy', 'genuine', 'believ', 'effective']],
];

/** Which skill a goal is about, from its words (the Orator suggestion names the ballot criterion, e.g. "Raise delivery in Informative"). */
export function skillOf(text: string): Skill {
  const lower = ` ${text.toLowerCase()} `;
  return KEYWORDS.find(([, words]) => words.some(word => lower.includes(word)))?.[0] ?? 'general';
}

export type PlanGoal = { id: string; text: string; eventId: string };
export type PlanItem = { kind: 'warmup' | 'drill' | 'run'; drill: Drill; goal?: PlanGoal; skill?: Skill };
export type PlanDay = { date: string; items: PlanItem[]; minutes: number };

/** Event names and limits for the timed run. */
const eventOf = (id: string) => ballotEvents.find(event => event.id === id);
const limitText = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/**
 * The week's plan. `weekdays` are 0 (Monday) to 6 (Sunday); `length` is the minutes per session.
 * Goals take turns across the week; the last day ends with a full timed run of the main event.
 */
export function buildPlan({ goals, weekStart, weekdays, length, events }: { goals: PlanGoal[]; weekStart: string; weekdays: number[]; length: 15 | 30 | 45; events: string[] }): PlanDay[] {
  const days = [...new Set(weekdays)].filter(day => day >= 0 && day <= 6).sort((a, b) => a - b);
  if (!goals.length || !days.length) return [];
  const mainEvent = eventOf(goals.find(goal => goal.eventId)?.eventId ?? events[0] ?? '') ?? null;
  const drillsPerDay = length === 15 ? 1 : 2;
  let turn = 0;
  const used = new Map<Skill, number>();
  return days.map((day, index) => {
    const last = index === days.length - 1;
    const items: PlanItem[] = [{ kind: 'warmup', drill: WARM_UP }];
    // A 45-minute session, or the last day of a 30-minute week, ends with a full run; it replaces a drill when time is short.
    const run = mainEvent && (length === 45 || (last && length >= 30) || (last && days.length === 1));
    const drills = run && length === 30 ? 1 : drillsPerDay;
    for (let n = 0; n < drills; n++) {
      const goal = goals[turn % goals.length]; turn++;
      const skill = skillOf(goal.text);
      const options = DRILLS[skill];
      const count = used.get(skill) ?? 0; used.set(skill, count + 1);
      items.push({ kind: 'drill', drill: options[count % options.length], goal, skill });
      if (goals.length === 1 && n === 0 && drills > 1) { const again = options[(count + 1) % options.length]; used.set(skill, count + 2); items.push({ kind: 'drill', drill: again, goal, skill }); break; }
    }
    if (run && mainEvent) {
      const limit = mainEvent.time.max;
      items.push({ kind: 'run', drill: { title: `Full run: ${mainEvent.name}`, minutes: Math.ceil(limit / 60) + 3, how: `Run the whole piece once with a timer (limit ${limitText(limit)}). Afterward, check yourself against this week’s goals and note one that improved.` } });
    }
    return { date: addDays(weekStart, day), items, minutes: items.reduce((sum, item) => sum + item.drill.minutes, 0) };
  });
}

/** The plan as plain text, to paste into a message or a notes app. */
export function planText(student: string, days: PlanDay[]): string {
  const day = (key: string) => parseDate(key).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
  return [`${student}’s practice plan, week of ${day(days[0]?.date ?? weekOf(new Date().toISOString().slice(0, 10)))}`, '',
    ...days.flatMap(entry => [`${day(entry.date)} (about ${entry.minutes} min)`, ...entry.items.map(item => `- ${item.drill.title} (${item.drill.minutes} min)${item.goal ? ` for “${item.goal.text}”` : ''}: ${item.drill.how}`), ''])].join('\n').trim();
}
