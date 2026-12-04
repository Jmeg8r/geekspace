import { execFile } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { documentFromBlockNote } from "../electron/export/model.mjs";
import { createPdfWriter, fitToPage } from "../electron/export/writers/pdf.mjs";
import { ALL_BLOCKS } from "./exportFixture";

// WHAT: PDF export (spec R2, R4, R10). The first part uses a stand-in window and runs everywhere;
// the second makes real PDFs in Electron.
const make = (blocks: object[], title = "My page", header: string[] = []) => documentFromBlockNote({ title, header, content: JSON.stringify(blocks) });
const table = (columns: number) => ({ type: "table", content: { type: "tableContent", rows: [{ cells: Array.from({ length: columns }, (_, i) => `c${i}`) }] } });
const nest = (levels: number, inner: object[]): object[] => JSON.parse('[{"type":"paragraph","content":"p","children":'.repeat(levels) + JSON.stringify(inner) + "}]".repeat(levels));

type Listener = () => void;
type RequestRule = (details: { url: string }, answer: (a: { cancel: boolean }) => void) => void;
type PermissionRule = (contents: null, permission: string, answer: (ok: boolean) => void) => void;
interface WindowOptions { show: boolean; webPreferences: { javascript: boolean; sandbox: boolean; contextIsolation: boolean; nodeIntegration: boolean; session: object } }
type PageHandler = () => Response;
interface PrintOptions { pageSize: string; printBackground: boolean }
interface Seen { options?: WindowOptions; partitions: string[]; destroyed: number; handlers: number; page?: PageHandler; allow?: PermissionRule; request?: RequestRule; print?: PrintOptions }
function standIn(behavior: { print?: () => Promise<Buffer>; load?: () => Promise<void> } = {}) {
  const seen: Seen = { partitions: [], destroyed: 0, handlers: 0 };
  const listeners = new Map<string, Listener>();
  const ses = {
    protocol: { handle: (_scheme: string, fn: PageHandler) => { seen.handlers += 1; seen.page = fn; } },
    webRequest: { onBeforeRequest: (fn: RequestRule) => { seen.request = fn; } },
    setPermissionRequestHandler: (fn: PermissionRule) => { seen.allow = fn; },
    setPermissionCheckHandler: () => {},
  };
  class BrowserWindow {
    webContents = {
      on: (name: string, fn: Listener) => listeners.set(name, fn),
      setWindowOpenHandler: () => {},
      printToPDF: (options: PrintOptions) => { seen.print = options; return (behavior.print ?? (async () => Buffer.from("%PDF")))(); },
    };
    constructor(options: WindowOptions) { seen.options = options; }
    loadURL() { return (behavior.load ?? (async () => {}))(); }
    private gone = false;
    isDestroyed() { return this.gone; }
    destroy() { this.gone = true; seen.destroyed += 1; }
  }
  const session = { fromPartition: (name: string) => { seen.partitions.push(name); return ses; } };
  return { seen, listeners, ses, deps: { BrowserWindow, session, timeoutMs: 5000 } };
}

