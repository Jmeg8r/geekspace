// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import { documentFromBlockNote } from "../electron/export/model.mjs";
import { writeDocx } from "../electron/export/writers/docx.mjs";
import { ALL_BLOCKS } from "./exportFixture";

// WHAT: the Word file's real XML: structure, header and Word's own limits (spec R3, R4).
const parser = new DOMParser();

async function word(blocks: object[], header: string[] = [], title = "My page") {
  const out = await writeDocx(documentFromBlockNote({ title, content: JSON.stringify(blocks), header }));
  const files = unzipSync(new Uint8Array(out.data));
  const read = (name: string) => {
    const xml = strFromU8(files[name]);
    const parsed = parser.parseFromString(xml, "text/xml");
    expect(parsed.querySelector("parsererror")).toBeNull();
    return parsed;
  };
  const all = (node: Document | Element, tag: string) => [...node.getElementsByTagName(tag)];
  const document = read("word/document.xml");
  const paragraphs = all(document, "w:p");
  const textOf = (node: Element) => all(node, "w:t").map((t) => t.textContent).join("");
  const find = (text: string) => {
    const hit = paragraphs.filter((p) => textOf(p).includes(text));
    expect(hit.length).toBeGreaterThan(0);
    return hit[hit.length - 1];
  };
  const attr = (node: Document | Element, tag: string, name = "w:val") => all(node, tag)[0]?.getAttribute(name) ?? undefined;
  return { ...out, files, read, all, document, paragraphs, textOf, find, attr };
}

describe("Word structure", () => {
  it("keeps every visible word of all 14 blocks", async () => {
    const w = await word(ALL_BLOCKS);
    const text = w.paragraphs.map((p) => w.textOf(p)).join("\n");
    for (const part of ["My page", "Section two", "Section six", "bold", "italic", "under", "struck", "code()", "red", "site",
      "Bullet one", "Bullet nested", "Number three", "Number four", "☑ Done item", "☐ Open item", "Inside toggle", "Quoted",
      "const a = 1;", "b < 2", "Head A", "a|b", "cell", "pic.png", "A picture", "clip.mp4", "talk.mp3", "bundle.zip"])
      expect(text).toContain(part);
  });

  it("maps the title and heading levels", async () => {
    const w = await word(ALL_BLOCKS);
    expect(w.attr(w.find("My page"), "w:pStyle")).toBe("Heading1");
    expect(w.attr(w.find("Section two"), "w:pStyle")).toBe("Heading2");
    expect(w.attr(w.find("Section six"), "w:pStyle")).toBe("Heading6");
    expect(w.all(w.find("Inside toggle"), "w:pStyle")).toHaveLength(0);
  });

  it("puts the meeting header in small italics, and only when there is one", async () => {
    const w = await word([], ["Recorded: Dec 3, 2026", "Duration: 52m 47s", "Summary by: gemma4:31b-mlx"]);
    for (const line of ["Recorded: Dec 3, 2026", "Duration: 52m 47s", "Summary by: gemma4:31b-mlx"]) {
      const p = w.find(line);
      expect(w.all(p, "w:i")).toHaveLength(1);
      expect(w.attr(p, "w:sz")).toBe("18");
      expect(w.all(p, "w:numPr")).toHaveLength(0);
    }
    expect((await word([])).paragraphs).toHaveLength(1);
  });

  it("keeps text styles, editor colors and links", async () => {
    const w = await word(ALL_BLOCKS);
    const run = (text: string) => {
      const hit = w.all(w.document, "w:r").filter((r) => w.textOf(r).trim() === text);
      expect(hit).toHaveLength(1);
      return hit[0];
    };
    expect(w.all(run("bold"), "w:b")).toHaveLength(1);
    expect(w.all(run("italic"), "w:i")).toHaveLength(1);
    expect(w.attr(run("under"), "w:u")).toBe("single");
    expect(w.all(run("struck"), "w:strike")).toHaveLength(1);
    expect(w.attr(run("code()"), "w:rFonts", "w:ascii")).toBe("Courier New");
    expect(w.attr(run("red"), "w:color")).toBe("E03E3E");
    expect(strFromU8(w.files["word/_rels/document.xml.rels"])).toContain('Target="https://example.com/a"');
  });

  it("indents bullets half an inch per level", async () => {
    const w = await word(ALL_BLOCKS);
    expect(w.attr(w.find("Bullet one"), "w:ind", "w:left")).toBe("720");
    expect(w.attr(w.find("Bullet nested"), "w:ind", "w:left")).toBe("1440");
    expect(w.attr(w.find("Bullet nested"), "w:ilvl")).toBe("1");
  });
});

