# Orator — Speech Tournament Platform

Tournament software for high school speech: e-ballots that follow the NSAA ballot, judge and speaker check-in, coach tools, and student feedback.

**Live site:** https://orator-1rab.vercel.app/ (rebuilds automatically from the `main` branch)

## Run it

```bash
npm install
```

```bash
npm run dev
```

Without any configuration the app runs as a demo with sample data.

The demo includes a full tournament setup: a coach enters students, the director builds the schedule, publishes it, runs the day, and ends it; the coach then releases results to students. That setup state is kept in the browser (not the database) and can be reset from the director's Details step.

## Checks

Every push and pull request runs `.github/workflows/checks.yml` on GitHub:

- **Build and unit tests:** `npm run build`, then `npm test` (every `test:*` suite), and a check that `supabase/all_in_one.sql` matches the separate scripts.
- **Database scripts and permissions:** installs `supabase/all_in_one.sql` twice on a fresh Postgres (with a small stand-in for Supabase's auth, `tests/db/supabase_stub.sql`), then `tests/db/checks.sql` confirms the access rules: who sees entries, name privacy, settings locks, publishing, qualifiers, the coach plan, error reports and ballot progress. Locally: `PGHOST=… PGDATABASE=… npm run test:db` against an empty database.
- **Demo in a browser:** builds the demo, serves it and runs `tests/e2e/smoke.cjs` in Chromium: scheduling, district qualifiers, the format lock, pasting a roster and judges, the director's status board, and the public pages, with accessibility scans. Locally: `npm run test:e2e -- http://localhost:5173/` with Playwright and axe-core installed.

## Coach plan

Season-long growth stats, team comparisons and students' own growth pages are part of the coach plan ($99 per school per season). Each tournament's entries, judges, ballots and results stay free. A coach can start one 30-day free trial for their school from the locked tab. To add a paid plan after a school pays by check, run this in the SQL Editor (change the school and end date):

```sql
insert into public.coach_plans (school, kind, ends_at) values ('Wrenfield High', 'paid', '2027-08-01');
```

For a team that hasn't entered a tournament on Orator, use the school name exactly as its coach typed it when starting the team:

```sql
select id, school, created_at from public.teams order by created_at desc;
insert into public.coach_plans (school, kind, ends_at) select school, 'paid', '2027-08-01' from public.teams where id = 'the-team-id';
```

### Encore

After any meet, on Orator or not, a student on a season team (Practice tab) writes what they did well, what judges suggested, and the one thing they WILL work on this week. That line becomes a practice goal, and their coaches add recommendations under Practice → Encore. Only the student and their team's coaches can read it. A half-written form stays on the phone until it's sent. It's part of the coach plan; after a plan ends, earlier ones stay readable. Database: `supabase/encore.sql`, run after `teams.sql` and `plan_lock.sql` (safe to run again). Until it is run, the page asks for the update.

## Turn on real accounts (Supabase)

1. Create a project at supabase.com.
2. In the Supabase dashboard, open SQL Editor → New query, paste the whole of `supabase/all_in_one.sql`, and click Run. That file is every script below in order (rebuild it with `npm run sql:bundle` after editing any of them). Or run these files one at a time in this order: `supabase/schema.sql`, `supabase/ballots.sql`, `supabase/tournaments.sql`, `supabase/fixes.sql` (saved director settings, linking student accounts, speech titles), `supabase/calendar.sql`, `supabase/public_results.sql`, `supabase/team_compare.sql`, `supabase/semifinals.sql`, `supabase/waitlist.sql` (entry limits and waitlist), `supabase/accessibility.sql` (room-accessibility requests), `supabase/judges.sql` (coach-entered judges), `supabase/drops.sql` (drop deadlines and drop fees), `supabase/paper_ballots.sql` (tab-room paper ballots), `supabase/tabsheet.sql` (live tab sheets), `supabase/privacy.sql`, `supabase/locks.sql`, `supabase/coach_plans.sql`, `supabase/errors.sql` (error reports and the status board), `supabase/alerts.sql` (alerts). Every file is safe to run again. **If you re-run any file, re-run every file after it in this list.**
3. Copy `.env.example` to `.env.local` and fill in the project URL and publishable (anon) key from Project Settings → API.
4. Restart `npm run dev`.
5. In Supabase, open **Authentication → Sign In / Providers** and turn on **Allow anonymous sign-ins**. Judge sign-in links need it (see below); without it a judge link says “Guest judge sign-in is turned off”. Nothing else changes: anonymous users can only claim a judge seat.

**Updating an existing project:** after pulling new changes, run `supabase/tournaments.sql` again in the SQL Editor. It is safe to re-run and adds new columns (the latest: issue reports, judge check-in, practice goals, director updates to coaches and judges, entries open/closed, the judges-see-a-rating setting, varsity/novice divisions, and clean-judge conflicts) without touching existing data. Then run `supabase/public_results.sql` (also safe to re-run); it must come after `tournaments.sql`. Then `supabase/team_compare.sql` (safe to re-run, after `public_results.sql`): it stores each published tournament's team point scale so Compare teams can show team points by event. Until it is run, publishing still works and Compare teams works the scale out from the published totals.

Then run `supabase/calendar.sql` again too, every time, after `tournaments.sql`: it adds the public tournament calendar (listing, city, ISO date, registration deadline, notes for coaches, saved fees) and the director's "Approve coaches automatically" setting, and it replaces the membership trigger that `tournaments.sql` defines. Tournaments created before it stay off the calendar until their director lists them.

Run `supabase/paper_ballots.sql` last, and again whenever you re-run `ballots.sql` or `tournaments.sql`: it replaces three ballot trigger functions those files define (`stamp_ballot`, `check_ballot_submission`, `check_ballot_room`), keeping every rule and adding a pass for paper entry. Until it is run, the Ballots tab still lists rooms but saving a paper ballot asks for the update.

Then run `supabase/tabsheet.sql` (after `paper_ballots.sql`, and again whenever you re-run `tournaments.sql`). Until it is run, the Tab sheet and Live tab pages ask for the update.

Run `supabase/errors.sql` (error reports and the tab-room status board) after `coach_plans.sql`. Until it is run, the status board on the director's Issues tab asks for the update.

Run `supabase/alerts.sql` again too after any of the files above: it must come last.

## Tab-room status and error reports

The director's **Issues** tab opens with a tab-room status board: for the round under way (and any later round already started), how many ballots are in, and every room still out, with its judge and whether that judge has saved a draft or not started (and whether they've checked in). Below it are the latest app errors. Signed in, it refreshes every minute and has a Refresh button; in the demo, rooms count as in once they have results and the drafts are sample data.

