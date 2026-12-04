// WHAT: turns a document title into a file name that is legal on macOS and Windows (spec R8).
export const EXPORT_FORMATS = ["docx", "pdf", "md", "html", "txt"];

const MAX_NAME_CHARS = 120;
// APFS allows 255 UTF-8 bytes; the rest leaves room for a timestamp and a collision suffix.
const MAX_NAME_BYTES = 200;
// eslint-disable-next-line no-control-regex -- control characters are what this removes
const FORBIDDEN = /[<>:"/\\|?*\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
const RESERVED = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(\.|$)/i;

// A loop, not a regex: a trailing-space regex rescans every long gap in a title.
function trimEnds(text) {
  const drop = (char) => char === "." || char.trim() === "";
  let start = 0;
  let end = text.length;
  while (start < end && drop(text[start])) start += 1;
  while (end > start && drop(text[end - 1])) end -= 1;
  return text.slice(start, end);
}

/** The longest safe name made of `base` and `extension`: never empty, reserved, or a path. */
function fit(base, extension) {
  const start = RESERVED.test(base) ? `_${base}` : base;
  let kept = "";
  for (const char of start) {
    const next = kept + char + extension;
    if (next.length > MAX_NAME_CHARS || Buffer.byteLength(next) > MAX_NAME_BYTES) break;
    kept += char;
  }
  return (trimEnds(kept) || "Untitled") + extension;
}

const clean = (text) => trimEnds(String(text ?? "").toWellFormed().replace(FORBIDDEN, ""));

/** "<safe title>.<format>": never empty, reserved, over-long, or a path. */
export function exportFileName(title, format) {
  if (!EXPORT_FORMATS.includes(format)) throw new Error(`Unknown export format: ${format}`);
  let base = clean(title);
  const dot = base.lastIndexOf(".");
  if (dot > 0 && EXPORT_FORMATS.includes(base.slice(dot + 1).toLowerCase())) base = trimEnds(base.slice(0, dot));
  return fit(base, `.${format}`);
}

const two = (n) => String(n).padStart(2, "0");

/** ARCHITECT's name for a file: "<title>-YYYY-MM-DD-HHmm[-n].<format>". The date, time and number always fit. */
export function agentFileName(title, format, when, n) {
  if (!EXPORT_FORMATS.includes(format)) throw new Error(`Unknown export format: ${format}`);
  const stamp = `${when.getFullYear()}-${two(when.getMonth() + 1)}-${two(when.getDate())}-${two(when.getHours())}${two(when.getMinutes())}`;
  const base = exportFileName(title, format).slice(0, -(format.length + 1));
  return fit(base === "Untitled" && !clean(title) ? "Untitled" : base, `-${stamp}${n > 1 ? `-${n}` : ""}.${format}`);
}

/** An upload's own name, made safe the same way. Its extension is kept as it is. */
export function originalFileName(name) {
  const base = clean(name);
  const extension = /\.[^.\s]{1,16}$/.exec(base)?.[0] ?? "";
  return fit(trimEnds(base.slice(0, base.length - extension.length)), extension);
}