describe("Word numbering", () => {
  const item = (content: string, start?: number) => ({ type: "numberedListItem", ...(start !== undefined && { props: { start } }), content });

  it("gives each list its own count and start", async () => {
    const w = await word([item("item-a", 3), item("item-b"), { type: "paragraph", content: "gap" }, item("item-c"), item("item-d", 3)]);
    const id = (t: string) => w.attr(w.find(t), "w:numId");
    expect(id("item-a")).toBe(id("item-b"));
    expect(new Set([id("item-a"), id("item-c"), id("item-d")]).size).toBe(3);
    const numbering = w.read("word/numbering.xml");
    const start = (t: string) => {
      const num = w.all(numbering, "w:num").filter((n) => n.getAttribute("w:numId") === id(t));
      expect(num).toHaveLength(1);
      return w.attr(num[0], "w:startOverride");
    };
    expect([start("item-a"), start("item-c"), start("item-d")]).toEqual(["3", "1", "3"]);
  });

  it("restarts nested lists under each item", async () => {
    const w = await word([{ ...item("one"), children: [item("x1")] }, { ...item("two"), children: [item("y1")] }]);
    expect(w.attr(w.find("x1"), "w:numId")).not.toBe(w.attr(w.find("y1"), "w:numId"));
    expect(w.attr(w.find("one"), "w:numId")).toBe(w.attr(w.find("two"), "w:numId"));
    expect(w.attr(w.find("x1"), "w:ind", "w:left")).toBe("1440");
  });

  it("counts on from a start below zero, as text", async () => {
    const w = await word([item("item-a", -1), item("item-b"), item("item-c")]);
    expect(["item-a", "item-b", "item-c"].map((t) => w.textOf(w.find(t)))).toEqual(["-1. item-a", "0. item-b", "1. item-c"]);
  });

  it("writes a number Word cannot count to (over 32767) as text", async () => {
    const w = await word([item("big", 32768), { type: "paragraph", content: "gap" }, item("neg", -1), { type: "paragraph", content: "gap" }, item("fits", 32767)]);
    expect(w.textOf(w.find("big"))).toBe("32768. big");
    expect(w.textOf(w.find("neg"))).toBe("-1. neg");
    expect(w.textOf(w.find("fits"))).toBe("fits");
  });
});

