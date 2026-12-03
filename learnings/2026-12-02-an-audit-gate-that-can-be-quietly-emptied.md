# An audit gate that npm settings can quietly empty

**Problem.** Dependency Audit went red on every branch, main included, with no lockfile
change. Some advisories had a fix that fit our dependency ranges, and some had no usable
fix: 18 tar advisories are fixed only in tar 8, which electron-builder and node-gyp can't
take. The question was how to clear the red without hiding a real finding (PR 124).

## Approach

1. **Prove the input didn't change.** The lockfile was identical to main's last green
   run, and every advisory was published after it. So this is main's problem, fixed on
   main in its own PR, not inside the PR that was blocked.
2. **Read each advisory at GitHub, not npm's summary line.** `gh api /advisories/<GHSA>`
   gives the vulnerable range and the first patched version. npm's "fix available, semver
   major" for ws was convex 1.31.7, a *downgrade* from 1.46.0.
3. **Check every parent before overriding.**
   - The registry showed every convex release still pins ws to exactly 8.21.0.
   - Grepping convex's `dist/` showed its CLI does `require("ws")`, so an override reaches
     it. The Node `ConvexClient` has its own copy of ws built into the file, which no
     override reaches.
   - Write that copy down as residual risk; don't count it as fixed.
4. **Use real fixes where the version range allows them.** cross-spawn 7.1.2 and tar
   7.5.24 needed only a lockfile change. ws got a scoped override
   (`overrides.convex.ws`), proven by resolving ws from inside `node_modules/convex`.
5. **Accept only what has no fix, and only while what was reviewed stays true.** The
   gate pins each GHSA to its reviewed range. It also checks that every copy of tar is a
   reviewed version and dev-only, and that the only dependents are the ones reviewed,
   found by resolving each package's dependencies through the lockfile. Critical
   advisories never pass. When any of that changes, CI blocks again.
6. **Attack the gate before trusting it.** Three fresh-context reviews and Codex each
   found a real way through:
   - an npm alias;
   - a high entry with no high advisory behind it;
   - dependents matched by spec text;
   - and, the one easiest to miss, **npm settings inherited from the environment or
     `.npmrc`**:
     - `offline=true` skips the advisory request and reports zero findings;
     - `omit=dev|optional|peer` drops packages from the request;
     - `package-lock=false` audits `node_modules` instead of the lockfile.

   In every one of those cases `metadata.dependencies.total` still counts the whole tree,
   so a "zero packages examined" check can't see the problem. The gate now passes
   `--offline=false`, `--include=dev`, `--include=optional`, `--include=peer`,
   `--package-lock-only` and `--package-lock=true`. A control run of the old CLI under
   `npm_config_offline=true` gave "0 accepted, 0 blocking", a false pass.

## Judgment calls

- **No tar 8 override.** It is a full API rewrite, so electron-builder and node-gyp would
  break at runtime.
- **No convex version change.** No release fixes the copy of ws built into
  `ConvexClient`, and the suggested one was a downgrade.
- **No exceptions by date.** A rule expires when what it reviewed changes, not on a
  calendar.
- **The moderates stayed out of scope.** The gate is set at high.

## The reusable rule

An audit's "N packages examined" is counted locally and says nothing about whether
advisories were actually fetched. Pin every setting that can shrink the request
(`offline`, `omit`, `package-lock`) on the gate's own command line. Prove each pin with a
control run that shows the unpinned gate passing falsely.
