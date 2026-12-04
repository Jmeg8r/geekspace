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

/** "<safe title>.<format>": never empty, reserved, over-long, or a path. */
export function exportFileName(title, format) {
  if (!EXPORT_FORMATS.includes(format)) throw new Error(`Unknown export format: ${format}`);
  const extension = `.${format}`;
  let base = trimEnds(String(title ?? "").toWellFormed().replace(FORBIDDEN, ""));
  const dot = base.lastIndexOf(".");
  if (dot > 0 && EXPORT_FORMATS.includes(base.slice(dot + 1).toLowerCase())) base = trimEnds(base.slice(0, dot));
  if (RESERVED.test(base)) base = `_${base}`;

  let kept = "";
  for (const char of base) {
    const next = kept + char + extension;
    if (next.length > MAX_NAME_CHARS || Buffer.byteLength(next) > MAX_NAME_BYTES) break;
    kept += char;
  }
  return (trimEnds(kept) || "Untitled") + extension;
}
