// Real tournaments never show a practice payment: run with `npm run test:payments`.
// Renders the fee screens to HTML through Vite, once as the demo and once as a real tournament.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
let passed = 0; const test = (name, fn) => { fn(); passed++; console.log('ok -', name); };

const saved = {};
globalThis.localStorage = { getItem: key => saved[key] ?? null, setItem: (key, value) => { saved[key] = value; }, removeItem: key => { delete saved[key]; } };
const swap = { './store': 'store', './auth': 'auth' };
const open = use => createServer({ configFile: false, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true }, plugins: [{
  name: 'stand-ins', enforce: 'pre',
  resolveId: id => swap[id] === use ? `\0${use}` : null,
  load: id => id === '\0store' ? 'export const useStore = () => globalThis.testStore;' : id === '\0auth' ? 'export const supabase = null; export const useAuth = () => globalThis.testAuth;' : null,
}] });
const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const text = html => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, '’').replace(/\s+/g, ' ');

// ── The screens, with a stand-in store
const screens = await open('store');
const { TeamInvoice, PaymentsPanel, FeeSettings } = await screens.ssrLoadModule('/src/Payments.tsx');
const { defaultTournament, noPayment } = await screens.ssrLoadModule('/src/tournament.ts');
const show = (component, live, status, props = {}) => {
  globalThis.testStore = { live, tournament: { ...defaultTournament, status, host: 'Cedar High' }, entries: [{ id: 'e1', school: 'Cedar', student: 'Sam', eventId: 'info' }], drops: [], paymentFor: () => ({ ...noPayment, judgesBringing: 0 }), updateTournament() {} };
  return text(renderToStaticMarkup(createElement(component, props)));
};
const practice = /by card|by check|card payment|card processing|simulat|transferred|reminder|check received|collected|outstanding/i;

test('a real coach sees what is owed and to pay the host, with no payment buttons', () => {
  const page = show(TeamInvoice, true, 'finished', { school: 'Cedar' });
  assert.match(page, /Payment due/); assert.match(page, /Pay Cedar High directly/); assert.doesNotMatch(page, practice);
});
test('a real director sees what schools owe, with no practice payouts or statuses', () => {
  const page = show(PaymentsPanel, true, 'finished');
  assert.match(page, /owed by 1 school\b/); assert.match(page, /pays you directly/i); assert.doesNotMatch(page, practice);
  assert.doesNotMatch(show(PaymentsPanel, true, 'registration'), practice);
});
test('a real director’s fee settings do not promise card processing', () => assert.doesNotMatch(show(FeeSettings, true, 'registration', { editable: true }), practice));
test('the demo keeps its practice checkout', () => {
  assert.match(show(TeamInvoice, false, 'finished', { school: 'Cedar' }), /by card/);
  assert.match(show(PaymentsPanel, false, 'finished'), /Transferred to Cedar High/);
});
await screens.close();

// ── The store itself, with a payment left over in this browser from the demo
const app = await open('auth');
const { StoreProvider, useStore } = await app.ssrLoadModule('/src/store.tsx');
const source = await (await import('node:fs/promises')).readFile('src/store.tsx', 'utf8');
const key = source.match(/STORAGE_KEY = '([^']+)'/)[1];
saved[key] = JSON.stringify({ payments: { cedar: { paid: 50, method: 'card', judgesBringing: 0, reference: 'X', paidAt: 'now', checkPending: false } } });
const paid = profile => { let amount; globalThis.testAuth = { profile, user: profile && { id: 'u1' }, session: null }; const Probe = () => { amount = useStore().paymentFor('Cedar').paid; return null; }; renderToStaticMarkup(createElement(StoreProvider, null, createElement(Probe))); return amount; };
test('a payment made in the demo never counts in a real tournament', () => {
  assert.equal(paid(null), 50);
  assert.equal(paid({ id: 'u1', full_name: 'Casey', roles: ['coach'] }), 0);
});
await app.close();
console.log(`${passed} tests passed`);
