# Checkpoint — Progress Log

Session handoff notes. Claude starts each session with no memory of the last one, so this file is the memory. Think of it as the shift log on a plant floor: the next shift reads it before touching anything.

**Rules**
- Newest entry on top.
- Write the entry at the end of every session, even a session that got nothing done (then "Broke / learned" is the most useful part).
- Keep each entry short: a few bullets per heading. Details belong in commit messages, decisions belong in SPEC.md.
- "Next" must name a PLAN.md task ID, so the next session knows exactly where to start.

**Template** (copy above the newest entry)

```markdown
## YYYY-MM-DD — <task ID(s)>: <short title>
**Done:** what was finished (and checked off in PLAN.md)
**Broke / learned:** anything that failed, surprised us, or a gotcha worth knowing (or "nothing")
**Next:** the next PLAN.md task ID, plus anything half-finished
```

---

## 2026-12-17 — Workflow (no PLAN task): TDD and debugging rules
**Done:** Cole approved two habits borrowed from the Superpowers Claude Code plugin. CLAUDE.md gains "Working rules": test first (watch the test fail before writing code), root cause before fix, and stop to rethink with Cole after 3 failed fixes. SPEC.md Per-feature workflow step 2 points to it. Docs only.
**Broke / learned:** Cloud threads don't load plugins or the repo's .claude hooks, so a rule in CLAUDE.md is the only way it reaches every session. GSD was reviewed and skipped: it overlaps SPEC/PLAN/PROGRESS.
**Next:** P2.1 (app shell and theme), unchanged by this entry.

## 2026-12-16 — P1.11: Sample data
**Done:** `src/data/sampleData.ts`: `seedSampleData(db, { now, newId? })` fills an empty DB with the SPEC set through the normal repos (every link rule checked), one rw transaction, times counted back from `now`; returns false and writes nothing if any table has any record (soft-deleted and settings count). `isDatabaseEmpty(db)`, `SAMPLE_CURRENT_GAME_TITLE`. Cole OK'd the lineup: FF7 playing/current, Nine Sols finished + scored (tier A), Factorio dropped, BG3 up next #1, Slice & Dice backlog; rubric Story/Gameplay/Presentation/Sound, 2 subcategories each. SPEC (Sample data) and PLAN (P2.2 wiring note) updated. 9 new tests: currentGameId = FF7, sample-set coverage, FF7 playtime 505 min over 3 sessions, no future times, passes `parseImport`, second run / deleted record / settings-only DB seed nothing. Verified that removing the empty check or making FF7 not playing turns tests red. No schema change. Typecheck, lint, tests (242), build pass. P1.11 checked off; Phase 1 complete.
**Broke / learned:** "Only in dev" isn't wired yet because the app has no database instance; P2.2 creates it and calls the seed behind `import.meta.env.DEV`, which Vite removes from production builds. To reseed on the phone/desktop during dev: clear site data (deletes everything), then reload. Nested repo transactions run inside the seed's outer transaction (Dexie allows that when the outer one covers all tables).
**Next:** P2.1 (app shell and theme).

## 2026-12-16 — P1.10: Import + round-trip
**Done:** `src/logic/importFile.ts`: `parseImport(text)` checks JSON, format marker, `schemaVersion` (newer refused: "made by a newer version of Checkpoint … Update the app"), header and table shape, runs `IMPORT_MIGRATIONS` (real v1→v2 step: sessions get `stillPlayingAt: null`), then every field of every record (rules list compile-checked against types.ts via `satisfies`), then cross-record rules matching repo.ts (unique ids, links in file, agreement, one open session, one live score per game+subcategory, settings id/values). Throws `ImportError` with up to 10 problems. `src/data/importData.ts`: `importJson(db, text)` parses first, then clears and refills all 9 tables in one rw transaction; returns counts. Seed moved to `src/data/testSeed.ts` (shared by export/import tests). Round-trip test passes; bad and newer files leave data untouched. SPEC (Import + Decided) updated. 30 new tests (logic 23, data 7); verified that dropping the migration or the newer-version check turns tests red. No schema change. Typecheck, lint, tests (233), build pass. P1.10 checked off.
**Broke / learned:** Import only enforces rules the data layer enforces, so any backup the app wrote imports again; it doesn't check e.g. trophy % range. Settings screen (P2.x) must: confirm, `exportAll` a backup first, then `importJson`, and show `ImportError.problems`. New Dexie version = add `IMPORT_MIGRATIONS[n]` (a guard test fails otherwise) and a field rule (compile error otherwise).
**Next:** P1.11 (sample data).

