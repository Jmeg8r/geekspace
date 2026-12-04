// WHAT: one day of the Day Recorder as a document (spec R9): the summary, everything said and, only
// when asked for, the text read from screenshots. Pictures are never read here.
// WHY pages: the screen shows a day's first 500 rows, and an export must have them all.
import { summaryNote } from "./daySummaryNote.mjs";

const PAGE_ROWS = 100;
const MAX_ROWS = 10_000;
const MAX_TEXT_MB = 25;
const MAX_TEXT_BYTES = MAX_TEXT_MB * 1024 * 1024;

/** A local day as its first and last moment. A clock change gives a 23- or 25-hour day. */
function dayWindow(day) {
  const [year, month, date] = day.split("-").map(Number);
  const from = new Date(year, month - 1, date);
  const named = `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, "0")}-${String(from.getDate()).padStart(2, "0")}`;
  if (named !== day) throw new Error("Invalid export request");
  return { from: from.getTime(), to: new Date(year, month - 1, date + 1).getTime() };
}

const tidy = (text) => text.replace(/ /g, " ");
const clock = (ms) => tidy(new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }));

const heading = (content) => ({ type: "heading", props: { level: 2 }, content });
const entry = (label, text) => ({ type: "paragraph", content: [{ type: "text", text: label, styles: { bold: true } }, { type: "text", text: `\n${text}`, styles: {} }] });
const section = (title, blocks) => (blocks.length > 0 ? [heading(title), ...blocks] : []);

function summaryBlocks(summary) {
  if (!summary) return [];
  const note = summary.omitted ? summaryNote(summary.omitted) : null;
  return [...summary.items.map((item) => ({ type: "bulletListItem", content: item.text })), ...(note ? [{ type: "paragraph", content: note }] : [])];
}

/** `query(name, args)` runs a Convex query. */
export async function dayDocument(query, { day, screens }) {
  const { from, to } = dayWindow(day);
  let rows = 0;
  let bytes = 0;

  async function everyRow(name, textOf) {
    const out = [];
    for (let cursor = null, done = false; !done; ) {
      const page = await query(name, { from, to, paginationOpts: { numItems: PAGE_ROWS, cursor } });
      for (const row of page.page) {
        rows += 1;
        bytes += Buffer.byteLength(textOf(row));
        if (rows > MAX_ROWS || bytes > MAX_TEXT_BYTES) throw new Error(`This day is too long to export (over ${MAX_ROWS} rows or ${MAX_TEXT_MB} MB of text).`);
        if (textOf(row).trim() !== "") out.push(row);
      }
      done = page.isDone;
      cursor = page.continueCursor;
    }
    return out;
  }

  const summary = summaryBlocks(await query("assistant:daySummary", { day }));
  const said = await everyRow("assistant:dayTranscripts", (row) => row.text);
  const seen = screens ? await everyRow("assistant:dayScreens", (row) => row.ocrText) : [];
  const blocks = [
    ...section("Summary", summary),
    ...section("Transcripts", said.map((row) => entry(clock(row.start), row.text))),
    ...section("Screenshot text", seen.map((row) => entry([clock(row.takenAt), row.appBundleId].filter(Boolean).join(" · "), row.ocrText))),
  ];
  if (blocks.length === 0) throw new Error(`This day has no summary or transcripts${screens ? ", and no screenshot text" : ""}.`);
  const title = `Day record, ${new Date(from).toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" })}`;
  return { title, content: JSON.stringify(blocks) };
}
