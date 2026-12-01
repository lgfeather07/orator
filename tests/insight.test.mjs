// Unit tests for practice suggestions from ballots: run with `npm run test:insight`.
import assert from 'node:assert/strict';
import { insightText, weakestSection } from '../.test-out/insight/insight.js';
import { ballotEvents } from '../.test-out/insight/ballots.js';
let passed = 0; const test = (name, fn) => { fn(); passed++; console.log('ok -', name); };
const info = ballotEvents.find(event => event.id === 'info').criteria.map(item => item.name);
const name = id => ballotEvents.find(event => event.id === id)?.name ?? id;

test('no marks and no picks gives no suggestion', () => assert.equal(weakestSection([{ eventId: 'info', marks: [0, 0, 0, 0, 0] }]), null));
test('one "work on" pick is enough for a suggestion', () => {
  const insight = weakestSection([{ eventId: 'info', marks: [], focus: 3 }]);
  assert.equal(insight.weakest.name, info[3]); assert.equal(insight.weakest.picks, 1); assert.equal(insight.strongest, null);
  assert.match(insightText(insight, 'Sam', name), new RegExp(`Judges most often say Sam’s ${info[3].toLowerCase()} in Informative is the thing to work on \\(1 of 1 ballot`));
});
test('the most-picked section wins over the lowest mark', () => {
  const insight = weakestSection([
    { eventId: 'info', marks: [9, 8, 7, 7, 3], focus: 1 },
    { eventId: 'info', marks: [8, 6, 8, 8, 4], focus: 1 },
    { eventId: 'info', marks: [], focus: 2 },
  ]);
  assert.equal(insight.weakest.name, info[1]); assert.equal(insight.weakest.picks, 2); assert.equal(insight.picked, 3);
  assert.equal(insight.strongest.name, info[0]);
});
test('picks tie: the lower-marked section wins', () => {
  const insight = weakestSection([{ eventId: 'info', marks: [5, 9, 9, 9, 9], focus: 0 }, { eventId: 'info', marks: [5, 9, 9, 9, 9], focus: 4 }]);
  assert.equal(insight.weakest.name, info[0]);
});
test('without picks, the lowest average mark is the suggestion', () => {
  const insight = weakestSection([{ eventId: 'info', marks: [7, 8, 4, 9, 6] }, { eventId: 'info', marks: [7, 8, 6, 9, 6] }]);
  assert.equal(insight.weakest.name, info[2]); assert.equal(insight.weakest.average, 5); assert.equal(insight.strongest.name, info[3]);
  assert.match(insightText(insight, '', name, true), /Judges mark your .* lowest in Informative \(5\.0 of 10 across 2 ballots\)\. .* is your strongest at 9\.0\./);
});
test('a pick outside the event’s sections is ignored', () => assert.equal(weakestSection([{ eventId: 'info', marks: [], focus: 9 }]), null));
console.log(`${passed} passed`);
