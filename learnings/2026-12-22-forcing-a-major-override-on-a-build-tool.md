# Forcing a major-version override on a build tool, and proving it

**Problem.** Dependency Audit went red on four advisories that began blocking after main last passed.
Three fixes fit the declared ranges. The fourth, plist, was pinned to exactly 3.1.0 by
app-builder-lib in every release from 26.15 on, and the fix was two major versions up.

## Approach

1. **Reproduce on untouched main first.** 21 accepted, 4 blocking, no lockfile change: main's
   problem, so it gets its own PR.
2. **Read the ranges at OSV and GitHub**, then list every parent of each package from the
   lockfile, with the range each parent declares.
3. **Take in-range fixes plainly.** For direct dependencies raise the floor in
   `package.json` too, or the old range still allows the vulnerable version.
4. **Read the release notes after the first patched version.** plist 5.0.1 clears the
   advisory, but 5.1.2 says its fix was incomplete, and 5.2.0 stops writing dates that
   Apple's `plutil` rejects. So the override is 5.2.2.
5. **Check what the override drags in.** plist 5 moves `@xmldom/xmldom` to 0.9, where
   0.9.10 and 0.9.11 have advisories and 0.9.12 has none. Check the resolved version.
6. **Run the real caller, with a control.** `npm run package -- --dir -c.mac.identity=-`
   packages and signs ad hoc. Repack the same inputs with the old plist and compare: all 9
   Info.plist files and 6 signed entitlement sets were byte-identical.
7. **Load it on CI's Node version too.** plist 5 is ES-module-only and its callers use
   `require`, which depends on the Node version.

A fresh worktree has no local Convex deployment, which prebake needs. Create an isolated one:
`CONVEX_AGENT_MODE=anonymous npx convex dev --once --local-backend-version <BACKEND_VERSION>`.

## Judgment calls

- **No audit exception for plist.** The installed 3.1.0 had no binary parser, so the
  vulnerable code was not there and an exception was defensible. A working upgrade needs no
  one to re-review it later.
- **convex 1.48.0, not the latest.** Prebake uses hidden CLI flags, so the smallest fixed
  step carries the least risk. It still changed behavior: 1.47 added a confirmation that
  `deploy:local`, which has no stdin, could not answer. The release notes said so; check each
  note against every script that calls the CLI, not only the one you test.
- **Not plist 6.** It was a day old and parses more strictly.
- **Limit of the proof:** the build used no provisioning profile. That osx-sign path was
  only shown to load plist correctly. Its ES-module build imports a default export that
  plist 5 lacks, so recheck the override when electron-builder moves to osx-sign 2.

## Reusable rule

When an override breaks a parent's pin, passing tests say little: run the parent's real job
twice, old version and new, and compare what it produced.
