import { describe, expect, it } from "vitest";
import { COLORS_DEFAULT, defaultBlockSpecs } from "@blocknote/core";
import { MODEL_BLOCK_TYPES, documentFromBlockNote } from "../electron/export/model.mjs";
import { writeHtml } from "../electron/export/writers/html.mjs";
import { writeMarkdown } from "../electron/export/writers/markdown.mjs";
import { writeText } from "../electron/export/writers/text.mjs";
import { ALL_BLOCKS } from "./exportFixture";

// WHAT: every editor block reaches Markdown, HTML and text (spec R3, R4).
const make = (blocks: object[], header: string[] = []) =>
  documentFromBlockNote({ title: "My page", content: JSON.stringify(blocks), header });

describe("coverage", () => {
  it("the fixture and the model hold exactly the editor's 14 block types", () => {
    const editor = Object.keys(defaultBlockSpecs).sort();
    expect(editor).toHaveLength(14);
    expect([...MODEL_BLOCK_TYPES].sort()).toEqual(editor);
    expect([...new Set(ALL_BLOCKS.map((b) => b.type))].sort()).toEqual(editor);
  });

  it("every format keeps every visible word", () => {
    const doc = make(ALL_BLOCKS);
    const words = ["My page", "Section two", "Section six", "bold", "italic", "under", "struck", "code()", "red", "site",
      "Bullet one", "Bullet nested", "Bullet two", "Number three", "Number four", "Done item", "Open item", "Toggle",
      "Inside toggle", "Quoted", "const a = 1;", "Head A", "Head B", "cell", "pic.png", "A picture", "clip.mp4", "talk.mp3", "bundle.zip"];
    for (const out of [writeMarkdown(doc), writeHtml(doc), writeText(doc)])
      for (const w of words) expect(out).toContain(w);
  });
});

