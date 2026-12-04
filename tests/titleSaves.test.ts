import { afterEach, describe, expect, it, vi } from "vitest";
import { settleDocument } from "../src/lib/documentSaves";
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
});
