import { describe, expect, it } from "vitest";
import { markdownBlocks } from "../electron/export/markdownIn.mjs";
import { readMarkdown } from "../electron/export/readMarkdown.mjs";
import { documentFromBlockNote } from "../electron/export/model.mjs";
import { writeMarkdown } from "../electron/export/writers/markdown.mjs";
import { writeText } from "../electron/export/writers/text.mjs";

// WHAT: reading uploaded Markdown into blocks (spec R2, R4): nothing lost, and no file can hang the app.
const doc = (source: string) => {
  const { blocks, warnings } = markdownBlocks(source);
  return documentFromBlockNote({ title: "T", content: JSON.stringify(blocks), warnings });
};
const again = (source: string) => writeMarkdown(doc(source)).replace(/^# T\n\n/, "");

describe("reading Markdown", () => {
  it.each([
    "###### Six\n", "plain *italic* **bold** ***both*** ~~gone~~ `code`\n", "- a\n- b\n  - c\n", "3. a\n4. b\n",
    "- [x] done\n- [ ] open\n", "> quoted\n", "---\n", "| a | b |\n| --- | --- |\n| 1 | **2** |\n", "```js\nconst a = 1;\n```\n",
  ])("keeps %j", (source) => {
    expect(again(source)).toBe(source);
  });
  it("reads a hard break, an entity, an escape and a raw tag as text", () => {
    expect(writeText(doc("a  \nb &amp; c&#33; \\* <b>d</b> x<br>y &pound;1 Caf&eacute; &nope;"))).toBe("T\n\na\nb & c! * <b>d</b> x\ny £1 Café &nope;\n");
  });
  it("keeps blocks inside list items", () => {
    expect(doc("- a\n\n  more").blocks).toMatchObject([{ type: "bulletListItem", children: [{ type: "paragraph" }] }]);
  });
  it("keeps every quoted paragraph quoted, and says when another kind of block cannot be", () => {
    expect(again("> first\n>\n> second\n>\n> > third")).toBe("> first\n\n> second\n\n> third\n");
    expect(doc("> first\n>\n> second").warnings).toEqual([]);
    expect(doc("> first\n>\n> - a\n> - b").blocks.map((b) => b.type)).toEqual(["quote", "bulletListItem", "bulletListItem"]);
    expect(doc("> first\n>\n> - a").warnings).toEqual(["A list, table, heading or code inside a quotation was exported outside it."]);
  });
  it("keeps raw HTML blocks as text", () => {
    expect(writeText(doc("<div>\nhello\n</div>"))).toContain("hello");
  });
  it("makes a lone picture an image, and one inside a sentence a named link", () => {
    expect(doc("![alt](https://a.example/p.png)").blocks).toMatchObject([{ type: "image", name: "alt" }]);
    expect(doc("see ![alt](https://a.example/p.png) here").blocks).toMatchObject([{ type: "paragraph", runs: [{ text: "see " }, { text: "alt", href: "https://a.example/p.png" }, { text: " here" }] }]);
  });
  it("decodes an address the way a browser would", () => {
    const href = "https://a.example/r?y=1&m=2";
    for (const source of ["[x](https://a.example/r?y=1&amp;m=2)", "see ![x](https://a.example/r?y=1&amp;m=2)"])
      expect(doc(source).blocks[0]).toMatchObject({ runs: expect.arrayContaining([expect.objectContaining({ text: "x", href })]) });
    expect(markdownBlocks("![x](https://a.example/r?y=1&#38;m=2)").blocks[0].props?.url).toBe(href);
  });
  it("makes an unsafe link plain text", () => {
    expect(doc("[x](javascript:alert)").blocks).toMatchObject([{ runs: [{ text: "x" }] }]);
    expect(doc("[x](javascript:alert)").warnings).toHaveLength(1);
  });
  it("keeps a very long run as plain words instead of hanging on it", () => {
    const source = "_a".repeat(200_000);
    expect(doc(source).blocks).toMatchObject([{ type: "paragraph", runs: [{ text: source }] }]);
    expect(doc(source).warnings).toEqual(["A very long stretch of text was exported without its formatting."]);
  });
  it("refuses a table that would grow past 10,000 cells, before laying it out", () => {
    const table = (columns: number, rows: number) => `${"|a".repeat(columns)}|\n${"|-".repeat(columns)}|\n${"|x|\n".repeat(rows)}`;
    const start = performance.now();
    expect(() => markdownBlocks(table(1000, 5000))).toThrow("too large a table");
    expect(performance.now() - start).toBeLessThan(1000);
    expect(() => markdownBlocks(`${table(100, 60)}\n${table(100, 60)}`)).toThrow("too large a table");
    expect(() => markdownBlocks(table(100, 98))).not.toThrow();
  });
  it("refuses over 1,000,000 characters or 10,000 list items before building them", () => {
    expect(() => markdownBlocks("a".repeat(1_000_001))).toThrow("too long");
    expect(() => markdownBlocks("- a\n".repeat(10_001))).toThrow("too long");
  });
  it("gives up with a clear message when nested too deeply", () => {
    expect(() => markdownBlocks(">".repeat(5000))).toThrow("nested too deeply");
  });
});

describe("the Markdown worker", () => {
  it("gives the same blocks, and passes on why it could not", async () => {
    expect(await readMarkdown("- a")).toEqual(markdownBlocks("- a"));
    await expect(readMarkdown("a".repeat(1_000_001))).rejects.toThrow("too long");
  });
  it("stops a slow file without stopping this thread", async () => {
    let ticks = 0;
    const timer = setInterval(() => { ticks += 1; }, 20);
    await expect(readMarkdown(`- a\n${"  a\n".repeat(200_000)}`, { timeoutMs: 500 })).rejects.toThrow("took too long");
    clearInterval(timer);
    // Any tick is enough, and a higher count only measures how loaded the machine is: this timer is
    // due long before the deadline, so Node runs it first. No tick means this thread was blocked from
    // the start, which is what reading without the worker does.
    expect(ticks).toBeGreaterThan(0);
  });
});
