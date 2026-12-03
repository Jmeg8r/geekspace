import { describe, expect, it } from "vitest";
import { defaultBlockSpecs } from "@blocknote/core";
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
      "**bold**", "*italic*", "<u>under</u>", "~~struck~~", "`code()`", "[site](<https://example.com/a>)",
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
  it("keeps the structure of each block", () => {
    const html = writeHtml(make(ALL_BLOCKS, ["Recorded: Dec 3"]));
    for (const part of ["<h1>My page</h1>", "<h2>Section two</h2>", "<h6>Section six</h6>", "<strong>bold</strong>", "<u>under</u>", "<s>struck</s>",
      '<a href="https://example.com/a">site</a>', "<li>Bullet one<ul><li>Bullet nested</li></ul></li><li>Bullet two</li>",
      '<ol start="3"><li>Number three</li><li>Number four</li></ol>', "☑ Done item", "☐ Open item", "<blockquote>Quoted</blockquote>",
      "b &lt; 2", "<th>Head A</th>", "<hr>", "Recorded: Dec 3"])
      expect(html).toContain(part);
  });
});

describe("text", () => {
  it("indents nested items and marks checks", () => {
    const text = writeText(make(ALL_BLOCKS));
    for (const part of ["• Bullet one\n  • Bullet nested", "3. Number three\n4. Number four", "☑ Done item\n☐ Open item"]) expect(text).toContain(part);
  });
});
