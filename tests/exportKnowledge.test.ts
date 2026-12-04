import { describe, expect, it } from "vitest";
import { knowledgeDocument } from "../electron/export/knowledge.mjs";
import { documentFromBlockNote } from "../electron/export/model.mjs";
import { writeMarkdown } from "../electron/export/writers/markdown.mjs";

// WHAT: a Knowledge answer and its results as a document (spec R1, R2).
const HIT = { title: "Setup", section: "Start", url: "https://a.example/s", score: 0.91, snippet: "How *to*" };
const write = async (value: Parameters<typeof knowledgeDocument>[0]) => writeMarkdown(documentFromBlockNote(await knowledgeDocument(value)));

describe("Knowledge", () => {
  it("writes the answer, then the results", async () => {
    expect(await write({ answer: { question: "How?", text: "Like **this**" }, found: { question: "How?", results: [HIT] } })).toBe(
      "# How?\n\n## Answer\n\nLike **this**\n\n## Results\n\n### [Setup](<https://a.example/s>)\n\nStart\n\nHow \\*to\\*\n\n91% match\n",
    );
  });
  it("writes an answer asked after a search that found nothing", async () => {
    expect(await write({ answer: { question: "Q", text: "A" }, found: { question: "Q", results: [] } })).toBe("# Q\n\n## Answer\n\nA\n");
  });
  it("names both questions when they differ", async () => {
    const out = await write({ answer: { question: "Now?", text: "Yes" }, found: { question: "Before?", results: [HIT] } });
    expect(out).toContain("# Now?");
    expect(out).toContain("## Results for “Before?”");
  });
  it("needs only one of them, and a result needs no address", async () => {
    expect(await write({ answer: { question: "Q", text: "A" }, found: null })).toBe("# Q\n\n## Answer\n\nA\n");
    expect(await write({ answer: null, found: { question: "Q", results: [{ title: "T", score: 1, snippet: "s" }] } })).toContain("### T");
  });
  it.each([
    [undefined], ["text"], [{}], [{ answer: null, found: null }], [{ answer: { question: "q" }, found: null }],
    [{ answer: { question: "q", text: "x".repeat(1_000_001) }, found: null }], [{ answer: { question: "q".repeat(10_001), text: "a" }, found: null }],
    [{ answer: null, found: { question: "q", results: [] } }], [{ answer: null, found: { question: "q", results: Array(101).fill(HIT) } }],
    [{ answer: null, found: { question: "q", results: [{ ...HIT, score: "high" }] } }], [{ answer: null, found: { question: "q", results: [null] } }],
  ])("refuses %#", async (value) => {
    // SAFETY: deliberately wrong shapes, as an untrusted page could send them.
    await expect(knowledgeDocument(value as Parameters<typeof knowledgeDocument>[0])).rejects.toThrow("Invalid export request");
  });
});
