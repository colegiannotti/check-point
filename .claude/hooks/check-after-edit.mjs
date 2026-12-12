// After-edit check for Claude Code (PostToolUse hook on Edit/Write/MultiEdit).
//
// What it does: when Claude edits a .ts/.tsx file, run the typecheck and only
// the tests related to that file. If either fails, print the errors to stderr
// and exit with code 2, which Claude Code shows to Claude so it fixes them
// right away. (PostToolUse can't undo the edit; it only reports.)
//
// Why Node instead of a .sh script: development is on Windows. Node runs the
// same everywhere; bash scripts don't.
//
// Why "related" tests, not the whole suite: `vitest related <file>` runs only
// the test files that import the edited file (directly or indirectly). That
// keeps the hook to a few seconds per edit. CI runs the full suite on push.
//
// Why `npm run typecheck` (tsc -b): incremental build mode follows the Vite
// template's tsconfig references and only re-checks what changed.

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const OUTPUT_LINES = 40; // keep the report short so it doesn't flood Claude's context

function readStdin() {
  try {
    return JSON.parse(readFileSync(0, "utf8"));
  } catch {
    return {};
  }
}

function run(command, cwd) {
  // shell: true so `npm` / `npx` resolve to npm.cmd / npx.cmd on Windows.
  const result = spawnSync(command, { cwd, shell: true, encoding: "utf8" });
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`.trim();
  return { ok: result.status === 0, output };
}

function tail(text) {
  const lines = text.split(/\r?\n/);
  return lines.length > OUTPUT_LINES
    ? ["...", ...lines.slice(-OUTPUT_LINES)].join("\n")
    : text;
}

const input = readStdin();
const projectDir = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
const filePath = input.tool_input?.file_path ?? "";

// Only TypeScript source files. Markdown, JSON, CSS edits skip the check.
if (!/\.(ts|tsx)$/.test(filePath)) process.exit(0);
// Never check files outside the project or inside node_modules.
const rel = path.relative(projectDir, path.resolve(projectDir, filePath));
if (rel.startsWith("..") || rel.split(/[\\/]/).includes("node_modules")) process.exit(0);
// Before the app is scaffolded (PLAN P0.2/P0.3) there is nothing to run yet.
if (!existsSync(path.join(projectDir, "node_modules"))) process.exit(0);

const failures = [];

const pkg = JSON.parse(readFileSync(path.join(projectDir, "package.json"), "utf8"));
if (pkg.scripts?.typecheck) {
  const tc = run("npm run typecheck --silent", projectDir);
  if (!tc.ok) failures.push(`Typecheck failed:\n${tail(tc.output)}`);
}

if (existsSync(path.join(projectDir, "node_modules", "vitest"))) {
  const tests = run(`npx vitest related "${rel}" --run --passWithNoTests`, projectDir);
  if (!tests.ok) failures.push(`Related tests failed for ${rel}:\n${tail(tests.output)}`);
}

if (failures.length > 0) {
  process.stderr.write(failures.join("\n\n") + "\n");
  process.exit(2);
}
process.exit(0);
