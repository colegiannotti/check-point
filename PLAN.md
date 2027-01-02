# Checkpoint — Build Plan

SPEC.md says **what** the app does. This file says **in what order we build it**. PROGRESS.md says **where the last session stopped**.

## How to use this file

- **One task per session.** Start a session, read PLAN.md and PROGRESS.md, do the first unchecked task, stop. Small tasks keep each diff small enough to actually read, and keep Claude's context focused.
- **A task is done only when its "Done when" line is true** and typecheck + tests pass. Then check the box in the same commit as the work.
- **Tasks marked 👤 are Cole's** (accounts, devices, decisions). Claude can prepare them but can't finish them.
- **Plans change.** If a task turns out too big, split it here before starting. If a decision changes, update SPEC.md too. Never silently skip a task: strike it through with a one-line reason.
- **Work from top to bottom.** The order on this page is the build order; phase numbers are only names. Now: Phase 4a, then 3, then 4b.
- Task IDs (P1.3 etc.) are stable, so a phase that moves keeps its number. Reference them in commit messages and PROGRESS.md, e.g. `P1.3: playtime estimation`.

**Why phases in this order:** pure logic first, because it's testable without a browser and it's where the subtle bugs live (playtime gaps, auto-close times, import migrations). Screens come after, as thin layers that call tested logic. Same idea as writing and simulating PLC function blocks before wiring up the HMI.

---

## Phase 0 — Repo and tooling

Goal: an empty app that builds, tests, deploys, and has a green CI check. Nothing user-visible yet.

- [x] **P0.1 👤 Create the GitHub repo** and commit SPEC.md, CLAUDE.md, PLAN.md, PROGRESS.md, `.claude/`.
  Done when: the repo exists with those files on `main`.
- [x] **P0.2 Scaffold Vite + React + TypeScript** (`npm create vite@latest . -- --template react-ts`), delete the demo content, show a "Checkpoint" heading.
  Done when: `npm run dev` shows the heading and `npm run build` succeeds.
- [x] **P0.3 Add test and typecheck scripts.** Install Vitest; add `"typecheck": "tsc -b"` and `"test": "vitest run"` to package.json; add one trivial passing test. Update the Commands section of CLAUDE.md to match.
  Why `tsc -b` and not `tsc --noEmit`: the Vite template's root tsconfig.json has `"files": []` and only points to tsconfig.app.json / tsconfig.node.json, so `tsc --noEmit` at the root checks nothing and always passes. `-b` follows those references, and it's incremental, so it stays fast enough for the after-edit hook.
  Done when: `npm run typecheck` and `npm test` both pass, and a deliberate type error makes `npm run typecheck` fail.
