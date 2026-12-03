---
change: 2026-12-02-dependency-audit-advisories
status: accepted
track: T3
spec: ./spec.md
plan: ./plan.md
author: claude
accepted_by: james
linear: pending
---
# Evals: dependency fixes and the audit gate

Commands run from the repo root. Red and mutation rows pin to a commit by its subject,
since that commit comes after this file is accepted; the PR body records the SHA.

| id | maps to | kind | check | expect |
|----|---------|------|-------|--------|
| E1 | A1 | command | `npx vitest run tests/auditGate.test.ts` | exit 0, 13 tests passed |
| E2 | A1 red | command | at the commit `test: specify the dependency audit gate and its tar exceptions`, `npx vitest run tests/auditGate.test.ts` | exit 1, 11 of 13 failed |
| E3 | A2 | command | `node scripts/audit-gate.mjs` | exit 0; 18 accepted, all tar; 0 blocking |
| E4 | A3 control | command | `git worktree add <tmp> origin/main` (main as of 9f9a4dd), then `node scripts/audit-gate.mjs <tmp>` | exit 1; blocking lists GHSA-ghv9-86vm-4v8m (critical) and GHSA-37g9-w4hg-h9qr |
| E5 | A4 mutation | command | copy `scripts/lib/auditGate.mjs`, delete `GHSA-7c32-79xj-j3jp` from `AUDIT_RULES`, run `node scripts/audit-gate.mjs`, restore the copy | exit 1; blocking names GHSA-7c32-79xj-j3jp with "no reviewed rule" |
| E6 | A5 | command | `jq -r` over package-lock.json for every `node_modules/**/cross-spawn`, `tar`, `ws` | cross-spawn 7.1.2, tar 7.5.24, ws 8.23.1, one copy each |
| E7 | A5 / R3 | command | from `node_modules/convex`: `node -e 'console.log(require("ws/package.json").version)'` | prints 8.23.1 |
| E8 | A6 | command | `npm run verify` | exit 0 |
| E9 | A6 | command | `rm -rf node_modules && npm ci` | exit 0 (the overridden lockfile installs as-is) |
| E10 | A6 | command | `npx convex --version` | exit 0 (the CLI loads with the overridden ws) |
| E11 | A7 | james-check | Forgejo CI on the PR head: every job green, Dependency Audit included | link in the PR body |
| E12 | T3 | james-check | adversarial review (pstack panel or /doubt-driven-development) of the gate; each finding fixed or answered | summary in the PR body |
| E13 | ship | james-check | Codex review of the final head posted verbatim with PASS | PR comment |
