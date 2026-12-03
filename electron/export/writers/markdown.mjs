// WHAT: writes an export document as Markdown (GitHub style).
// WHY: text is escaped so that words which look like Markdown or HTML stay words.
import { tableGrid } from "../model.mjs";
import { eachNumbered, mediaLabel, onOneLine } from "./common.mjs";

const LIST = new Set(["bulletListItem", "numberedListItem", "checkListItem", "toggleListItem"]);

const escape = (text) =>
  text
    .replace(/[\\`*_[\]>|~&!]/g, "\\$&")
    // An entity, not a backslash: a viewer that ignores Markdown escapes must not see a tag.
    .replace(/</g, "&lt;")
    .replace(/^([ \t]*)([#+=-])/gm, "$1\\$2")
    .replace(/^([ \t]*\d+)([.)])/gm, "$1\\$2");

// A reduce, not Math.max(...): spreading every match overflows the stack on a large code block.
const longestTicks = (text) => (text.match(/`+/g) ?? []).reduce((most, ticks) => Math.max(most, ticks.length), 0);

function codeSpan(text) {
  const ticks = "`".repeat(longestTicks(text) + 1);
  // Readers strip one space from each end when both ends have one, so one is added to survive it.
  const stripped = text.startsWith(" ") && text.endsWith(" ") && text.trim() !== "";
  const pad = stripped || text.startsWith("`") || text.endsWith("`") ? " " : "";
  return `${ticks}${pad}${text.replace(/\n/g, " ")}${pad}${ticks}`;
}

const target = (href) => `<${href.replace(/[<>|\s]/g, encodeURIComponent)}>`;

const STYLES = ["bold", "italic", "underline", "strike", "code", "href"];

/** Joins neighbours that look the same in Markdown (colors do not show): two code spans side by
 * side would otherwise share their backticks, and text between them could leave the code. */
function joined(runs) {
  const out = [];
  let parts = [];
  runs.forEach((run, i) => {
    parts.push(run.text);
    const next = runs[i + 1];
    if (next && STYLES.every((key) => run[key] === next[key])) return;
    out.push({ ...run, text: parts.join("") });
    parts = [];
  });
  return out;
}

const isSpaceOrEdge = (char) => char === undefined || char.trim() === "";

function inline(source, inTable = false) {
  const runs = joined(source);
  return runs.map((run, i) => {
    const { text } = run;
    // Markers must touch the words, so outer spaces move outside them. Code keeps its own.
    const core = run.code ? text : text.trim();
    const before = run.code ? "" : text.slice(0, text.length - text.trimStart().length);
    const after = run.code ? "" : text.slice(text.trimEnd().length);
    if (core === "") return i === 0 ? "" : text;
    // Tables split on a pipe even inside code.
    const code = () => (inTable ? codeSpan(core).replace(/\|/g, "\\|") : codeSpan(core));
    // Every run is escaped as if it began a line: an earlier run may end in a line break, or in
    // a number that a leading "." would turn into a list. A spare backslash does not show.
    let out = run.code ? code() : escape(core).replace(/^[.)]/, "\\$&");
    // Markers that touch other text can be misread, so tags are used there instead.
    const apart =
      (before !== "" || isSpaceOrEdge(runs[i - 1]?.text.at(-1))) && (after !== "" || isSpaceOrEdge(runs[i + 1]?.text[0]));
    const wrap = (mark, tag) => (apart ? `${mark}${out}${mark}` : `<${tag}>${out}</${tag}>`);
    if (run.bold) out = wrap("**", "strong");
    if (run.italic) out = wrap("*", "em");
    if (run.strike) out = wrap("~~", "s");
    if (run.underline) out = `<u>${out}</u>`;
    if (run.href) out = `[${out}](${target(run.href)})`;
    // Four spaces at the start of a line would mean code.
    return (i === 0 ? "" : before) + out + after;
  }).join("");
}

const lines = (runs) => inline(runs).replace(/\n/g, "\\\n");
const oneLine = (runs) => onOneLine(inline(runs));

function table(block) {
  const grid = tableGrid(block.rows).map((row) => row.map((cell) => inline(cell, true).replace(/\n/g, "<br>").trim()));
  if (grid.length === 0) return "";
  const row = (cells) => `| ${cells.join(" | ")} |`;
  return [row(grid[0]), row(grid[0].map(() => "---")), ...grid.slice(1).map(row)].join("\n");
}

function marker(block, number) {
  if (block.type === "numberedListItem") return `${number}. `;
  if (block.type === "checkListItem") return block.checked ? "- [x] " : "- [ ] ";
  return "- ";
}

const indentBy = (text, width) => text.replace(/\n(?=[^\n])/g, `\n${" ".repeat(width)}`);

function body(block) {
  switch (block.type) {
    case "heading":
      return `${"#".repeat(block.level)} ${oneLine(block.runs)}`;
    case "quote":
      return `> ${lines(block.runs).replace(/\n/g, "\n> ")}`;
    case "codeBlock": {
      const fence = "`".repeat(Math.max(3, longestTicks(block.text) + 1));
      return `${fence}${block.language.replace(/[^\w+#.-]/g, "")}\n${block.text}\n${fence}`;
    }
    case "divider":
      return "---";
    case "table":
      return table(block);
    case "image":
    case "video":
    case "audio":
    case "file": {
      const label = onOneLine(escape(mediaLabel(block)));
      return block.href ? `[${label}](${target(block.href)})` : label;
    }
    default:
      return lines(block.runs);
  }
}

function render(blocks) {
  let out = "";
  let previous;
  let previousNumber = 0;
  eachNumbered(blocks, (block, number) => {
    const isList = LIST.has(block.type);
    let text;
    if (isList) {
      const mark = marker(block, number);
      const width = block.type === "numberedListItem" ? mark.length : 2;
      text = mark + indentBy(lines(block.runs), width);
      if (block.children.length > 0) {
        const gap = LIST.has(block.children[0].type) ? "\n" : "\n\n";
        text += indentBy(gap + render(block.children), width);
      }
    } else {
      // Markdown has no nesting outside lists (four spaces would mean code), so children follow.
      text = [body(block), render(block.children)].filter(Boolean).join("\n\n");
    }
    // Without a break, "1." then "5." reads as one list: 1, 2. A comment is Markdown's list break.
    const restarts = previousNumber > 0 && block.start !== undefined && block.start !== previousNumber + 1;
    if (restarts) out += "\n\n<!-- -->\n\n";
    else if (previous) out += isList && LIST.has(previous.type) ? "\n" : "\n\n";
    out += text;
    previous = block;
    previousNumber = number;
  });
  return out;
}

export function writeMarkdown(doc) {
  const meta = doc.header.map((line) => `*${escape(line)}*`).join("  \n");
  const title = `# ${onOneLine(escape(doc.title))}`;
  return `${[title, meta, render(doc.blocks)].filter(Boolean).join("\n\n")}\n`;
}
