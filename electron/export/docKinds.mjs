// WHAT: which uploads can be converted, and how they are read (spec R2). Used by the page and by main.
// WHY an exact list: a Word file's type also contains "xml", so a loose match would call it text.
const TEXT = new Set([
  "application/json", "application/xml", "application/yaml", "application/x-yaml", "application/javascript",
  "application/x-javascript", "application/typescript", "application/x-typescript", "application/x-sh", "application/x-python", "application/csv",
]);
const MARKDOWN_NAME = /\.(md|markdown)$/i;

/** "markdown", "text" (prose), "code" (exact text), or null when only the original can be saved. */
export function uploadKind(name, mime) {
  const type = mime.split(";")[0].trim().toLowerCase();
  if (type === "text/markdown" || type === "text/x-markdown") return "markdown";
  if (type === "text/plain") return MARKDOWN_NAME.test(name) ? "markdown" : "text";
  return type.startsWith("text/") || TEXT.has(type) ? "code" : null;
}
