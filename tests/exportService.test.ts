import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createExportService, type ExportRequest, type StoredDocument } from "../electron/export/service.mjs";

// WHAT: the desktop side of Share: reading, the Save dialog, writing safely, and ids not paths.
let dir: string;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "geekspace-export-")); });
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const para = (text: string) => JSON.stringify([{ type: "paragraph", content: text }]);
type Original = { name: string; open: () => Promise<AsyncIterable<Uint8Array>> };
function setup(over: { doc?: StoredDocument | null; choose?: string | null; platform?: NodeJS.Platform; rename?: typeof fs.promises.rename; link?: typeof fs.promises.link; original?: Original } = {}) {
  const doc = over.doc === undefined ? { title: "My: page", content: para("hello") } : over.doc;
  const choose = over.choose === undefined ? path.join(dir, "out.md") : over.choose;
  const calls = { load: [] as { kind: string; id?: string }[], dialog: [] as { defaultPath: string }[], shown: [] as string[], shared: [] as string[][] };
  const service = createExportService({
    load: async (source) => { calls.load.push(source); if (!doc) throw new Error("This document could not be found."); return doc; },
    original: async () => { if (!over.original) throw new Error("No original."); return over.original; },
    chooseFile: async (options) => { calls.dialog.push(options); return choose; },
    showInFolder: (file) => calls.shown.push(file),
    shareFile: (file) => calls.shared.push([file]),
    writePdf: async () => ({ data: Buffer.from("%PDF"), warnings: ["pdf warning"] }),
    addImages: async (d) => d,
    platform: over.platform ?? "darwin",
    ...(over.rename && { rename: over.rename }),
    ...(over.link && { link: over.link }),
  });
  return { service, calls };
}
const ask = (over: Partial<ExportRequest> = {}): ExportRequest => ({ kind: "page", id: "p1", format: "md", ...over });

