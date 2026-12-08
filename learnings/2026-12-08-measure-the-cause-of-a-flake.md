# Measure the cause of a flake, not whether the run passed

**Problem.** Main CI could not go green: new advisories, a worker test that failed with
`expected 5 to be greater than 5`, and a fresh clone that sometimes failed to unpack Electron
(PR 135).

## Approach

1. **Make the timing failure on purpose.** A 450 ms busy-wait on the test thread reproduced the
   exact CI message with the worker still in place. The assertion measured machine load. Node
   runs expired timers in expiry order, so "at least one tick" is the claim that holds.
2. **Keep the opposite control.** Replacing the worker with a blocking function still failed the
   new assertion, with 0 ticks.
3. **Count the cause.** The Electron race failed in one early run and then in none of 16, in both
   arms. Logging each started download gave a number that did not flake: 2 without the fix, 1
   with it, 4 runs each.
4. **Probe a forced major version at the call shapes, with a control.** `tar` 8 passed `create`
   and file `extract`, and failed the stream form `node-gyp` uses. The same script passed on
   `tar` 7, so the failure was the library and not the probe.

## What to reuse

- Electron 42 has no postinstall: it downloads on the first `require`. Anything that requires it
  from parallel processes needs one earlier, single install (`tests/globalSetup.ts`).
