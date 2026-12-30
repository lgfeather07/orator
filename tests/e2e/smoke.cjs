// Browser smoke test of the demo, run in CI against `vite preview` (no accounts connected).
// node tests/e2e/smoke.cjs [site]   — default http://localhost:4173/
// Fails on any page error, any accessibility violation in the checked areas, or a missing expected result.
const { chromium } = require('playwright');
const fs = require('fs');
const SITE = process.argv[2] || 'http://localhost:4173/';
const axePath = process.env.AXE_PATH || require.resolve('axe-core/axe.min.js');
const axeSource = fs.readFileSync(axePath, 'utf8');
const failures = [];
const check = (ok, rule) => { console.log(`${ok ? 'ok' : 'FAILED'} - ${rule}`); if (!ok) failures.push(rule); };

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  const axe = async (name, selector) => {
    await page.waitForTimeout(600); // let entrance animations finish, or colors read faded
    await page.addScriptTag({ content: axeSource });
    const found = await page.evaluate(async target => (await window.axe.run(document.querySelector(target), { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(v => `${v.id} (${v.nodes.length})`), selector);
    check(found.length === 0, `no accessibility violations: ${name}${found.length ? ` → ${found.join(', ')}` : ''}`);
  };
  const role = label => page.locator('.preview-roles button', { hasText: label }).first().click();

  await page.goto(SITE); await page.evaluate(() => localStorage.clear()); await page.reload();

  // Sign-up: students and staff take separate paths; only staff choose hats.
  await page.getByRole('button', { name: /Coach, judge or director sign-up/ }).click();
  check(await page.locator('.auth-hats input[type=checkbox]').count() === 3, 'staff sign-up offers the coach, judge and director hats');
  await axe('staff sign-up', '.auth-card');
  await page.getByRole('button', { name: 'Change' }).click();
  await page.getByRole('button', { name: /I’m a student/ }).click();
  check(await page.locator('.auth-hats').count() === 0 && /student account/i.test(await page.locator('.auth-card h1').innerText()), 'student sign-up has no role choice');
  await page.getByRole('button', { name: 'Sign in' }).last().click();
  await page.getByRole('button', { name: /Explore the demo/ }).click();

  // Director: a no-finals district contest, scheduled and scored with sample results.
  await role('Director');
  await page.getByLabel('Final round').selectOption('prelims');
  await page.locator('.setup-more summary', { hasText: 'District contest' }).click();
  await page.getByLabel('This is a district contest').check();
  await axe('director details', '.setup-main');
  await page.getByRole('tab', { name: 'Schedule' }).click();
  await page.getByRole('button', { name: 'Build schedule' }).first().click();
  check(await page.locator('.section-grid article').count() > 0, 'the schedule builds rooms');
  await page.locator('.director-tabs button', { hasText: 'Results' }).click();
  await page.getByRole('button', { name: /Fill in sample results/ }).first().click();
  await page.waitForTimeout(300);
  const rows = await page.locator('.results-row:not(.results-head)').allInnerTexts();
  check(rows.some(row => /State qualifier/.test(row)) && rows.some(row => /Alternate/.test(row)), 'district results mark State qualifiers and an alternate');
  await axe('results', '.results-layout');
  await page.locator('.director-tabs button', { hasText: 'Print' }).click();
  for (const label of ['Director guide', 'Judge quick-start']) {
    await page.getByRole('tab', { name: label }).click();
    check(await page.locator('.print-doc .print-guide').count() === 1, `the Print center has the ${label.toLowerCase()}`);
  }
  await axe('print center guides', '.print-center');
  await page.locator('.director-tabs button', { hasText: 'Setup' }).click();
  await page.getByRole('tab', { name: 'Review' }).click();
  for (const step of [/^Publish/, /^Start/]) { const button = page.locator('.run-steps button', { hasText: step }).first(); if (await button.isEnabled()) await button.click(); await page.waitForTimeout(200); }
  // Director: the tab-room status board on the Issues tab, with an error recorded in this session.
  await page.locator('.director-tabs button', { hasText: 'Issues' }).click();
  await page.waitForSelector('.status-board');
  // Every room has sample results by now, so the board says so rather than listing rooms.
  check(/Ballots in/i.test(await page.locator('.sb-counts').innerText()) && /Every ballot for .+ is in/.test(await page.locator('.status-board').innerText()), 'the status board shows every ballot is in');
  await page.getByRole('button', { name: 'Record a sample error' }).click();
  check(/Sample error from the demo/.test(await page.locator('.sb-error-list').innerText()), 'the status board shows recorded errors');
  await axe('status board', '.status-board');
  await page.locator('.director-tabs button', { hasText: 'Setup' }).click();
  await page.getByRole('tab', { name: 'Details' }).click();
  check(await page.getByLabel('Final round').isDisabled(), 'the final-round format locks once the tournament starts');

  // Coach: paste a roster and several judges.
  await page.locator('.director-tabs button', { hasText: 'Setup' }).click().catch(() => {});
  await page.getByRole('tab', { name: 'Review' }).click(); await page.locator('.run-undo').click(); await page.getByRole('button', { name: 'Reopen registration' }).click();
  await role('Coach');
  await page.getByRole('button', { name: 'Add students' }).first().click();
  await page.getByRole('button', { name: 'Upload or paste' }).click();
  await page.getByLabel(/Or paste from a spreadsheet/).fill('Student\tEvents\tDivision\nPaste Person\tInformative Speaking (INF)\tVarsity\nNew Novice\tNovice Poetry\t');
  await page.getByRole('button', { name: 'Check pasted rows' }).click();
  check(/2 ready to add/.test(await page.locator('.csv-summary').innerText()), 'a pasted roster is read, event codes and all');
  await axe('add students', '.entry-import');
  await page.getByRole('button', { name: /^Add 2/ }).click();
  await page.getByRole('button', { name: 'View team entries' }).first().click();
  await page.locator('.cj-bulk summary').click();
  await page.getByLabel(/Paste from a spreadsheet/).fill('name\temail\nPat Rivera\tpat@example.org');
  await page.getByRole('button', { name: 'Check pasted judges' }).click();
  await page.getByRole('button', { name: /^Add 1 judge/ }).click(); await page.waitForTimeout(300);
  check(/Pat Rivera/.test(await page.locator('.cj-list').innerText()), 'pasted judges are added');

  // Coach: team stats, the team point leaderboard, Compare teams and the practice calendar; a student signs up.
  const coachTab = async name => { await page.getByRole('button', { name, exact: true }).click(); await page.waitForTimeout(400); };
  await coachTab('Team stats'); await page.waitForSelector('.ts-tiles');
  check(await page.locator('.ts-rows').first().locator('li').count() > 0 && await page.locator('.ts-vs').count() === 1, 'team stats show points by event and compare two students');
  await axe('team stats', '.ts');
  await coachTab('Leaderboard'); await page.waitForSelector('.ts-leaders li');
  check(await page.locator('.ts-leaders li').count() >= 2 && /pts/.test(await page.locator('.ts-leaders').innerText()), 'the leaderboard ranks students by team points');
  await coachTab('Compare teams'); await page.waitForSelector('.tc-intro');
  check(/Tournament by tournament/.test(await page.locator('.role-dashboard').innerText()), 'the demo compares teams from the sample season');
  await coachTab('Practice calendar'); await page.waitForSelector('.pc-week');
  await page.getByRole('button', { name: 'Add practice time' }).click();
  const soon = new Date(); soon.setDate(soon.getDate() + 1); const day = `${soon.getFullYear()}-${String(soon.getMonth() + 1).padStart(2, '0')}-${String(soon.getDate()).padStart(2, '0')}`;
  await page.locator('.pc-fields input[type=date]').fill(day);
  await page.locator('.pc-fields input[type=time]').nth(0).fill('20:00'); await page.locator('.pc-fields input[type=time]').nth(1).fill('20:45');
  await page.getByPlaceholder('e.g. Room 118').fill('Smoke Room');
  await page.getByRole('button', { name: 'Add practice', exact: true }).click();
  check(await page.locator('.pc-slot', { hasText: 'Smoke Room' }).count() === 1, 'a coach adds a practice time');
  await axe('practice calendar', '.pc');
  await role('Student'); await page.getByRole('button', { name: 'Practice sign-up', exact: true }).click();
  await page.locator('.pc-list > li', { hasText: 'Smoke Room' }).getByRole('button', { name: 'Sign up' }).click();
  check(/signed up/.test(await page.locator('.pc-ok').innerText()), 'a student signs up for a coach’s practice');
  await axe('practice sign-up', '.pc-student');
  await role('Coach'); await coachTab('Practice calendar');
  check(/Maya Rodriguez/.test(await page.locator('.pc-slot', { hasText: 'Smoke Room' }).innerText()), 'the coach sees who signed up');

  // Coach: a week of practice builds itself from a student's goals; a Rising Team application.
  await coachTab('Practice goals'); await page.waitForSelector('.pp-panel');
  check(await page.locator('.pp-days-list > li').count() > 0 && await page.locator('.pp-item.pp-warmup').count() > 0, 'a practice plan builds itself from the practice goals');
  await page.locator('.pp-days label', { hasText: 'Tue' }).click(); await page.waitForTimeout(200);
  await axe('practice plan', '.pp-panel');
  await coachTab('Student growth'); await page.waitForSelector('.rt-choices');
  await page.locator('.rt-choices').getByRole('button', { name: 'Apply' }).click();
  await page.getByLabel('Students on your team').fill('14');
  await page.getByLabel('Tell us about your team').fill('We are a first-year rural team with no activity budget this season.');
  await axe('rising team application', '.rt-form');
  await page.getByRole('button', { name: 'Send application' }).click();
  check(/was sent/.test(await page.locator('.rt-status').innerText()), 'a coach applies for a sponsored Rising Team plan');
  await role('Student'); await page.getByRole('button', { name: 'Practice goals', exact: true }).click(); await page.waitForSelector('.pp-panel');
  check(/My practice plan/.test(await page.locator('.pp-panel h2').innerText()), 'students see their own practice plan');
  await role('Coach');

  // Judges offer themselves; the director accepts, and the schedule keeps to their rounds.
  await role('Judge'); await page.locator('.role-tabs button', { hasText: 'Judging profile' }).click();
  await page.waitForSelector('.jo-profile'); await axe('judging profile', '.jo-profile');
  await page.locator('.role-tabs button', { hasText: 'Offer to judge' }).click();
  await page.waitForSelector('.jo-board .jo-list > li'); await axe('offer to judge', '.jo-board');
  const offerRow = page.locator('.jo-board .jo-list > li').filter({ has: page.getByRole('button', { name: /Offer to judge/ }) }).first();
  const offerName = await offerRow.locator('.jo-what strong').innerText();
  await offerRow.getByRole('button', { name: /Offer to judge/ }).click();
  await page.locator('.jo-form label', { hasText: 'The host' }).click();
  await page.locator('.jo-form .jo-rounds label', { hasText: 'Round 1' }).click();
  await axe('offer form', '.jo-form');
  await page.locator('.jo-form').getByRole('button', { name: /Send offer/ }).click(); await page.waitForTimeout(300);
  check(/Offer sent/.test(await page.locator('.jo-board .jo-list > li').filter({ hasText: offerName }).innerText()), 'a judge can offer to judge a tournament');
  await page.locator('.role-tabs button', { hasText: 'Preferences' }).click();
  check(await page.locator('.jo-availability').count() === 1, 'judges set the rounds they can make at this tournament');
  await role('Director'); await page.locator('.director-tabs button', { hasText: 'Setup' }).click(); await page.getByRole('tab', { name: 'Judges' }).click();
  await page.waitForSelector('.jo-director'); await axe('offers to judge', '.jo-director');
  const offersBefore = await page.locator('.jo-director .jo-offers > li').count();
  await page.locator('.jo-director .jo-offers > li').first().getByRole('button', { name: 'Accept' }).click(); await page.waitForTimeout(200);
  check(offersBefore > 0 && /In the pool/.test(await page.locator('.jo-director').innerText()), 'the director accepts an offer to judge');
  await page.getByRole('tab', { name: 'Schedule' }).click(); const rebuild = page.getByRole('button', { name: /Build schedule|Rebuild/ }).first(); if (await rebuild.count()) await rebuild.click(); await page.waitForTimeout(300);
  check(!/can’t judge Round/.test(await page.locator('main').innerText()), 'a rebuilt schedule keeps judges to their rounds');

  // Parents and spectators: the live page, once the director turns it on and publishes the schedule.
  await role('Director'); await page.locator('.director-tabs button', { hasText: 'Setup' }).click(); await page.getByRole('tab', { name: 'Details' }).click();
  await page.locator('.setup-more summary', { hasText: 'Public calendar and live page' }).click();
  await page.getByLabel('Let anyone follow the tournament live').check();
  await page.getByRole('tab', { name: 'Schedule' }).click(); const build = page.getByRole('button', { name: /Build schedule|Rebuild/ }).first(); if (await build.count()) await build.click();
  await page.getByRole('tab', { name: 'Review' }).click();
  for (const step of [/^Publish/, /^Start/]) { const button = page.locator('.run-steps button', { hasText: step }).first(); if (await button.count() && await button.isEnabled()) await button.click(); await page.waitForTimeout(200); }
  await page.goto(SITE + '#/follow/demo'); await page.waitForSelector('.fl-room');
  await page.getByPlaceholder('Student or school name').fill('Maya');
  await page.locator('.fl-people button').first().click();
  check(/Maya Rodriguez/.test(await page.locator('.fl-student').innerText()) && await page.locator('.fl-student li').count() > 0, 'a parent finds a student on the live page and sees their rooms');
  await axe('live page', 'main');
  await page.goto(SITE + '#/feedback'); await page.waitForSelector('.fb-summary');
  check(/found judging on Orator easier/.test(await page.locator('.fb-stat').innerText()) && await page.locator('.fb-bar').count() === 5, 'the judge feedback page totals the first question');
  await axe('judge feedback page', 'main');

  // Offline: once Orator has been opened, it opens again with no connection.
  await page.goto(SITE); await page.evaluate(() => navigator.serviceWorker && navigator.serviceWorker.ready.then(() => true));
  await page.reload(); await page.waitForTimeout(500); // let the now-active service worker store the fonts and images too
  await page.context().setOffline(true);
  // A query string makes this a real page load; a change to the # part alone would not reload anything.
  await page.goto(SITE + '?offline=1#/results').catch(() => {}); await page.waitForTimeout(800);
  check(/Tournament results/.test(await page.locator('main').innerText().catch(() => '')), 'Orator opens with no connection after a first visit');
  await page.context().setOffline(false);

  // Public pages.
  await page.goto(SITE + '#/results'); await page.waitForTimeout(800);
  check(await page.locator('main').innerText().then(text => /Tournament results/.test(text)), 'public results open without an account');
  await axe('public results', 'main');
  await page.goto(SITE + '#/calendar'); await page.waitForTimeout(800);
  await axe('public calendar', 'main');
  await page.goto(SITE + '#/judge-guide'); await page.waitForSelector('.jg-qr img');
  check(await page.locator('.jg-event-list a').count() === 12, 'the judge guide lists every event');
  await axe('judge guide', 'main');
  await page.goto(SITE + '#/judge-guide/info'); await page.waitForTimeout(600);
  check(/Informative/.test(await page.locator('main h1').innerText()) && /10:00/.test(await page.locator('main').innerText()), 'the judge guide explains one event, time limit and all');
  await axe('judge guide event', 'main');

  // Phone: nothing scrolls sideways, and an opened ballot comes into view.
  const { devices } = require('playwright');
  const phone = await (await browser.newContext({ ...devices['iPhone 13'] })).newPage();
  phone.on('pageerror', error => errors.push(`phone: ${error}`));
  const sideways = async name => { const [scroll, width] = await phone.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]); check(scroll <= width, `phone: ${name} does not scroll sideways (${scroll}px in ${width}px)`); };
  await phone.goto(SITE); await phone.evaluate(() => localStorage.clear()); await phone.reload();
  await phone.getByRole('button', { name: /Explore the demo/ }).click();
  await phone.locator('.preview-roles button', { hasText: 'Director' }).first().click(); await sideways('director setup');
  await phone.getByRole('tab', { name: 'Schedule' }).click(); await phone.getByRole('button', { name: 'Build schedule' }).first().click(); await sideways('schedule');
  await phone.getByRole('tab', { name: 'Review' }).click();
  for (const step of [/^Publish/, /^Start/]) await phone.locator('.run-steps button', { hasText: step }).first().click();
  await phone.locator('.director-tabs button', { hasText: 'Issues' }).click(); await phone.waitForSelector('.status-board'); await sideways('status board');
  await phone.locator('.preview-roles button', { hasText: 'Judge' }).first().click(); await sideways('judge');
  await phone.locator('.demo-rooms button', { hasText: 'Open ballot' }).first().click();
  await phone.waitForSelector('.jb-strip'); await phone.waitForTimeout(900);
  const top = await phone.evaluate(() => document.querySelector('.jb').getBoundingClientRect().top);
  check(top >= 0 && top < 300, `phone: an opened ballot is in view (top at ${Math.round(top)}px)`);
  check(await phone.locator('.jb-focus-options button').count() === 5, 'phone: the ballot offers a one-tap “work on” pick');
  const navBox = await phone.evaluate(() => { const r = document.querySelector('.jb-nav').getBoundingClientRect(); return [Math.round(r.bottom), innerHeight]; });
  check(navBox[0] <= navBox[1] + 1, `phone: the ballot's Next / Submit bar stays on screen (bottom ${navBox[0]}px of ${navBox[1]}px)`);
  await sideways('ballot');
  await phone.goto(SITE + '#/results'); await phone.waitForTimeout(600); await sideways('public results');
  await phone.goto(SITE + '#/judge-guide/duo'); await phone.waitForTimeout(600); await sideways('judge guide');

  // Encore, on a phone: a half-written one survives a reload, sending it sets a goal, and the coach answers it.
  phone.on('pageerror', error => errors.push(String(error)));
  await phone.goto(SITE); await phone.evaluate(() => localStorage.clear()); await phone.reload();
  await phone.getByRole('button', { name: /Explore the demo/ }).click();
  const openEncore = async who => { await phone.locator('.preview-roles button', { hasText: who }).first().click(); await phone.locator('.role-tabs button', { hasText: 'Encore' }).click(); await phone.waitForSelector('.encore'); };
  await openEncore('Student');
  await phone.getByRole('button', { name: 'Start my Encore' }).click();
  check(await phone.getByRole('button', { name: 'Send to my coach' }).isDisabled(), 'an Encore cannot be sent without a promise for the week');
  await phone.locator('.enc-form select').selectOption('info');
  check(await phone.locator('.enc-comments p').count() > 0, 'the judges’ comments show beside the form');
  await phone.getByLabel('What I did well').fill('Strong opening');
  await phone.getByLabel('What I WILL work on this week').fill('Breathe before the second point');
  await sideways('Encore form');
  await phone.addScriptTag({ content: axeSource });
  const axePhone = async name => { await phone.waitForTimeout(600); const found = await phone.evaluate(async () => (await window.axe.run(document.querySelector('.encore'), { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(v => v.id)); check(found.length === 0, `no accessibility violations: ${name}${found.length ? ` → ${found.join(', ')}` : ''}`); };
  await axePhone('Encore form');
  await phone.reload(); if (await phone.getByRole('button', { name: /Explore the demo/ }).count()) await phone.getByRole('button', { name: /Explore the demo/ }).click();
  await openEncore('Student');
  await phone.getByRole('button', { name: 'Finish my Encore' }).click();
  check(await phone.getByLabel('What I WILL work on this week').inputValue() === 'Breathe before the second point', 'a half-written Encore survives a reload');
  await phone.getByRole('button', { name: 'Send to my coach' }).click();
  await phone.locator('.encore .team-note').waitFor();
  await phone.locator('.role-tabs button', { hasText: 'Practice goals' }).click();
  check(await phone.locator('.goals', { hasText: 'Breathe before the second point' }).count() === 1, 'the promise becomes a practice goal');
  await openEncore('Coach'); await sideways('coach Encore');
  const card = phone.locator('.enc-list li', { hasText: 'Breathe before the second point' });
  await card.getByLabel('Recommendations from coaches').fill('Count to two');
  await card.getByRole('button', { name: 'Send to Maya' }).click();
  await phone.addScriptTag({ content: axeSource }); await axePhone('coach Encore');
  await openEncore('Student');
  check(await phone.locator('.enc-answers', { hasText: 'Count to two' }).count() === 1, 'the student sees the coach’s recommendations');

  check(errors.length === 0, `no page errors${errors.length ? ` → ${errors.join(' | ')}` : ''}`);
  await browser.close();
  if (failures.length) { console.log(`\n${failures.length} failed`); process.exit(1); }
  console.log('\nAll browser checks passed.');
})().catch(error => { console.log('FAILED -', error.message.split('\n').slice(0, 3).join(' ')); process.exit(1); });
