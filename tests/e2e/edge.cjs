// Edge cases and bad connections for practice plans, the judge guide and Rising Team plans, in the demo.
// node tests/e2e/edge.cjs [site]   — default http://localhost:4173/ (run `vite preview` first)
const { chromium, devices } = require('playwright');
const SITE = process.argv[2] || 'http://localhost:4173/';
const failures = [];
const check = (ok, rule) => { console.log(`${ok ? 'ok' : 'FAILED'} - ${rule}`); if (!ok) failures.push(rule); };
const PLAN_KEY_PREFIX = 'orator-practice-plan:';

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  // After a reload the demo may start at its welcome screen again.
  const role = async label => { await page.waitForTimeout(200); const explore = page.getByRole('button', { name: /Explore the demo/ }); if (await explore.count()) await explore.click(); await page.locator('.preview-roles button', { hasText: label }).first().click(); };
  const tab = name => page.getByRole('button', { name, exact: true }).click();
  const fresh = async () => { await page.goto(SITE); await page.evaluate(() => localStorage.clear()); await page.reload(); await page.getByRole('button', { name: /Explore the demo/ }).click(); };
  const openPlan = async () => { await role('Coach'); await tab('Practice goals'); await page.waitForSelector('.pp-panel'); };
  const planKey = () => page.evaluate(prefix => Object.keys(localStorage).find(key => key.startsWith(prefix)), PLAN_KEY_PREFIX);
  const day = label => page.locator('.pp-days label', { hasText: label });

  // ── Practice plans
  await fresh(); await openPlan();
  for (const label of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']) if (await day(label).locator('input').isChecked()) await day(label).click();
  check(/Pick at least one practice day/.test(await page.locator('.pp-panel').innerText()) && await page.locator('.pp-actions').count() === 0, 'plan: no days picked asks for one, and hides Copy');
  await day('Sat').click(); await day('Sun').click();
  await page.locator('.pp-length select').selectOption('45');
  const days45 = await page.locator('.pp-days-list > li').count();
  check(days45 === 2 && await page.locator('.pp-item.pp-run').count() === 2, 'plan: 45-minute sessions end every day with a full run');
  await page.locator('.pp-week button', { hasText: 'Next week' }).click();
  check(await page.locator('.pp-days-list > li').count() === 2, 'plan: next week keeps the chosen days');
  await page.locator('.pp-week button', { hasText: 'This week' }).click();
  await page.locator('.pp-done input').first().check();
  const key = await planKey();
  await page.reload(); await openPlan();
  check(await page.locator('.pp-done input').first().isChecked() && await page.locator('.pp-length select').inputValue() === '45', 'plan: days, length and check marks survive a reload');

  await page.evaluate(k => localStorage.setItem(k, '{"weekdays":[9,"x",1,1],"length":99,"done":"nope"}'), key);
  await page.reload(); await openPlan();
  check(await page.locator('.pp-days-list > li').count() === 1 && await page.locator('.pp-length select').inputValue() === '30', 'plan: odd saved data falls back safely (bad days dropped, length 30)');
  await page.evaluate(k => localStorage.setItem(k, 'not json at all'), key);
  await page.reload(); await openPlan();
  check(await page.locator('.pp-days-list > li').count() > 0, 'plan: unreadable saved data falls back to the default days');

  // Storage that refuses writes (some school Chromebooks, private windows): the plan still works for this visit.
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('QuotaExceededError'); }; });
  await day('Sun').click();
  check(await day('Sun').locator('input').isChecked(), 'plan: picking days still works when storage refuses writes');
  await page.reload(); await openPlan();

  // Copy with the clipboard blocked.
  await page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('denied')) }, configurable: true }); });
  await page.getByRole('button', { name: 'Copy plan' }).click();
  check(/Couldn’t copy here/.test(await page.locator('.pp-copied').innerText()), 'plan: a blocked clipboard says so instead of failing silently');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.reload(); await openPlan();
  await page.getByRole('button', { name: 'Copy plan' }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  check(/practice plan, week of/.test(copied) && /Warm-up/.test(copied), 'plan: Copy puts the whole week on the clipboard');

  // A student whose goals are all done: the plan explains why it is empty.
  for (const box of await page.locator('.goal-list .goals:first-of-type input[type=checkbox]').all()) { if (!(await box.isChecked())) await box.check(); }
  await page.waitForTimeout(200);
  const emptyText = await page.locator('.pp-panel').innerText();
  check(/Add a practice goal/.test(emptyText) && await page.locator('.pp-days-list').count() === 0, 'plan: with every goal done, it asks for a new goal');

  // A goal with a very long text and an event the student isn't entered in.
  await fresh(); await openPlan();
  await page.locator('.goal-add input').fill('x'.repeat(300));
  await page.locator('.goal-add button[type=submit]').click(); await page.waitForTimeout(200);
  const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(sideways <= 0, `plan: a 300-character goal doesn't push the page sideways (${sideways}px)`);

  // ── Judge guide
  await page.goto(SITE + '#/judge-guide/nonsense'); await page.waitForTimeout(500);
  check(/Ready to judge in two minutes/.test(await page.locator('main h1').innerText()), 'guide: an unknown event link opens the guide’s front page');
  await page.goto(SITE + '#/judge-guide/'); await page.waitForTimeout(300);
  check(/Ready to judge/.test(await page.locator('main h1').innerText()), 'guide: a trailing slash still opens the guide');
  await page.goto(SITE + '#/judge-guide/info'); await page.waitForTimeout(300);
  await page.locator('.jg-back').click(); await page.waitForTimeout(300);
  check(/Ready to judge/.test(await page.locator('main h1').innerText()), 'guide: “All events” goes back to the list');
  await page.getByRole('link', { name: 'Back to Orator' }).click(); await page.waitForTimeout(400);
  check(await page.locator('.jg-page').count() === 0, 'guide: “Back to Orator” leaves the guide');
  await page.emulateMedia({ media: 'print' });
  await page.goto(SITE + '#/judge-guide'); await page.waitForSelector('.jg-qr img');
  const printed = await page.evaluate(() => [...document.querySelectorAll('main > *, .pr-top')].filter(el => getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0).map(el => el.className));
  check(printed.length === 1 && /jg-qr/.test(printed[0]), `guide: printing shows only the QR card (${printed.join(', ')})`);
  await page.emulateMedia({ media: 'screen' });

  // QR library unreachable (first visit with no connection, or a blocked network).
  const blocked = await browser.newContext(); const guide = await blocked.newPage();
  await guide.route(/\/assets\/browser-.*\.js$/, route => route.abort('internetdisconnected'));
  guide.on('pageerror', error => errors.push(`guide: ${error}`));
  await guide.goto(SITE + '#/judge-guide'); await guide.waitForTimeout(1500);
  check(/Connect to the internet once to make the QR code/.test(await guide.locator('.jg-qr-card').innerText()), 'guide: with the QR library unreachable, it says so instead of “Making the code…” forever');
  await blocked.close();

  // A slow phone connection (about 3G): the guide is usable quickly enough.
  const slowContext = await browser.newContext(devices['iPhone 13']); const slow = await slowContext.newPage();
  const cdp = await slowContext.newCDPSession(slow);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 300, downloadThroughput: 1.6 * 1024 * 1024 / 8, uploadThroughput: 750 * 1024 / 8 });
  const started = Date.now();
  await slow.goto(SITE + '#/judge-guide/duo'); await slow.waitForSelector('.jg-event h1', { timeout: 60000 });
  const seconds = (Date.now() - started) / 1000;
  console.log(`   guide on slow 3G: ${seconds.toFixed(1)}s`);
  check(seconds < 15, `guide: opens on a slow 3G phone in under 15 seconds (${seconds.toFixed(1)}s)`);
  // Then the wifi drops entirely: once opened, the guide and every event still open.
  await slow.evaluate(() => navigator.serviceWorker.ready); await slow.reload(); await slow.waitForTimeout(800);
  await slowContext.setOffline(true);
  await slow.goto(SITE + '?offline=2#/judge-guide/poetry').catch(() => {}); await slow.waitForTimeout(1000);
  check(/Poetry/.test(await slow.locator('main').innerText().catch(() => '')), 'guide: opens with no connection after one visit');
  await slowContext.close();

  // ── Rising Team plans (demo)
  await fresh(); await role('Coach'); await tab('Student growth'); await page.waitForSelector('.rt-choices');
  await page.locator('.rt-choices').getByRole('button', { name: 'Apply' }).click();
  const send = () => page.getByRole('button', { name: 'Send application' }).click();
  const alertText = async () => (await page.locator('.rt-form [role=alert]').innerText().catch(() => '')).trim();
  await page.getByLabel('Your name').fill(''); await send();
  check(/Add your name/.test(await alertText()), 'rising: a blank name is caught');
  await page.getByLabel('Your name').fill('Erin Johnson');
  await send(); check(/how many students/.test(await alertText()), 'rising: a missing team size is caught');
  await page.getByLabel('Students on your team').fill('0'); await send(); check(/how many students/.test(await alertText()), 'rising: a team of 0 is caught');
  await page.getByLabel('Students on your team').fill('5a00x'); check(await page.getByLabel('Students on your team').inputValue() === '500', 'rising: team size keeps digits only');
  await page.getByLabel('Students on your team').fill('999'); await send(); check(/how many students/.test(await alertText()), 'rising: a team over 500 is caught');
  await page.getByLabel('Students on your team').fill('14');
  await page.getByLabel(/Free or reduced lunch/).fill('150'); await send(); check(/0 to 100/.test(await alertText()), 'rising: a lunch share over 100% is caught');
  await page.getByLabel(/Free or reduced lunch/).fill('');
  await page.getByLabel('Tell us about your team').fill('   too short     '); await send(); check(/at least 20/.test(await alertText()), 'rising: a too-short description is caught (spaces don’t count)');
  await page.getByLabel('Tell us about your team').fill('y'.repeat(2000));
  check((await page.getByLabel('Tell us about your team').inputValue()).length === 1200, 'rising: the description stops at 1,200 characters');
  await page.getByLabel('Tell us about your team').fill('We are a first-year rural team with no activity budget this season.');
  await page.getByRole('button', { name: 'Send application' }).dblclick();
  await page.waitForTimeout(300);
  check(await page.locator('.rt-status').count() === 1 && await page.locator('.rt-form').count() === 0, 'rising: a double-click sends one application');
  check(await page.locator('.rt-choices').getByRole('button', { name: 'Apply' }).count() === 0, 'rising: no second application while one waits');
  await page.reload(); await role('Coach'); await tab('Student growth'); await page.waitForSelector('.rt-choices');
  check(/was sent/.test(await page.locator('.rt-status').innerText()), 'rising: the waiting application survives a reload');
  await page.evaluate(() => localStorage.setItem('orator-rising-team-demo', '{broken'));
  await page.reload(); await role('Coach'); await tab('Student growth'); await page.waitForSelector('.rt-choices');
  check(await page.locator('.rt-status').count() === 0, 'rising: unreadable saved data shows the card fresh');
  await page.locator('.rt-choices').getByRole('button', { name: 'How to sponsor' }).click();
  check(/Rising Team/.test(await page.locator('.rt-sponsor').innerText()) && await page.locator('.rt-sponsor a[href^="mailto:"]').count() === 1, 'rising: How to sponsor explains the memo and offers an email');
  await role('Director'); await page.locator('.director-tabs button', { hasText: 'Setup' }).click();
  await page.evaluate(() => localStorage.setItem('orator-rising-team-demo', JSON.stringify({ status: 'pending', created: new Date().toISOString() })));
  await page.getByRole('button', { name: 'Reset demo' }).click();
  check(await page.evaluate(() => localStorage.getItem('orator-rising-team-demo')) === null, 'rising: Reset demo clears the demo application');

  // ── Phone widths
  const phone = await (await browser.newContext(devices['Galaxy S9+'])).newPage();
  phone.on('pageerror', error => errors.push(`phone: ${error}`));
  const wide = async name => { const [scroll, width] = await phone.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]); check(scroll <= width, `phone: ${name} does not scroll sideways (${scroll}px in ${width}px)`); };
  await phone.goto(SITE); await phone.evaluate(() => localStorage.clear()); await phone.reload();
  await phone.getByRole('button', { name: /Explore the demo/ }).click();
  await phone.locator('.preview-roles button', { hasText: 'Coach' }).first().click();
  await phone.getByRole('button', { name: 'Practice goals', exact: true }).click(); await phone.waitForSelector('.pp-panel'); await wide('practice plan');
  await phone.getByRole('button', { name: 'Student growth', exact: true }).click(); await phone.waitForSelector('.rt-choices');
  await phone.locator('.rt-choices').getByRole('button', { name: 'Apply' }).click(); await wide('Rising Team form');
  for (const id of ['', 'info', 'duo', 'impromptu']) { await phone.goto(SITE + '#/judge-guide' + (id ? `/${id}` : '')); await phone.waitForTimeout(400); await wide(`judge guide ${id || 'front page'}`); }

  check(errors.length === 0, `no page errors${errors.length ? ` → ${errors.join(' | ')}` : ''}`);
  await browser.close();
  if (failures.length) { console.log(`\n${failures.length} failed`); process.exit(1); }
  console.log('\nAll edge-case checks passed.');
})().catch(error => { console.log('FAILED -', error.message.split('\n').slice(0, 3).join(' ')); process.exit(1); });
