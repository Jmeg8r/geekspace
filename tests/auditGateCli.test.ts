import { afterEach, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// WHAT: scripts/audit-gate.mjs fails closed whenever the audit result can't be trusted
// (spec R7), and audits the lockfile npm audits. A fake `npm` on PATH plays the registry.
// POSIX only: the fake npm is a shell script; the gate's Windows path is the same code.

const GATE = path.join(__dirname, "..", "scripts", "audit-gate.mjs");
const dirs: string[] = [];

const CLEAN = { vulnerabilities: {}, metadata: { vulnerabilities: { high: 0, critical: 0 }, dependencies: { total: 800 } } };
const LOCK = { lockfileVersion: 3, packages: { "": { dependencies: {} } } };

function project(opts: { stdout: string; exitCode: number; lock?: object | null; shrinkwrap?: object }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gs-audit-gate-"));
  dirs.push(dir);
  const bin = path.join(dir, "bin");
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(dir, "audit-out.txt"), opts.stdout);
  fs.writeFileSync(path.join(bin, "npm"), `#!/bin/sh\necho "$@" > "${path.join(dir, "npm-args.txt")}"\ncat "${path.join(dir, "audit-out.txt")}"\nexit ${opts.exitCode}\n`, { mode: 0o755 });
  if (opts.lock !== null) fs.writeFileSync(path.join(dir, "package-lock.json"), JSON.stringify(opts.lock ?? LOCK));
  if (opts.shrinkwrap) fs.writeFileSync(path.join(dir, "npm-shrinkwrap.json"), JSON.stringify(opts.shrinkwrap));
  return { dir, env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` } };
}

function runGate(p: { dir: string; env: NodeJS.ProcessEnv }) {
  return spawnSync(process.execPath, [GATE, p.dir], { env: p.env, encoding: "utf8" });
}

afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe.skipIf(process.platform === "win32")("audit-gate CLI", () => {
  it("passes a clean audit", () => {
    expect(runGate(project({ stdout: JSON.stringify(CLEAN), exitCode: 0 })).status).toBe(0);
  });

  it("fails when npm's output is not JSON", () => {
    const res = runGate(project({ stdout: "<html>registry error</html>", exitCode: 1 }));
    expect(res.status).toBe(1);
    expect(res.stderr).toMatch(/not JSON/);
  });

  it("fails when npm exits with a code other than 0 or 1", () => {
    expect(runGate(project({ stdout: JSON.stringify(CLEAN), exitCode: 2 })).status).toBe(1);
  });

  it("fails when the audit examined zero packages", () => {
    const empty = { ...CLEAN, metadata: { ...CLEAN.metadata, dependencies: { total: 0 } } };
    const res = runGate(project({ stdout: JSON.stringify(empty), exitCode: 0 }));
    expect(res.status).toBe(1);
    expect(res.stderr).toMatch(/zero packages/);
  });

  it("fails when there is no lockfile", () => {
    expect(runGate(project({ stdout: JSON.stringify(CLEAN), exitCode: 0, lock: null })).status).toBe(1);
  });

  it("reads npm-shrinkwrap.json over package-lock.json, as npm audit does", () => {
    const res = runGate(project({ stdout: JSON.stringify(CLEAN), exitCode: 0, lock: LOCK, shrinkwrap: { lockfileVersion: 3 } }));
    expect(res.status).toBe(1);
    expect(res.stderr).toMatch(/npm-shrinkwrap\.json/);
  });

  it("asks npm to include dev dependencies, so an omit=dev setting can't hide them", () => {
    const p = project({ stdout: JSON.stringify(CLEAN), exitCode: 0 });
    expect(runGate(p).status).toBe(0);
    expect(fs.readFileSync(path.join(p.dir, "npm-args.txt"), "utf8").trim().split(" ")).toContain("--include=dev");
  });

  it("asks npm to audit the lockfile itself, so a package-lock=false setting can't swap in node_modules", () => {
    const p = project({ stdout: JSON.stringify(CLEAN), exitCode: 0 });
    expect(runGate(p).status).toBe(0);
    const args = fs.readFileSync(path.join(p.dir, "npm-args.txt"), "utf8").trim().split(" ");
    expect(args).toContain("--package-lock-only");
    expect(args).toContain("--package-lock=true");
  });

  // From the Codex review of PR 124: offline=true skips the advisory request entirely, and
  // omit=optional or omit=peer drop packages while the package count still looks complete.
  it("forces npm online and includes optional and peer dependencies", () => {
    const p = project({ stdout: JSON.stringify(CLEAN), exitCode: 0 });
    expect(runGate(p).status).toBe(0);
    const args = fs.readFileSync(path.join(p.dir, "npm-args.txt"), "utf8").trim().split(" ");
    expect(args).toEqual(expect.arrayContaining(["--offline=false", "--include=optional", "--include=peer"]));
  });
});
