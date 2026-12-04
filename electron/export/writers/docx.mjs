// WHAT: writes an export document as a Word file (spec R3, R4).
// WHY: Word refuses a whole file over one bad value, so its own limits are handled here:
// characters XML forbids, 63 table columns, long link addresses, 9 list levels, big numbers.
import {
  AlignmentType, BorderStyle, Document, ExternalHyperlink, HeadingLevel, ImageRun, LevelFormat, Packer, Paragraph, ShadingType,
  Tab, Table, TableCell, TableRow, TextRun, VerticalMergeType, WidthType,
} from "docx";
import { tableCells, tableGrid } from "../model.mjs";
import { SHADES, eachNumbered, mediaLabel } from "./common.mjs";

const HALF_INCH = 720; // in twips, Word's unit: 1440 to the inch
const HANGING = 360;
// US Letter with one-inch margins; the library would use A4.
const PAGE = { width: 12_240, height: 15_840 };
const MARGIN = 1440;
const PAGE_TEXT_WIDTH = PAGE.width - 2 * MARGIN;
const META_HALF_POINTS = 18;
const MAX_LEVELS = 9;
const MAX_COLUMNS = 63;
const MAX_LINK = 2000;
const MAX_NUMBER = 32_767;
const TWIPS_PER_PIXEL = 15;
const MAX_PICTURE_HEIGHT = 816; // 8.5 inches, in pixels
const WORD_PICTURES = { png: "png", gif: "gif", jpeg: "jpg" };
const MONO = "Courier New";
const BULLETS = "bullets";
const HEADINGS = [
  HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3,
  HeadingLevel.HEADING_4, HeadingLevel.HEADING_5, HeadingLevel.HEADING_6,
];

// eslint-disable-next-line no-control-regex -- control characters are what this removes
const FORBIDDEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g;
// Not toWellFormed(): that swaps half an emoji for U+FFFD, which then shows as a mark.
const LONE = /[\ud800-\udfff]/gu;
const clean = (text) => text.replace(FORBIDDEN, "").replace(LONE, "");

const hex = (color) => color.slice(1).toUpperCase();

function textRuns(run, extra = {}) {
  const style = {
    ...(run.bold && { bold: true }),
    ...(run.italic && { italics: true }),
    ...(run.underline && { underline: {} }),
    ...(run.strike && { strike: true }),
    ...(run.code && { font: MONO }),
    ...(run.textColor && { color: hex(SHADES[run.textColor].text) }),
    ...(run.backgroundColor && {
      shading: { type: ShadingType.CLEAR, color: "auto", fill: hex(SHADES[run.backgroundColor].background) },
    }),
    ...extra,
  };
  // `text`, never a string in `children`: there the library turns some words ("CURRENT",
  // "SECTION") into page numbers. So a tab is a run of its own.
  return clean(run.text).split(/\r\n|\r|\n/).flatMap((line, i) =>
    line.split("\t").flatMap((text, n) => {
      const piece = new TextRun({ ...style, ...(i > 0 && n === 0 && { break: 1 }), text });
      return n === 0 ? [piece] : [new TextRun({ ...style, children: [new Tab()] }), piece];
    })
  );
}

/** Words and links in order; a link made of several styled pieces stays one link. */
function inline(runs, extra) {
  const out = [];
  for (let i = 0; i < runs.length; ) {
    const { href } = runs[i];
    const group = [];
    while (i < runs.length && runs[i].href === href) group.push(runs[i++]);
    if (href && href.length <= MAX_LINK) {
      out.push(new ExternalHyperlink({ link: clean(href), children: group.flatMap((run) => textRuns(run, { style: "Hyperlink", ...extra })) }));
      continue;
    }
    // Pushed one by one: spreading every line of a long paragraph overflows the stack.
    if (href) group.push({ text: ` (${href})` });
    for (const run of group) for (const piece of textRuns(run, extra)) out.push(piece);
  }
  return out;
}

