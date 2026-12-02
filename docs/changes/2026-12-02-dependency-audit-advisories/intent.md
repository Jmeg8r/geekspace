---
change: 2026-12-02-dependency-audit-advisories
status: accepted
track: T3
risk: high
risk_reason: changes the Dependency Audit CI gate so it can accept reviewed advisories; a wrong rule would let a real vulnerability merge
author: claude
accepted_by: claude
linear: pending
build: done
touches:
  - package.json
  - package-lock.json
  - scripts/audit-gate.mjs
  - scripts/lib/auditGate.mjs
  - scripts/lib/auditGate.d.mts
  - tests/auditGate.test.ts
  - tests/auditGateHardening.test.ts
  - tests/auditGateCli.test.ts
  - .forgejo/workflows/ci.yml
---
# Intent: get the Dependency Audit green again without hiding real findings

Track: T3, because it changes a CI security gate.

## Problem

"CI / Dependency Audit" (`npm audit --audit-level=high`) fails on every branch, main
included. Nothing in the lockfile changed: main passed on 9f9a4dd, then GitHub published
new advisories on 2026-12-01 and 2026-12-02. Every PR is blocked, including
jfcadm/geekspace PR 123 (GitNexus removal, docs and skills only).

The high and critical findings, checked against the GitHub advisory API:

- `cross-spawn` 7.0.6, GHSA-ghv9-86vm-4v8m, critical, fixed in 7.1.0. Every dependent
  declares `^7.0.x`, so a lockfile bump fixes it.
- `ws` 8.21.0, GHSA-37g9-w4hg-h9qr, high, fixed in 8.23.0. It arrives through `convex`,
  and every convex release through 1.51.1 (published 2026-12-02) pins `ws` to exactly
  8.21.0. npm's suggested fix, convex 1.31.7, is a downgrade from the 1.46.0 we use.
- `tar` 7.5.22: 19 high advisories. tar 7.5.24 fixes one (GHSA-ph3c-p786-j4rp). The
  other 18 are fixed only in tar 8.0.0 or 8.0.2. tar 8 is a full API rewrite (no
  callbacks, streams or `sync` option; subpath exports removed; Node 22 or later), and
  the newest `app-builder-lib` (26.18.0) and `node-gyp` (13.1.0) still declare
  `tar ^7.5.7`. Overriding them onto tar 8 would break packaging.

## What "done" looks like

- cross-spawn at 7.1.2; tar at 7.5.24, the newest 7.x.
- A scoped override (`convex > ws ^8.23.0`) makes convex's external `require("ws")`
  load 8.23.1, proven from convex's own directory.
- The audit gate blocks every high or critical advisory except the 18 tar advisories,
  and accepts those only while (a) every installed tar is 7.5.24, (b) every copy is
  dev-only, (c) only `app-builder-lib` and `node-gyp` depend on it, and (d) each
  advisory still lists the range reviewed here. A critical advisory is never accepted.
  Any change to those conditions blocks again.
- CI green on the PR, including Dependency Audit; Codex PASS posted verbatim; merged.

## Decision (James, 2026-12-02)

Offered: (A) ship the real fixes and leave the audit red until upstream supports tar 8,
or (B) add a narrow exception in the style of Fiona's `scripts/audit-production.cjs`.
James chose B.

## Known residual risk, not fixed here

- convex's Node `ConvexClient` build (`dist/*/browser/simple_client-node.js`) inlines its
  own ws 8.21.0, including the `autoPong` code GHSA-37g9 describes. No override reaches
  it, and `npm audit` cannot see it once the external ws is patched. geekspace loads it in
  `electron/dayRecorderRuntime.mjs`. Exposure: `electron/main.mjs` refuses a non-local
  Convex URL, so the client only talks to the app's own local backend. It is fixed when
  convex ships a build with ws 8.23 or later.
- The 18 tar advisories stay live on the build machine. Most are extraction path escapes;
  the archives tar unpacks there are the official Electron download and Node headers.

## Out of scope

- The 18 moderate advisories (`hono`, `vitest`, `minimatch`, `fast-uri` and others):
  the gate is set at high and they do not fail it.
- Upgrading electron-builder or node-gyp: neither has a release that takes tar 8.
