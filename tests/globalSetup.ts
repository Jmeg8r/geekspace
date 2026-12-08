import { createRequire } from "node:module";

// WHAT: fetches the Electron binary once, before any test file runs.
// WHY: Electron downloads on its first `require`, and the test files that run it load in parallel
// workers, so on a fresh clone they unpacked into the same folder at once and failed.
export default function setup(): void {
  // The same switch those tests skip on: CI does not need the binary.
  if (process.env.ELECTRON_SKIP_BINARY_DOWNLOAD === "1") return;
  try {
    createRequire(import.meta.url)("electron");
  } catch (error) {
    // Not fatal: the tests that run Electron fail on their own, and every other test still runs.
    console.warn("Could not fetch Electron, so the tests that run it will fail:", error);
  }
}
