import { afterEach, describe, expect, it, vi } from "vitest";
import { attachDocumentSaves, settleDocument } from "../src/lib/documentSaves";
import { trackTitleSaves } from "../src/lib/titleSaves";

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
  it("try a failed title once more, and say so when it fails again", async () => {
    const save = vi.fn(async (_title: string): Promise<void> => { throw new Error("backend down"); });
    const title = trackTitleSaves("title-bad", save, 0);
    title.set("Lost?");
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    await expect(settleDocument("title-bad")).resolves.toMatch(/title could not be saved.*backend down/);
    expect(save).toHaveBeenCalledTimes(2);
    save.mockResolvedValueOnce(undefined);
    await expect(settleDocument("title-bad")).resolves.toBeNull();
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
    await expect(settleDocument("title-left")).resolves.toBeNull();
    expect(save).toHaveBeenLastCalledWith("Unsaved");
  });
  it("a page opened again shares the same title saves", async () => {
    const save = vi.fn(async (_title: string): Promise<void> => { throw new Error("backend down"); });
    const first = trackTitleSaves("title-again", save, 0);
    first.set("A");
    first.detach();
    await vi.waitFor(() => expect(save).toHaveBeenCalled());
    const ok = vi.fn(async (_title: string) => {});
    const second = trackTitleSaves("title-again", ok, 0);
    await expect(settleDocument("title-again")).resolves.toBeNull();
    expect(ok).toHaveBeenCalledWith("A");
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
});