describe("Word tables", () => {
  const table = (rows: object[], headerRows = 0) => ({ type: "table", content: { type: "tableContent", headerRows, rows } });
  const cell = (content: string, props: { colspan?: number; rowspan?: number } = {}) => ({ type: "tableCell", props, content });

  it("marks header rows and merges cells both ways", async () => {
    const w = await word([table([{ cells: [cell("wide", { colspan: 2 }), "c"] }, { cells: [cell("tall", { rowspan: 2 }), "e", "f"] }, { cells: ["h", "i"] }], 1)]);
    const rows = w.all(w.document, "w:tr");
    expect(rows).toHaveLength(3);
    expect(w.all(rows[0], "w:tblHeader")).toHaveLength(1);
    expect(w.all(rows[1], "w:tblHeader")).toHaveLength(0);
    expect(w.attr(rows[0], "w:gridSpan")).toBe("2");
    expect(w.attr(rows[1], "w:vMerge")).toBe("restart");
    expect(w.attr(rows[2], "w:vMerge")).toBe("continue");
    expect(rows.map((r) => w.all(r, "w:tc").length)).toEqual([2, 3, 3]);
    expect(w.all(rows[2], "w:tc").map((c) => w.textOf(c))).toEqual(["", "h", "i"]);
  });

  it("fills short and empty rows, which Word cannot open", async () => {
    const w = await word([table([{ cells: ["a", "b"] }, { cells: ["c"] }, { cells: [] }])]);
    expect(w.all(w.document, "w:tr").map((r) => w.all(r, "w:tc").length)).toEqual([2, 2, 2]);
    const empty = await word([table([]), table([{ cells: [] }])]);
    expect(empty.all(empty.document, "w:tbl")).toHaveLength(0);
  });

  it("keeps every cell when merged cells collide", async () => {
    const at = (text: string, colspan: number, rowspan: number) => cell(text, { colspan, rowspan });
    const rows = [{ cells: [at("A", 1, 1), at("B", 1, 2)] }, { cells: [at("C", 4, 1), at("D", 1, 2)] }, { cells: [at("E", 2, 1), at("F", 3, 1), at("G", 1, 1)] }];
    const w = await word([table(rows)]);
    expect(w.all(w.document, "w:tc").map((c) => w.textOf(c)).join("")).toBe("ABCDEFG");
    const spans = w.all(w.document, "w:tr").map((r) => w.all(r, "w:tc").reduce((sum, c) => sum + Number(w.attr(c, "w:gridSpan") ?? 1), 0));
    expect(new Set(spans).size).toBe(1);
  });

  it("writes a table over Word's 63 columns as lines, with a warning", async () => {
    const wide = (n: number) => [table([{ cells: Array.from({ length: n }, (_, i) => `c${i}`) }])];
    const fits = await word(wide(63));
    expect(fits.all(fits.document, "w:tbl")).toHaveLength(1);
    expect(fits.warnings).toEqual([]);
    const over = await word(wide(64));
    expect(over.all(over.document, "w:tbl")).toHaveLength(0);
    expect(over.textOf(over.find("c63"))).toContain("c0");
    expect(over.warnings).toEqual(["A table with more than 63 columns was exported as lines of text."]);
  });

  it("keeps a nested table inside a US Letter page", async () => {
    const nested = (n: number): object[] => JSON.parse('[{"type":"paragraph","content":"p","children":'.repeat(n) + JSON.stringify([table([{ cells: ["a", "b"] }])]) + "}]".repeat(n));
    for (const [levels, indent] of [[0, 0], [8, 5760]]) {
      const w = await word(nested(levels));
      expect(w.attr(w.document, "w:pgSz", "w:w")).toBe("12240");
      expect(w.attr(w.document, "w:tblInd", "w:w") ?? "0").toBe(String(indent));
      const grid = w.all(w.document, "w:gridCol").reduce((sum, g) => sum + Number(g.getAttribute("w:w")), 0);
      expect(grid + indent).toBe(9360);
      expect(w.attr(w.document, "w:tblW", "w:type")).toBe("dxa");
      expect(Number(w.attr(w.document, "w:tblW", "w:w")) + indent).toBe(9360);
    }
  });

  it("keeps tables apart and never ends the page with one", async () => {
    const w = await word([table([{ cells: ["a"] }]), table([{ cells: ["b"] }])]);
    const body = w.all(w.document, "w:body")[0];
    const tags = [...body.children].map((n) => n.tagName);
    expect(tags.filter((t) => t === "w:tbl")).toHaveLength(2);
    tags.forEach((t, i) => t === "w:tbl" && expect(tags[i + 1]).toBe("w:p"));
  });
});