## 2026-12-16 — P1.9: Export
**Done:** `src/logic/exportImport.ts`: `EXPORT_SCHEMA_VERSION` (2), `EXPORT_FORMAT` marker, `ExportTables`/`EXPORT_TABLE_NAMES`, `buildExport` (header + every table, records copied and sorted by id), `exportToJson` (2-space JSON), `exportFileName`. `src/data/exportData.ts`: `exportAll(db, { exportedAt, appVersion })` reads all 9 tables in one read-only transaction, soft-deleted records included, settings as stored (empty list if never saved). Guard tests: export table list = Dexie tables; `EXPORT_SCHEMA_VERSION` = `DB_VERSION`. SPEC (Data safety + Decided) updated. 11 new tests (logic 6, data 5); verified that filtering out deleted games or a mismatched schema version turns tests red. No schema change. Typecheck, lint, tests (203), build pass. P1.9 checked off.
**Broke / learned:** No save button yet: the Settings screen (P2.x) should call `exportAll` with `new Date().toISOString()` and the package.json version (e.g. Vite `define`), then save the text via a Blob download or the iOS share sheet. `exportAll` takes `exportedAt` as a parameter rather than a clock, like the logic rules. The future Discord webhook URL must stay out of the export (keep it out of the Dexie tables, or strip it here).
**Next:** P1.10 (import + round-trip).

## 2026-12-16 — P1.8: Log entries
**Done:** `src/logic/logEntries.ts`: `planEntryTarget` (open session of that game, else its open playthrough, else game only; never starts a session), `openPlaythrough` (latest started wins if several), `cleanEntryText` (trim, refuse blank), `planEntrySessionChange` (new session sets its playthrough; other game refused), `entrySessionId` (deleted session reads as no session). `src/data/logEntries.ts`: `repos.logEntries.add({ text, type?, gameId? })` (no gameId = current game; none = refused) and `edit(id, { text?, type?, sessionId? })`, each one transaction. Delete/Undo = existing `softDelete`/`restore`. Cole OK'd: an open session on another game (pin) isn't attached; a session past its auto-close deadline counts as closed. SPEC (Quick capture + Decided) updated. 27 new tests (logic 17, data 10); verified that dropping the other-game or deadline check turns tests red. No schema change. Typecheck, lint, tests (192), build pass. P1.8 checked off.
**Broke / learned:** `add` loads every game, playthrough, session, entry and clock reading to run `currentGameId`. Fine at personal scale; if it ever gets slow, narrow it to "playing" games. The standard `update` still accepts link changes directly (repo.ts checks agreement), but UI should use `edit` so the playthrough follows the session.
**Next:** P1.9 (export).

## 2026-12-16 — P1.7: Lazy auto-close on app open
**Done:** `src/logic/sessions.ts`: `planAutoClose(sessions, now, max)` returns every open session past its auto-close deadline with `endedAt` = auto-close end time ((last Yes, else start) + max + 10 min) and `autoClosed: true`; sessions only inside the prompt window are left for the in-app prompt. `src/data/sessions.ts`: `repos.sessions.autoCloseOverdue()` reads the max, closes them in one transaction and returns the closed sessions for the auto-close prompt (P2.10). 13 new tests (logic 8, data 5): before the deadline, exactly at it, days later, after a Yes, max setting, deleted, no open session, second run closes nothing. Verified that checking the prompt time instead of the deadline turns tests red. No schema change. Typecheck, lint, tests (165), build pass. P1.7 checked off.
**Broke / learned:** If the app is killed after the check but before the prompt shows, the session stays correctly closed but the prompt is lost (no "reviewed" flag; would need schema v3). Revisit in P2.10.
**Next:** P1.8 (log entries).

