import { afterEach, describe, expect, it, vi } from "vitest";
import { attachDocumentSaves, settleDocuments } from "../src/lib/documentSaves";
import { resetTitleSaves, trackTitleSaves } from "../src/lib/titleSaves";
import { answerSettleRequests } from "../src/lib/exportSettle";
import { createSettleBridge, documentsToSettle } from "../electron/export/settle.mjs";

// WHAT: before ARCHITECT exports, the window saves what is on screen, or says why it cannot
// (spec R5; Codex review of PR 132, round 1). The Share button already did this in the page.
describe("asking the window to save first", () => {
  afterEach(() => vi.useRealTimers());

  it("sends the documents to save and waits for the answer", async () => {
    const sent: { requestId: string; documentIds: string[] }[] = [];
    const bridge = createSettleBridge({ send: (request) => sent.push(request), timeoutMs: 1000 });
    const waiting = bridge.request(["p1"]);
    expect(sent).toEqual([{ requestId: expect.any(String), documentIds: ["p1"] }]);
    bridge.answer({ requestId: sent[0].requestId, problem: "Your latest edits could not be saved." });
    await expect(waiting).resolves.toBe("Your latest edits could not be saved.");
  });
  it("asks nothing when there is nothing to save", async () => {
    const send = vi.fn();
    await expect(createSettleBridge({ send, timeoutMs: 1000 }).request([])).resolves.toBeNull();
    expect(send).not.toHaveBeenCalled();
  });
  it("says so when no window answers in time, or there is no window", async () => {
    vi.useFakeTimers();
    const waiting = createSettleBridge({ send: () => {}, timeoutMs: 12_000 }).request(["p1"]);
    vi.advanceTimersByTime(12_000);
    await expect(waiting).resolves.toMatch(/did not confirm/);
    const none = createSettleBridge({ send: () => { throw new Error("no window"); }, timeoutMs: 12_000 });
    await expect(none.request(["p1"])).resolves.toMatch(/did not confirm/);
  });
  it("ignores an answer to a request it did not make, or a wrong shape", () => {
    const bridge = createSettleBridge({ send: () => {}, timeoutMs: 1000 });
    expect(() => bridge.answer({ requestId: "made-up", problem: null })).not.toThrow();
    // @ts-expect-error a wrong shape, as a hostile page could send
    expect(() => bridge.answer({ requestId: 5, problem: {} })).not.toThrow();
  });
});

describe("the window's side", () => {
  it("settles each document and answers with the first problem", async () => {
    const failing = attachDocumentSaves("settle-bad", { save: () => Promise.reject(new Error("backend down")) });
    failing.queue.enqueue("x");
    await failing.queue.flush();
    let handler: ((request: { requestId: string; documentIds: string[] }) => void) | undefined;
    const settled = vi.fn();
    answerSettleRequests({ onSettle: (cb) => { handler = cb; return () => {}; }, settled });
    handler!({ requestId: "r1", documentIds: ["settle-unknown"] });
    await vi.waitFor(() => expect(settled).toHaveBeenCalledWith({ requestId: "r1", problem: null }));
    handler!({ requestId: "r2", documentIds: ["settle-unknown", "settle-bad"] });
    await vi.waitFor(() => expect(settled).toHaveBeenCalledWith({ requestId: "r2", problem: expect.stringContaining("backend down") }));
    failing.detach();
  });
});

describe("settling several documents", () => {
  afterEach(() => resetTitleSaves());
  it("repeats until every one is quiet: a rename typed while another document saves is caught", async () => {
    let releaseText = () => {};
    const text = attachDocumentSaves("set-page", { save: () => new Promise<void>((resolve) => (releaseText = resolve)) });
    const saved: string[] = [];
    const meeting = trackTitleSaves("set-meeting", async (value) => void saved.push(value), 60_000);
    text.queue.enqueue("body");
    let handler: ((request: { requestId: string; documentIds: string[] }) => void) | undefined;
    const settled = vi.fn();
    answerSettleRequests({ onSettle: (cb) => { handler = cb; return () => {}; }, settled });
    handler!({ requestId: "r3", documentIds: ["set-meeting", "set-page"] });
    // Long enough for the meeting to be settled and the page's text save to be the one waiting.
    await new Promise((resolve) => setTimeout(resolve, 50));
    meeting.set("Renamed meanwhile");
    releaseText();
    await vi.waitFor(() => expect(settled).toHaveBeenCalledWith({ requestId: "r3", problem: null }));
    expect(saved).toEqual(["Renamed meanwhile"]);
    meeting.detach();
    text.detach();
  });
  it("shares one time limit across the documents", async () => {
    const stuck = trackTitleSaves("set-stuck", () => new Promise<void>(() => {}), 0);
    stuck.set("x");
    await expect(settleDocuments(["set-other", "set-stuck"], { timeoutMs: 50 })).resolves.toMatch(/has not answered/);
    stuck.detach();
  });
});

describe("which documents an export saves first", () => {
  const query = async (name: string, args: { meetingId?: string; pageId?: string }) => {
    if (name === "meetings:getByPage") return args.pageId === "p9" ? { meetingId: "m1" } : null;
    return args.meetingId === "m1" ? { pageId: "p9" } : { pageId: undefined };
  };
  it.each([
    ["page", "p1", ["p1"]], ["page", "p9", ["p9", "m1"]], ["row", "r1", ["r1"]], ["meeting", "m1", ["m1", "p9"]], ["meeting", "m2", ["m2"]], ["doc", "d1", []],
  ])("%s %s: %j", async (kind, id, expected) => {
    expect(await documentsToSettle({ kind, id }, query)).toEqual(expected);
  });
});
