// WHAT: a meeting's header lines and, when it has no notes page, its own fields as blocks (spec R3).
const PARAGRAPH_CHARS = 420;

/** Recorded, Duration and Summary by; a missing value is left out. Times are in this computer's zone. */
export function meetingHeader({ startedAt, durationSec, modelUsed }, timeZone) {
  // Newer date data puts a narrow space before PM; a plain one reads the same everywhere.
  const when = new Date(startedAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone }).replace(/ /g, " ");
  return [
    `Recorded: ${when}`,
    ...(durationSec ? [`Duration: ${Math.floor(durationSec / 60)}m ${durationSec % 60}s`] : []),
    ...(modelUsed ? [`Summary by: ${modelUsed}`] : []),
  ];
}

function textOf(content) {
  if (!Array.isArray(content)) return content;
  return content.every((part) => part?.type === "text") ? content.map((part) => part.text).join("") : undefined;
}

/** Drops the generated first line, which the header repeats. Only an exact match goes; an edited line stays. */
export function withoutRecordedLine(content, line) {
  let blocks;
  try {
    blocks = JSON.parse(content);
  } catch {
    return content; // Unreadable content is refused, with its own message, when it is converted.
  }
  const first = Array.isArray(blocks) ? blocks[0] : undefined;
  const isLine = first?.type === "paragraph" && !first.children?.length && textOf(first.content) === line;
  return isLine ? JSON.stringify(blocks.slice(1)) : content;
}

const nonEmpty = (text) => (text ?? "").split(/\n+/).map((line) => line.trim()).filter(Boolean);

function transcriptParagraphs(transcript) {
  const out = [];
  let buffer = "";
  for (const line of nonEmpty(transcript)) {
    buffer = buffer ? `${buffer} ${line}` : line;
    if (buffer.length > PARAGRAPH_CHARS) {
      out.push(buffer);
      buffer = "";
    }
  }
  return buffer ? [...out, buffer] : out;
}

export function meetingBlocks({ summary, keyPoints = [], decisions = [], actionItems = [], transcript }) {
  const section = (title, blocks) => (blocks.length > 0 ? [{ type: "heading", props: { level: 2 }, content: title }, ...blocks] : []);
  const bullets = (items) => items.map((content) => ({ type: "bulletListItem", content }));
  const paragraphs = (items) => items.map((content) => ({ type: "paragraph", content }));
  return [
    ...section("Summary", paragraphs(nonEmpty(summary))),
    ...section("Key points", bullets(keyPoints)),
    ...section("Decisions", bullets(decisions)),
    ...section("Action items", actionItems.map((content) => ({ type: "checkListItem", props: { checked: false }, content }))),
    ...section("Transcript", paragraphs(transcriptParagraphs(transcript))),
  ];
}
