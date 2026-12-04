// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { convexTest } from "convex-test";
import { makeFunctionReference } from "convex/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import schema from "../convex/schema";
import { ShareMenu } from "../src/components/common/ShareMenu";
import type { ExportRequest } from "../electron/export/service.mjs";
import { createLoader } from "../electron/export/sources.mjs";
import { documentFromBlockNote } from "../electron/export/model.mjs";
import { writeText } from "../electron/export/writers/text.mjs";

// WHAT: exporting one day of the Day Recorder (spec R9): everything said, past the screen's 500
// rows; screenshot text only when ticked; never a picture; and a notice that the copy stays.
const modules = import.meta.glob("../convex/**/*.ts");
const DAY = "2026-11-02";
const at = (hour: number, minute = 0) => new Date(2026, 10, 2, hour, minute).getTime();
const MINUTE = 60_000;

function setup() {
  const t = convexTest(schema, modules);
  const asked: string[] = [];
  const query = (name: string, args: { [key: string]: string | number | object }) => {
    asked.push(name);
    return t.query(makeFunctionReference<"query">(name), args);
  };
  const { load } = createLoader(query, { fetchStored: vi.fn() });
  const said = (start: number, text: string) =>
    t.run(async (ctx) => {
      const segmentId = await ctx.db.insert("captureSegments", { day: DAY, kind: "mic", path: `${DAY}/a`, start, end: start + MINUTE, status: "transcribed" });
      await ctx.db.insert("transcripts", { segmentId, start, end: start + MINUTE, text });
      return segmentId;
    });
  const screen = (takenAt: number, ocrText: string, over = {}) => t.run((ctx) => ctx.db.insert("screenshots", { day: DAY, path: `${DAY}/shot.png`, takenAt, ocrText, ...over }));
  const write = async (over: { screens?: boolean; id?: string } = {}) => writeText(documentFromBlockNote(await load({ kind: "day", id: DAY, ...over })));
  return { t, asked, said, screen, write };
}

describe("exporting a day", () => {
  it("has all 501 transcripts, past the screen's 500, in order and once each", async () => {
    const { said, write } = setup();
    for (let i = 500; i >= 0; i -= 1) await said(at(0, i), `said number ${i}.`);
    const found = [...(await write()).matchAll(/said number (\d+)\./g)].map((m) => Number(m[1]));
    expect(found).toEqual(Array.from({ length: 501 }, (_, i) => i));
  });

  it("has every screenshot's text past 500 too, when asked for", async () => {
    const { screen, write } = setup();
    for (let i = 0; i < 501; i += 1) await screen(at(0, i), `screen number ${i}.`);
    expect([...(await write({ screens: true })).matchAll(/screen number \d+\./g)]).toHaveLength(501);
  });

  it("leaves screenshot text out, and does not even read it, unless it is asked for", async () => {
    const { asked, said, screen, write } = setup();
    await said(at(9), "hello");
    await screen(at(9), "secret screen");
    for (const over of [{}, { screens: false }]) expect(await write(over)).not.toContain("secret screen");
    expect(asked).not.toContain("assistant:dayScreens");
    expect(await write({ screens: true })).toContain("secret screen");
  });

  it("never has a picture or its path, even with screenshot text", async () => {
    const { screen, write } = setup();
    await screen(at(9, 5), "words", { appBundleId: "com.example.app", purgedAt: 1 });
    const text = await write({ screens: true });
    expect(text).toContain("com.example.app");
    expect(text).not.toContain("shot.png");
  });

  it("has the newest summary and says when it is partial", async () => {
    const { t, said, write } = setup();
    const sourceSegmentId = await said(at(9, 5), "hello");
    const items = (text: string) => [{ text, sourceSegmentId }];
    await t.run(async (ctx) => {
      await ctx.db.insert("daySummaries", { day: DAY, at: 1, items: items("old") });
      await ctx.db.insert("daySummaries", { day: DAY, at: 2, items: items("new"), omitted: { unsourced: 0, leftOut: 2, truncated: 0 } });
    });
    expect(await write()).toBe(
      `Day record, Monday, November 2, 2026\n\nSummary\n\n• new\n\nThis summary is partial: 2 of the day's items didn't fit within the cap and aren't in it.\n\nTranscripts\n\n9:05 AM\nhello\n`.replace("• new", (await write()).match(/.*new/)![0]),
    );
  });

  it("has only that day, from local midnight to the next", async () => {
    const { said, write } = setup();
    for (const [start, text] of [[at(0) - 1, "before"], [at(0), "first"], [at(24) - 1, "last"], [at(24), "after"]] as const) await said(start, text);
    const text = await write();
    expect(text).toMatch(/first[\s\S]*last/);
    expect(text).not.toMatch(/before|after/);
  });

  it("with nothing to export says so", async () => {
    const { screen, write } = setup();
    await expect(write()).rejects.toThrow("no summary or transcripts");
    await screen(at(9), "words");
    await expect(write()).rejects.toThrow("no summary or transcripts");
    await screen(at(10), "   ");
    expect(await write({ screens: true })).toContain("words");
  });

  it.each(["2026-02-30", "2026-13-01", "2026-1-1", "today", ""])("refuses %j, which is not a day", async (id) => {
    await expect(setup().write({ id })).rejects.toThrow("Invalid export request");
  });
});

