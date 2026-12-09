// Unit tests for weekly practice plans: run with `npm run test:plan`
// (compiles src/practicePlan.ts and what it imports into .test-out/plan first).
import assert from 'node:assert/strict';
import { buildPlan, skillOf, planText } from '../.test-out/plan/practicePlan.js';
let passed = 0; const test = (name, fn) => { fn(); passed++; console.log('ok -', name); };

const monday = '2026-12-07';
const goal = (id, text, eventId = 'info') => ({ id, text, eventId });

test('goals are matched to the ballot skill they are about', () => {
  assert.equal(skillOf('Raise delivery in Informative'), 'vocal');
  assert.equal(skillOf('Pause after the opening story'), 'vocal');
  assert.equal(skillOf('Raise characterization in Duo Interpretation'), 'characterization');
  assert.equal(skillOf('Cleaner transitions between points'), 'organization');
  assert.equal(skillOf('Cite two newer sources'), 'content');
  assert.equal(skillOf('Stop going overtime'), 'timing');
  assert.equal(skillOf('Be more off book by Saturday'), 'memorization');
  assert.equal(skillOf('Something completely different'), 'general');
});

test('no goals or no days means no plan', () => {
  assert.deepEqual(buildPlan({ goals: [], weekStart: monday, weekdays: [0], length: 30, events: ['info'] }), []);
  assert.deepEqual(buildPlan({ goals: [goal('a', 'Slow down')], weekStart: monday, weekdays: [], length: 30, events: [] }), []);
});

test('one session per chosen day, on the right dates, in order', () => {
  const plan = buildPlan({ goals: [goal('a', 'Slow down')], weekStart: monday, weekdays: [4, 0, 2, 2], length: 30, events: ['info'] });
  assert.deepEqual(plan.map(day => day.date), ['2026-12-07', '2026-12-09', '2026-12-11']);
  assert.ok(plan.every(day => day.items[0].kind === 'warmup'));
});

test('goals take turns, and the week ends with a timed full run of the event', () => {
  const plan = buildPlan({ goals: [goal('a', 'Slow down'), goal('b', 'Cite two newer sources'), goal('c', 'Cleaner transitions')], weekStart: monday, weekdays: [0, 2, 4], length: 30, events: ['info'] });
  const drilled = plan.flatMap(day => day.items.filter(item => item.kind === 'drill').map(item => item.goal.id));
  assert.deepEqual([...new Set(drilled)].sort(), ['a', 'b', 'c']);
  const last = plan[plan.length - 1].items;
  assert.equal(last[last.length - 1].kind, 'run');
  assert.match(last[last.length - 1].drill.how, /10:00/);
  assert.ok(plan.slice(0, -1).every(day => day.items.every(item => item.kind !== 'run')), 'only the last 30-minute day has a full run');
});

test('a single goal gets different drills on different days', () => {
  const plan = buildPlan({ goals: [goal('a', 'Slow down')], weekStart: monday, weekdays: [0, 2], length: 15, events: ['info'] });
  const titles = plan.map(day => day.items.find(item => item.kind === 'drill').drill.title);
  assert.notEqual(titles[0], titles[1]);
});

test('session lengths stay close to what was picked', () => {
  for (const length of [15, 30, 45]) {
    const plan = buildPlan({ goals: [goal('a', 'Slow down'), goal('b', 'Raise characterization', 'duo')], weekStart: monday, weekdays: [0, 3], length, events: ['info'] });
    for (const day of plan) assert.ok(day.minutes <= length + 12, `${length}-minute day planned at ${day.minutes}`);
  }
});

test('the copied plan names the student, each day and each goal', () => {
  const plan = buildPlan({ goals: [goal('a', 'Slow down')], weekStart: monday, weekdays: [0], length: 30, events: ['info'] });
  const text = planText('Nora Patel', plan);
  assert.match(text, /^Nora Patel’s practice plan, week of Monday, Dec 7/);
  assert.match(text, /for “Slow down”/);
});
console.log(`${passed} tests passed`);
