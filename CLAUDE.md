# Checkpoint

The app is named **Checkpoint**. Use that name everywhere (manifest, titles, UI text).

The spec lives in SPEC.md. Read it before starting a feature, and update it in the same commit when a design decision changes.

# Every session
1. **Start:** read PLAN.md and PROGRESS.md (newest entry first). Work on the task PROGRESS.md names under "Next", or else the first unchecked PLAN.md task. One task per session unless Cole says otherwise.
2. **Before code:** state the plan for that task and wait for Cole's OK (see SPEC.md, Per-feature workflow).
3. **End:** check the task's box in PLAN.md if its "Done when" is met, and add a PROGRESS.md entry using the template at the top of that file. Commit both with the work.

# Working rules (adapted from the Superpowers plugin)
- **Test first.** For every rule or behavior in `src/logic` or `src/data`: write the test, run it and watch it fail for the expected reason, then write the least code that makes it pass, then tidy up with tests green. A test that never failed proves nothing. Bug fixes start with a test that reproduces the bug. UI work: put the logic in `src/logic` so it can be tested this way. Docs and config changes are exempt.
- **Root cause before fix.** When something fails: reproduce it, read the whole error, check what changed, and state a hypothesis for the cause before changing code. Change one thing at a time. No guess-and-check patches.
- **Three strikes.** After 3 failed fix attempts on the same problem, stop. Tell Cole what was tried and what each attempt showed, and rethink the approach together before a 4th.

# Commands
- Dev server: npm run dev
- Build: npm run build
- Lint: npm run lint (oxlint)
- Typecheck: npm run typecheck (= tsc -b; plain `tsc --noEmit` checks nothing with the Vite template's tsconfig references)
- All tests: npm test (= vitest run)
- One test file: npx vitest run path/to/file.test.ts
- Tests live next to the code they test, named *.test.ts (*.test.tsx for React component tests, which start with `// @vitest-environment happy-dom`).
- After every .ts/.tsx edit, a hook (.claude/hooks/check-after-edit.mjs) runs the typecheck and related tests and reports failures. Fix them before moving on.
- CI: .github/workflows/ci.yml runs typecheck, lint, all tests and build (Node 24, `npm ci`) on every push and PR. Keep it green.

# Conventions
- App logic (rubric scoring, playtime estimation, lifecycle rules, data model) lives in plain TypeScript modules outside UI components, with unit tests.
- Folder layout (imports point one way: `ui → data → logic`, and `ui → logic`):
  - `src/logic/`: pure TypeScript rules and record types. No React, no Dexie, no browser APIs; imports nothing else from `src/`.
  - `src/data/`: Dexie database, schema migrations and the data-access layer. May import `src/logic`; never React or `src/ui`.
  - `src/ui/`: React screens and components. Uses `src/data` and `src/logic`; never imports Dexie.
  - `offline/`: the service worker (`sw.js`, plain JS that runs in the browser as it is) and the Vite plugin that writes it to `dist/` with the list of files to copy. Not part of the app's code.
  - `src/main.tsx` is the entry point only. Each folder's `index.ts` is its public surface: import from the folder (`'../logic'`), not its internal files.
  - Enforced by `no-restricted-imports` overrides in `.oxlintrc.json`, so a wrong import fails lint and CI.
- No API keys or secrets in client code. External APIs go through a serverless function.
- Store facts, compute everything else. Never store a value that can be derived from other records (total playtime, scores, session duration, current game, AI summary). AI output may be cached but is disposable.
- Clock readings and rubric scores are their own records, not fields on Game or Session. Rubric scores snapshot maxPointsAtScoring.
- Every record: UUID id (never auto-increment), createdAt and updatedAt timestamps, and soft delete via deletedAt. The app will later sync to a server with multiple users.
- Each rule about what a value may be has one owner: a pure function in `src/logic`. The data layer enforces it on every save; screens show its message and never repeat the rule. Doubtful but possible values need an explicit confirmation (see `clockRule.ts` and `repos.clockReadings.record`).
- All storage access goes through the data-access layer; UI components never call IndexedDB/Dexie directly.
- Voice input = the iPhone keyboard's dictation in a text field. Don't add the Web Speech API.
- Red, orange and yellow are not theme colors; use them only for errors and destructive-action warnings.
- Log entries and clock readings may have no session (sessionId optional). Handle that everywhere.
- The current-game pin is provisional: keep it in the current-game module and one setting (pinnedGameId) so it can be removed cleanly.
- Time-dependent logic (session auto-close, overdue check) takes the current time as a parameter; never call Date.now() inside it, so tests are deterministic.
- No push notifications until sync exists (they need a server). Session auto-close is checked when the app is open or opened.
- Build one feature slice at a time, in the order PLAN.md lists them, top to bottom.

# Gotchas
- Target is a PWA on the iPhone home screen (iOS Safari/WebKit). Check iOS support before using a web API.
- On-device data is the only copy until sync exists: never change the IndexedDB schema without a Dexie version migration, and keep export/import working. Bump the export schemaVersion with every Dexie version, add an import migration, and keep the round-trip test passing.
- The built app is served from the service worker's copy, so after a deploy it runs the old version until Reload or a full close. `npm run dev` has no service worker; test offline with `npm run build` and `npm run preview`.
- The automatic backup (P2.21) is for Cole only: set `AUTO_BACKUP_ON` in `src/logic/autoBackupPolicy.ts` to false before anyone else uses the app.
- Development is on Windows: keep scripts cross-platform (no bash-only npm scripts).