describe("a very long day", () => {
  const endless = (text: string) => createLoader(async (name) => (name === "assistant:daySummary" ? null : { page: Array(200).fill({ start: 0, text }), isDone: false, continueCursor: "x" }), { fetchStored: vi.fn() });
  it("stops at 10,000 rows or 25 MB instead of filling memory", async () => {
    await expect(endless("a").load({ kind: "day", id: DAY })).rejects.toThrow("too long to export");
    await expect(endless("a".repeat(1_000_000)).load({ kind: "day", id: DAY })).rejects.toThrow("too long to export");
  });
});

describe("the Share menu on the Day record", () => {
  afterEach(() => { document.body.innerHTML = ""; vi.unstubAllGlobals(); });
  async function open() {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const save = vi.fn(async (_request: ExportRequest) => ({ ok: true, data: { status: "cancelled" } }));
    Object.assign(window, { geekspace: { exports: { save, reveal: vi.fn(), share: vi.fn() } } });
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () => root.render(createElement(ShareMenu, { source: { kind: "day", id: DAY } })));
    const click = async (find: () => HTMLElement | null | undefined) => act(async () => find()!.click());
    const toggle = () => click(() => document.querySelector<HTMLElement>('[aria-label="Share"]'));
    const box = () => document.querySelector<HTMLInputElement>('input[type="checkbox"]');
    const word = () => click(() => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Word"));
    await toggle();
    return { save, click, toggle, box, word, root };
  }

  it("says the copy is not deleted after 30 days, before anything is saved", async () => {
    const { save } = await open();
    expect(document.body.textContent).toContain("Geekspace deletes recordings and screenshots after 30 days. It never deletes this copy.");
    expect(save).not.toHaveBeenCalled();
  });
  it("has screenshot text unticked, sends the tick, and unticks it when the menu closes", async () => {
    const { save, click, toggle, box, word } = await open();
    expect(box()!.checked).toBe(false);
    await word();
    expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ kind: "day", id: DAY, screens: false }));
    await click(box);
    await word();
    expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ screens: true }));
    await toggle();
    await toggle();
    expect(box()!.checked).toBe(false);
  });
  it("is on the Day record page, new for each day", () => {
    const view = fs.readFileSync(path.join(__dirname, "../src/components/dayRecorder/DayRecordView.tsx"), "utf8");
    expect(view).toContain('<ShareMenu key={day} source={{ kind: "day", id: day }} />');
  });
});