describe("the hidden window", () => {
  it("is locked down, in memory only, and always closed", async () => {
    const s = standIn();
    const writer = createPdfWriter(s.deps);
    await writer.writePdf(make([]));
    await writer.writePdf(make([]));
    expect(s.seen.options).toMatchObject({ show: false, webPreferences: { javascript: false, sandbox: true, contextIsolation: true, nodeIntegration: false, session: s.ses } });
    expect(s.seen.partitions).toHaveLength(1);
    expect(s.seen.partitions[0].startsWith("persist:")).toBe(false);
    expect(s.seen.destroyed).toBe(2);
    expect(s.seen.print).toMatchObject({ pageSize: "Letter", printBackground: true });
  });

  it("refuses every request but its own page, and every permission", async () => {
    const s = standIn();
    await createPdfWriter(s.deps).writePdf(make([]));
    const ask = (url: string) => {
      let answer: { cancel: boolean } | undefined;
      s.seen.request?.({ url }, (a) => { answer = a; });
      return answer;
    };
    for (const url of ["https://example.com/", "http://127.0.0.1:3210/api", "file:///etc/passwd", "gs-pdf://page/other"]) expect(ask(url)).toEqual({ cancel: true });
    expect(ask("gs-pdf://page/")).toEqual({ cancel: false });
    let granted: boolean | undefined;
    s.seen.allow?.(null, "media", (ok) => { granted = ok; });
    expect(granted).toBe(false);
  });

  it("keeps one session and no text after any number of PDFs, even failed ones", async () => {
    let fail = false;
    const during: string[] = [];
    const s = standIn({ print: async () => {
      during.push(await (s.seen.page?.() ?? new Response("")).text());
      if (fail) throw new Error("no print");
      return Buffer.from("%PDF");
    } });
    const writer = createPdfWriter(s.deps);
    for (let i = 0; i < 5; i++) await writer.printHtml(`secret ${i}`);
    fail = true;
    await expect(writer.printHtml("secret 5")).rejects.toThrow("no print");
    expect(during).toEqual(Array.from({ length: 6 }, (_, i) => `secret ${i}`));
    expect([s.seen.partitions.length, s.seen.handlers]).toEqual([1, 1]);
    expect(await (s.seen.page?.() ?? new Response("missing")).text()).toBe("");
  });

  it("makes one PDF at a time, each with its own text, and carries on after a failure", async () => {
    let open = 0;
    let most = 0;
    const s = standIn({ print: async () => {
      open += 1;
      most = Math.max(most, open);
      const html = await (s.seen.page?.() ?? new Response("")).text();
      await new Promise((resolve) => setTimeout(resolve, 5));
      open -= 1;
      if (html === "bad") throw new Error("no print");
      return Buffer.from(html);
    } });
    const writer = createPdfWriter(s.deps);
    const results = await Promise.allSettled(["a", "bad", "c"].map((html) => writer.printHtml(html)));
    expect(results.map((r) => (r.status === "fulfilled" ? r.value.toString() : "failed"))).toEqual(["a", "failed", "c"]);
    expect(most).toBe(1);
  });

  it("closes the window when loading or printing fails, and passes the reason on", async () => {
    for (const behavior of [{ load: () => Promise.reject(new Error("no load")) }, { print: () => Promise.reject(new Error("no print")) }]) {
      const s = standIn(behavior);
      await expect(createPdfWriter(s.deps).writePdf(make([]))).rejects.toThrow(/no (load|print)/);
      expect(s.seen.destroyed).toBe(1);
    }
  });

  it("gives up when nothing happens or the page crashes", async () => {
    const stuck = standIn({ print: () => new Promise(() => {}) });
    await expect(createPdfWriter({ ...stuck.deps, timeoutMs: 50 }).writePdf(make([]))).rejects.toThrow("took too long");
    expect(stuck.seen.destroyed).toBe(1);
    const crashed = standIn({ load: () => new Promise(() => {}) });
    const pending = createPdfWriter(crashed.deps).writePdf(make([]));
    await Promise.resolve();
    crashed.listeners.get("render-process-gone")?.();
    await expect(pending).rejects.toThrow("stopped working");
    expect(crashed.seen.destroyed).toBe(1);
  });

  it("knows its own window while it is open", async () => {
    const s = standIn();
    const windows: object[] = [];
    class Tracked extends s.deps.BrowserWindow { constructor(o: WindowOptions) { super(o); windows.push(this); } }
    const writer = createPdfWriter({ ...s.deps, BrowserWindow: Tracked });
    await writer.writePdf(make([]));
    expect(windows).toHaveLength(1);
    expect(writer.isPdfWindow(windows[0])).toBe(true);
    expect(writer.isPdfWindow({})).toBe(false);
  });
});

