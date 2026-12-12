# .claude/ — Claude Code project settings

These files go in the repo at `.claude/` (repo root, next to package.json) and get committed. Claude Code reads `.claude/settings.json` when you start it from the repo root. Settings files are strict JSON, so the explanations live here instead of as comments.

```
.claude/
  settings.json               permissions + hooks (shared, committed)
  hooks/check-after-edit.mjs  the after-edit check script
  README.md                   this file
```

Your own one-off approvals ("Yes, and don't ask again") go to `.claude/settings.local.json`, which Claude Code keeps out of git. Lists merge across files, so local rules add to these.

Where it applies: Claude Code on your machine (terminal, desktop app, VS Code). Cloud threads in a claude.ai project don't apply a repo's `.claude/settings.json` permissions or hooks.

## Permissions: allow / ask / deny

Precedence is **deny > ask > allow**. A broad deny can't be undone by a narrower allow. Anything not listed falls back to Claude Code's normal prompt.

**allow (runs without asking):** things that only read, or only build/test.
- `npm run dev/build/preview/typecheck/lint`, `npm test`, `npx tsc`, `npx vitest`, `npx oxlint`: the inner loop. Asking every time would just train you to click "yes" without reading.
- Scripts are listed one by one instead of `npm run *`. Why: with a wildcard, Claude could add a new script to package.json and then run it unasked.
- `git status/diff/log/show`, `git branch` (list only), `git add`: reading history and staging are harmless and fully undoable.

**ask (prompts you):** things that change dependencies or history.
- `npm install / i / ci / uninstall / create`: new packages run install scripts and become part of the app. You should see each one.
- `git commit/push/checkout/switch/merge/rebase/reset/stash/restore/clean`: matches the spec's workflow, where you read the diff and commit yourself.

**deny (blocked):**
- `.env` files can't be read or edited, except `.env.example` (your original upload; the `!` line is a gitignore-style exception to the line above it). Keeps future API keys out of Claude's context.
- `git push --force`, `git reset --hard`, `rm -rf`: the commands that destroy work you can't get back.

Note: Bash rules match the command text Claude writes, so they're guardrails, not a security boundary. Compound commands (`a && b`) are checked per part, so `npm test && git push` still asks for the push.

## Hook: typecheck + related tests after each edit

`PostToolUse` on `Edit|Write|MultiEdit` runs `node .claude/hooks/check-after-edit.mjs`. It is the "interlock" that catches a mistake at the edit that caused it, instead of five edits later.

- Only runs for `.ts`/`.tsx` files inside the project. Markdown, JSON and CSS edits skip it.
- Runs `npm run typecheck` (incremental `tsc -b`) and `npx vitest related <file> --run` (only the tests that import the edited file). Measured at about 1 second on a fresh Vite project.
- On failure it exits with code 2 and prints the last 40 lines of errors. Claude Code shows that to Claude, which then fixes it. It can't undo the edit; it only reports.
- Does nothing until the app is scaffolded (no `node_modules` yet), so it's safe to commit now.
- Written in Node, not bash, because development is on Windows.
- The full test suite runs in CI on every push, so the cheap hook plus CI covers both speed and completeness.

To turn it off temporarily, add `"disableAllHooks": true` to `.claude/settings.local.json` (your personal, uncommitted file). `/hooks` in Claude Code lists what's active.
