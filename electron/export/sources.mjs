// WHAT: reads one stored document from Convex by its kind and id (spec R2, R3, Design: Loading).
import { dayDocument } from "./dayRecord.mjs";
import { uploadKind } from "./docKinds.mjs";
import { meetingBlocks, meetingHeader, withoutRecordedLine } from "./meeting.mjs";
import { readMarkdown } from "./readMarkdown.mjs";

const MISSING = "This document could not be found.";
const MAX_TEXT_MB = 25;
const MAX_TEXT_BYTES = MAX_TEXT_MB * 1024 * 1024;

const isDocument = (page) => Boolean(page) && !page.trashed && page.kind !== "database";

async function readText(response) {
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.length;
    if (size > MAX_TEXT_BYTES) throw new Error(`This file is over ${MAX_TEXT_MB} MB, so it was not converted. Save the original instead.`);
    chunks.push(chunk);
  }
  let text;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks));
  } catch (err) {
    throw new Error("This file is not readable as text. Save the original instead.", { cause: err });
  }
  if (text.includes("\0")) throw new Error("This file is not readable as text. Save the original instead.");
  return text.replace(/\r\n?/g, "\n");
}

/** Text between blank lines is one paragraph; line breaks inside it are kept. */
function textBlocks(text) {
  const paragraphs = [];
  let current = [];
  for (const line of [...text.split("\n"), ""]) {
    if (line.trim() !== "") current.push(line);
    else if (current.length > 0) {
      paragraphs.push({ type: "paragraph", content: current.join("\n") });
      current = [];
    }
  }
  return paragraphs;
}

const READ = {
  markdown: readMarkdown,
  text: (text) => ({ blocks: textBlocks(text), warnings: [] }),
  code: (text) => ({ blocks: [{ type: "codeBlock", content: text }], warnings: [] }),
};

/**
 * `query(name, args)` runs a Convex query, for example query("pages:get", { pageId }).
 * `fetchStored(url)` gets a file from Geekspace's own storage, and only from there.
 */
export function createLoader(query, { fetchStored, timeZone }) {
  async function notes(page, pageId) {
    const meeting = await query("meetings:getByPage", { pageId });
    if (!meeting) return { title: page.title, content: page.content, header: [] };
    return { title: page.title, content: withoutRecordedLine(page.content, meeting.recordedLine), header: meetingHeader(meeting, timeZone) };
  }

  async function upload(docId) {
    const doc = await query("docs:get", { docId });
    if (!doc) throw new Error(MISSING);
    if (!doc.url) throw new Error("This file is no longer stored, so it cannot be saved.");
    return doc;
  }

  async function stored(url) {
    let response;
    try {
      response = await fetchStored(url);
    } catch (err) {
      throw new Error("This file could not be read from Geekspace's storage.", { cause: err });
    }
    if (!response.ok) throw new Error(`This file could not be read (HTTP ${response.status}).`);
    return response;
  }

  const readers = {
    async page(id) {
      const page = await query("pages:get", { pageId: id });
      if (!page || page.trashed) throw new Error(MISSING);
      if (!isDocument(page)) throw new Error("A whole database cannot be exported yet.");
      return notes(page, id);
    },
    async row(id) {
      const found = await query("rows:get", { rowId: id });
      if (!found) throw new Error(MISSING);
      return { title: found.row.title, content: found.row.content };
    },
    async meeting(id) {
      const meeting = await query("meetings:get", { meetingId: id });
      if (!meeting) throw new Error(MISSING);
      const page = meeting.pageId ? await query("pages:get", { pageId: meeting.pageId }) : null;
      if (isDocument(page)) return notes(page, meeting.pageId);
      const blocks = meetingBlocks(meeting);
      if (blocks.length === 0) throw new Error("This meeting has no notes or transcript yet.");
      return { title: meeting.title, content: JSON.stringify(blocks), header: meetingHeader(meeting, timeZone) };
    },
    async doc(id) {
      const doc = await upload(id);
      const kind = uploadKind(doc.name, doc.mime);
      if (!kind) throw new Error("Only the original of this file can be saved.");
      const { blocks, warnings } = await READ[kind](await readText(await stored(doc.url)));
      return { title: doc.name.replace(/\.[^.\s]{1,16}$/, "") || doc.name, content: JSON.stringify(blocks), warnings };
    },
  };

  return {
    load: ({ kind, id, screens }) => (kind === "day" ? dayDocument(query, { day: id, screens }) : readers[kind](id)),
    /** The upload itself. Nothing is fetched until open() is called. */
    async original(id) {
      const doc = await upload(id);
      return { name: doc.name, open: async () => (await stored(doc.url)).body ?? [] };
    },
  };
}