describe("markdown", () => {
  it("keeps the structure of each block", () => {
    const md = writeMarkdown(make(ALL_BLOCKS, ["Recorded: Dec 3", "Duration: 52m 47s"]));
    for (const part of ["# My page\n\n*Recorded: Dec 3*  \n*Duration: 52m 47s*\n", "## Section two", "###### Section six",
      "**bold**", "*italic*", "<u>under</u>", "~~struck~~", "`code() `", "[site](<https://example.com/a>)",
      "- Bullet one\n  - Bullet nested\n- Bullet two", "3. Number three\n4. Number four", "- [x] Done item\n- [ ] Open item",
      "> Quoted", "````js\nconst a = 1;\n```\nb < 2\n````", "| Head A | Head B |\n| --- | --- |\n| a\\|b | cell |", "\n---\n"])
      expect(md).toContain(part);
  });

  it("keeps a nested item under a numbered item and escapes list-like text", () => {
    expect(writeMarkdown(make([{ type: "numberedListItem", content: "n", children: [{ type: "bulletListItem", content: "kid" }] }]))).toContain("1. n\n   - kid");
    const md = writeMarkdown(make([{ type: "paragraph", content: "1. not a list" }, { type: "paragraph", content: "# no *stars*" }]));
    expect(md).toContain("1\\. not a list");
    expect(md).toContain("\\# no \\*stars\\*");
  });

  it("does not turn indented or split text into code or a list", () => {
    expect(writeMarkdown(make([{ type: "paragraph", content: "    four spaces" }]))).toBe("# My page\n\nfour spaces\n");
    const split = [{ type: "text", text: "1", styles: {} }, { type: "text", text: ". not a list", styles: { textColor: "red" } }];
    expect(writeMarkdown(make([{ type: "paragraph", content: split }]))).toContain("1\\. not a list");
  });

  it("escapes a pipe in code inside a table, and only there", () => {
    const code = [{ type: "text", text: "a|b", styles: { code: true } }];
    expect(writeMarkdown(make([{ type: "table", content: { type: "tableContent", rows: [{ cells: [code, "kept"] }] } }]))).toContain("| `a\\|b` | kept |");
    expect(writeMarkdown(make([{ type: "paragraph", content: code }]))).toContain("`a|b`");
  });

  it("joins the text before a run at most once, however many runs there are", () => {
    const runs = Array.from({ length: 2000 }, (_, i) => ({ type: "text", text: "w", styles: i % 2 ? { bold: true } : {} }));
    const doc = make([{ type: "paragraph", content: runs }]);
    const block = doc.blocks[0];
    if (block.type !== "paragraph") throw new Error("expected a paragraph");
    let reads = 0;
    for (const run of block.runs) {
      const { text } = run;
      Object.defineProperty(run, "text", { get: () => ((reads += 1), text) });
    }
    writeMarkdown(doc);
    expect(reads).toBeGreaterThanOrEqual(2000);
    expect(reads).toBeLessThanOrEqual(20000);
  });

  it("escapes Markdown signs at a line start made by an earlier run", () => {
    const after = (text: string) => writeMarkdown(make([{ type: "paragraph", content: [{ type: "text", text: "first\n", styles: {} }, { type: "text", text, styles: { textColor: "red" } }] }]));
    expect(after("# heading")).toContain("\\# heading");
    expect(after("- item")).toContain("\\- item");
    expect(after("1. item")).toContain("1\\. item");
  });

  it("encodes a pipe in a link address inside a table", () => {
    const cell = [{ type: "link", href: "https://example.com/a|b", content: "Read" }];
    expect(writeMarkdown(make([{ type: "table", content: { type: "tableContent", rows: [{ cells: [cell, "kept"] }] } }]))).toContain("| [Read](<https://example.com/a%7Cb>) | kept |");
  });

  it("joins touching code runs that differ only in color, so no tag escapes the code", () => {
    const code = (text: string, textColor = "default") => ({ type: "text", text, styles: { code: true, textColor } });
    const md = writeMarkdown(make([{ type: "paragraph", content: [code("a"), code("`", "red"), code("<img src=x>")] }]));
    expect(md).toBe("# My page\n\n``a`<img src=x>``\n");
  });

  it("uses tags where Markdown markers would touch other text", () => {
    const md = writeMarkdown(make([{ type: "paragraph", content: [
      { type: "text", text: "a", styles: { bold: true } }, { type: "text", text: "b", styles: { italic: true } },
      { type: "text", text: "c", styles: { strike: true } }, { type: "text", text: "d", styles: {} }] }]));
    expect(md).toContain("<strong>a</strong><em>b</em><s>c</s>d");
  });

  it("starts a new list where a number restarts", () => {
    const items = [{ type: "numberedListItem", content: "one" }, { type: "numberedListItem", props: { start: 5 }, content: "five" }];
    expect(writeMarkdown(make(items))).toContain("1. one\n\n<!-- -->\n\n5. five");
  });

  it("keeps spaces inside code", () => {
    const code = (text: string) => writeMarkdown(make([{ type: "paragraph", content: [{ type: "text", text, styles: { code: true } }] }]));
    // A reader strips one space from each end when both ends have one, so one is added.
    expect(code("  x  ")).toBe("# My page\n\n`   x   `\n");
    expect(code(" x")).toBe("# My page\n\n` x`\n");
  });

  it("keeps a cell that spans 101 rows", () => {
    const rows = Array.from({ length: 101 }, (_, y) => ({ cells: y === 0 ? [{ type: "tableCell", props: { rowspan: 101 }, content: "tall" }, "r0"] : [`r${y}`] }));
    const doc = make([{ type: "table", content: { type: "tableContent", rows } }]);
    expect(writeMarkdown(doc)).toContain("|  | r100 |");
    expect(writeText(doc)).toContain("\tr100");
    expect(writeHtml(doc)).toContain('rowspan="101"');
  });

  it("puts spaces outside bold markers", () => {
    expect(writeMarkdown(make([{ type: "paragraph", content: [{ type: "text", text: "hi ", styles: { bold: true } }, { type: "text", text: "you", styles: {} }] }]))).toContain("**hi** you");
  });

  it("lines up a cell that spans rows", () => {
    const md = writeMarkdown(make([{ type: "table", content: { type: "tableContent", rows: [
      { cells: [{ type: "tableCell", props: { rowspan: 2 }, content: "tall" }, "b"] }, { cells: ["c"] }] } }]));
    expect(md).toContain("| tall | b |\n| --- | --- |\n|  | c |");
  });
});