- `src/errorReporting.ts` records uncaught page errors and failed Supabase requests (the Supabase client uses its `watchedFetch`), with the tournament, the person's role, the page or tab, and a short technical message. It keeps no student names, ballot text or comments: request reports carry only the method, the table or function, the status and the database's error code; page errors keep JavaScript's own message (quoted text, emails and long numbers removed) or, for any other error, only its type (`src/errorLog.ts`). The same message is recorded at most once a minute and at most 30 times per page load. Signed in, each report is saved to `app_errors`; in the demo it stays in memory.
- `supabase/errors.sql` adds `app_errors`: anyone signed in may add rows as themselves, for a tournament they direct or have asked to join (or none); a trigger stamps the time, cuts the message to 300 characters and quietly drops rows past 30 per person in ten minutes; only the tournament's director can read its rows; nobody can change or delete them. It also adds `ballot_progress(tournament)`, which tells the director each room's ballot state (none, draft, submitted) and when it was last saved, never its content.

## Text and email alerts

Students, judges, and coaches choose under **Alerts** in their menu whether Orator may text them (US mobile number, with consent: “Message and data rates may apply. Reply STOP to opt out.”) or email them (their account email), and which alerts they want: their rooms for each round (students), a ballot or room assignment (judges), schedule changes (everyone), and entries closed or opened (coaches). Directors get an **Alerts** tab with “Send room alerts for Round N” buttons (rounds have no start button, so the director sends each round just before it starts), queued/sent/failed counts, the latest errors, and how many members opted in (counts only, never numbers or emails).

