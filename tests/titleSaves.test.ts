import { afterEach, describe, expect, it, vi } from "vitest";
import { attachDocumentSaves, settleDocument, settleDocuments } from "../src/lib/documentSaves";
import { titleWaiting, trackTitleSaves } from "../src/lib/titleSaves";

// WHAT: a title's save is part of "save what is on screen first" (Codex review of PR 132, round 2):
// a waiting title edit is sent now, and a failed one stops the export with a reason.
const PAUSE_MS = 400;
afterEach(() => vi.useRealTimers());

describe("title saves", () => {
  it("send a waiting title edit at once when the document is settled", async () => {
    vi.useFakeTimers();
    const save = vi.fn(async (_title: string) => {});
    const title = trackTitleSaves("title-wait", save, PAUSE_MS);
    title.set("New name");
    expect(save).not.toHaveBeenCalled();
    await expect(settleDocument("title-wait")).resolves.toBeNull();
    expect(save).toHaveBeenCalledWith("New name");
    title.detach();
  });
  it("wait for a title save already on its way", async () => {
    let finish = () => {};
    const save = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const title = trackTitleSaves("title-flight", save, 0);
    title.set("A");
    await vi.waitFor(() => expect(save).toHaveBeenCalled());
    let settled = false;
    const waiting = settleDocument("title-flight").then((r) => ((settled = true), r));
    await Promise.resolve();
    expect(settled).toBe(false);
    finish();
    await expect(waiting).resolves.toBeNull();
    title.detach();
  });
  // Never sent again on its own: a newer title saved since, here or on a linked meeting or
  // notes page, would be overwritten (Codex review of PR 132, round 6).
  it("report a failed title without sending it again, until it is typed again", async () => {
    const save = vi.fn(async (_title: string): Promise<void> => { throw new Error("backend down"); });
    const title = trackTitleSaves("title-bad", save, 0);
    title.set("Lost?");
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    await expect(settleDocument("title-bad")).resolves.toMatch(/title could not be saved.*backend down.*Type the title again/);
    expect(save).toHaveBeenCalledTimes(1);
    save.mockResolvedValueOnce(undefined);
    title.set("Typed again");
    await expect(settleDocument("title-bad")).resolves.toBeNull();
    expect(save).toHaveBeenLastCalledWith("Typed again");
    title.detach();
  });
  it("leaving sends what is waiting, and stops reporting", async () => {
    vi.useFakeTimers();
    const save = vi.fn(async (_title: string) => {});
    const title = trackTitleSaves("title-leave", save, PAUSE_MS);
    title.set("Last");
    title.detach();
    await vi.waitFor(() => expect(save).toHaveBeenCalledWith("Last"));
    await expect(settleDocument("title-leave")).resolves.toBeNull();
  });
  it("never trades a newer title for an older one that failed", async () => {
    const calls: string[] = [];
    let failFirst = true;
    let release = () => {};
    const save = vi.fn((title: string) => {
      calls.push(title);
      if (!failFirst) return Promise.resolve();
      failFirst = false;
      return new Promise<void>((_, reject) => (release = () => reject(new Error("backend down"))));
    });
    const title = trackTitleSaves("title-newer", save, 0);
    title.set("Old title");
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const settling = settleDocument("title-newer");
    title.set("New title");
    release();
    await expect(settling).resolves.toBeNull();
    expect(calls.at(-1)).toBe("New title");
    title.detach();
  });
  it("keeps track of a title still saving, or failed, after its page is left", async () => {
    let fail = true;
    const save = vi.fn(async (_title: string): Promise<void> => { if (fail) throw new Error("backend down"); });
    const title = trackTitleSaves("title-left", save, 0);
    title.set("Unsaved");
    title.detach();
    await vi.waitFor(() => expect(save).toHaveBeenCalled());
    await expect(settleDocument("title-left")).resolves.toMatch(/title could not be saved/);
    fail = false;
    const again = trackTitleSaves("title-left", save, 0);
    again.set("Unsaved");
    await expect(settleDocument("title-left")).resolves.toBeNull();
    expect(save).toHaveBeenLastCalledWith("Unsaved");
    again.detach();
  });
  it("a page opened again shares the same title saves", async () => {
    const save = vi.fn(async (_title: string): Promise<void> => { throw new Error("backend down"); });
    const first = trackTitleSaves("title-again", save, 0);
    first.set("A");
    first.detach();
    await vi.waitFor(() => expect(save).toHaveBeenCalled());
    const ok = vi.fn(async (_title: string) => {});
    const second = trackTitleSaves("title-again", ok, 0);
    await expect(settleDocument("title-again")).resolves.toMatch(/title could not be saved/);
    expect(ok).not.toHaveBeenCalled();
    second.detach();
  });
  it("a stuck title save is covered by the same time limit as the text", async () => {
    const title = trackTitleSaves("title-stuck", () => new Promise<void>(() => {}), 0);
    title.set("Stuck");
    const started = Date.now();
    await expect(settleDocument("title-stuck", { timeoutMs: 50 })).resolves.toMatch(/has not answered/);
    expect(Date.now() - started).toBeLessThan(2000);
    title.detach();
  });
  it("a title typed while the text is still saving is settled too", async () => {
    let releaseText = () => {};
    const text = attachDocumentSaves("title-during", { save: () => new Promise<void>((resolve) => (releaseText = resolve)) });
    const saved: string[] = [];
    const title = trackTitleSaves("title-during", async (value) => void saved.push(value), 60_000);
    text.queue.enqueue("body");
    const settling = settleDocument("title-during");
    await Promise.resolve();
    title.set("Renamed meanwhile");
    releaseText();
    await expect(settling).resolves.toBeNull();
    expect(saved).toEqual(["Renamed meanwhile"]);
    title.detach();
    text.detach();
  });
  it("a failed meeting rename never overwrites a notes-page title saved since", async () => {
    // Renaming a meeting renames its notes page too; this save fails once, then would succeed.
    const stored = { page: "B" };
    let down = true;
    const meeting = trackTitleSaves("link-meeting", async (value: string): Promise<void> => {
      if (down) throw new Error("backend down");
      stored.page = value;
    }, 0);
    meeting.set("A");
    await vi.waitFor(() => expect(settleDocument("link-meeting")).resolves.toMatch(/could not be saved/));
    down = false;
    const page = trackTitleSaves("link-page", async (value) => void (stored.page = value), 0);
    await expect(settleDocuments(["link-page", "link-meeting"])).resolves.toMatch(/could not be saved/);
    expect(stored.page).toBe("B");
    meeting.detach();
    page.detach();
  });
  it("a timer already set never sends a title that failed meanwhile", async () => {
    vi.useFakeTimers();
    const calls: string[] = [];
    let release = () => {};
    const save = vi.fn((value: string) => {
      calls.push(value);
      if (value === "A") return new Promise<void>((resolve) => (release = resolve));
      return Promise.reject(new Error("backend down"));
    });
    const title = trackTitleSaves("timer-failed", save, PAUSE_MS);
    title.set("A");
    await vi.advanceTimersByTimeAsync(PAUSE_MS);
    title.set("B");
    release();
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(PAUSE_MS);
    expect(calls).toEqual(["A", "B"]);
    title.detach();
  });
  // Codex review of PR 132, round 8: renaming a meeting renames its notes page, so their title
  // saves share one queue and land in the order they were typed.
  it("a meeting and its notes page save titles in the order they were typed", async () => {
    const stored = { meeting: "", page: "" };
    const calls: string[] = [];
    let releaseA = () => {};
    const renameMeeting = (value: string) => {
      calls.push(`meeting:${value}`);
      const apply = () => Object.assign(stored, { meeting: value, page: value });
      if (value === "A") return new Promise<void>((resolve) => (releaseA = () => (apply(), resolve())));
      apply();
      return Promise.resolve();
    };
    const renamePage = async (value: string) => {
      calls.push(`page:${value}`);
      stored.page = value;
    };
    const meeting = trackTitleSaves("order-meeting", renameMeeting, 0, { group: "order-page" });
    const page = trackTitleSaves("order-page", renamePage, 0);
    meeting.set("A");
    await vi.waitFor(() => expect(calls).toEqual(["meeting:A"]));
    meeting.set("B");
    page.set("C");
    releaseA();
    await expect(settleDocuments(["order-page", "order-meeting"])).resolves.toBeNull();
    expect(calls).toEqual(["meeting:A", "meeting:B", "page:C"]);
    expect(stored).toEqual({ meeting: "B", page: "C" });
    meeting.detach();
    page.detach();
  });
  it("a title typed again merges with its own waiting save, never with one on its way", async () => {
    const calls: string[] = [];
    let release = () => {};
    const save = (value: string) => {
      calls.push(value);
      return value === "A" ? new Promise<void>((resolve) => (release = resolve)) : Promise.resolve();
    };
    const title = trackTitleSaves("merge", save, 0);
    title.set("A");
    await vi.waitFor(() => expect(calls).toEqual(["A"]));
    title.set("AB");
    title.set("ABC");
    release();
    await expect(settleDocument("merge")).resolves.toBeNull();
    expect(calls).toEqual(["A", "ABC"]);
    title.detach();
  });
  // Codex review of PR 132, round 9.
  it("a failed title is still reported after its page is left", async () => {
    const title = trackTitleSaves("left-failed", async (): Promise<void> => { throw new Error("backend down"); }, 0);
    title.set("Unsaved title");
    title.detach();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(titleWaiting("left-failed")).toBe(true);
    await expect(settleDocument("left-failed")).resolves.toMatch(/could not be saved/);
  });
  it("a meeting that gains a notes page keeps its old queue until it is empty", async () => {
    const calls: string[] = [];
    let releaseA = () => {};
    const save = (value: string) => {
      calls.push(value);
      return value === "A" ? new Promise<void>((resolve) => (releaseA = resolve)) : Promise.resolve();
    };
    const before = trackTitleSaves("gain-meeting", save, 0);
    before.set("A");
    await vi.waitFor(() => expect(calls).toEqual(["A"]));
    before.set("B");
    before.detach();
    const after = trackTitleSaves("gain-meeting", save, 0, { group: "gain-page" });
    after.set("C");
    const settling = settleDocument("gain-meeting");
    releaseA();
    await expect(settling).resolves.toBeNull();
    expect(calls).toEqual(["A", "B", "C"]);
    after.detach();
  });
});

