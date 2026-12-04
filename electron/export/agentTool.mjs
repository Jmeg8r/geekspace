// WHAT: ARCHITECT's export_document tool, shared by both lanes (spec R7). It lives in Electron
// main, not in the MCP server, so outside programs that use that server cannot write files.
// The model gets back a path and warnings, never the document, so it cannot change the words.
import { z } from "zod";
import { EXPORT_FORMATS } from "./names.mjs";

export const EXPORT_TOOL_NAME = "export_document";
const KINDS = ["page", "row", "meeting", "doc"];
const DAY_REFUSED =
  "ARCHITECT cannot export a Day record. Tell James to use the Share button on the Day record page.";

const NOT_HERE =
  "In this lane, export_document exports pages and rows only (meeting notes are pages). Meetings and uploaded files can be exported from ARCHITECT's Local lane, or with the Share button.";

const said = (kinds) => (kinds.length > 1 ? `${kinds.slice(0, -1).join(", ")} or ${kinds.at(-1)}` : kinds[0]);

function describe(kinds) {
  return (
    `Save one Geekspace document as a file in Geekspace's exports folder. kind is ${said(kinds)}; id is that item's id. ` +
    "format is docx (Word), pdf, md (Markdown), html or txt. fileName is optional and is only a title: the date, time and extension are added. " +
    "Returns the file's path. Day records cannot be exported here."
  );
}

// Loose types on purpose: a wrong value gets an answer the model can act on, not a schema error.
function fieldsFor(kinds) {
  return {
    kind: z.string().describe(said(kinds)),
    id: z.string().describe("The item's id"),
    format: z.string().describe("docx, pdf, md, html or txt"),
    fileName: z.string().optional().describe("Optional title for the file"),
  };
}

function problem({ kind, id, format, fileName }, kinds) {
  if (typeof kind === "string" && /day/i.test(kind)) return DAY_REFUSED;
  if (KINDS.includes(kind) && !kinds.includes(kind)) return NOT_HERE;
  if (!kinds.includes(kind)) return `kind must be ${said(kinds)}. ${DAY_REFUSED}`;
  if (typeof id !== "string" || !/^[a-z0-9]{1,64}$/i.test(id)) return "id must be an item's id. Look it up again.";
  if (!EXPORT_FORMATS.includes(format)) return `format must be one of ${EXPORT_FORMATS.join(", ")}.`;
  if (fileName !== undefined && typeof fileName !== "string") return "fileName must be text, or left out.";
  return null;
}

/**
 * `service` is the export service; `folder()` is where files go; `now()` is the clock.
 * `settle({ kind, id })` has the app window save that document's edits first, and resolves to
 * why it could not, or null. `run(args, onEvent)` resolves to { text, isError } and never throws.
 * `limitedTo(kinds)` is the same tool for fewer kinds (the Claude lane: spec, Risks).
 */
export function createExportTool({ service, folder, now, settle }, kinds = KINDS) {
  const fields = fieldsFor(kinds);
  return {
    name: EXPORT_TOOL_NAME,
    description: describe(kinds),
    fields,
    parameters: z.toJSONSchema(z.object(fields)),
    limitedTo: (fewer) => createExportTool({ service, folder, now, settle }, KINDS.filter((k) => fewer.includes(k))),
    async run(args, onEvent) {
      const wrong = problem(args ?? {}, kinds);
      if (wrong) return { text: wrong, isError: true };
      try {
        const unsaved = await settle({ kind: args.kind, id: args.id });
        if (unsaved) return { text: `Not exported: ${unsaved}`, isError: true };
        const { filePath, format, warnings, exportId } = await service.exportToFolder(args, { folder: folder(), now });
        onEvent({ type: "export", exportId, fileName: filePath.split(/[\\/]/).at(-1) });
        return { text: JSON.stringify({ filePath, format, warnings }), isError: false };
      } catch (err) {
        return { text: `Not exported: ${String(err?.message ?? err)}`, isError: true };
      }
    },
  };
}
