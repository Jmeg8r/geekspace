import { execFile } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createImageDecoder } from "../electron/export/imageDecoder.mjs";

// WHAT: every picture is test-drawn in a locked hidden window before it counts as a picture.
interface WindowOptions { show: boolean; webPreferences: { session: object; sandbox: boolean; contextIsolation: boolean; nodeIntegration: boolean } }
type RequestRule = (details: { url: string }, answer: (a: { cancel: boolean }) => void) => void;
interface Seen { options?: WindowOptions; request?: RequestRule; made: object[]; destroyed: number; scripts: string[]; partitions: string[] }

function standIn(run: () => Promise<boolean>) {
  const seen: Seen = { made: [], destroyed: 0, scripts: [], partitions: [] };
  const ses = { webRequest: { onBeforeRequest: (fn: RequestRule) => { seen.request = fn; } }, setPermissionRequestHandler: () => {}, setPermissionCheckHandler: () => {} };
  class BrowserWindow {
    webContents = { on: () => {}, setWindowOpenHandler: () => {}, executeJavaScript: (code: string) => { seen.scripts.push(code); return run(); } };
    private gone = false;
    constructor(options: WindowOptions) { seen.options = options; seen.made.push(this); }
    async loadURL() {}
    isDestroyed() { return this.gone; }
    destroy() { this.gone = true; seen.destroyed += 1; }
  }
  return { seen, deps: { BrowserWindow, session: { fromPartition: (n: string) => { seen.partitions.push(n); return ses; } }, timeoutMs: 5000 } };
}
const bytes = Buffer.from("x");

describe("the picture checker", () => {
  it("is locked down, allows no request, and closes its window every time", async () => {
    const s = standIn(async () => true);
    const decoder = createImageDecoder(s.deps);
    expect([await decoder.canDecode("png", bytes), await decoder.canDecode("gif", bytes)]).toEqual([true, true]);
    expect(s.seen.options).toMatchObject({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
    expect(s.seen.partitions).toEqual(["gs-image"]);
    for (const url of ["https://example.com/", "http://127.0.0.1:3210/", "file:///etc/passwd"]) {
      let answer: { cancel: boolean } | undefined;
      s.seen.request?.({ url }, (a) => { answer = a; });
      expect(answer).toEqual({ cancel: true });
    }
    expect(s.seen.destroyed).toBe(2);
    expect(decoder.isDecoderWindow(s.seen.made[0])).toBe(true);
    expect(decoder.isDecoderWindow({})).toBe(false);
  });
  it("says no when drawing fails or takes too long, and still closes", async () => {
    const failed = standIn(() => Promise.reject(new Error("bad")));
    expect(await createImageDecoder(failed.deps).canDecode("png", bytes)).toBe(false);
    const stuck = standIn(() => new Promise(() => {}));
    expect(await createImageDecoder({ ...stuck.deps, timeoutMs: 20 }).canDecode("png", bytes)).toBe(false);
    expect([failed.seen.destroyed, stuck.seen.destroyed]).toEqual([1, 1]);
  });
  it("refuses a kind it does not know, without opening a window", async () => {
    const s = standIn(async () => true);
    expect(await createImageDecoder(s.deps).canDecode("svg+xml", bytes)).toBe(false);
    expect(s.seen.made).toEqual([]);
  });
});

const noElectron = process.env.ELECTRON_SKIP_BINARY_DOWNLOAD === "1";
describe.skipIf(noElectron)("real drawing", () => {
  it("accepts whole pictures and refuses ones with nothing to draw", async () => {
    const good = {
      png: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      gif: "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
      webp: "UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA",
    };
    const bad = {
      png: Buffer.from(good.png, "base64").subarray(0, 40).toString("base64"),
      gif: Buffer.concat([Buffer.from("GIF89a"), Buffer.from([1, 0, 1, 0, 0, 0, 0, 0x3b])]).toString("base64"),
      webp: Buffer.concat([Buffer.from("RIFF\x16\0\0\0WEBPVP8X"), Buffer.alloc(14)]).toString("base64"),
    };
    const jobs = [good, bad].flatMap((set) => Object.entries(set).map(([type, base64]) => ({ kind: "decode", type, base64 })));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geekspace-decode-"));
    try {
      fs.writeFileSync(path.join(dir, "jobs.json"), JSON.stringify(jobs));
      const env = { ...process.env };
      delete env.ELECTRON_RUN_AS_NODE;
      const electron = String(createRequire(import.meta.url)("electron"));
      await new Promise<void>((resolve, reject) =>
        execFile(electron, [path.resolve("tests/exportPdfProbe.mjs"), path.join(dir, "jobs.json"), dir], { env, timeout: 60_000 }, (err) => (err ? reject(err) : resolve())));
      const results: { warnings: string[]; windowsLeft: number }[] = JSON.parse(fs.readFileSync(path.join(dir, "result.json"), "utf8"));
      expect(results.map((r) => r.warnings[0])).toEqual(["true", "true", "true", "false", "false", "false"]);
      expect(results.every((r) => r.windowsLeft === 0)).toBe(true);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }, 90_000);
});
