import { describe, expect, it } from "vitest";
import { attachDocumentSaves, settleDocument } from "../src/lib/documentSaves";

// WHAT: an export never starts from an old copy of what is on screen (spec R5).
describe("settleDocument", () => {
  it("has nothing to do when the document is not open", async () => {
    expect(await settleDocument("flush-none")).toBeNull();
  });

  it("sends typing that is still waiting, and waits until it is saved", async () => {
    const sent: string[] = [];
    const saves = attachDocumentSaves("flush-typing", {
      save: async (v) => { await new Promise((r) => setTimeout(r, 5)); sent.push(v); },
      push: () => saves.queue.enqueue("typed"),
    });
    expect(await settleDocument("flush-typing")).toBeNull();
    expect(sent).toEqual(["typed"]);
    saves.detach();
  });

  it("waits for a newer edit made while the first was saving", async () => {
    const sent: string[] = [];
    const saves = attachDocumentSaves("flush-newer", { save: async (v) => { sent.push(v); if (v === "A") saves.queue.enqueue("B"); } });
    saves.queue.enqueue("A");
    expect(await settleDocument("flush-newer")).toBeNull();
    expect(sent).toEqual(["A", "B"]);
    saves.detach();
  });

  it("stops and says why when the save fails", async () => {
    const saves = attachDocumentSaves("flush-fail", { save: async () => { throw new Error("backend down"); } });
    saves.queue.enqueue("A");
    expect(await settleDocument("flush-fail")).toContain("backend down");
    saves.queue.discardPending();
    saves.detach();
  });

  it("stops while a conflict holds the queue", async () => {
    const saves = attachDocumentSaves("flush-held", { save: async () => {} });
    saves.queue.hold();
    saves.queue.enqueue("A");
    expect(await settleDocument("flush-held")).toContain("unsaved");
    saves.queue.discardPending();
    saves.queue.release();
    saves.detach();
  });

  it("stops when the editor says it holds unsaved text", async () => {
    let problem: string | null = "conflict open";
    const saves = attachDocumentSaves("flush-editor", { save: async () => {}, problem: () => problem });
    expect(await settleDocument("flush-editor")).toBe("conflict open");
    problem = null;
    expect(await settleDocument("flush-editor")).toBeNull();
    saves.detach();
  });

  it("gives up after 10 seconds instead of waiting forever", async () => {
    const saves = attachDocumentSaves("flush-stuck", { save: () => new Promise(() => {}) });
    saves.queue.enqueue("A");
    expect(await settleDocument("flush-stuck", { timeoutMs: 20 })).toContain("not answered");
    saves.detach();
  });
});