describe("saving", () => {
  it("writes the file, readable only by its owner, and leaves nothing else behind", async () => {
    const { service, calls } = setup();
    const result = await service.exportDocument(ask());
    expect(result).toMatchObject({ status: "saved", fileName: "out.md", warnings: [] });
    expect(fs.readFileSync(path.join(dir, "out.md"), "utf8")).toBe("# My: page\n\nhello\n");
    if (process.platform !== "win32") expect(fs.statSync(path.join(dir, "out.md")).mode & 0o777).toBe(0o600);
    expect(fs.readdirSync(dir)).toEqual(["out.md"]);
    expect(calls.dialog[0].defaultPath).toBe("My page.md");
    expect(calls.load).toEqual([{ kind: "page", id: "p1" }]);
  });

  it("makes all five formats", async () => {
    const starts = { md: "# My", html: "<!doctype html>", txt: "My: page", docx: "PK", pdf: "%PDF" } as const;
    for (const format of ["md", "html", "txt", "docx", "pdf"] as const) {
      const file = path.join(dir, `f.${format}`);
      const result = await setup({ choose: file }).service.exportDocument(ask({ format }));
      expect(fs.readFileSync(file, "utf8").startsWith(starts[format])).toBe(true);
      expect(result).toMatchObject({ status: "saved", warnings: format === "pdf" ? ["pdf warning"] : [] });
    }
  });

  it("treats Cancel as an answer, not an error, and writes nothing", async () => {
    expect(await setup({ choose: null }).service.exportDocument(ask())).toEqual({ status: "cancelled" });
    expect(fs.readdirSync(dir)).toEqual([]);
  });

  it("uses the title on screen when one is given, up to 1000 characters", async () => {
    const { service } = setup();
    await service.exportDocument(ask({ title: "Newer" }));
    expect(fs.readFileSync(path.join(dir, "out.md"), "utf8")).toContain("# Newer\n");
    await expect(service.exportDocument(ask({ title: "x".repeat(1001) }))).rejects.toThrow("Invalid export request");
  });

  it("replaces a file the Save dialog agreed to replace", async () => {
    fs.writeFileSync(path.join(dir, "out.md"), "old");
    await setup().service.exportDocument(ask());
    expect(fs.readFileSync(path.join(dir, "out.md"), "utf8")).toContain("hello");
  });

  it("adds a missing extension, and then never replaces a file nobody was asked about", async () => {
    const choose = path.join(dir, "notes");
    await setup({ choose }).service.exportDocument(ask());
    expect(fs.readdirSync(dir)).toEqual(["notes.md"]);
    await expect(setup({ choose, doc: { title: "T", content: para("second") } }).service.exportDocument(ask())).rejects.toThrow("already exists");
    expect(fs.readFileSync(path.join(dir, "notes.md"), "utf8")).toContain("hello");
    expect(fs.readdirSync(dir)).toEqual(["notes.md"]);
  });

  it("puts a new file in place in one step, and copies only where that is not possible", async () => {
    const choose = path.join(dir, "notes");
    const steps: string[] = [];
    const link: typeof fs.promises.link = async (from, to) => { steps.push(fs.readFileSync(from, "utf8")); return fs.promises.link(from, to); };
    await setup({ choose, link }).service.exportDocument(ask());
    expect(steps).toEqual(["# My: page\n\nhello\n"]);
    const noLinks: typeof fs.promises.link = async () => { throw Object.assign(new Error("no links"), { code: "ENOTSUP" }); };
    const other = path.join(dir, "other");
    await setup({ choose: other, link: noLinks }).service.exportDocument(ask());
    await expect(setup({ choose: other, link: noLinks }).service.exportDocument(ask())).rejects.toThrow("already exists");
    expect(fs.readdirSync(dir).sort()).toEqual(["notes.md", "other.md"]);
  });

  it("keeps the old file and removes its own when writing fails", async () => {
    fs.writeFileSync(path.join(dir, "out.md"), "old");
    const { service } = setup({ rename: async () => { throw new Error("disk full"); } });
    await expect(service.exportDocument(ask())).rejects.toThrow("disk full");
    expect(fs.readdirSync(dir)).toEqual(["out.md"]);
    expect(fs.readFileSync(path.join(dir, "out.md"), "utf8")).toBe("old");
  });

  it("stops before the dialog when the document is missing or unreadable", async () => {
    for (const doc of [null, { title: "T", content: "{" }]) {
      const { service, calls } = setup({ doc });
      await expect(service.exportDocument(ask())).rejects.toThrow(/could not be found|cannot be read/);
      expect(calls.dialog).toEqual([]);
    }
  });

  it("refuses a request that is not one of its own", async () => {
    const { service, calls } = setup();
    for (const bad of [{ kind: "file" }, { id: "" }, { id: "x".repeat(65) }, { id: "../x" }, { format: "exe" }, { format: "original" }, { kind: "knowledge" }, { id: undefined }, { kind: "day", id: "p1" }, { kind: "day", id: "2026-11-02", screens: "yes" }, { kind: "day", id: "2026-11-02", format: "original" }, { screens: true }])
      // @ts-expect-error deliberately wrong shapes, as a hostile page could send
      await expect(service.exportDocument(ask(bad))).rejects.toThrow("Invalid export request");
    expect(calls.load).toEqual([]);
  });

  it("says pictures are left out of Markdown and text, once", async () => {
    const content = JSON.stringify([{ type: "image", props: { url: "http://127.0.0.1:3210/api/storage/1", name: "a" } }]);
    for (const format of ["md", "txt"] as const) {
      const result = await setup({ doc: { title: "T", content }, choose: path.join(dir, `o.${format}`) }).service.exportDocument(ask({ format }));
      expect(result).toMatchObject({ warnings: ["Pictures are not included in Markdown or text files."] });
    }
  });
});

describe("after saving", () => {
  it("opens and shares by id, and refuses anything it did not make", async () => {
    const { service, calls } = setup();
    const saved = await service.exportDocument(ask());
    if (saved.status !== "saved") throw new Error("not saved");
    service.reveal({ exportId: saved.exportId });
    service.share({ exportId: saved.exportId });
    expect([calls.shown, calls.shared]).toEqual([[path.join(dir, "out.md")], [[path.join(dir, "out.md")]]]);
    for (const exportId of ["", "/etc/passwd", path.join(dir, "out.md")]) {
      expect(() => service.reveal({ exportId })).toThrow("no longer available");
      expect(() => service.share({ exportId })).toThrow("no longer available");
    }
  });

  it("has no share sheet off macOS", async () => {
    const { service, calls } = setup({ platform: "win32" });
    const saved = await service.exportDocument(ask());
    if (saved.status !== "saved") throw new Error("not saved");
    expect(saved.canShare).toBe(false);
    expect(() => service.share({ exportId: saved.exportId })).toThrow("only on macOS");
    expect(calls.shared).toEqual([]);
  });

  it("remembers the last 100 exports", async () => {
    const { service } = setup();
    const ids: string[] = [];
    for (let i = 0; i < 101; i++) {
      const saved = await service.exportDocument(ask());
      if (saved.status === "saved") ids.push(saved.exportId);
    }
    expect(() => service.reveal({ exportId: ids[0] })).toThrow("no longer available");
    expect(() => service.reveal({ exportId: ids[1] })).not.toThrow();
  });
});

