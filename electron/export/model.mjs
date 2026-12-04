// WHAT: turns saved BlockNote JSON into the one form every export writer reads (spec R4, R5, R10).
// WHY: saved blocks come in many shapes (partial seeds, string content, plain or object table
// cells). Reading them once here keeps the writers simple, and whatever cannot be kept in full
// is recorded in `warnings` instead of being lost without a word.
import { isSafeExternalUrl } from "../desktopSafety.mjs";

export const MODEL_BLOCK_TYPES = [
  "paragraph", "heading", "bulletListItem", "numberedListItem", "checkListItem", "toggleListItem",
  "quote", "codeBlock", "table", "divider", "image", "video", "audio", "file",
];

const MAX_SOURCE_MB = 25;
const MAX_SOURCE_BYTES = MAX_SOURCE_MB * 1024 * 1024;
// Table rows and cells count too, so one huge table cannot get around the limit.
const MAX_BLOCKS = 10_000;
const MAX_DEPTH = 100;
const MAX_HEADING_LEVEL = 6;
const MAX_GRID = 100_000;
const MEDIA = new Set(["image", "video", "audio", "file"]);
const COLORS = new Set(["gray", "brown", "red", "orange", "yellow", "green", "blue", "purple", "pink"]);
const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);
const UNREADABLE = "This document cannot be read, so it was not exported.";

const isObject = (value) => Object.prototype.toString.call(value) === "[object Object]";
const asText = (value) => (value === undefined || value === null ? "" : String(value));

function color(value) {
  return COLORS.has(value) ? value : undefined;
}

function whole(value, fallback, max) {
  return Number.isInteger(value) && value >= 1 ? Math.min(value, max) : fallback;
}

/** A color set on a whole block or cell covers its words, unless a word has its own. */
function tint(runs, props) {
  const textColor = color(props.textColor);
  const backgroundColor = color(props.backgroundColor);
  if (!textColor && !backgroundColor) return runs;
  return runs.map((run) => ({ ...(textColor && { textColor }), ...(backgroundColor && { backgroundColor }), ...run }));
}

function isLoopback(url) {
  return URL.canParse(url) && LOOPBACK.has(new URL(url).hostname);
}

function createReader() {
  const warnings = new Set();
  let blocks = 0;

  function count() {
    blocks += 1;
    if (blocks > MAX_BLOCKS) throw new Error(`This document is too long to export (over ${MAX_BLOCKS} blocks, table rows or cells).`);
  }

  function checkDepth(depth) {
    if (depth >= MAX_DEPTH) throw new Error("This document is nested too deeply to export.");
  }

  function runs(content, depth = 0, href) {
    checkDepth(depth);
    if (content === undefined || content === null) return [];
    if (!Array.isArray(content)) {
      if (!isObject(content)) return content === "" ? [] : [{ text: asText(content), ...(href && { href }) }];
      return runs([content], depth + 1, href);
    }
    return content.flatMap((item) => {
      if (!isObject(item)) return runs(asText(item), depth + 1, href);
      if (item.type === "link") {
        const target = asText(item.href);
        const safe = isSafeExternalUrl(target);
        if (!safe) warnings.add("A link with an unsafe address was exported as plain text.");
        return runs(item.content, depth + 1, safe ? new URL(target).href : undefined);
      }
      if (item.type !== "text") {
        warnings.add(`Inline content of an unknown kind (${asText(item.type) || "none"}) was exported as plain text.`);
        return runs(item.text ?? item.content, depth + 1, href);
      }
      if (asText(item.text) === "") return [];
      const styles = isObject(item.styles) ? item.styles : {};
      const textColor = color(styles.textColor);
      const backgroundColor = color(styles.backgroundColor);
      return [{
        text: asText(item.text),
        ...(href && { href }),
        ...(styles.bold === true && { bold: true }),
        ...(styles.italic === true && { italic: true }),
        ...(styles.underline === true && { underline: true }),
        ...(styles.strike === true && { strike: true }),
        ...(styles.code === true && { code: true }),
        ...(textColor && { textColor }),
        ...(backgroundColor && { backgroundColor }),
      }];
    });
  }

  function table(content) {
    if (!isObject(content) || !Array.isArray(content.rows)) throw new Error(UNREADABLE);
    const rows = content.rows.map((row) => {
      count();
      if (!Array.isArray(row?.cells)) throw new Error(UNREADABLE);
      return row.cells.map((cell) => {
        count();
        const props = isObject(cell) && isObject(cell.props) ? cell.props : {};
        const inner = isObject(cell) && cell.type === "tableCell" ? cell.content : cell;
        return { runs: tint(runs(inner), props), colspan: whole(props.colspan, 1, Infinity), rowspan: whole(props.rowspan, 1, Infinity) };
      });
    });
    // Lays the table out once now, so one that is too large is refused before any writer runs.
    tableGrid(rows);
    const headerRows = Number.isInteger(content.headerRows) ? content.headerRows : 0;
    return { rows, headerRows };
  }

  function media(type, props) {
    const raw = asText(props.url);
    const local = isLoopback(raw);
    const linked = !local && isSafeExternalUrl(raw) ? new URL(raw).href : undefined;
    if (type === "image") warnings.add(local ? "An image stored in Geekspace was exported by name only." : "An image from the web was exported as a link.");
    else if (local) warnings.add("A file stored in Geekspace was exported by name only.");
    return { name: asText(props.name), caption: asText(props.caption), source: raw, ...(linked && { href: linked }) };
  }

  function block(value, depth) {
    if (!isObject(value)) throw new Error(UNREADABLE);
    checkDepth(depth);
    count();
    const props = isObject(value.props) ? value.props : {};
    const children = list(value.children, depth + 1);
    const type = asText(value.type);
    if (MEDIA.has(type)) return { type, ...media(type, props), children };
    switch (type) {
      case "divider":
        return { type, children };
      case "table":
        return { type, ...table(value.content), children };
      case "codeBlock":
        return { type, language: asText(props.language), text: runs(value.content).map((r) => r.text).join(""), children };
      case "heading":
        return { type, level: whole(props.level, 1, MAX_HEADING_LEVEL), runs: tint(runs(value.content), props), children };
      case "checkListItem":
        return { type, checked: props.checked === true, runs: tint(runs(value.content), props), children };
      case "numberedListItem":
        return { type, ...(Number.isInteger(props.start) && { start: props.start }), runs: tint(runs(value.content), props), children };
      case "paragraph":
      case "bulletListItem":
      case "toggleListItem":
      case "quote":
        return { type, runs: tint(runs(value.content), props), children };
      default:
        warnings.add(`A block of an unknown kind (${type || "none"}) was exported as plain text.`);
        return { type: "paragraph", runs: tint(runs(value.content), props), children };
    }
  }

  function list(value, depth) {
    if (value === undefined || value === null) return [];
    if (!Array.isArray(value)) throw new Error(UNREADABLE);
    return value.map((item) => block(item, depth));
  }

  return { list, warnings };
}

