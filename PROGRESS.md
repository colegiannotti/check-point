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

## 2026-12-12 — Planning: plan, log, Claude settings
**Done:** Wrote PLAN.md (phased task list), this log, and `.claude/settings.json` (permissions + after-edit typecheck/test hook). SPEC.md and CLAUDE.md finished earlier the same day. No code yet.
**Broke / learned:** The current Vite React template's root tsconfig.json checks nothing with `tsc --noEmit`; use `tsc -b` (PLAN P0.3). The template now ships TypeScript 7 (native compiler, much faster) and oxlint as its linter.
**Next:** P0.1 (Cole creates the repo), then P0.2 scaffold.