function createWriter(earlier) {
  const warnings = new Set(earlier);
  const starts = new Set();
  let lists = 0;

  function table(block, left) {
    const rows = tableCells(block.rows);
    const width = rows[0]?.reduce((sum, cell) => sum + cell.colspan, 0) ?? 0;
    if (width === 0) return [];
    if (width > MAX_COLUMNS) {
      warnings.add(`A table with more than ${MAX_COLUMNS} columns was exported as lines of text.`);
      return tableGrid(block.rows).map((row) => {
        const cells = row.flatMap((runs, i) => (i === 0 ? runs : [{ text: "\t" }, ...runs]));
        return new Paragraph({ indent: { left }, children: inline(cells) });
      });
    }
    // A nested table gets only the room left beside its indent, or it would run off the page.
    const room = PAGE_TEXT_WIDTH - left;
    const base = Math.floor(room / width);
    const merges = { start: VerticalMergeType.RESTART, continue: VerticalMergeType.CONTINUE };
    const out = new Table({
      width: { size: room, type: WidthType.DXA },
      columnWidths: Array.from({ length: width }, (_, x) => (x < room - base * width ? base + 1 : base)),
      ...(left > 0 && { indent: { size: left, type: WidthType.DXA } }),
      rows: rows.map((cells, y) => {
        const isHeader = y < block.headerRows;
        return new TableRow({
          ...(isHeader && { tableHeader: true }),
          children: cells.map((cell) => new TableCell({
            ...(cell.colspan > 1 && { columnSpan: cell.colspan }),
            ...(cell.merge && { verticalMerge: merges[cell.merge] }),
            children: [new Paragraph({ children: inline(cell.runs, isHeader ? { bold: true } : {}) })],
          })),
        });
      }),
    });
    // Word joins two tables that touch, and a page may not end with one.
    return [out, new Paragraph({})];
  }

  function picture(block, left) {
    const { type, width, height, data } = block.picture;
    const label = new Paragraph({ indent: { left }, children: inline([{ text: mediaLabel(block) }]) });
    if (!WORD_PICTURES[type] || width < 1 || height < 1) {
      warnings.add("A picture of a kind Word cannot hold was exported by name only.");
      return [label];
    }
    const scale = Math.min(1, (PAGE_TEXT_WIDTH - left) / TWIPS_PER_PIXEL / width, MAX_PICTURE_HEIGHT / height);
    const size = { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
    const alt = clean(block.name || "Picture");
    const out = [new Paragraph({
      indent: { left },
      children: [new ImageRun({ type: WORD_PICTURES[type], data, transformation: size, altText: { name: alt, title: alt, description: alt } })],
    })];
    if (block.caption) out.push(new Paragraph({ indent: { left }, children: inline([{ text: block.caption }]) }));
    return out;
  }

  function listItem(block, number, level, list) {
    const left = HALF_INCH * (level + 1);
    const indent = { left, hanging: HANGING };
    const children = inline(block.runs);
    if (block.type === "checkListItem")
      return new Paragraph({ indent, children: [new TextRun(block.checked ? "☑ " : "☐ "), ...children] });
    if (block.type !== "numberedListItem") return new Paragraph({ numbering: { reference: BULLETS, level }, indent, children });
    if (list.start < 0 || number > MAX_NUMBER) return new Paragraph({ indent, children: [new TextRun(`${number}. `), ...children] });
    starts.add(list.start);
    // Level 0 of a list of its own, moved by its indent: lists that share a definition would
    // carry on each other's count at deeper levels.
    return new Paragraph({ numbering: { reference: `number-${list.start}`, level: 0, instance: list.id }, indent, children });
  }

  function block(value, number, depth, list) {
    const level = Math.min(depth, MAX_LEVELS - 1);
    if (depth >= MAX_LEVELS) warnings.add(`Items nested more than ${MAX_LEVELS} levels deep were exported at level ${MAX_LEVELS}.`);
    const left = HALF_INCH * level;
    const indent = { left };
    switch (value.type) {
      case "bulletListItem":
      case "toggleListItem":
      case "numberedListItem":
      case "checkListItem":
        return [listItem(value, number, level, list)];
      case "heading":
        return [new Paragraph({ heading: HEADINGS[value.level - 1], indent, children: inline(value.runs) })];
      case "quote":
        return [new Paragraph({
          indent: { left: left + HALF_INCH },
          border: { left: { style: BorderStyle.SINGLE, size: 12, space: 8, color: "BBBBBB" } },
          children: inline(value.runs),
        })];
      case "codeBlock":
        return [new Paragraph({
          indent,
          shading: { type: ShadingType.CLEAR, color: "auto", fill: "F4F4F4" },
          children: textRuns({ text: value.text, code: true }),
        })];
      case "divider":
        return [new Paragraph({ thematicBreak: true })];
      case "table":
        return table(value, left);
      case "image":
      case "video":
      case "audio":
      case "file":
        if (value.picture) return picture(value, left);
        return [new Paragraph({ indent, children: inline([{ text: mediaLabel(value), ...(value.href && { href: value.href }) }]) })];
      default:
        return [new Paragraph({ indent, children: inline(value.runs) })];
    }
  }

  function render(blocks, depth) {
    const out = [];
    let list;
    eachNumbered(blocks, (value, number) => {
      if (value.type !== "numberedListItem") list = undefined;
      else if (!list || value.start !== undefined) {
        lists += 1;
        list = { start: number, id: lists };
      }
      out.push(...block(value, number, depth, list), ...render(value.children, depth + 1));
    });
    return out;
  }

  return { render, warnings, starts };
}

const levelIndent = (level) => ({ paragraph: { indent: { left: HALF_INCH * (level + 1), hanging: HANGING } } });

export async function writeDocx(doc) {
  const writer = createWriter(doc.warnings);
  const title = clean(doc.title);
  const children = [
    new Paragraph({ heading: HeadingLevel.HEADING_1, children: textRuns({ text: title }) }),
    ...doc.header.map((line) => new Paragraph({ children: textRuns({ text: line, italic: true }, { size: META_HALF_POINTS }) })),
    ...writer.render(doc.blocks, 0),
  ];
  const bullets = Array.from({ length: MAX_LEVELS }, (_, level) => ({
    level, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT, style: levelIndent(level),
  }));
  const numbers = [...writer.starts].map((start) => ({
    reference: `number-${start}`,
    levels: [{ level: 0, start, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT, style: levelIndent(0) }],
  }));
  const file = new Document({
    title,
    creator: "Geekspace",
    lastModifiedBy: "Geekspace",
    numbering: { config: [{ reference: BULLETS, levels: bullets }, ...numbers] },
    sections: [{
      properties: { page: { size: PAGE, margin: { top: MARGIN, right: MARGIN, bottom: MARGIN, left: MARGIN } } },
      children,
    }],
  });
  return { data: await Packer.toBuffer(file), warnings: [...writer.warnings] };
}