const table64 = () => ({ type: "table", content: { type: "tableContent", rows: [{ cells: Array.from({ length: 64 }, () => "x") }] } });

describe("Word safety", () => {
  it("removes characters XML forbids and keeps the rest", async () => {
    const w = await word([{ type: "paragraph", content: "a\u0000b\u000bc\ufffed\ud800e 😀 <&>" }], ["h\u0001"], "t\u0002<x>");
    expect(w.textOf(w.find("abcde"))).toBe("abcde 😀 <&>");
    expect(w.textOf(w.find("t<x>"))).toBe("t<x>");
    w.read("docProps/core.xml");
  });

  it("keeps words the Word library would turn into page numbers", async () => {
    for (const text of ["CURRENT", "TOTAL_PAGES", "TOTAL_PAGES_IN_SECTION", "SECTION"]) {
      const w = await word([{ type: "paragraph", content: text }, { type: "codeBlock", content: `a\t${text}` }], [text], text);
      expect(w.paragraphs.filter((p) => w.textOf(p).includes(text))).toHaveLength(4);
      expect(w.all(w.document, "w:instrText")).toHaveLength(0);
    }
  });

  it("keeps a replacement mark that is really in the text", async () => {
    const w = await word([{ type: "paragraph", content: "before \ufffd after" }]);
    expect(w.textOf(w.find("before"))).toBe("before \ufffd after");
  });

  it("exports a paragraph of 130000 lines", async () => {
    const w = await writeDocx(documentFromBlockNote({ title: "T", content: JSON.stringify([{ type: "paragraph", content: "x\n".repeat(130_000) }]) }));
    expect(w.data.length).toBeGreaterThan(0);
  }, 60_000);

  it("keeps line breaks, tabs and spaces", async () => {
    const w = await word([{ type: "paragraph", content: "a\n\tb  c" }, { type: "codeBlock", content: "x\n  y" }]);
    const p = w.find("b  c");
    expect(w.all(p, "w:br")).toHaveLength(1);
    expect(w.all(p, "w:tab")).toHaveLength(1);
    expect(w.all(w.find("  y"), "w:br")).toHaveLength(1);
    expect(w.all(p, "w:t").some((t) => t.getAttribute("xml:space") === "preserve")).toBe(true);
  });

  it("writes a link over 2000 characters as text, once", async () => {
    const link = (n: number) => `https://example.com/${"a".repeat(n - 20)}`;
    const para = (href: string) => [{ type: "paragraph", content: [{ type: "link", href, content: [{ type: "text", text: "Ge", styles: { bold: true } }, { type: "text", text: "ek", styles: {} }] }] }];
    const fits = await word(para(link(2000)));
    expect(fits.all(fits.document, "w:hyperlink")).toHaveLength(1);
    const over = await word(para(link(2001)));
    expect(over.all(over.document, "w:hyperlink")).toHaveLength(0);
    expect(over.textOf(over.find("Geek"))).toBe(`Geek (${link(2001)})`);
  });

  it("passes on warnings from reading the document, once each", async () => {
    const w = await word([{ type: "image", props: { url: "http://127.0.0.1:3210/api/storage/1", name: "p" } }, table64()]);
    expect(w.warnings).toEqual(["An image stored in Geekspace was exported by name only.", "A table with more than 63 columns was exported as lines of text."]);
  });

  it("flattens nesting past 9 levels and says so", async () => {
    const nest = (n: number) => JSON.parse('[{"type":"bulletListItem","content":"x","children":'.repeat(n) + "[]" + "}]".repeat(n));
    expect((await word(nest(9))).warnings).toEqual([]);
    const deep = await word(nest(10));
    expect(deep.warnings).toEqual(["Items nested more than 9 levels deep were exported at level 9."]);
    expect(Math.max(...deep.all(deep.document, "w:ind").map((n) => Number(n.getAttribute("w:left"))))).toBe(6480);
  });
});
