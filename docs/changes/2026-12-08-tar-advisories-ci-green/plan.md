---
change: 2026-12-08-tar-advisories-ci-green
status: accepted
track: T3
spec: ./spec.md
author: claude
accepted_by: claude
linear: APPS-67
---
# Plan

## Order of work

1. Done: `unzipper` 0.12.5 (lockfile only).
2. Done: the Markdown worker test asserts at least one tick.
3. Done: `tests/globalSetup.ts` fetches Electron once.
4. After the evals are accepted: red commit expecting 21 advisories, then the three IDs and the
   dated note in `scripts/lib/auditGate.mjs`.
5. Adversarial review, Codex, merge.

## Files that change

`package-lock.json`, `tests/exportMarkdownIn.test.ts`, `tests/globalSetup.ts`,
`vitest.config.ts`, `scripts/lib/auditGate.mjs`, `tests/auditGate.test.ts`,
`tests/auditGateHardening.test.ts`.

## Deviations

Steps 1 to 3 were committed as T0 before this folder existed. The tar rule raised the whole PR
to T3. No gate code changes before the evals are accepted.

The first CI run at `47b69b5` failed on a fourth flake this plan did not cover:
`tests/mailIndex.test.ts` "respects the limit" timed out at 5000 ms. It had passed on an
earlier run at 4199 ms. Its fixture committed each insert on its own; it now builds in one
transaction. No assertion or timeout changed.

## Accepted limits (adversarial review, 2026-12-08)

- The worker test does not catch a reader that yields first and blocks later.
- Two separate processes (two test runs, or `npm run dev` beside a first run) can still both
  download. Within one test run it happens once.

## Options not taken

- A tar 8 override: breaks `node-gyp`'s header download.
- `electron-builder` 27 alpha: a prerelease packager, and `tar` 7 stays through `node-gyp`.
- An Electron `postinstall`: would download in CI jobs that never run it.
