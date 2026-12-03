---
change: 2026-12-02-dependency-audit-advisories
status: accepted
track: T3
intent: ./intent.md
author: claude
accepted_by: claude
linear: pending
---
# Spec: dependency fixes and a narrow audit gate

## Requirements

- **R1** cross-spawn resolves to 7.1.x or later everywhere in the lockfile.
- **R2** tar resolves to 7.5.24 everywhere in the lockfile.
- **R3** convex's external `require("ws")`, resolved from `node_modules/convex`, loads ws
  8.23.0 or later. The override is scoped to convex's edge, not global.
- **R4** The gate exits 0 only when every high or critical advisory in `npm audit --json`
  is accepted by a rule. Anything else exits 1 and names each blocking advisory, its
  module, its range and the reason.
- **R5** A rule accepts an advisory only when all of these hold:
  - the module and GHSA id match a rule entry;
  - the advisory's range equals the reviewed range;
  - the severity is not critical;
  - every lockfile copy of the module is a reviewed version and is `dev: true`;
  - every lockfile package that declares the module (in `dependencies`,
    `optionalDependencies` or `peerDependencies`) is a reviewed dependent.
- **R6** A package flagged only through another package (a string `via`) is decided by
  that package's own advisories. It blocks only if the report does not list the package
  it names.
- **R7** The gate fails closed when:
  - npm cannot be run, or exits with anything other than 0 or 1;
  - the output is not JSON or has no `vulnerabilities` map;
  - it examined zero packages;
  - package-lock.json is missing or has no `packages` map.
- **R8** CI's Dependency Audit job runs the gate in place of `npm audit --audit-level=high`.
  The existing count step (fails closed on zero) stays.
- **R9** The gate is printed and readable: one line per accepted advisory with the
  rule's note shown once, one line per blocking advisory with its reason.

## Acceptance checks

- **A1** (R4–R6) Unit tests in `tests/auditGate.test.ts` cover: no gated finding;
  accepted finding; unnamed advisory; changed range; unreviewed version; non-dev copy;
  unreviewed dependent; critical; uncovered module; string via to an accepted package;
  string via to an unlisted package; malformed input. All pass, and the red commit fails
  them.
- **A2** (R4) `node scripts/audit-gate.mjs` exits 0 on the branch and accepts exactly 18.
- **A3** (R4, control) The gate exits 1 against origin/main's lockfile (cross-spawn 7.0.6).
- **A4** (R5, mutation) Removing one advisory from the rule makes the gate exit 1 and
  name it.
- **A5** (R1–R3) Lockfile and resolution checks show cross-spawn 7.1.2, tar 7.5.24, and
  ws 8.23.1 from convex's directory.
- **A6** `npm run verify` passes, and `npm ci` from a clean tree accepts the overridden lockfile.
- **A7** (R8) CI Dependency Audit is green on the PR head.

## Design

- `scripts/lib/auditGate.mjs` is pure: `evaluateAudit(audit, lock, rules)` returns
  `{ blocking, accepted }` and throws on malformed input. It holds the `AUDIT_RULES`
  table, with one tar rule listing 18 GHSA ids and their reviewed ranges.
- `scripts/audit-gate.mjs` is the CLI. It takes an optional project directory (default
  cwd), so the control check can point it at another checkout. It runs `npm audit --json`
  with `spawnSync` and no shell, except on Windows, where npm is a `.cmd` shim. It strips
  control characters the way the CI count step does, parses the result, reads
  `package-lock.json`, prints, and sets the exit code.
- A rule never expires by date. It stops matching when the dependency graph or an
  advisory changes, and that is the point where someone should re-review.

## Flagged concerns

- **C1** Accepting advisories is a weaker gate than "zero high". It is mitigated by
  R5's graph conditions, the critical exclusion, and the per-advisory range pin.
- **C2** The inlined ws in convex's Node client is invisible to npm audit after R3. This
  is recorded in intent.md as residual risk; no gate can see it.
- **C3** The gate trusts npm's `dev` flag. Being in the lockfile is not proof that
  something is in the packaged app. electron-builder packs production dependencies, so
  `dev: true` is the right test for "not shipped".

### Accepted trade-offs from the adversarial review (2026-12-02)

- **C4** A registry or mirror that answers the audit request with no advisories gives a
  report that looks clean: `metadata.dependencies.total` is counted from the local
  lockfile, so the zero-packages check can't tell. `npm audit --audit-level=high`, the
  gate this replaces, had the same blind spot. The registry is npm's default; changing it
  in CI is itself a reviewed change.
- **C5** An undeclared ("phantom") import of hoisted tar from app code would be bundled
  by Vite into `dist/` while every rule condition still held. No such import exists today
  (grep for tar imports outside node_modules finds none). A declared use is caught: the
  project itself now counts as a dependent (C3 still applies to `dev: true`).
- **C6** `overrides.convex.ws` applies to convex's whole subtree, not only its direct
  edge, and overrides convex's exact pin on ws 8.21.0. ws has one copy and convex is its
  only dependent, the bump stays inside ws 8.x, and `npm run verify` plus
  `npx convex --version` pass. The CLI's WebSocket path is not exercised by those checks.
- **C7** If the gate ever runs from a folder inside an npm workspace, npm audits the
  workspace root's lockfile while the gate judges the folder's own. The repo has no
  workspaces and CI runs at the root.