How it works:

- `supabase/alerts.sql` adds `notification_settings` (each person reads and changes only their own row) and the `notifications` outbox (recipients read their own rows; the director reads their tournament's rows; nobody writes them directly). Messages are written in Postgres from the schedule, e.g. `Orator: Round 2 Informative - Room 104 at 9:30 AM. You speak 3rd.`, so a director can't type a message or choose recipients. Only approved members of that tournament who opted in get a row, once per channel; pressing a button twice queues nothing new (a changed room does queue the new message).
- Alerts are queued by `queue_round_alerts(tournament, round)` (director only) and automatically when the director publishes the schedule, swaps a judge after publishing (or adds finals), or opens or closes entries.
- Everything also appears in the in-app “Schedule updated” banner, so nothing depends on texts being set up. In the demo, the settings form saves to the browser and the director's Alerts tab previews exactly which texts and emails a round would send to the sample people; nothing is sent.
- Messages link to `https://orator-1rab.vercel.app`. To use another address: `alter database postgres set app.site_url = 'https://your-site';`

### Delivery (Supabase Edge Function)

`supabase/functions/send-notifications` sends queued rows with Twilio (texts) and Resend (email) and marks each sent or failed. It claims rows with `FOR UPDATE SKIP LOCKED`, so it is safe to run every minute even if runs overlap; a provider outage or rate limit is retried (at most 3 tries). A channel with missing secrets is skipped and its rows stay queued; the function's JSON response names the missing secrets, and the director's Alerts tab warns when alerts have waited more than 5 minutes.

1. Make accounts: [Twilio](https://www.twilio.com) (buy a number; US texting to the public needs A2P 10DLC brand and campaign registration, which takes days, or use a toll-free number with toll-free verification) and [Resend](https://resend.com) (verify your sending domain).
2. Install the Supabase CLI, then `supabase link --project-ref YOUR-PROJECT-REF`.
3. Deploy: `supabase functions deploy send-notifications`
4. Set secrets (never commit these):
   ```bash
   supabase secrets set TWILIO_ACCOUNT_SID=AC... TWILIO_AUTH_TOKEN=... TWILIO_FROM_NUMBER=+14025550000 \
     RESEND_API_KEY=re_... NOTIFY_FROM_EMAIL="Orator <alerts@your-domain.com>" ORATOR_SITE_URL=https://orator-1rab.vercel.app
   ```
   Leave out a provider's secrets to send only by the other one.
5. Run it every minute with pg_cron and pg_net (Database → Extensions → enable both). The SQL is at the end of `supabase/alerts.sql`, commented out: it stores the project URL and service role key in Vault and schedules a POST to `/functions/v1/send-notifications`. The function only accepts calls carrying the service role key.
6. Test once by hand: `curl -X POST https://YOUR-PROJECT.supabase.co/functions/v1/send-notifications -H "Authorization: Bearer YOUR-SERVICE-ROLE-KEY"` returns `{ sent, failed, retrying, claimed, skipped }`.

**Costs (approximate, check current prices):** Twilio US texts are about $0.008 to $0.01 per 160-character segment plus carrier fees, and about $1 to $2 a month per number, plus 10DLC registration fees. Messages are kept under 160 plain characters (no curly quotes or emoji, which halve the limit), so each is one segment. A 300-student, 3-round tournament where half the students opt in costs roughly $5 to $10 in texts. Resend's free tier covers 3,000 emails a month. pg_cron and Edge Functions fit within Supabase's free tier for this volume.

`npm run test:alerts` runs the unit tests for phone numbers, message wording, the demo preview, and the Edge Function's message building and claim-and-send loop (with fake providers; it never reaches Twilio or Resend).

Run `supabase/judges.sql` after `semifinals.sql` (see the order above); re-running `tournaments.sql` means re-running `judges.sql` and everything after it, or its private helpers would be re-granted.

## Live tab sheets

Coaches working in the tab room can watch the tab sheet fill in during the tournament, without loosening Orator's privacy rules.

- **What it shows:** for each contest (an event in a division), a grid of speakers × preliminary rounds with each round's rank and score as ballots arrive, cumulative rank, total score and current place (the same NSAA order as the Results tab: cumulative rank, opponents' average rank, head-to-head, reciprocals, rating points; "T-3rd" marks an unbroken tie), plus a **Rooms still out** list (round, contest, section, room, judge). Filter by contest and school, search a speaker, and **Print** (one page per contest, using the print center's page styles). Signed in, it refreshes every 25 seconds while the page is visible (and on coming back to the tab), with a **Refresh** button and "Updated 12 s ago"; ranks that just arrived are highlighted for a few seconds and announced to screen readers. At phone width only the grid scrolls sideways, with the speaker column pinned.
- **Who sees what:** the director gets a **Tab sheet** tab (every contest, every school). On the **People** tab the director can tick **Tab-room staff** on any approved coach; tab staff see every school's tab sheet, read-only, under **Live tab** on their coach page. Every other approved coach's **Live tab** shows only their own school's speakers: their ranks, scores and place in the contest ("3rd of 14"), never another school's ranks. Students, judges and the public get nothing new; students still see results only after the tournament ends and their coach releases them.
- **Database (`supabase/tabsheet.sql`):** adds `tournament_members.tab_staff` (a trigger lets only the director set it, only on an approved coach; asking to join can't set it, and removing a coach's access clears it) and the security-definer function `tab_sheet(tournament)`, which returns one row per entry and preliminary round (student, school, event, division, round, section, room, judge name, rank, score, present, submitted, place, field). The director and tab staff get every row; an approved coach gets their own school's rows once the schedule is published; anyone else gets nothing. Only submitted ballots count (a tab-room paper ballot wins over an e-ballot for the same room); drafts, comments and private notes never appear, and the `ballots` / `ballot_entries` read rules are unchanged. Places are worked out in the database from every school's ballots, so a coach's "3rd of 14" is right without them seeing anyone else's ranks.
- **Demo:** the tab sheet is built from the demo's sample results and the schedule (build it under Setup → Schedule). **Simulate next ballots** brings in the next few rooms of the earliest round still out, so you can watch ranks arrive on both the director's Tab sheet and the Wrenfield High coach's Live tab. "Fill in sample results" on the Results tab fills every room at once.

## Coach-entered judges and judge sign-in links

Judges don’t need accounts. On the Team entries page a coach adds the judges their school is bringing (name, optional email and mobile, “clean judge” or the other schools they know). The number entered is what the school’s invoice counts as judges brought (it replaces the old “judges bringing” stepper). Each judge gets a **private sign-in link** the coach can copy, email (`mailto:`) or text (`sms:`).

- **Opening the link** (`#/judge-link/<token>`) signs the judge in with a Supabase anonymous sign-in and calls `claim_judge_link(token)`, which gives that guest an approved judge seat at that one tournament under the coach-entered name and school. They land on `#/judging`: only their own rooms, each opening its ballot. Ballots save exactly as an account judge’s do (the database checks the room is theirs).
- **Tokens** are 32 random bytes made in the database; only a SHA-256 hash is stored, and nobody can read a link back. A coach can copy one again only in the same browser tab; otherwise “Make a new link”, which stops the old one working (a judge already signed in keeps their seat).
- **Another device:** opening the same link on another phone or laptop moves the seat there, with the ballots already started or submitted; the first device loses it. **Turn off link** (coach or director) stops the link and signs out whoever holds the seat (their unsubmitted drafts are discarded; submitted ballots stay). A new link can then be made.
- **Approval:** coach-entered judges are approved straight away, because the coach was approved by the director and answers for their own judges. The director sees them on the Judges step and the People tab, grouped by the school that entered them, and can decline (they leave the judge pool and their link stops working), approve again, or turn off a link. The scheduler places them like any approved judge, with the same clean/known-schools conflicts; until a judge opens their link, their rooms are held by their seat (`sections.coach_judge_id`).
- **Judges with accounts** can still sign up and ask to join. If an account judge has the same name (and school) as a coach-entered one, the director sees “also joined with their own account” and can **Merge**: the account takes the seat, so the person counts once. Otherwise both are listed. A judge who opens their link while signed in to an account can use it with that account.
- **Save my account:** a guest judge can add an email (confirmed by Supabase’s email) and then a password, so they can sign in normally next time.
- Anonymous users can’t create tournaments, ask to join, enter students, set goals, enter judges, or start a ballot without a seat; their profile is always a judge with no school.
- In the demo, links look like `#/judge-link/demo-<judge>-<n>` and work in the same browser.

## Printable entry forms

One page per school for registration (`src/EntryForm.tsx`): tournament, date, host, school and coach; each student's events and division with double/triple entry noted; waitlisted entries in their own labelled table; the school's coach-entered judges (clean / known-school notes) or how many judges it is bringing; the fee estimate (the invoice once the tournament has ended) from `invoiceFor`; and a coach signature and date line under "I confirm these entries are eligible under NSAA rules". Coaches use **Print entry form** (only the form prints; choose "Save as PDF" for a file) and **Download entries (CSV)** on their Team entries page. Directors get an **Entry forms** document in the Print tab, with a school filter and **Download all entries (CSV)**; it works before a schedule exists. The CSV columns (`school,student,event,division,status`) can be read back by the coach's "Upload a file" import. Nothing new is stored: the forms use only data the viewer can already see.

## Drop deadlines and drop fees

Many fee schedules charge for late drops, e.g. "$20.00 per slot drop; $60.00 per judge drop" after a deadline, with entry fees frozen at that date. In Setup → Details, under **Fees**, the director can set:

- **Drop deadline** (date and time, in the director's time zone). None by default: with no deadline, coaches drop for free until entries close and nothing is recorded. This is separate from the calendar's **Registration deadline**, which is the last day to register a school and has no time of day.
- **Per entry dropped after it** and **Per judge dropped after it** (default $0).
- **Entry fees freeze at the drop deadline** (off by default): an entry dropped after the deadline still owes its entry fee on top of any drop fee.

How drops work:

- Before the deadline nothing is recorded. After it, when a coach removes an entry or one of their coach-entered judges, a **drop** is recorded (school, student or judge, event and division, when, who, and the fees in force at that moment; changing the fees later never changes earlier drops). A drop is recorded even when it costs $0, so the director sees it.
- The coach is warned before confirming, e.g. "Dropping after Nov 14 costs $27 (a $20 drop fee plus the $7 entry fee)". The Team entries page shows the deadline and the school's recorded drops; before the deadline it says drops are free until then.
- **Waitlisted entries** never cost anything to drop. A judge the director had declined isn't a drop either.
- **The director's own removals are never charged** (they correct mistakes or act on a coach's behalf). Removals made with no one signed in (the SQL Editor) aren't recorded either.
- **Drop and re-add in the same event is still a drop** (the entry's slot was given up after the deadline). The director can waive it.
- The director sees every drop under **Fees and payments** (Setup → Entries) and can **waive** any drop fee with a reason, or **restore** it. A waived drop costs nothing (neither its drop fee nor its frozen entry fee) and is listed as waived on the invoice.
- Invoices (the coach's estimate and invoice, the director's payments table, receipts and the payment simulator) add lines for entries dropped, frozen entry fees, judges dropped and waived drops. Dropping a judge can also leave the school short of the judges it owes, which costs the usual hired-judge fee as well. A school that dropped every entry still owes its drops (but not the flat school fee). `invoiceFor()` takes the drops as an optional last parameter, so older calls are unchanged.
- Signed in, drops live in `entry_drops` (`supabase/drops.sql`), written only by `AFTER DELETE` triggers on `entries` and `coach_judges` that read `tournaments.settings` (`dropDeadline`, `dropEntryFee`, `dropJudgeFee`, `freezeEntryFees`, and `fees.entry`, default $7). The director reads and waives (only `waived` and `waive_reason` can change; a reason is required, and who waived it and when is stamped); an approved coach reads only their own school's drops; nobody else reads them, and nobody inserts, edits or deletes them directly. In the demo there's no deadline until the director sets one, and drops are kept in the browser.

`npm run test:drops` runs the unit tests for the drop and invoice rules (`tests/drops.test.mjs`).

## Room-accessibility requests

A coach can mark that a student needs an accessible room (step-free, ground floor or elevator), with an optional short note such as “uses a wheelchair” or “needs a seat near the door”. It belongs to the student, so it applies to every event they're in: tick it on the add forms (Team entries and Add students) or in the **Accessibility requests** list under the team's entries. A roster CSV can carry it too: an optional `access` or `accessibility` column, where any value means the student needs an accessible room and the value is the note.

- **Rooms:** in Setup → Schedule → Rooms the director ticks **Accessible** on rooms with step-free access. They are saved with the tournament settings (`accessibleRooms`).
- **Scheduling:** each round, rooms with a student who asked get the accessible rooms first; every other room fills in the usual order (with no requests the schedule is exactly as before). Finals and semifinals do the same, and rooms without a request keep clear of accessible rooms when they can. If there aren't enough, the schedule still builds; the Schedule step says so (“3 rooms need accessible rooms in Round 1; you have 1.”), and each affected section card says “Needs an accessible room”. The room picker marks accessible rooms “(accessible)” and warns on the card if a room with a request is moved to one that isn't.
- **Privacy:** the request and note are seen only by the student's coach, the director (and the director's printouts) and the student. Judges and other coaches see at most “Accessible room” on a room sign. Signed in, `supabase/accessibility.sql` keeps requests in their own `access_requests` table, not on `entries` (which every approved member can read once the schedule is published), readable only by the director, that school's approved coach, and the student; coaches change their own school's while entries are open, the director anytime, through `set_access_request()`. Notes are at most 200 characters. A request is removed when the student's last entry is withdrawn. The file also replaces the entries update guard from `waitlist.sql` with the same rules (only the director, only `waitlisted`) plus one fix: deleting an account that entered students now works.
- **Printing:** Print → **Accessibility requests** lists each student with a request, their school and note, and their room each round with whether it is accessible. Room signs for accessible rooms carry an “Accessible room” line.
- **Demo:** Maya Rodriguez (Wrenfield High, three events) needs an accessible room; Room 118, Library, Auditorium and Cafeteria are marked accessible.

`npm run test:access` runs the room-assignment tests (`tests/access.test.mjs`).

## Tournaments without a final round

Early-season meets often run three preliminary rounds and stop. In Setup → Details, set **Final round** to “No finals: place from the preliminary rounds” and choose how many places to announce (top 3 to top 10, default 6). Placings then come straight from the preliminary standings (lowest cumulative rank, with the NSAA tiebreaks), each event is placed as soon as all its rooms are in, and the top places earn team points on the tournament's scale. Speakers still tied after every tiebreak share the place and split the points for the places they cover. Finals, semifinals, the cut preview and finals judge preferences are hidden for these tournaments. `npm run test:prelims` covers the rules.

## Layout

- `src/App.tsx` — the four role workspaces (student, judge, coach, director)
- `src/JudgeBallot.tsx` — the e-ballot
- `src/ballots.ts` — NSAA ballot criteria, time limits, and disqualification grounds for 11 events
- `src/DirectorSetup.tsx` — tournament setup and check-in board
- `src/TeamEntries.tsx` — a coach's entries for the tournament
- `src/tournament.ts` — demo tournament data and the schedule builder
- `src/Issues.tsx` — issue reporting and the director's issue board
- `src/Calendar.tsx` — the public tournament calendar (`#/calendar`, `#/calendar/<id>`, no sign-in needed), registering a school from it, and the director's listing settings
- `src/theme.css` — the visual theme
- `src/CoachTools.tsx` — focus notes, practice log, checklist
- `src/auth.tsx` — sign in, sign up, password reset
- `src/ballotApi.ts` — saving and loading ballots
- `src/tournamentApi.ts` — tournaments, join requests, entries, and schedules in the database
- `src/Access.tsx` — creating a tournament, asking to join, and the director's approval list
- `src/JudgeRooms.tsx` — a judge's assigned rooms
- `src/CoachJudges.tsx`, `src/judgeLinks.ts`, `src/judges.css` — coach-entered judges, their sign-in links, the director's list, and the guest judge page (`supabase/judges.sql`)
- `src/results.ts`, `src/Results.tsx` — breaks, finals, and team points following the NSAA manual
- `src/CutPreview.tsx` — finals cut points: for each contest, what a cut of 4 to 8 would do (how many advance, ties at the line, which tie-break settled the last spot), an all-contests table to set every cut before "Create all finals" (default 6, the NSAA number; a final room holds 8), and "next in" alternates the director can move into a final before any final ballot is in. Cuts are kept in the browser (the demo's saved state, or per tournament for signed-in directors), like the other finals settings. `npm run test:cuts` runs the cut rules' tests (`tests/cuts.test.mjs`).
- `src/PaperBallots.tsx`, `src/paperBallots.ts`, `src/paperBallotsApi.ts` — the director's Ballots tab: every room (round, event, room, judge) marked e-ballot in, paper entered, or missing, with filters and search, and keyboard-first entry of paper ballots (rank, optional points 35–50 or five section marks, time, no-show, time penalty; Enter moves to the next box). It checks ranks for typos before saving (no ties, ranks 1 to the number who performed, points 35–50, a higher rank never with fewer points unless the lower speaker had a time penalty, optional double entry of every rank). Saved paper ballots count in breaks, finals and placings exactly like e-ballots. Signed in, they go through `enter_paper_ballot()` (`supabase/paper_ballots.sql`), which checks the caller directs the tournament, checks the ballot again, stores it as a submitted ballot attributed to the room's judge with `source = 'paper'` and who entered it, and logs every entry, correction, and e-ballot override in `paper_ballot_log`. Replacing a judge's submitted e-ballot needs an explicit override. Coaches and (after release) students see paper ballots like any other; they have no comments or private notes. Ranks entered without points count 0 rating points (the last tie-break). In the demo, paper ballots are kept in the browser. `npm run test:paper` runs the entry checks' tests.
- `src/Semifinals.tsx`, `src/semis.ts` (and the semifinal rules at the end of `src/results.ts`) — optional semifinals for big fields. In the cut preview (or the cut table's "Rounds" column) the director chooses, per contest, "Final only" (the default) or "Semifinals, then final"; semifinals are suggested for fields over 30 but never turned on automatically, and need at least 10 entries. The top 10–16 after prelims (default 12) are snake-seeded into two rooms (1, 4, 5, 8… in A; 2, 3, 6, 7… in B), swapping equal seeds to split teammates, with 1–3 judges a room (default 1) chosen like finals judges: by preference, clean judges first, never a judge who heard the event in prelims or has a school (or known-school) conflict in that room, and never two rooms in the same round. Each room ranks on cumulative rank across its judges, then reciprocals, rating points and prelim place; the top 2–4 of each room (default 3) make the final, which then runs as before with fresh judges (not that event's semifinal judges). Semifinalists who miss the final place after the finalists (7th–12th) by their semifinal, and earn team points only where the scale reaches. Semifinals are round `rounds + 1` with `stage: 'semi'` on the section; that contest's final is `rounds + 2` (other finals stay `rounds + 1`, with no stage, so older data reads unchanged). The plan per contest is saved with the tournament settings (`semisByContest`). The Results tab shows the semifinal rooms, ballots in, who advanced and the next step, with "Fill in sample semifinals" in the demo; judges see "Semifinal" rooms and ballots in their list. "Create all" only builds finals or semifinals for contests whose preliminary rooms all have results. `npm run test:semis` runs the semifinal rules' tests (`tests/semis.test.mjs`).
- `src/Accessibility.tsx`, `src/accessibility.ts`, `src/accessApi.ts`, `src/accessibility.css` — room-accessibility requests: the coach's fields and list, the director's accessible-room toggles, schedule warnings, the student's own note, and the printable list (`supabase/accessibility.sql`)
- `src/PastBallots.tsx` — past-tournament ballots for students and coaches
- `src/EntryImport.tsx` — adding students by hand or from a roster file
- `src/legal.tsx` — privacy, terms, cookies, refund and accessibility pages (drafts) and the footer; business details go in `BUSINESS` at the top
- `src/Drops.tsx`, `src/dropsApi.ts`, `src/drops.css`, `supabase/drops.sql` — drop deadlines and drop fees: the director's settings, the coach's warning and drop list, and the director's waive list
- `src/Payments.tsx` — tournament fees (default $7 an entry and $75 per judge a school doesn't bring), each school's invoice, Orator's size-based fee (placeholder tiers in `ORATOR_PRICING` in `src/tournament.ts`), and the payment simulator (no real money moves)
- `src/PublicResults.tsx`, `src/publicResultsApi.ts`, `src/PublishResults.tsx` — public results pages (`#/results`, `#/results/<id>`, `#/school/<school>`, `#/student/<school>/<student>`), open without an account, and the director's Publish results panel. Only final placings (place, student, school) and team points are public; ballots, comments, and preliminary rankings stay private. The demo shows a fictional sample season.
- `src/TeamCompare.tsx`, `src/teamCompare.ts`, `src/teamCompare.css` — Compare teams: one school against another at the tournaments both attended (`#/compare/<school>/<rival>`, open without an account, linked from each school's results page; also a "Compare teams" tab for coaches and students). Pick your team and a rival (searchable, with the schools you meet most often suggested), a season and a tournament; see who finished ahead on team points, total and average team points, finalists and champions, a tournament-by-tournament chart, and "Where they score": team points by event and division as a diverging bar per event with a plain-language takeaway. Students also see the team points they earned themselves. Every chart has a table view. Only published final placings and team points are used; per-event points come from each finalist's place and the tournament's team point scale (`supabase/team_compare.sql`; NSAA 20-18-16-14-12-10 when it wasn't published, checked against the published totals). In the demo, Wrenfield High vs Kestrel Prep is the default; the Kestrel Prep Classic counts novice finals and the Wrenfield Invitational uses its own scale.
- `supabase/` — database tables and access rules (`public_results.sql` holds the published-results tables, run after `tournaments.sql`; `semifinals.sql` adds semifinal rooms; `team_compare.sql` adds the published team point scale, run after `public_results.sql`)
- `src/store.tsx` — demo data shared across roles
- `src/TabSheet.tsx`, `src/tabSheetApi.ts`, `src/tabsheet.css` — live tab sheets: the director's Tab sheet tab, coaches' Live tab, the People tab's tab-room staff switch, and the demo's ballot simulator (`supabase/tabsheet.sql`)
- `src/Alerts.tsx`, `src/alerts.ts`, `src/alertsApi.ts`, `src/alerts.css` — text and email alert settings, the director's Alerts tab and round buttons, message wording, and the demo preview
- `src/StatusBoard.tsx`, `src/statusBoard.ts`, `src/status.css`, `src/errorReporting.ts`, `src/errorLog.ts`, `src/errorsApi.ts`, `supabase/errors.sql` — the director's tab-room status board and tournament-day error reports
- `supabase/alerts.sql`, `supabase/functions/send-notifications/` — the alerts outbox and the Edge Function that delivers it
