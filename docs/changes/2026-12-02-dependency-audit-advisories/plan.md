---
change: 2026-12-02-dependency-audit-advisories
status: accepted
track: T3
intent: ./intent.md
spec: ./spec.md
linear: pending
---
# Plan: dependency fixes and the audit gate

## Steps

1. `[deps] → verify: A5`
   - `npm update cross-spawn tar` moves the lockfile to cross-spawn 7.1.2 and tar 7.5.24,
     inside every dependent's declared range.
   - Add `"overrides": { "convex": { "ws": "^8.23.0" } }` to package.json, then
     `npm install`.
2. `[red tests] → verify: A1 red`
   - Add `tests/auditGate.test.ts` (spec A1 cases) and a stub
     `scripts/lib/auditGate.mjs` (+ `.d.mts`) that never blocks.
   - Commit; the run fails 11 of 13.
3. `[gate] → verify: A1 green, A2, A3, A4`
   - Implement `evaluateAudit` and `AUDIT_RULES` per spec R4–R7.
   - Add `scripts/audit-gate.mjs` (CLI, optional directory argument, fails closed).
4. `[ci] → verify: A7`
   - In `.forgejo/workflows/ci.yml` job `audit`, replace the `npm audit --audit-level=high`
     step with `node scripts/audit-gate.mjs`.
   - The job has no `npm ci`, and the gate needs only node, npm and the lockfile, so no
     install step is added.
5. `[verify] → verify: A6`
   - `npm run verify`, `npm ci` from a clean tree, and `npx convex --version` to show the
     CLI loads with ws 8.23.1.
6. `[adversarial review] → T3`
   - Run a pstack panel or `/doubt-driven-development` on the gate. Resolve or record
     each finding.
7. `[ship]`
   - Open a Forgejo PR; CI green; Codex PASS posted verbatim; merge.
   - Report to the session that owns jfcadm/geekspace PR 123.

## Proof

- A1–A7 from spec.md, run and recorded in the PR body with output.

## Deviations

- The first three commits (deps, red tests, gate) were written before this folder
  existed. They were local and unpushed. The branch was rebuilt from origin/main so the
  docs and the evals acceptance come first, and the code commits were cherry-picked
  after it. The original commits remain on the local branch `wip/dependency-audit-draft`
  until this merges.
- The adversarial review (doubt-driven, fresh-context reviewer, 2026-12-02) found nine
  issues. Six were fixed:
  - unknown severities;
  - empty or non-list `via`;
  - a metadata count mismatch;
  - the root package as a dependent;
  - shrinkwrap precedence;
  - the reviewed table pinned in a test.
  They came in red commit `test: pin the audit gate review findings`, then `fix(ci): make the
  audit gate fail closed on output it does not understand`.
- Three were accepted as trade-offs (spec C4–C6). The new tests live in
  `tests/auditGateHardening.test.ts` and `tests/auditGateCli.test.ts`, so evals E1's
  13-test file is unchanged in count. Both new files run under E8 (`npm run verify`).
- Doubt cycle 2 found an npm-alias bypass and three cause-chain gaps, and an omit=dev
  blind spot; all were fixed in red commit `test: pin doubt cycle 2 findings for the
  audit gate`, then `fix(ci): close alias, cause-chain and omit=dev holes in the audit
  gate`. The workspace-root case is spec C7.
- Doubt cycle 3, the last the skill allows, found that dependents were matched by spec
  text, which tarball, git and odd-cased aliases slip past. It also found that
  package-lock=false makes npm audit node_modules instead of the lockfile. Both were
  fixed in red commit `test: pin doubt cycle 3 findings for the audit gate`, then
  `fix(ci): find audit gate dependents by resolution and audit the lockfile`. No fourth
  cycle was run; the remaining independent review is Codex (a different model family)
  at SHIP.
- Codex review of a118d98 (FAIL, PR 124 comment 36990): an inherited offline=true
  skips the advisory request (the pre-fix CLI reported 0 accepted, 0 blocking under
  `npm_config_offline=true`), and omit=optional or omit=peer drop packages. Fixed in red
  commit `test: require the audit gate to force npm online with every dependency type`,
  then `fix(ci): force npm online and audit every dependency type in the gate`.