## 2026-12-16 — P1.6: Session lifecycle
**Done:** `src/logic/sessions.ts`: `openSessions`, `nextPromptAt` ((last Yes, else start) + max), `isOverdue` (true at exactly max), `autoCloseEndTime` (prompt + 10 min), `isPastAutoClose`, `endSession` (now, or the auto-close end time if the deadline passed), `planSessionStart` (ends every open session first), `confirmStillPlaying`. Cole OK'd storing the Yes tap as `Session.stillPlayingAt`: Dexie schema v2 (no index change; upgrade sets null). `src/data/sessions.ts`: `repos.sessions.start / end / confirmStillPlaying`, each one transaction reading the max from settings. repo.ts now refuses a second open session (create, edit, or an undo that would restore one) and an end before the start. SPEC (Sessions, Data model, Computed, Decided) updated. 35 new tests (logic 21, data 14, incl. v1→v2 migration); verified that removing the one-open check or the Yes rule turns tests red. Typecheck, lint, tests, build pass. P1.6 checked off.
**Broke / learned:** Export (P1.9) doesn't exist yet, so there's no export schemaVersion to bump; P1.9 should start it at `DB_VERSION` (now 2). Lifecycle refusals in src/logic are plain `Error`s; the data layer rewraps them as `DataIntegrityError`. P1.7 can reuse `isPastAutoClose` + `endSession` for the app-open check.
**Next:** P1.7 (lazy auto-close on app open).

## 2026-12-15 — P1.5: Playtime
**Done:** `src/logic/playtime.ts`: `sessionDurationMinutes(session, now)`, `playthroughPlaytime(id, input, now)` (latest reading, minutes since it, total, untracked, session count and minutes), `gamePlaytime(gameId, input, now)` (sum over live playthroughs), `sessionStartEstimate(id, input, now)` (whole minutes). Cole chose playtime = latest reading (0 if none) + recorded session time after it; the session-start prefill uses the same number instead of "+ real time elapsed". Untracked per gap = clock gained − session time in the gap, floored at 0; overlapping sessions merged; open sessions run to `now`. SPEC (Sessions and playtime, Computed, Decided) and PLAN updated. 29 tests; verified that removing the backwards-clock guard or the overlap merge turns tests red. Typecheck, lint, tests, build pass. P1.5 checked off.
**Broke / learned:** Minutes are decimals (session time is real time); the UI rounds. Unlike currentGame's text compare, sessions are measured with `Date.parse` (allowed: it reads a given time, it isn't `Date.now()`). `playthroughPlaytime` doesn't check whether the playthrough itself is deleted; `gamePlaytime` skips deleted ones.
**Next:** P1.6 (session lifecycle).

## 2026-12-15 — Planning (no PLAN task): Discord integration scoped
**Done:** Researched Discord options (doc "Discord integration for Checkpoint"). Cole said add it: SPEC.md Integrations gains Discord sharing, Future direction gains Discord features that read from Discord, plus a Decided entry; PLAN.md gains P4b.6 (share sheet) and P4b.7 (optional webhook, CORS spike first). No code.
**Broke / learned:** A webhook URL is a secret that can post to its channel; keep it device-only and out of exports. Discord bots can run serverless (interactions endpoint on Workers), but reading presence needs an always-on gateway connection.
**Next:** P1.5 (playtime), unchanged by this entry.

