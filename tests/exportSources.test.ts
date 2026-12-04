import { describe, expect, it, vi } from "vitest";
import { documentFromBlockNote } from "../electron/export/model.mjs";
import { createLoader } from "../electron/export/sources.mjs";
import { writeMarkdown } from "../electron/export/writers/markdown.mjs";

// WHAT: what each stored thing becomes before it is written (spec R2, R3, Design: Meetings).
const LINE = "🎙️ Recorded Dec 3, 2026, 7:00 PM · 52m 47s · summarized by gemma";
const FACTS = { startedAt: Date.UTC(2026, 11, 3, 19), durationSec: 3167, modelUsed: "gemma", recordedLine: LINE };
const HEADER = ["Recorded: Dec 3, 2026, 7:00 PM", "Duration: 52m 47s", "Summary by: gemma"];
const text = (value: string) => [{ type: "text", text: value, styles: {} }];
const blocks = (...items: object[]) => JSON.stringify(items);
const para = (content: string | object[], over = {}) => ({ type: "paragraph", content, ...over });

type Facts = { startedAt: number; durationSec?: number; modelUsed?: string; recordedLine?: string };
type Page = { title: string; content: string; kind: string; trashed: boolean };
type Meeting = Partial<Facts> & { title: string; pageId?: string; summary?: string; keyPoints?: string[]; decisions?: string[]; actionItems?: string[]; transcript?: string };
type Upload = { name: string; mime: string; size: number; url: string | null };
type Answers = { [query: string]: Facts | Page | Meeting | Upload | null };
const setup = (answers: Answers, body: string | Uint8Array<ArrayBuffer> = "") => {
  const fetchStored = vi.fn(async (_url: string) => new Response(body));
  return { fetchStored, ...createLoader(async (name: string) => answers[name] ?? null, { fetchStored, timeZone: "UTC" }) };
};
const page = (content: string) => ({ title: "Standup", content, kind: "doc", trashed: false });

describe("a meeting's notes page", () => {
  const load = (content: string, meeting: Facts | null = FACTS) =>
    setup({ "pages:get": page(content), "meetings:getByPage": meeting }).load({ kind: "page", id: "p1" });

  it("has the header once: the generated line is dropped, as saved by the app or by the editor", async () => {
    for (const first of [para(LINE), para(text(LINE), { id: "a", props: {}, children: [] })]) {
      const out = await load(blocks(first, para("Notes")));
      expect(out.header).toEqual(HEADER);
      expect(JSON.parse(out.content!)).toEqual([para("Notes")]);
    }
  });
  it("keeps a first block that is not exactly that line", async () => {
    const kept = [
      para(`${LINE}!`), para("🎙️ Recorded yesterday"), { type: "heading", content: LINE },
      para(LINE, { children: [para("mine")] }), para([...text(LINE), ...text(" and my note")]),
    ];
    for (const first of kept) expect(JSON.parse((await load(blocks(first))).content!)).toEqual([first]);
  });
  it("drops only the first block", async () => {
    expect(JSON.parse((await load(blocks(para("Mine"), para(LINE)))).content!)).toHaveLength(2);
  });
  it("leaves out a missing value", async () => {
    expect((await load(blocks(para("a")), { ...FACTS, durationSec: undefined, modelUsed: undefined })).header).toEqual(HEADER.slice(0, 1));
  });
  it("has no header when the page is not a meeting", async () => {
    expect((await load(blocks(para(LINE)), null)).header).toEqual([]);
  });
  it("leaves unreadable content for the model to refuse", async () => {
    expect((await load("{")).content).toBe("{");
  });
});

describe("a meeting", () => {
  const MEETING = {
    title: "Standup", pageId: "p1", ...FACTS, summary: "First.\n\nSecond.", keyPoints: ["k"], decisions: ["d"], actionItems: ["a"], transcript: "one\ntwo",
  };
  const load = (meeting: Meeting | null, notes: Page | null) =>
    setup({ "meetings:get": meeting, "pages:get": notes, "meetings:getByPage": FACTS }).load({ kind: "meeting", id: "m1" });

  it("with a notes page exports that page, edits included", async () => {
    const out = await load(MEETING, page(blocks(para(LINE), para("My edit"))));
    expect(out.header).toEqual(HEADER);
    expect(JSON.parse(out.content!)).toEqual([para("My edit")]);
  });
  it.each([["none", null], ["in the trash", { ...page("[]"), trashed: true }], ["turned into a database", { ...page("[]"), kind: "database" }]])(
    "whose notes page is %s exports its own fields", async (_, notes) => {
      const out = await load(MEETING, notes);
      expect(out.header).toEqual(HEADER);
      expect(writeMarkdown(documentFromBlockNote(out))).toBe(
        ["# Standup", HEADER.map((h) => `*${h}*`).join("  \n"), "## Summary", "First.", "Second.", "## Key points", "- k", "## Decisions", "- d", "## Action items", "- [ ] a", "## Transcript", "one two", ""].join("\n\n").replace(/\n\n$/, "\n"),
      );
    });
  it("keeps the whole transcript, past the notes page's 220 paragraphs", async () => {
    const transcript = Array.from({ length: 5000 }, (_, i) => `line ${i} ${"x".repeat(100)}`).join("\n");
    const out = await load({ title: "Long", transcript, startedAt: 0 }, null);
    const written = writeMarkdown(documentFromBlockNote(out));
    expect(written).toContain("line 0 ");
    expect(written).toContain("line 4999 ");
  });
  it("with nothing to export yet says so", async () => {
    await expect(load({ title: "New", startedAt: 0 }, null)).rejects.toThrow("no notes or transcript yet");
  });
  it("that is gone says so", async () => {
    await expect(load(null, null)).rejects.toThrow("could not be found");
  });
});