describe("html", () => {
  it("shows saved line breaks in every text element", () => {
    const html = writeHtml(make([]));
    expect(html).toContain("h1,h2,h3,h4,h5,h6,blockquote,p,li,th,td{white-space:pre-wrap}");
  });

  it("keeps the structure of each block", () => {
    const html = writeHtml(make(ALL_BLOCKS, ["Recorded: Dec 3"]));
    for (const part of ["<h1>My page</h1>", "<h2>Section two</h2>", "<h6>Section six</h6>", "<strong>bold </strong>", "<u>under </u>", "<s>struck </s>",
      '<a href="https://example.com/a">site</a>', "<li>Bullet one<ul><li>Bullet nested</li></ul></li><li>Bullet two</li>",
      '<ol start="3"><li>Number three</li><li>Number four</li></ol>', "☑ Done item", "☐ Open item", "<blockquote>Quoted</blockquote>",
      "b &lt; 2", "<th>Head A</th>", "<hr>", "Recorded: Dec 3"])
      expect(html).toContain(part);
  });
});

describe("html colors", () => {
  it("uses the editor's own shades, so red on red stays readable", () => {
    const html = writeHtml(make([{ type: "paragraph", content: [{ type: "text", text: "x", styles: { textColor: "red", backgroundColor: "red" } }] }]));
    expect(html).toContain('style="color:#e03e3e;background-color:#fbe4e4"');
  });
  it("keeps a color set on a whole block or cell, unless the words have their own", () => {
    const words = [{ type: "text", text: "a", styles: {} }, { type: "text", text: "b", styles: { textColor: "blue" } }];
    const html = writeHtml(make([
      { type: "paragraph", props: { textColor: "red", backgroundColor: "default" }, content: words },
      { type: "table", content: { type: "tableContent", rows: [{ cells: [{ type: "tableCell", props: { backgroundColor: "green" }, content: "c" }] }] } },
    ]));
    for (const part of ['<span style="color:#e03e3e">a</span>', '<span style="color:#0b6e99">b</span>', '<span style="background-color:#ddedea">c</span>']) expect(html).toContain(part);
  });
  it("has a shade for every editor color", () => {
    for (const [name, c] of Object.entries(COLORS_DEFAULT)) {
      const html = writeHtml(make([{ type: "paragraph", content: [{ type: "text", text: "x", styles: { textColor: name, backgroundColor: name } }] }]));
      expect(html).toContain(`color:${c.text};background-color:${c.background}`);
    }
  });
});

describe("text", () => {
  it("writes a link's address once, after all of its words", () => {
    const link = { type: "link", href: "https://example.com/", content: [{ type: "text", text: "Geek", styles: { bold: true } }, { type: "text", text: "space", styles: {} }] };
    expect(writeText(make([{ type: "paragraph", content: [link] }]))).toBe("My page\n\nGeekspace (https://example.com/)\n");
  });

  it("keeps a link's address inside a table", () => {
    const cell = [{ type: "link", href: "https://example.com/d", content: "Read here" }];
    expect(writeText(make([{ type: "table", content: { type: "tableContent", rows: [{ cells: [cell] }] } }]))).toContain("Read here (https://example.com/d)");
  });

  it("indents nested items and marks checks", () => {
    const text = writeText(make(ALL_BLOCKS));
    for (const part of ["• Bullet one\n  • Bullet nested", "3. Number three\n4. Number four", "☑ Done item\n☐ Open item"]) expect(text).toContain(part);
  });
});
