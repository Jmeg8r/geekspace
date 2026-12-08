---
change: 2026-12-08-tar-advisories-ci-green
status: accepted
accepted_by: james
risk: high
note: written 2026-12-08, after the unzipper and test-only commits and before any gate change; the red row is pinned by commit subject and the PR records the SHA
---
# Evals

| ID | Req | Check | Kind | Command | Expected |
|----|-----|-------|------|---------|----------|
| E1 | R2 (A1) | audit tests pass | command | `npx vitest run tests/auditGate.test.ts tests/auditGateHardening.test.ts tests/auditGateCli.test.ts` | 0 |
| E2 | R2 (A1) red | at the commit `test: require the three new tar advisories in the audit rule`, those tests fail | command | the E1 command at that commit | 1 |
| E3 | R2 (A1) | 21 accepted, all tar, 0 blocking | command | `node scripts/audit-gate.mjs` | 0 |
| E4 | R2 (A2) | with GHSA-9239-v992-p74f removed from a copy of the rule, the gate names it | command | `node scripts/audit-gate.mjs`, then restore the file | 1 |
| E5 | R1 | `unzipper` is 0.12.5 | command | `node -e 'process.exit(require("unzipper/package.json").version === "0.12.5" ? 0 : 1)'` | 0 |
| E6 | R3, R4 (A3) | lint, types and tests | command | `npm run verify` | 0 |
| E7 | A3 | fresh clone with no Electron binary: push passes its hooks with one download | james-check | - | hook output in the PR body |
| E8 | A1 | every CI job green on the PR head, Dependency Audit included | james-check | - | link in the PR body |
| E9 | T3 | adversarial review of the rule change, each finding fixed or answered | james-check | - | summary in the PR body |
| E10 | ship | Codex review of the final head posted verbatim with PASS | james-check | - | PR comment |
