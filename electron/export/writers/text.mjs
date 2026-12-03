// WHAT: writes an export document as plain text.
import { tableGrid } from "../model.mjs";
import { eachNumbered, mediaLabel, onOneLine } from "./common.mjs";

const LIST = new Set(["bulletListItem", "numberedListItem", "checkListItem", "toggleListItem"]);

/** A link's address goes once, after all its words: bold inside a link makes several runs. */
function withHref(runs) {
  let label = "";
  return runs.map((run, i) => {
    if (!run.href) return run.text;
    label += run.text;
    if (runs[i + 1]?.href === run.href) return run.text;
    const address = label === run.href ? "" : ` (${run.href})`;
    label = "";
    return run.text + address;
  }).join("");
}

function body(block, number) {
  switch (block.type) {
    case "bulletListItem":
    case "toggleListItem":
      return `• ${withHref(block.runs)}`;
    case "numberedListItem":
      return `${number}. ${withHref(block.runs)}`;
    case "checkListItem":
      return `${block.checked ? "☑" : "☐"} ${withHref(block.runs)}`;
    case "codeBlock":
      return block.text;
    case "divider":
      return "----------";
    case "table":
      return tableGrid(block.rows).map((row) => row.map((cell) => onOneLine(withHref(cell))).join("\t")).join("\n");
    case "image":
    case "video":
    case "audio":
    case "file":
      return `[${mediaLabel(block)}]${block.href ? ` ${block.href}` : ""}`;
    default:
      return withHref(block.runs);
  }
}

function render(blocks, indent) {
  let out = "";
  let previous;
  eachNumbered(blocks, (block, number) => {
    const text = body(block, number).split("\n").map((line) => indent + line).join("\n");
    if (previous) out += LIST.has(previous.type) && LIST.has(block.type) ? "\n" : "\n\n";
    out += text;
    if (block.children.length > 0) out += `\n${render(block.children, `${indent}  `)}`;
    previous = block;
  });
  return out;
}

export function writeText(doc) {
  const parts = [doc.title, ...(doc.header.length ? [doc.header.join("\n")] : []), render(doc.blocks, "")];
  return `${parts.filter(Boolean).join("\n\n")}\n`;
}
