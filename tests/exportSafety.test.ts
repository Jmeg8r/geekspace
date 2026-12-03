import { describe, expect, it } from "vitest";
import { documentFromBlockNote } from "../electron/export/model.mjs";
import { writeHtml } from "../electron/export/writers/html.mjs";
import { exportFileName } from "../electron/export/names.mjs";
import { writeText } from "../electron/export/writers/text.mjs";
import { writeMarkdown } from "../electron/export/writers/markdown.mjs";

// WHAT: limits, hostile content and nothing dropped silently (spec R4, R5, R10).
const make = (blocks: object[]) => documentFromBlockNote({ title: "T", content: JSON.stringify(blocks) });

describe("hostile content", () => {
  it("escapes HTML everywhere text can appear", () => {
    const x = "<script>alert(1)</script>";
    const doc = documentFromBlockNote({ title: x, header: [x], content: JSON.stringify([
      { type: "paragraph", content: x }, { type: "codeBlock", content: x }, { type: "file", props: { name: x, caption: x } },
      { type: "table", content: { type: "tableContent", rows: [{ cells: [x] }] } }]) });
    expect(writeHtml(doc)).not.toContain("<script");
    expect(writeMarkdown(doc).replace(/```[\s\S]*?```/g, "")).not.toContain("<script");
  });
  it("drops unsafe link targets but keeps their text and warns", () => {
    const doc = make([{ type: "paragraph", content: [{ type: "link", href: "javascript:alert(1)", content: "click" }] }]);
    expect(writeHtml(doc)).toContain("click");
    expect(writeHtml(doc) + writeMarkdown(doc)).not.toContain("javascript:");
    expect(doc.warnings).toEqual(["A link with an unsafe address was exported as plain text."]);
  });
  it("cannot break out of an attribute or a Markdown link", () => {
    const doc = make([{ type: "paragraph", content: [{ type: "link", href: 'https://e.com/"><img src=x onerror=1>', content: "c" }] }]);
    expect(writeHtml(doc)).not.toContain("<img");
    expect(writeMarkdown(doc)).not.toContain("<img");
  });
  it("does not let a typed ! turn the next link into an image", () => {
    const md = writeMarkdown(make([{ type: "paragraph", content: [{ type: "text", text: "Look!", styles: {} }, { type: "link", href: "https://example.com/p.png", content: "picture" }] }]));
    expect(md).toContain("Look\\![picture]");
  });
  it("never loads a remote image or links to this machine", () => {
    const doc = make([{ type: "image", props: { url: "https://evil.test/p.png", name: "p" } }, { type: "image", props: { url: "http://127.0.0.1:3210/api/storage/1", name: "q" } }]);
    expect(writeHtml(doc)).not.toContain("<img");
    expect(writeHtml(doc) + writeMarkdown(doc)).not.toContain("127.0.0.1");
    expect(doc.warnings).toHaveLength(2);
  });
});

describe("nothing lost silently", () => {
  it("keeps an unknown block's text and children, and warns", () => {
    const doc = make([{ type: "mystery", content: "kept", children: [{ type: "paragraph", content: "kid" }] }]);
    const md = writeMarkdown(doc);
    expect(md).toContain("kept");
    expect(md).toContain("kid");
    expect(doc.warnings[0]).toContain("mystery");
  });
  it("refuses content it cannot read", () => {
    for (const bad of ["{", "{}", "null"]) expect(() => documentFromBlockNote({ title: "T", content: bad })).toThrow("cannot be read");
  });
  it("refuses a table it cannot read instead of exporting it empty", () => {
    for (const content of [undefined, "words", {}, { rows: "words" }, { rows: [{ cells: "words" }] }, { rows: [null] }])
      expect(() => make([{ type: "table", content }])).toThrow("cannot be read");
  });
  it("exports an empty page", () => {
    expect(writeMarkdown(documentFromBlockNote({ title: "T", content: undefined }))).toBe("# T\n");
  });
});

describe("limits", () => {
  it("accepts 10000 blocks and refuses 10001", () => {
    const of = (n: number) => Array.from({ length: n }, () => ({ type: "divider" }));
    expect(make(of(10000)).blocks).toHaveLength(10000);
    expect(() => make(of(10001))).toThrow("10000 blocks");
  });
  it("refuses content over 25 MB", () => {
    expect(() => documentFromBlockNote({ title: "T", content: " ".repeat(25 * 1024 * 1024 + 1) })).toThrow("25 MB");
  });
  it("refuses a table whose merged cells make a grid over 100000 positions", () => {
    const rows = Array.from({ length: 1000 }, (_, y) => ({ cells: y === 0 ? Array.from({ length: 2 }, () => ({ type: "tableCell", props: { colspan: 100, rowspan: 100 }, content: "x" })) : [] }));
    expect(() => writeMarkdown(make([{ type: "table", content: { type: "tableContent", rows } }]))).toThrow("table is too large");
  });
  it("accepts a 100 by 11 table with one merged cell", () => {
    const rows = Array.from({ length: 100 }, (_, y) => ({ cells: Array.from({ length: y === 1 ? 10 : 11 }, (_c, x) => ({ type: "tableCell", props: { rowspan: y === 0 && x === 0 ? 2 : 1 }, content: "x" })) }));
    const md = writeMarkdown(make([{ type: "table", content: { type: "tableContent", rows } }]));
    expect(md.split("\n").filter((l) => l.startsWith("|"))).toHaveLength(101);
  });
  it("handles 20000 spaces and 20000 blank lines in under 1 second of CPU time", () => {
    const hostile = `a${" ".repeat(20_000)}b${"\n".repeat(20_000)}c`;
    const doc = documentFromBlockNote({ title: hostile, content: JSON.stringify([
      { type: "heading", content: hostile }, { type: "paragraph", content: hostile }, { type: "file", props: { name: hostile } },
      { type: "table", content: { type: "tableContent", rows: [{ cells: [hostile] }] } }]) });
    const started = process.cpuUsage();
    writeMarkdown(doc);
    writeText(doc);
    exportFileName(hostile, "md");
    const used = process.cpuUsage(started);
    expect(used.user + used.system).toBeLessThan(1_000_000);
  }, 120_000);
  it("exports a code block with 200000 separate backticks", () => {
    expect(writeMarkdown(make([{ type: "codeBlock", content: "`x".repeat(200_000) }]))).toContain("```\n`x`x");
  });
  it("refuses one cell that spans 100001 columns, without laying it out", () => {
    const wide = (colspan: number) => [{ type: "table", content: { type: "tableContent", rows: [{ cells: [{ type: "tableCell", props: { colspan }, content: "x" }] }] } }];
    expect(make(wide(100_000)).blocks).toHaveLength(1);
    expect(() => make(wide(100_001))).toThrow("table is too large");
    expect(() => make(wide(Number.MAX_SAFE_INTEGER))).toThrow("table is too large");
  });
  it("refuses nesting past 100 levels instead of overflowing", () => {
    const levels = 101;
    const nested = '[{"type":"paragraph","children":'.repeat(levels) + "[]" + "}]".repeat(levels);
    expect(documentFromBlockNote({ title: "T", content: '[{"type":"paragraph","children":'.repeat(100) + "[]" + "}]".repeat(100) }).blocks).toHaveLength(1);
    expect(() => documentFromBlockNote({ title: "T", content: nested })).toThrow("nested too deeply");
  });
});