function parse(content) {
  if (content === undefined || content === "") return [];
  if (Buffer.byteLength(content) > MAX_SOURCE_BYTES) throw new Error(`This document is too large to export (over ${MAX_SOURCE_MB} MB).`);
  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch (err) {
    throw new Error(UNREADABLE, { cause: err });
  }
  if (!Array.isArray(parsed)) throw new Error(UNREADABLE);
  return parsed;
}

/** Read one saved document. Throws on unreadable or over-limit content; never exports part of it. */
export function documentFromBlockNote({ title, content, header = [] }) {
  const reader = createReader();
  const blocks = reader.list(parse(content), 0);
  return { title: asText(title).trim() || "Untitled", header, blocks, warnings: [...reader.warnings] };
}

/** A table as equal-length rows: spanned positions become empty cells, for formats without spans. */
export function tableGrid(rows) {
  // held[x]: how many more rows a tall cell above still covers column x.
  const held = [];
  const grid = rows.map((cells) => {
    const line = [];
    const isHeld = (x) => (held[x] ?? 0) > 0;
    const next = held.map((n) => Math.max(0, (n ?? 0) - 1));
    let x = 0;
    for (const cell of cells) {
      while (isHeld(x)) line[x++] = [];
      // Checked before the cell is laid out: a few merged cells can cover millions of positions.
      if ((x + cell.colspan) * rows.length > MAX_GRID) throw new Error("A table is too large to export.");
      for (let dx = 0; dx < cell.colspan; dx++) {
        line[x + dx] = dx === 0 ? cell.runs : [];
        next[x + dx] = Math.max(next[x + dx] ?? 0, cell.rowspan - 1);
      }
      x += cell.colspan;
    }
    held.splice(0, held.length, ...next);
    return line;
  });
  const width = Math.max(0, ...grid.map((line) => line.length));
  return grid.map((line) => Array.from({ length: width }, (_, x) => line[x] ?? []));
}

/** A table as rows of cells that line up, for formats with merged cells: `merge` is "start" on a
 * tall cell and "continue" on the cells under it. Gaps become empty cells. */
export function tableCells(rows) {
  const width = tableGrid(rows).reduce((most, line) => Math.max(most, line.length), 0);
  // above[x]: the tall cell that starts at column x and still covers rows below.
  let above = [];
  return rows.map((cells) => {
    const line = [];
    const below = [];
    const queue = [...cells];
    for (let x = 0; x < width; ) {
      const tall = above[x];
      if (tall) {
        line.push({ runs: [], colspan: tall.colspan, merge: "continue" });
        if (tall.left > 1) below[x] = { ...tall, left: tall.left - 1 };
        x += tall.colspan;
        continue;
      }
      const cell = queue.shift() ?? { runs: [], colspan: 1, rowspan: 1 };
      let colspan = 1;
      while (colspan < cell.colspan && x + colspan < width && !above[x + colspan]) colspan += 1;
      line.push({ runs: cell.runs, colspan, ...(cell.rowspan > 1 && { merge: "start" }) });
      if (cell.rowspan > 1) below[x] = { colspan, left: cell.rowspan - 1 };
      x += colspan;
    }
    above = below;
    return line;
  });
}