describe("fitting the page", () => {
  it("turns a table over 24 columns into lines, with a warning", () => {
    expect(fitToPage(make([table(24)])).warnings).toEqual([]);
    const over = fitToPage(make([table(25)]));
    expect(over.blocks.map((b) => b.type)).toEqual(["paragraph"]);
    expect(over.warnings).toEqual(["A table too wide for the page was exported as lines of text."]);
  });
  it("allows 11 columns at 8 levels deep", () => {
    expect(fitToPage(make(nest(8, [table(11)]))).warnings).toEqual([]);
    expect(fitToPage(make(nest(8, [table(12)]))).warnings).toHaveLength(1);
  });
  it("flattens nesting past 9 levels, with a warning", () => {
    expect(fitToPage(make(nest(8, [{ type: "paragraph", content: "x" }]))).warnings).toEqual([]);
    const deep = fitToPage(make(nest(9, [{ type: "paragraph", content: "x" }])));
    expect(deep.warnings).toEqual(["Items nested more than 9 levels deep were exported at level 9."]);
    expect(JSON.stringify(deep.blocks)).toContain('"x"');
  });
  it("keeps earlier warnings and leaves the document it was given alone", () => {
    const doc = make([{ type: "image", props: { url: "http://127.0.0.1:3210/api/storage/1" } }, table(25)]);
    const before = JSON.stringify(doc);
    expect(fitToPage(doc).warnings).toHaveLength(2);
    expect(JSON.stringify(doc)).toBe(before);
  });
});

// CI sets this and has no Electron. Anywhere else a missing Electron is a failure, not a skip.
const noElectron = process.env.ELECTRON_SKIP_BINARY_DOWNLOAD === "1";
const RUN_MS = 90_000;
const WORLD = "中文 简体 繁體 日本語 한국어 ⋯";

