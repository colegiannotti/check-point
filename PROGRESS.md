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