describe("an uploaded file", () => {
  const doc = (name: string, mime: string, body: string | Uint8Array<ArrayBuffer> = "", over = {}) =>
    setup({ "docs:get": { name, mime, size: 1, url: "http://127.0.0.1:3210/api/storage/1", ...over } }, body);
  const markdown = async (name: string, mime: string, body: string | Uint8Array<ArrayBuffer>) =>
    writeMarkdown(documentFromBlockNote(await doc(name, mime, body).load({ kind: "doc", id: "d1" })));

  it("of Markdown keeps its structure", async () => {
    expect(await markdown("Plan.md", "text/markdown", "# Top\n\n- one\n  - two\n\n**bold** [x](https://a.example/)\n"))
      .toBe("# Plan\n\n# Top\n\n- one\n  - two\n\n**bold** [x](<https://a.example/>)\n");
  });
  it("of Markdown is known by its name when its type is only text", async () => {
    expect(await markdown("a.markdown", "text/plain; charset=utf-8", "- one")).toBe("# a\n\n- one\n");
  });
  it("of plain text keeps its words and line breaks, and marks mean nothing", async () => {
    const out = await doc("log.txt", "text/plain", "﻿# not a heading\r\n  next\r\n\r\n\r\nlast").load({ kind: "doc", id: "d1" });
    expect(documentFromBlockNote(out).blocks).toMatchObject([
      { type: "paragraph", runs: [{ text: "# not a heading\n  next" }] }, { type: "paragraph", runs: [{ text: "last" }] },
    ]);
  });
  it.each([["a.json", "application/json"], ["a.csv", "text/csv"], ["a.py", "application/x-python"], ["a.html", "text/html"]])("of %s keeps its exact text", async (name, mime) => {
    const body = "{\n  \"a\": 1\n}\n";
    const out = documentFromBlockNote(await doc(name, mime, body).load({ kind: "doc", id: "d1" }));
    expect(out.blocks).toMatchObject([{ type: "codeBlock", text: body }]);
  });
  it.each([
    ["a.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"], ["a.pdf", "application/pdf"],
    ["a.svg", "image/svg+xml"], ["a.bin", "application/octet-stream"],
  ])("%s offers only the original, and is not read", async (name, mime) => {
    const { load, fetchStored } = doc(name, mime);
    await expect(load({ kind: "doc", id: "d1" })).rejects.toThrow("Only the original");
    expect(fetchStored).not.toHaveBeenCalled();
  });
  it("that is not really text is refused", async () => {
    for (const bytes of [Uint8Array.of(0xff, 0xfe, 0x41, 0), Uint8Array.of(65, 0, 66)])
      await expect(markdown("a.txt", "text/plain", bytes)).rejects.toThrow("is not readable as text");
  });
  it("over 25 MB is refused before it is all read", async () => {
    await expect(markdown("a.txt", "text/plain", new Uint8Array(25 * 1024 * 1024 + 1).fill(65))).rejects.toThrow("over 25 MB");
  });
  it("that is gone says so", async () => {
    await expect(setup({}).load({ kind: "doc", id: "d1" })).rejects.toThrow("could not be found");
    await expect(doc("a.txt", "text/plain", "", { url: null }).load({ kind: "doc", id: "d1" })).rejects.toThrow("no longer stored");
  });
  it("that cannot be fetched says so", async () => {
    const refused = doc("a.txt", "text/plain");
    refused.fetchStored.mockRejectedValueOnce(new TypeError("fetch failed"));
    await expect(refused.load({ kind: "doc", id: "d1" })).rejects.toThrow("could not be read from Geekspace's storage");
    refused.fetchStored.mockResolvedValueOnce(new Response("", { status: 404 }));
    await expect(refused.load({ kind: "doc", id: "d1" })).rejects.toThrow("HTTP 404");
  });
  it("gives its original by name and bytes, whatever kind it is", async () => {
    const bytes = Uint8Array.of(0, 255, 1);
    const original = await doc("a.docx", "application/pdf", bytes).original("d1");
    expect(original.name).toBe("a.docx");
    const chunks: Uint8Array[] = [];
    for await (const chunk of await original.open()) chunks.push(chunk);
    expect(Buffer.concat(chunks)).toEqual(Buffer.from(bytes));
  });
});