## 2026-12-15 — P1.4: Current-game rule
**Done:** `src/logic/currentGame.ts`: `currentGameId({ games, playthroughs, sessions, entries, clockReadings, pinnedGameId })` returns a game id or null. Pin wins unless its game is finished, dropped, deleted or missing; else the "playing" game with the latest activity; else null. Activity = playthrough start, session start/end, clock reading, log entry (Cole approved adding playthrough start and clock readings). Playing games with no activity still qualify, ranked last; ties go to the lowest id. Deleted records skipped; sessions/readings of a deleted playthrough skipped; an entry whose session was deleted still counts. Rules in SPEC.md (Current game rule + Decided). 24 tests; verified that dropping the playthrough-start rule or the finished/dropped pin check turns tests red. Typecheck, lint, tests, build pass. P1.4 checked off.
**Broke / learned:** Timestamps are compared as text, which is only safe because every stored time comes from `toISOString()` (same length and format). If import (P1.10) ever accepts other formats, normalize them there. The function takes arrays, not the database: the UI will load the records through `src/data` and pass them in (P2.x).
**Next:** P1.5 (playtime).

## 2026-12-15 — P1.3: Settings read/write with defaults
**Done:** `src/logic/settings.ts`: `DEFAULT_SETTINGS` (240 min, no pin), `withDefaults` (fills missing fields), `settingsProblems` (session max must be a whole number >= 1). `src/data/settings.ts`: `repos.settings.get()` / `update(changes)`, wired into `createRepos`. `get()` on an empty DB returns defaults without writing; first `update()` creates the record with id `SETTINGS_ID`; later ones keep `createdAt`. Refuses unknown/bookkeeping fields, bad max, and a new pin to a missing or deleted game; an old pin whose game was deleted since doesn't block other changes. Errors moved to `src/data/errors.ts` (re-exported as before). Rules in SPEC.md (Data model + Decided). 23 new tests (logic 11, data 12); verified that removing the pin check or the createdAt carry-over turns tests red. Typecheck, lint, tests, build pass. P1.3 checked off.
**Broke / learned:** Cole OK'd not saving defaults until changed (store facts only; lets a default change reach everyone). Tradeoff: the first save stores the whole record, so other settings freeze at their defaults then. If that matters later, store only changed fields (would need Settings fields to be optional). `update` returns plain values (no timestamps); export (P1.9) should read the settings table directly.
**Next:** P1.4 (current-game rule).

