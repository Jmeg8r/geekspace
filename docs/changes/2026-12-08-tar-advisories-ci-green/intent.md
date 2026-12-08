---
change: 2026-12-08-tar-advisories-ci-green
status: accepted
track: T3
risk: high
risk_reason: widens the Dependency Audit CI gate by three accepted advisories; a wrong rule would let a real vulnerability merge
author: claude
accepted_by: james
linear: APPS-67
---
# Intent: make main CI green again

## Problem (seen 2026-12-08, none of it caused by the PR that hit it)

- Dependency Audit fails: three new high `tar` advisories and one new high `unzipper` advisory.
- `exportMarkdownIn` "stops a slow file" failed with `expected 5 to be greater than 5`.
- On a fresh clone, parallel test workers unpack Electron into one folder and can fail with
  `File exists`.

## The three tar advisories

| advisory | published | effect | fixed in |
|---|---|---|---|
| GHSA-9239-v992-p74f | 2026-12-05 | denial of service: unbounded memory despite the decompression ratio limit | 8.0.0 |
| GHSA-5qxq-cgm8-6j7r | 2026-12-07 | denial of service: heap exhaustion from a deep symlink target | 8.0.0 |
| GHSA-343g-5v7x-x325 | 2026-12-07 | denial of service: out of memory from an uncapped link path | 8.0.0 |

All three crash the unpacking process. `tar` here is dev-only and is not in the packaged app. On the
build machine it unpacks electron-builder's helper-tool downloads (the
`electron-userland/electron-builder-binaries` releases, or a configured mirror) and Node headers.

Corrected after the adversarial review: this file first said `tar` unpacks the Electron download,
and James decided on that wording. The Electron app is a zip, unpacked with `unzipper`. The effect
(a crash on the build machine, from archives whose contents run there anyway) is the same.

## Why there is no upgrade (checked 2026-12-08)

- `app-builder-lib` 26.18.0 and 26.18.1 declare `tar ^7.5.7`; `node-gyp` 13.1.0 does too.
  `electron-builder` 27 alpha takes `tar ^8`, but `@electron/rebuild` 4.2.1 still brings
  `node-gyp` 12 and so `tar` 7.
- Overriding to tar 8 was tried: `tar.extract()` without a file returns a Promise in 8.1.3, and
  `node-gyp` pipes into that call. The same probe passes on 7.5.24.

## Decision (James, 2026-12-08)

Offered: (A) add the three to the existing tar rule, with every condition unchanged, or (B) leave
the audit red until both build tools take tar 8. James chose A and accepted the evals.

## Done

CI green on `main`, a fresh-clone push passes, `unzipper` is at 0.12.5.

## Out of scope

- Snyk's high `fflate` finding (`docx` > `fflate` 0.8.3), present on `main`; `npm audit` does not
  report it. Follow-up.
