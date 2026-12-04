// WHAT: writes an export document as one self-contained web page (no scripts, no outside requests).
import { SHADES, mediaLabel } from "./common.mjs";

const ENTITY = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escape = (text) => text.replace(/[&<>"']/g, (c) => ENTITY[c]);
const LIST_TAG = { bulletListItem: "ul", toggleListItem: "ul", numberedListItem: "ol", checkListItem: "ul" };

// WHY "Arial Unicode MS" in print: macOS's own fallback font for Chinese, Japanese and some symbols
// prints as blank space in a PDF. This one ships with macOS and prints them as the same characters.
const STYLE = `body{font-family:-apple-system,"Segoe UI",sans-serif;line-height:1.5;max-width:46rem;margin:2rem auto;padding:0 1rem;color:#222}
table{border-collapse:collapse}th,td{border:1px solid #bbb;padding:.3rem .6rem;text-align:left;vertical-align:top}
pre{background:#f4f4f4;padding:.75rem;white-space:pre-wrap}blockquote{border-left:3px solid #bbb;margin-left:0;padding-left:1rem}
.meta{font-size:.8rem;font-style:italic}.nested{margin-left:1.5rem}.checks{list-style:none;padding-left:1rem}
h1,h2,h3,h4,h5,h6,blockquote,p,li,th,td{white-space:pre-wrap}
body{overflow-wrap:anywhere}img{max-width:100%;height:auto}tr{break-inside:avoid}
@media print{body{max-width:none;margin:0;padding:0;font-family:-apple-system,"Segoe UI","Arial Unicode MS",sans-serif}table{width:100%}img{max-height:8in;break-inside:avoid}th,td{padding:2px}}`;

function inline(runs) {
  return runs.map((run) => {
    let out = escape(run.text);
    if (run.code) out = `<code>${out}</code>`;
    if (run.bold) out = `<strong>${out}</strong>`;
    if (run.italic) out = `<em>${out}</em>`;
    if (run.underline) out = `<u>${out}</u>`;
    if (run.strike) out = `<s>${out}</s>`;
    const css = [run.textColor && `color:${SHADES[run.textColor].text}`, run.backgroundColor && `background-color:${SHADES[run.backgroundColor].background}`].filter(Boolean);
    if (css.length) out = `<span style="${css.join(";")}">${out}</span>`;
    return run.href ? `<a href="${escape(run.href)}">${out}</a>` : out;
  }).join("");
}

function table(block) {
  const rows = block.rows.map((cells, y) => {
    const tag = y < block.headerRows ? "th" : "td";
    return `<tr>${cells.map((cell) => {
      const span = (cell.colspan > 1 ? ` colspan="${cell.colspan}"` : "") + (cell.rowspan > 1 ? ` rowspan="${cell.rowspan}"` : "");
      return `<${tag}${span}>${inline(cell.runs)}</${tag}>`;
    }).join("")}</tr>`;
  });
  return `<table>${rows.join("")}</table>`;
}

function body(block) {
  switch (block.type) {
    case "heading":
      return `<h${block.level}>${inline(block.runs)}</h${block.level}>`;
    case "quote":
      return `<blockquote>${inline(block.runs)}</blockquote>`;
    case "codeBlock":
      return `<pre><code>${escape(block.text)}</code></pre>`;
    case "divider":
      return "<hr>";
    case "table":
      return table(block);
    case "image":
    case "video":
    case "audio":
    case "file": {
      if (block.picture) {
        const { type, data } = block.picture;
        const image = `<p><img alt="${escape(block.name)}" src="data:image/${type};base64,${data.toString("base64")}"></p>`;
        return block.caption ? `${image}<p>${escape(block.caption)}</p>` : image;
      }
      const label = escape(mediaLabel(block));
      return `<p>${block.href ? `<a href="${escape(block.href)}">${label}</a>` : label}</p>`;
    }
    default:
      return `<p>${inline(block.runs)}</p>`;
  }
}

function render(blocks) {
  let out = "";
  for (let i = 0; i < blocks.length; ) {
    const { type } = blocks[i];
    const tag = LIST_TAG[type];
    if (!tag) {
      const { children } = blocks[i];
      out += body(blocks[i]) + (children.length ? `<div class="nested">${render(children)}</div>` : "");
      i += 1;
      continue;
    }
    const start = blocks[i].start;
    let items = "";
    let first = true;
    // A numbered item with its own start number begins a new list.
    while (i < blocks.length && blocks[i].type === type && (first || blocks[i].start === undefined)) {
      const mark = type === "checkListItem" ? (blocks[i].checked ? "☑ " : "☐ ") : "";
      items += `<li>${mark}${inline(blocks[i].runs)}${render(blocks[i].children)}</li>`;
      first = false;
      i += 1;
    }
    const attrs = (start !== undefined && start !== 1 ? ` start="${start}"` : "") + (type === "checkListItem" ? ' class="checks"' : "");
    out += `<${tag}${attrs}>${items}</${tag}>`;
  }
  return out;
}

export function writeHtml(doc) {
  const title = escape(doc.title);
  const meta = doc.header.map((line) => `<p class="meta">${escape(line)}</p>`).join("");
  return `<!doctype html>
<html><head><meta charset="utf-8"><title>${title}</title><style>${STYLE}</style></head>
<body><h1>${title}</h1>${meta}${render(doc.blocks)}</body></html>
`;
}