- [x] **P0.4 Add CI.** `.github/workflows/ci.yml`: on push and pull request, `npm ci`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`.
  Done when: a push shows a green check on GitHub, and a deliberately failing test shows red (then revert).
- [x] **P0.5 Folder layout.** Create `src/logic/` (pure TS, no React, no Dexie), `src/data/` (Dexie database + data-access layer), `src/ui/` (screens and components). Add a short note to CLAUDE.md Conventions about which goes where.
  Done when: folders exist with an index file each, and CLAUDE.md describes them.
- [x] **P0.6 👤 Hosting.** Connect the repo to a free static host (Cloudflare Pages, Netlify or Vercel) with build command `npm run build`, output `dist`.
  Done when: pushing to `main` updates a public URL that shows the heading.
  Outcome: Cloudflare **Workers** (Cloudflare's newer flow; it replaces Pages for new projects), build `npm run build`, deploy `npx wrangler deploy`, preview builds on. See PROGRESS.md 2026-12-15.
- [x] **P0.7 PWA basics.** Web app manifest (name "Checkpoint", dark theme color, icons), iOS meta tags (`apple-mobile-web-app-capable`, status bar style, apple-touch-icon), near-black background. A service worker for offline can wait until P2.
  Done when: on the deployed URL, iPhone Safari → Share → Add to Home Screen shows "Checkpoint" with the icon and opens full screen. (👤 Cole checks on the phone.)

---

## Phase 1 — Core logic with tests

Goal: every rule in SPEC.md that isn't UI exists as a pure function or data-layer call with unit tests. No screens yet.

Rules for this phase: functions take the current time as a parameter (never `Date.now()` inside), never store derived values, and every function gets tests for the normal case plus the edge cases listed in its task.

- [x] **P1.1 Record types.** `src/logic/types.ts`: TypeScript types for Game, Playthrough, Session, ClockReading, LogEntry, RubricCategory, RubricSubcategory, RubricScore, Settings, plus a shared base (id, createdAt, updatedAt, deletedAt). Decide and note in SPEC.md how timestamps are stored (recommendation: ISO 8601 UTC strings; readable in the export file and sort correctly as text).
  Done when: types compile and match the SPEC data model field for field (no derived fields like totalPlaytime).
- [x] **P1.2 Dexie database + data-access layer.** `src/data/db.ts` (Dexie version 1 schema and indexes) and `src/data/repo.ts` with create/update/softDelete/get/list per record type (incl. the Playthrough table). IDs from `crypto.randomUUID()`; create/update set the timestamps; list hides soft-deleted records by default. Tests use `fake-indexeddb` (Node has no IndexedDB).
  Done when: tests cover create → read, update bumps updatedAt, soft delete hides the record but keeps it in the table.
- [x] **P1.3 Settings.** Read/write the single Settings record (id = `SETTINGS_ID`) with defaults (sessionMaxMinutes = 240, pinnedGameId = null).
  Done when: tests cover reading defaults on an empty DB and saving a change.
- [x] **P1.4 Current-game rule.** `src/logic/currentGame.ts`: one pure function `(games, playthroughs, sessions, entries, clockReadings, pinnedGameId) → gameId | null`. Pin wins; else the "playing" game with the latest session or entry (sessions reach their game through the playthrough); else null. A pin pointing at a finished, dropped or deleted game is ignored.
  Done when: tests cover pin, no pin with several playing games, entries with no session counting as activity, empty state, stale pin.
- [x] **P1.5 Playtime.** `src/logic/playtime.ts`, per playthrough: playtime = its latest clock reading by time taken + recorded session time after it; estimated untracked playtime = gaps between its consecutive readings not covered by its recorded sessions; a game's total = sum over its playthroughs; session duration and count; the start-of-session estimate (= playtime: last reading + session time since).
  Done when: tests cover no readings, one reading, readings with no session, a gap fully covered, a gap partly covered, a clock that went backwards (must not produce negative time), and a game with two playthroughs (the second's clock restarting at 0 is not "backwards").
- [x] **P1.6 Session lifecycle.** `src/logic/sessions.ts`: start on a playthrough (ends any other open session first), end by hand, `isOverdue(session, now, max)`, `autoCloseEndTime(session, max)` = start + max + 10 min, and the "still playing → yes" path (ask again after another max period).
  Done when: tests cover one-open-session rule, overdue at exactly max, auto-close end time, "yes" pushes the next prompt out by max, ending by hand uses `now`.
- [x] **P1.7 Lazy auto-close on app open.** A function that, given `now`, finds an open session past start + max + 10 min, closes it with the auto-close end time and the auto-closed flag, and reports it so the UI can show the auto-close prompt.
  Done when: tests cover app opened before the deadline (nothing happens), after it (closed with the right end time), and with no open session.
- [x] **P1.8 Log entries.** Create (attaches to the current game, its open playthrough if any, and the open session if any; never starts a session), edit text/type/session, soft delete and undo (restore).
  Done when: tests cover entry with and without an open session, edit, delete + undo.
- [x] **P1.9 Export.** `src/logic/exportImport.ts`: one JSON object with header (`schemaVersion`, `exportedAt`, app version) and every record of every type, soft-deleted ones included.
  Done when: test exports sample data and checks every table and a soft-deleted record are present.
- [x] **P1.10 Import + round-trip.** Validate the file, refuse newer `schemaVersion`, migration hook for older versions (none exist yet, but the slot and its test exist), replace all data. Round-trip test: export → import into empty DB → export again; equal except `exportedAt`.
  Done when: round-trip test passes; importing a file with a higher schemaVersion is refused with a clear error.
- [x] **P1.11 Sample data.** Seed function with the SPEC sample set (FF7 current, with an open playthrough; a finished game with one finished playthrough; Nine Sols, Baldur's Gate 3, Slice & Dice, Factorio across stages; sessions, clock readings incl. one without a session, entries incl. one without a session, a 3–4 category rubric, scores for one finished game). Only runs on an empty DB, and in dev.
  Done when: a test seeds an empty DB and `currentGame` returns FF7.

---

## Phase 2 — Clickable prototype

Goal: SPEC development stage 2. Home, Log Entry and sessions working on sample data, installable on the iPhone. Each screen task: logic stays in `src/logic`, components only call it through the data layer.

**Visual target (from P2.5 on):** Cole's Figma mockup, `docs/design/figma/` (README lists which screenshot goes with which task, and what not to copy). Follow its layout and look; SPEC.md wins where they differ.

- [x] **P2.1 App shell and theme.** Routing between screens, near-black background, purple primary, cool secondary accent, base typography and spacing as CSS variables. No red/orange/yellow except an `--error` variable.
  Done when: a placeholder Home renders with the theme on desktop and iPhone-sized viewport; screenshot attached to the session notes.
- [x] **P2.2 Data hook.** A small React hook/pattern for reading live data from the data layer (e.g. Dexie `liveQuery`) so screens update when records change. Also create the app's database instance here and, in dev and PR previews only (Cole OK'd previews; see SPEC Decided), call `seedSampleData(db, { now })` on start (it does nothing unless the DB is empty).
  Done when: a test or demo shows a component re-rendering after a record is added.
- [x] **P2.3 Home dashboard (current game).** Cover art, total playtime, session count, most recent entry, latest next-session note, trophy %. No AI items, no placeholders for them.
  Done when: with sample data, Home shows FF7's numbers matching the logic functions.
- [x] **P2.4 Home empty state.** Top up-next game + "Start playing" (moves it to playing); "Add a game" when the queue is empty (can link to a stub for now).
  Done when: manually emptying "playing" shows the up-next game; emptying up-next shows "Add a game".
- [x] **P2.5 Quick-action row.** Three buttons: Start/End Session (left), New Entry (center, largest), Achievements (right, stub screen). Look: `docs/design/figma/home.jpg` (small round icon buttons with labels either side of a large round purple +).
  Done when: buttons navigate or toggle correctly; layout is symmetrical on an iPhone-sized viewport.
- [x] **P2.6 Log Entry screen.** Large text field (keyboard dictation works), optional type, Save. On save: toast "Saved to [game]" with Undo; Home updates immediately. Look: `docs/design/figma/new-entry.jpg`, minus the mic button.
  Done when: saving from Home and returning shows the new entry; Undo removes it. (👤 Cole tests dictation on the phone.)
- [x] **P2.7 Edit and delete entries.** From where entries are listed (Home's most recent entry for now): edit text/type/session; delete with Undo toast.
  Done when: edit persists after reload; delete + Undo restores.
- [x] **P2.14 Keep Home's quick-action bar on screen.** (Cole's request, 2026-12-21; done before P2.8.) The three buttons stay at the bottom of the screen while the dashboard scrolls. Home only; the bottom tab bar is still P4a.2's question.
  Done when: with a card taller than the screen, the bar stays put while scrolling and the end of the card can still be reached; screenshots in `docs/screenshots/`. (👤 Cole checks on the phone.)
- [x] **P2.8 Start session with clock prompt.** Start asks for the in-game clock, prefilled with the estimate; accept or edit. Holding Start on Home skips the prompt (quick start, Cole's change 2026-12-21). Starting for another game ends the open one. Look: `docs/design/figma/start-session.jpg`.
  Done when: start → prompt shows the estimate from P1.5; holding Start on Home starts the session with no reading.
- [x] **P2.9 End session with optional clock reading.** End opens a clock prompt like Start's; holding End skips it. "Session live" strip on Home, counting minutes (Cole's choice 2026-12-22). Look: `docs/design/figma/home-session-live.jpg`.
  Done when: ending saves the end time and optional reading; Home playtime updates.
- [x] **P2.10 "Are you still playing?" and auto-close prompt.** Live prompt at the max while the app is open (10-minute in-app timer); on app open, run P1.7 and show the auto-close prompt to fix the end time and add a clock reading.
  Done when: with the max temporarily set to 1 minute, both paths work in the browser.

**P2.15 to P2.18 come next, before P2.11** (UX review, 2026-12-22). Rules: SPEC.md, Approved UX changes. Each task moves its part of that section into the SPEC sections it changes.

- [x] **P2.15 Protect the note.** Drafts saved while typing (New Entry and Edit Entry); Save in the text box's bottom row opposite Clear; Undo after saving reopens the note; pop-ups wait while writing; back arrow uses history. Settle in the task's plan: where drafts are stored (through the data layer, not in the export file), and that a draft remembers its game and when it was started.
  Done when: text survives Back and a reload; at 393×852 and 375×667 with a keyboard-sized area covered, Save is fully visible; the "still playing" question doesn't appear mid-note; going back from Home doesn't reopen a form. (👤 Cole checks on the phone: Save is visible above the keyboard, and one tap on Save while dictating keeps the last words.)
- [x] **P2.16 One-tap Start and End, stop screen.** Removes the long press and the clock prompt before Start (kept for a playthrough with no clock reading).
  Done when: Start and End each take one tap and can be undone; a note and a clock time added on the stop screen belong to the session just ended; an untouched estimate is never saved; a typed clock that disagrees with the timer offers its own length; an impossible clock warns. (👤 Cole checks on the phone: Undo is easy to reach, and the keyboard doesn't get in the way of the clock boxes and Done.)
- [x] **P2.17 Forgotten sessions can wait (provisional).** "Later" and its Home row; "Not sure" = untimed. Check first whether "Later" and "untimed" fit the current Session fields; if not, it needs a Dexie version, export version and import migration.
  Done when: Later survives a reload and shows the row, not the pop-up; "Not sure" leaves playtime unchanged and shows the untimed session; the next clock time corrects the total. (👤 Cole checks on the phone: the row and the three answers feel right.)
- [x] **P2.20 Check every clock time.** (Cole's request, 2026-12-28; done before P2.18.) One rule in `src/logic/clockRule.ts`, one way to save in `src/data/clockReadings.ts`, the same warning on every screen that asks for the clock.
  Done when: 0:30 after 8:25, or 88:51, is never saved without a warning first, on any screen; "Save anyway" still saves it; no code can save a clock time around the check. (👤 Cole checks on the phone: the warning is easy to read above the keyboard.)
- [x] **P2.18 Notes on Home.** "Your notes" card, list of all the game's notes, dates, "Where you left off" with age and Done, "Last played", shorter cover that fades out under the title.
  Done when: with sample data all of FF7's notes can be reached and opened; Done takes the next step off the top and keeps the note; a clock set three weeks ahead shows "Last played 3 weeks ago". (👤 Cole checks on the phone: the fade looks right, and Done is easy to hit without opening the note.)
- [x] **P2.11 Settings screen.** Session max; Export (downloads the JSON file); Import (confirm, auto-export current data first, then replace).
  Done when: export → clear site data → import restores everything. (👤 Cole also checks on the iPhone that the file can be saved to and picked from Files.)
- [x] **P2.19 Two ways to log.** (After P2.11, which holds the default.) "Start and End" or "Only when I stop", stored per game with a default in Settings: Dexie version, export version, import migration. The picker on a game comes with P4a.5; until then the Settings default is how to try it.
  Done when: with "Only when I stop", Home shows Checkpoint instead of Start and no session prompt ever appears; a game with no clock can log a rough length; data and backups from the previous schema version still load (tests).
- [x] **P2.12 Data safety on launch.** Call `navigator.storage.persist()`; add a service worker so the installed app opens offline.
  Done when: installed app opens in airplane mode. (👤 Cole checks on the phone.)
- [x] **P2.21 Automatic backup to Dropbox.** (Cole's request, 2026-12-30; done before P2.13, because the real journal is in the app now.) Only while Cole is the only user: one switch removes it. Rules: SPEC.md, Data safety.
  Done when: a note saved on the phone shows up in Dropbox by itself, and that file imports again. (👤 Cole registers the Dropbox app, connects on the phone and checks both.)
- [x] **P2.22 Weekly check-in.** (Cole's request, 2027-01-01; done before P4a.11, because the two other ways to log don't fit how he plays now.) A third "How I log" choice, "Once a week": one list of clock times per week. Rules: SPEC.md, Sessions and playtime. Dexie version 8, export version 8, import migration.
  Done when: Home asks from the chosen day until it's done or skipped; one Done saves several games and Undo takes it back; Home shows what the week came to; data and backups from the previous version still load (tests). (👤 Cole checks on the phone: typing in the boxes, and Done with the keyboard open.)
- [x] **P2.23 Keep the bottom bar still.** (Cole's request, 2027-01-01; done before P4a.7.) On Home and the Library only the part between the title and the bar scrolls, so the iPhone's bounce no longer takes the bar along.
  Done when: pulling the content past its end on the iPhone bounces the content and doesn't move the bar. (👤 Cole checks on the phone.)
- [ ] **P2.13 👤 Prototype review.** Cole uses it for real for a few sessions. Runs alongside Phase 4a; it doesn't block it.
  Done when: findings are written to PROGRESS.md and new questions are added to SPEC.md Open questions.

---

## Phase 4a — Library, Game Detail, Review

**Built before Phase 3** (Cole's choice, 2026-12-30). The tracker import put 52 games in the app, and most have no screen to show on until the Library exists, so it's worth more now than polish. The cost: these screens get the current look first and may need some restyling in Phase 3.

- [x] **P4a.1 Lifecycle logic.** Games with no ending: On break stage and Endless flag (SPEC, Lifecycle rules). Allowed stage moves, up-next ordering (reorder), finishing/dropping clears a pin on that game. Stage moves open and close playthroughs: "Start playing" opens one if none is open; finish/drop closes it with that outcome; resuming a dropped game offers continue (reopen) or start over (new playthrough). Tests.
Visual target for this phase: `docs/design/figma/` (Library, Game Detail Overview / Journal / Review).

- [x] **P4a.2 Library screen.** All games, filter by stage, move between stages (with Undo), long-press to pin. The rules and calls exist (P4a.1: `stageMoves`, `stageLabel`, `repos.games`). Also: the Endless switch, so Balatro and Rocket League can be marked; and the "continue or start over" question, here and on Home's Start playing, which refuses a queued game that was dropped until then.
  Done when: every allowed move works from the Library and Undo takes it back; an endless game offers Retired and never Finished; the Endless filter leaves out retired games; holding a game pins it; playing a dropped game asks which save, on both screens. (👤 Cole checks on the phone: holding a game doesn't select text, and the tabs are easy to hit.)
- [x] **P4a.3 Up-next reorder.** Drag to reorder, by a handle on each row (check iOS touch support first).
- [x] **P4a.4 Add Game (manual).** Title, platform, stage, release date, Endless; cover art from sample/placeholder until the game database integration exists. Platform needs a place on the game: Dexie version 7, export version 7, import migration.
  Done when: a game with only a title and one with every field both save and show in the Library; Undo works; data and backups from the previous version still load (tests).
- [x] **P4a.11 Add past games.** (Cole's request, 2026-12-21; placed here because it needs the Library and Add Game, and before P4a.8 because it affects the badges.) "Already played" in Add Game saves a game straight to finished or dropped: no sessions, no finish flow. Design: SPEC.md, Planning and Decided. Also: edit any saved game's title, platform, release date and Endless, not only a past game's (Cole's OK, 2026-12-31; P4a.4 can only add). Too big for one session? Split it: schema change first (Dexie version, export version, import migration), then the form.
  Done when: a past game with only a title and outcome, and one with every field, both save and show in the Library; edit and delete + Undo work; a game added in P4a.4 can have its title, platform and release date changed; hours show as playtime; data and backups from the previous schema version still load (tests).
- [x] **P4a.5 Game Detail: header and playtime.** Stage, Endless switch, pin toggle, cover, playtime incl. estimated untracked, logging style picker (P2.19: `Game.loggingStyle`, null = same as Settings). Hide estimated untracked for a game logged only when I stop or once a week: all its clock time would count as that.
- [x] **P4a.6 Game Detail: sessions and clock readings.** List, add/edit/delete clock readings incl. readings with no session. Editing needs its own checked call next to `record` (P2.20), which also compares with the *next* clock time. Show each weekly check-in with what it came to (P2.22), so past weeks can be looked up.
  Also: delete a session, with Undo (Cole's request, 2027-01-01).
  Done when: a clock time can be added, changed and deleted with and without a session; a doubtful one warns against the one before and the one after; every weekly check-in shows what it came to; deleting a session keeps its notes and clock times, and Undo brings it back (tests).
- [ ] **P4a.7 Game Detail: entries timeline.** Grows out of P2.18's notes list. Grouped by session; entries with no session shown on their own.
- [ ] **P4a.8 Badge logic.** One badge, "No tier yet", computed from data. Not on past games (P4a.11): `addedAfterwards` in `src/logic/runs.ts` tells. Tests.
- [ ] **P4a.9 Finish flow.** tier → one sentence → score (order provisional), each "Skip for now"; "I finished it" on the stop screen; tap a note to copy it into the review; the badge opens the tier step. Build the tier picker (P4b.4) first or with it, since tier is the first step; score can be a stub until 4b. Decide the platinum question (SPEC, Open questions).
- [ ] **P4a.10 Review screen.** All entries for the game together, review text editor.

Each task's done-check: works with sample data, logic tasks have tests, typecheck + tests green. Spell out a specific "Done when" before starting each one.

---

## Phase 3 — Iterate visually

**Comes after Phase 4a** (reason there).

Goal: SPEC development stage 3. Tasks here come from P2.13 findings, so they're added then. Always include:

- [ ] **P3.6 👤 Revisit the provisional UX choices** once the app is in real use: forgotten sessions (P2.17) and the finish order (P4a.9). Update SPEC.md.
- [ ] **P3.1 👤 Revisit the provisional current-game pin** (keep, change, or remove). Update SPEC.md.
- [ ] **P3.2 👤 Revisit the 4-hour session max default.** Update SPEC.md.
- [ ] **P3.3 Tune the top bar height.** P2.1 pads the shell by safe area + 16px to clear the iOS 26 top-edge blur; Cole finds that a bit too low. Try a smaller extra (8–12px) in `src/ui/Shell.css` and check on the iPhone that the title stays sharp.
- [ ] **P3.4 Restyle Home to the Figma design.** Cover art full width with the "Now playing" label and title over its lower edge; three stat tiles (playtime with estimated untracked under it, sessions with when the last one was, trophies % with earned of total); latest entry and next-session note as cards. Same data as P2.3, so only `src/ui` changes (plus any new values, logic first with tests). Look: `docs/design/figma/home.jpg`.
  Done when: with sample data Home matches the mockup's layout (minus the "Don't copy" items); rows with no data still hide; screenshot in `docs/screenshots/`.
- [ ] **P3.5 Restyle the empty Home to match.** Up-next game shown as the same cover hero with "Start playing"; "Add a game" state in the same style. Look: `docs/design/figma/home.jpg`.
  Done when: both empty states match P3.4's style on an iPhone-sized viewport; screenshots in `docs/screenshots/`.

---

## Phase 4b — Rubric, scoring, tiers, rankings

- [ ] **P4b.1 Score logic.** Score = sum points ÷ sum maxPointsAtScoring × 100; no opted-in subcategories = no score; "rubric changed" detection. Tests incl. a rubric change after scoring.
- [ ] **P4b.2 Rubric Editor.** Categories, subcategories, point values, order.
- [ ] **P4b.3 Rubric scoring UI.** Opt in to subcategories, award points (snapshot max), rescore offer.
- [ ] **P4b.4 Tier picker.** S–F, purple-to-blue tier colors.
- [ ] **P4b.5 Rankings screen.** Finished games, and endless ones with a tier or score. By score or grouped by tier, both shown on each game.
- [ ] **P4b.6 Share a finished game.** A Share button on a finished game opens the iOS share sheet (`navigator.share`) with a ready-made text post: title, tier, score, short review excerpt. No server, nothing stored. Message building is a pure function in `src/logic` with tests; confirm the share sheet opens on the iPhone (home-screen app).
- [ ] **P4b.7 Optional Discord webhook auto-post.** Setting for a Discord webhook URL (entered by Cole, stored on device only, never in code, left out of the export file). When set, finishing a game posts an embed to that channel; on failure, an error toast (no retry queue yet). Spike first: prove a direct browser POST to the webhook works from the iPhone (CORS). If it doesn't, strike this task until a serverless function exists.

## Phase 4c — Achievements, completion candidates, Release Tracker

- [ ] **P4c.1 Achievements screen.** Completion goal, progress %, missable notes (from Home and Game Detail).
- [ ] **P4c.2 Completion-candidate logic + prompt.** Tier B or better and no goal → flag and offer platinum/100%. Tests.
- [ ] **P4c.3 Release Tracker.** Watchlist by release date, countdown, day-one flag.

## Phase 5 — Make it real (break into tasks when we get here)

**Before anyone else uses the app:** switch the automatic backup off (`AUTO_BACKUP_ON`, P2.21).

Storage hardening, AI summary (via serverless function, never a key in the client), game database lookup (check IGDB licensing first), maybe trophy sync. Discord features that read *from* Discord (notes bot, auto-detect what's playing) wait for sync; see SPEC.md Future direction. Each becomes its own small-task list here before work starts.
