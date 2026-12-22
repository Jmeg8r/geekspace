// WHAT: deploy:local turns off convex's confirmation for creating a large index, and only that one.
// WHY: convex 1.47 added it, and this script gives the CLI no stdin to answer with. The CLI ships
// as one bundle, so these tests check the setting passed to it, not the CLI's own decision.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const ROOT = path.join(__dirname, "..");
const PRELOAD = pathToFileURL(path.join(__dirname, "fixtures", "convexCliEnv.mjs")).href;
const SPAWN_TIMEOUT_MS = 20_000;

let home: string;

/** Runs deploy-local.mjs with a stand-in CLI and every per-user path inside a temporary home. */
function deployLocal() {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    HOME: home,
    USERPROFILE: home,
    APPDATA: path.join(home, "AppData", "Roaming"),
    NODE_OPTIONS: `--import ${PRELOAD}`,
  };
  delete env.CONVEX_MIN_DOCUMENTS_FOR_INDEX_BACKFILL_WARNING;
  delete env.CONVEX_MIN_DOCUMENTS_FOR_INDEX_DELETE_WARNING;
  const result = spawnSync(process.execPath, [path.join(ROOT, "scripts", "deploy-local.mjs")], {
    cwd: ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: SPAWN_TIMEOUT_MS,
    env,
  });
  const line = result.stdout.split("\n").find((text) => text.startsWith("CLI "));
  if (!line) throw new Error(`the CLI stand-in never ran: ${result.stdout}${result.stderr}`);
  return JSON.parse(line.slice("CLI ".length));
}

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), "gs-deploy-local-"));
  const dataDir =
    process.platform === "win32"
      ? path.join(home, "AppData", "Roaming", "Geekspace", "convex")
      : path.join(home, "Library", "Application Support", "Geekspace", "convex");
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(path.join(dataDir, "config.json"), JSON.stringify({ adminKey: "test-only" }));
});

afterEach(() => {
  fs.rmSync(home, { recursive: true, force: true });
});

describe("deploy:local and convex's large-index confirmations", () => {
  it("raises the create-index threshold past any table and keeps the delete-index guard", () => {
    const seen = deployLocal();
    expect(seen.createThreshold).toBe("9007199254740991");
    expect(seen.deleteThreshold).toBeNull();
    expect(seen.args[0]).toBe("deploy");
    expect(seen.args).not.toContain("--skip-large-indexes-check");
    expect(seen.args).not.toContain("--allow-deleting-large-indexes");
  });

  it("uses a setting name the installed convex CLI still contains", () => {
    const bundle = fs.readFileSync(path.join(ROOT, "node_modules", "convex", "dist", "cli.bundle.cjs"), "utf8");
    expect(bundle).toContain("CONVEX_MIN_DOCUMENTS_FOR_INDEX_BACKFILL_WARNING");
  });
});
