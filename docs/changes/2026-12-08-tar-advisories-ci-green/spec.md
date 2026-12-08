---
change: 2026-12-08-tar-advisories-ci-green
status: accepted
track: T3
intent: ./intent.md
author: claude
accepted_by: claude
linear: APPS-67
---
# Spec

The `tar` and `unzipper` work follows the rule design in
`../2026-12-02-dependency-audit-advisories/spec.md`; nothing about how a rule matches changes.

## Requirements

- **R1** `unzipper` resolves to 0.12.5 from `app-builder-lib`, and its `extractArchive` unpacks
  the Electron zip.
- **R2** The tar rule names 21 advisories: the 18 reviewed on 2026-12-02 plus
  GHSA-9239-v992-p74f, GHSA-5qxq-cgm8-6j7r and GHSA-343g-5v7x-x325, each with range `<8.0.0`.
  Versions (7.5.24), dependents, dev-only and the critical block are unchanged.
- **R3** The Markdown worker test passes on a loaded machine and still fails when reading blocks
  the test thread from the start, as reading without the worker does.
- **R4** A test run on a clone with no Electron binary starts one download, before any worker.
  `ELECTRON_SKIP_BINARY_DOWNLOAD=1` starts none. A failed download warns and does not stop the
  tests that never run Electron.

## Acceptance checks

- **A1** (R2) The audit tests pass and expect 21; the gate exits 0 with 21 accepted, 0 blocking.
- **A2** (R2) Removing one new ID from the rule makes the gate exit 1 and name it.
- **A3** (R1, R3, R4) `npm run verify` passes and a fresh-clone push passes its hooks.