describe.skipIf(noElectron)("real PDFs", () => {
  let dir: string;
  let hits: string[] = [];
  let server: http.Server;
  let results: { warnings?: string[]; error?: string; windowsLeft: number }[];
  const pages = async (i: number) => {
    const pdf = await getDocument({ data: new Uint8Array(fs.readFileSync(path.join(dir, `${i}.pdf`))) }).promise;
    const out = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const items = (await page.getTextContent()).items.filter((t) => "str" in t);
      const links = (await page.getAnnotations()).flatMap((a) => (a.url ? [String(a.url)] : []));
      out.push({ items, text: items.map((t) => t.str).join(""), links, size: page.getViewport({ scale: 1 }) });
    }
    return { out, info: (await pdf.getMetadata()).info };
  };
  const hostile = () => `<!doctype html><body>Visible<img src="http://127.0.0.1:${port}/img"><link rel=stylesheet href="http://127.0.0.1:${port}/css"><iframe src="http://127.0.0.1:${port}/frame"></iframe><script>document.body.append("SCRIPTRAN");fetch("http://127.0.0.1:${port}/fetch")</script></body>`;
  let port: number;

  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "geekspace-pdf-"));
    server = http.createServer((req, res) => { hits.push(String(req.url)); res.end("x"); });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    // SAFETY: a server listening on a TCP host always reports an AddressInfo.
    port = (server.address() as AddressInfo).port;
    const long = Array.from({ length: 200 }, (_, i) => ({ type: "paragraph", content: `line ${i}` }));
    const wideWord = [{ type: "paragraph", content: "w".repeat(3000) }, { type: "codeBlock", content: "k".repeat(3000) }, table(24), ...nest(8, [table(11)])];
    const jobs = [
      { kind: "doc", doc: make(ALL_BLOCKS, "Sample 😀", ["Recorded: Dec 3, 2026"]) },
      { kind: "doc", doc: make(long) },
      { kind: "doc", doc: make(wideWord) },
      { kind: "html", html: hostile() },
      { kind: "doc", doc: make([{ type: "paragraph", content: WORLD }]) },
    ];
    const run = (list: object[]) => {
      fs.writeFileSync(path.join(dir, "jobs.json"), JSON.stringify(list));
      const electron = String(createRequire(import.meta.url)("electron"));
      const env = { ...process.env };
      delete env.ELECTRON_RUN_AS_NODE;
      return new Promise<void>((resolve, reject) =>
        execFile(electron, [path.resolve("tests/exportPdfProbe.mjs"), path.join(dir, "jobs.json"), dir], { env, timeout: RUN_MS }, (err) => (err ? reject(err) : resolve())));
    };
    await run(jobs);
    results = JSON.parse(fs.readFileSync(path.join(dir, "result.json"), "utf8"));
  }, RUN_MS);

  afterAll(() => {
    server?.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("made all five, and left no window open", () => {
    expect(results.map((r) => [r.error, r.windowsLeft])).toEqual([[undefined, 0], [undefined, 0], [undefined, 0], [undefined, 0], [undefined, 0]]);
  });

  // The system's own fallback font for these prints as blank space, and copies out as nothing.
  it("prints Chinese, Japanese and the midline ellipsis as the same characters", async () => {
    const { out } = await pages(4);
    expect(out.map((p) => p.text).join("")).toContain(WORLD);
  });

  it("holds every visible word, the emoji, the title and the links", async () => {
    const { out, info } = await pages(0);
    const text = out.map((p) => p.text).join("").replace(/\s+/g, "");
    for (const part of ["Sample😀", "Recorded:Dec3,2026", "Sectiontwo", "bold", "Bulletnested", "Numberthree", "☑Doneitem", "☐Openitem", "Quoted", "consta=1;", "HeadA", "a|b", "pic.png", "bundle.zip"]) expect(text).toContain(part);
    expect(Object(info).Title).toBe("Sample 😀");
    expect(out.flatMap((p) => p.links)).toContain("https://example.com/a");
  });

  it("breaks 200 lines over US Letter pages, each line once", async () => {
    const { out } = await pages(1);
    expect(out.length).toBeGreaterThanOrEqual(5);
    expect(out.length).toBeLessThanOrEqual(15);
    for (const p of out) expect([Math.round(p.size.width), Math.round(p.size.height)]).toEqual([612, 792]);
    const lines = out.flatMap((p) => p.items.map((t) => t.str)).filter((s) => s.startsWith("line "));
    expect(new Set(lines).size).toBe(200);
    expect(lines).toHaveLength(200);
  });

  it("keeps long words and the widest tables on the page", async () => {
    const { out } = await pages(2);
    const items = out.flatMap((p) => p.items);
    expect(items.length).toBeGreaterThan(30);
    for (const t of items) {
      expect(t.transform[4]).toBeGreaterThanOrEqual(71);
      expect(t.transform[4] + t.width).toBeLessThanOrEqual(541);
    }
    const all = items.map((t) => t.str).join("");
    expect(all.match(/w/g)).toHaveLength(3000);
    expect(all.match(/k/g)).toHaveLength(3000);
  });

  it("runs no script and reaches no network, unlike an ordinary window", async () => {
    const { out } = await pages(3);
    expect(out[0].text).toContain("Visible");
    expect(out.map((p) => p.text).join("")).not.toContain("SCRIPTRAN");
    expect(hits).toEqual([]);
    fs.writeFileSync(path.join(dir, "jobs.json"), JSON.stringify([{ kind: "control", html: hostile() }]));
    const electron = String(createRequire(import.meta.url)("electron"));
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    await new Promise<void>((resolve, reject) =>
      execFile(electron, [path.resolve("tests/exportPdfProbe.mjs"), path.join(dir, "jobs.json"), dir], { env, timeout: RUN_MS }, (err) => (err ? reject(err) : resolve())));
    expect(hits).toContain("/img");
    hits = [];
  }, RUN_MS);
});