describe("an upload's original", () => {
  const bytes = Uint8Array.of(0, 255, 7);
  const asked = ask({ kind: "doc", format: "original" });
  const from = (open: Original["open"], name = "a: b.PDF") => ({ name, open });
  const whole = from(async () => (async function* () { yield bytes; })());

  it("is copied byte for byte, under its own name, without being converted", async () => {
    const { service, calls } = setup({ choose: path.join(dir, "kept.PDF"), original: whole });
    expect(await service.exportDocument(asked)).toMatchObject({ status: "saved", fileName: "kept.PDF", warnings: [] });
    expect(fs.readFileSync(path.join(dir, "kept.PDF"))).toEqual(Buffer.from(bytes));
    expect(calls.dialog).toEqual([{ defaultPath: "a b.PDF", format: "original", extension: "pdf" }]);
    expect(calls.load).toEqual([]);
  });
  it("keeps its extension, and never replaces a file the dialog did not ask about", async () => {
    const { service } = setup({ choose: path.join(dir, "kept"), original: whole });
    expect(await service.exportDocument(asked)).toMatchObject({ fileName: "kept.pdf" });
    await expect(service.exportDocument(asked)).rejects.toThrow("already exists");
  });
  it("is not opened on Cancel", async () => {
    const open = vi.fn();
    expect(await setup({ choose: null, original: from(open) }).service.exportDocument(asked)).toEqual({ status: "cancelled" });
    expect(open).not.toHaveBeenCalled();
  });
  it("cut off part way leaves no file", async () => {
    const broken = from(async () => (async function* () { yield bytes; throw new Error("connection lost"); })());
    await expect(setup({ choose: path.join(dir, "kept.pdf"), original: broken }).service.exportDocument(asked)).rejects.toThrow("connection lost");
    expect(fs.readdirSync(dir)).toEqual([]);
  });
  it("without an extension gets none", async () => {
    const { service } = setup({ choose: path.join(dir, "Makefile"), original: from(whole.open, "Makefile") });
    expect(await service.exportDocument(asked)).toMatchObject({ fileName: "Makefile" });
  });
});

describe("a Knowledge answer", () => {
  it("is written from what the page sent, without reading the database", async () => {
    const { service, calls } = setup();
    const knowledge = { answer: { question: "Why?", text: "Because" }, found: null };
    await service.exportDocument({ kind: "knowledge", knowledge, format: "md" });
    expect(fs.readFileSync(path.join(dir, "out.md"), "utf8")).toBe("# Why?\n\n## Answer\n\nBecause\n");
    expect(calls.load).toEqual([]);
  });
});

describe("loading from Convex", () => {
  it("reads a page and a row, and refuses trash, databases and missing ones", async () => {
    const { createLoader } = await import("../electron/export/sources.mjs");
    const query = vi.fn();
    const { load } = createLoader(query, { fetchStored: vi.fn() });
    query.mockResolvedValueOnce({ title: "P", content: "[]", kind: "doc", trashed: false }).mockResolvedValueOnce(null);
    expect(await load({ kind: "page", id: "p" })).toEqual({ title: "P", content: "[]", header: [] });
    expect(query.mock.calls).toEqual([["pages:get", { pageId: "p" }], ["meetings:getByPage", { pageId: "p" }]]);
    query.mockResolvedValueOnce({ row: { title: "R", content: undefined } });
    expect(await load({ kind: "row", id: "r" })).toEqual({ title: "R", content: undefined });
    for (const missing of [null, { title: "P", kind: "doc", trashed: true }, { title: "P", kind: "database", trashed: false }]) {
      query.mockResolvedValueOnce(missing);
      await expect(load({ kind: "page", id: "p" })).rejects.toThrow(/could not be found|database cannot be exported/);
    }
    query.mockResolvedValueOnce(null);
    await expect(load({ kind: "row", id: "r" })).rejects.toThrow("could not be found");
  });
});