## 2026-12-15 — P1.2: Dexie database + data-access layer
**Done:** Added Dexie 4.4.7 and fake-indexeddb 6.2.9 (dev). `src/data/db.ts`: `CheckpointDB`, schema version 1 (`DB_VERSION`), one table per record type incl. playthroughs and settings, UUID primary keys, indexes on every parent link plus stage/startedAt/takenAt/loggedAt. `src/data/repo.ts`: `createRepos(db, { now, newId })` gives every table except settings create/get/list/listBy/update/softDelete/restore. The data layer owns id and timestamps, refuses broken or disagreeing links (incl. LogEntry gameId vs its playthrough's game), duplicate scores and changes to fixed parent links, and soft-deletes in cascades that restore as one batch. Rules written into SPEC.md (Data model + Decided). `repo.test.ts`: 28 tests; verified that breaking the gameId check or the batch-restore rule turns tests red. Typecheck, lint, tests, build pass. P1.2 checked off.
**Broke / learned:** IndexedDB leaves records whose indexed value is null out of that index, so `deletedAt` and `endedAt` are not indexed: "not deleted" and "open session" are filtered in code. A session's deletion doesn't cascade, so an entry can keep a link to a deleted session: readers (P1.4, P1.8, P4a.7) must treat that the same as no session. Each test opens a fresh, uniquely named database and deletes it afterward. No settings calls yet (P1.3) and no app-wide database instance yet (created when the UI first needs it, P2.2).
**Next:** P1.3 (Settings read/write with defaults).

## 2026-12-15 — P1.1: Record types
**Done:** `src/logic/types.ts` (re-exported from `src/logic/index.ts`): `BaseRecord` (id, createdAt, updatedAt, deletedAt) and interfaces for Game, Playthrough, Session, ClockReading, LogEntry, RubricCategory, RubricSubcategory, RubricScore, Settings; allowed values as `as const` arrays plus union types (stages, completion goals, tiers, playthrough outcomes, clock sources, entry types); `SETTINGS_ID` constant. `types.test.ts`: one valid example per record (`satisfies`), seven `@ts-expect-error` lines that must not compile (verified: making one valid turns the typecheck red), and runtime checks on the value lists and the Settings ID. Decisions written into SPEC.md (Data model + Decided) and the PLAN tasks they touch (P1.2–P1.6, P1.8, P1.11, P4a.1). Typecheck, lint, tests, build pass. P1.1 checked off.
**Broke / learned:** TypeScript `enum` is unavailable (`erasableSyntaxOnly` in tsconfig.app.json), hence the `as const` arrays; they double as runtime lists for import validation (P1.10). A stress-test review (doc "Stress test: Checkpoint record types") added the Playthrough record (in-game clocks are per save, so replays/restarts reset them), a fixed Settings ID (sync-safe singleton) and partial release dates; Cole approved all three. Up-next order is `upNextPosition: number | null` on Game (Cole chose it over a linked list or a queue array). Rule questions deferred to later tasks are in that doc's last section (cascade soft delete in P1.2, no-clock playtime fallback in P1.5, rubric questions in P4b).
**Next:** P1.2 (Dexie database + data-access layer, incl. the Playthrough table and the LogEntry gameId/playthroughId agreement check).

## 2026-12-15 — P0.7: PWA basics
**Done:** `public/manifest.webmanifest` (name/short_name "Checkpoint", `display: standalone`, start_url `/`, background and theme `#0b0b12`, icons 192, 512 and maskable 512). PNG icons in `public/icons/` rendered once from the SVG sources there (placeholder purple "C"; iOS won't use SVG for home-screen icons). `index.html`: manifest link, theme-color, apple-touch-icon (180), apple-mobile-web-app-title, both web-app-capable tags (new and legacy name), status bar style `black`, inline near-black background. `pwa.test.ts` (repo root, typechecked via tsconfig.node.json) checks the tags, the manifest fields and that every icon path exists; verified it fails on a broken icon path. Typecheck, lint, tests, build pass. Cole confirmed on the iPhone (PR preview URL): Add to Home Screen shows "Checkpoint" with the icon and opens full screen. P0.7 checked off; Phase 0 complete.
**Broke / learned:** The PR's Cloudflare preview build failed at first: production `wrangler deploy` auto-detects the Vite project, but the preview command (`wrangler preview`) needs a config file. Added `wrangler.jsonc` (name `check-point`, assets from `./dist`, and an empty `previews` block, which `wrangler preview` refuses to run without; Cole found that in the Cloudflare build log). No SPA fallback yet: add `"not_found_handling": "single-page-application"` under `assets` when routing arrives (P2.1). iOS 26 opens any Home Screen site as a web app by default, but the manifest/meta tags still decide name, icon and full screen. iOS fails silently on a bad icon path (shows a page screenshot), hence the test. To regenerate icons: render the SVGs to PNG at 180/192/512 (done with Playwright; no script committed since it's a one-off).
**Next:** P1.1 (record types).

## 2026-12-15 — P0.6: Hosting (Cole)
**Done:** Cole connected the repo to **Cloudflare Workers** (Cloudflare's newer flow, not Pages): build `npm run build`, deploy `npx wrangler deploy`, preview builds on, Access off. Wrangler auto-detected the Vite project, so there was no wrangler config in the repo (added in P0.7 for preview builds). The workers.dev URL shows the heading on desktop and iPhone.
**Broke / learned:** PLAN and SPEC said "Cloudflare Pages"; updated to Workers. Deploy settings now live in `wrangler.jsonc` (P0.7).
**Next:** P0.7.

## 2026-12-14 — P0.5: Folder layout
**Done:** Created `src/logic/`, `src/data/`, `src/ui/`, each with an `index.ts` (a comment on what belongs there; the folder's public surface). Moved `App.tsx` to `src/ui/` (exported from `src/ui/index.ts`; `main.tsx` stays at `src/` as the entry point) and `sanity.test.ts` to `src/logic/`. Added a Folder layout section to CLAUDE.md Conventions. Cole approved an extra: `.oxlintrc.json` overrides with `no-restricted-imports` enforce the import direction (logic: no React/Dexie/data/ui; data: no React/ui; ui: no Dexie). Verified: deliberate bad imports in each folder fail `npm run lint` (exit 1) with the folder's message; typecheck, lint, test, build all pass.
**Broke / learned:** oxlint (1.97) supports ESLint-style `overrides` with `files` globs, so per-folder rules need no extra plugin. The rule checks import paths, not what's inside them, so a relative path like `../../ui/x` is caught by the `**/ui/**` pattern but a renamed folder would slip past: update the patterns if folders are ever renamed.
**Next:** P0.6 (👤 hosting) is Cole's; P0.7 (PWA basics) is the next Claude task, and needs P0.6's URL to finish.

## 2026-12-14 — P0.4: CI workflow
**Done:** Added `.github/workflows/ci.yml`: on every push and PR, Ubuntu + Node 24 runs `npm ci`, typecheck, lint, test, build (lint and build added beyond the PLAN line, Cole approved). Concurrency cancels stale runs on the same branch. Verified on PR #4: first push green; a deliberately failing test turned it red at the Test step (Build skipped); reverting it turned it green again. CLAUDE.md CI line updated.
**Broke / learned:** Vitest 5 requires Node 22.12+ or 24+, so CI pins Node 24 (LTS). Use `actions/checkout@v7` and `actions/setup-node@v7` (latest majors as of today). Steps run in order and stop at the first failure, so a red run's later steps show "skipped".
**Next:** P0.5 (folder layout).

## 2026-12-14 — P0.3: Test and typecheck scripts
**Done:** Installed Vitest 5.1 (supports Vite 8; no extra config needed). Added `"typecheck": "tsc -b"` and `"test": "vitest run"` to package.json, plus `src/sanity.test.ts` (one trivial passing test). Verified: `npm run typecheck`, `npm test`, `npm run build`, `npm run lint` all pass; a deliberate type error in `src/` and one in `vite.config.ts` each made `npm run typecheck` fail (exit 1); the after-edit hook now runs and exits 2 on a type error. CLAUDE.md Commands confirmed against package.json (added lint and test-file location, dropped the "confirm after scaffolding" note).
**Broke / learned:** Tests import `describe/it/expect` from `'vitest'` explicitly (no globals), so no tsconfig changes were needed. No jsdom yet: Phase 1 logic is plain TypeScript. Test files are inside `src/`, so `tsc -b` typechecks them too.
**Next:** P0.4 (CI workflow).

## 2026-12-12 — P0.2: Scaffold Vite + React + TypeScript
**Done:** Ran `npm create vite@latest` (react-ts template; create-vite 9.4 gives Vite 8, React 19.3, TypeScript 7, oxlint). Deleted the demo (counter, logos, hero image, template CSS, icons sprite, template README). `App.tsx` now renders only a "Checkpoint" heading; page title "Checkpoint"; placeholder purple "C" favicon; package name `checkpoint`. Verified: `npm run build` passes, `npm run lint` clean, dev server shows the heading (checked in headless Chromium). Also checked off P0.1 (repo exists, docs merged in PR #1).
**Broke / learned:** No CSS at all yet on purpose: theme is P2.1, PWA meta/manifest is P0.7. `npm run build` already runs `tsc -b` first, so a type error fails the build even before P0.3 adds a separate `typecheck` script.
**Next:** P0.3 (Vitest + `typecheck`/`test` scripts + one trivial test).

## 2026-12-12 — Planning: plan, log, Claude settings
**Done:** Wrote PLAN.md (phased task list), this log, and `.claude/settings.json` (permissions + after-edit typecheck/test hook). SPEC.md and CLAUDE.md finished earlier the same day. No code yet.
**Broke / learned:** The current Vite React template's root tsconfig.json checks nothing with `tsc --noEmit`; use `tsc -b` (PLAN P0.3). The template now ships TypeScript 7 (native compiler, much faster) and oxlint as its linter.
**Next:** P0.1 (Cole creates the repo), then P0.2 scaffold.
