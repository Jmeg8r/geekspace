#!/usr/bin/env node
// WHAT: the Dependency Audit gate. Runs `npm audit --json` in a project directory (default:
// cwd), applies scripts/lib/auditGate.mjs, prints every accepted and blocking advisory, and
// exits 1 if anything blocks or the audit result can't be trusted.
// WHY: `npm audit --audit-level=high` can't accept an advisory that has no usable fix; this
// accepts only the reviewed ones and fails closed on everything else.
// See docs/changes/2026-12-02-dependency-audit-advisories/.
// Usage: node scripts/audit-gate.mjs [projectDir]
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { AUDIT_RULES, evaluateAudit } from "./lib/auditGate.mjs";

const AUDIT_TIMEOUT_MS = 180_000;
const AUDIT_MAX_BUFFER_BYTES = 64 * 1024 * 1024;
// npm audit exits 0 with no findings and 1 with any; anything else is a failed run.
const AUDIT_OK_EXIT_CODES = [0, 1];
// Advisory text can carry raw control characters that JSON.parse rejects (keeps \n).
const CONTROL_CHARS = /[\u0000-\u0009\u000B-\u001F]/g;

function fail(message) {
  console.error(`::error::Dependency Audit: ${message}`);
  process.exit(1);
}

const projectDir = path.resolve(process.argv[2] ?? process.cwd());
// npm audit reads npm-shrinkwrap.json when it exists, so the gate must judge the same file.
const LOCKFILE_NAMES = ["npm-shrinkwrap.json", "package-lock.json"];
const lockName = LOCKFILE_NAMES.find((name) => fs.existsSync(path.join(projectDir, name)));
if (!lockName) fail(`no ${LOCKFILE_NAMES.join(" or ")} in ${projectDir}`);
const lockPath = path.join(projectDir, lockName);

// Windows: npm is a .cmd shim, which Node only spawns through a shell. The arguments are
// fixed, so no outside input reaches that shell.
// Each flag overrides an inherited npm setting (env, .npmrc) that would quietly shrink the
// audit while metadata.dependencies.total still counts the whole tree:
// - --offline=false: offline=true skips the advisory request and reports nothing.
// - --include=dev|optional|peer: an omit setting (NODE_ENV=production, .npmrc) drops that
//   dependency type from the request.
// - --package-lock-only, --package-lock=true: audit exactly the lockfile the gate judges, even
//   when package-lock=false would make npm read node_modules instead.
const NPM_AUDIT_ARGS = [
  "audit",
  "--json",
  "--offline=false",
  "--include=dev",
  "--include=optional",
  "--include=peer",
  "--package-lock-only",
  "--package-lock=true",
];
const res = spawnSync("npm", NPM_AUDIT_ARGS, {
  cwd: projectDir,
  encoding: "utf8",
  timeout: AUDIT_TIMEOUT_MS,
  maxBuffer: AUDIT_MAX_BUFFER_BYTES,
  shell: process.platform === "win32",
});
if (res.error) fail(`could not run npm audit: ${res.error.message}`);
if (!AUDIT_OK_EXIT_CODES.includes(res.status)) {
  fail(`npm audit exited ${res.status}: ${(res.stderr || "").trim().slice(0, 500) || "no stderr"}`);
}

let audit;
let lock;
try {
  audit = JSON.parse(res.stdout.replace(CONTROL_CHARS, ""));
} catch (err) {
  fail(`npm audit output is not JSON (${err.message}); result UNKNOWN`);
}
try {
  lock = JSON.parse(fs.readFileSync(lockPath, "utf8"));
} catch (err) {
  fail(`could not read ${lockPath}: ${err.message}`);
}

const examined = Number(audit?.metadata?.dependencies?.total ?? 0);
if (!Number.isInteger(examined) || examined <= 0) fail("audit examined zero packages: result UNKNOWN, failing closed");

let result;
try {
  result = evaluateAudit(audit, lock, AUDIT_RULES);
} catch (err) {
  fail(`${err.message} (lockfile: ${lockName})`);
}

console.log(`npm audit examined ${examined} packages in ${projectDir} (${lockName})`);
const notesShown = new Set();
for (const f of result.accepted) {
  const rule = AUDIT_RULES.find((r) => r.module === f.module);
  if (rule && !notesShown.has(rule)) {
    console.log(`Accepted under the reviewed ${rule.module} rule: ${rule.note}`);
    notesShown.add(rule);
  }
  console.log(`  accepted  ${f.severity.padEnd(8)} ${f.module} ${f.advisory} (${f.range})`);
}
for (const f of result.blocking) {
  console.log(`  BLOCKING  ${f.severity.padEnd(8)} ${f.module} ${f.advisory} (${f.range}): ${f.reason}`);
}
console.log(`${result.accepted.length} accepted, ${result.blocking.length} blocking`);
if (result.blocking.length > 0) process.exit(1);
