// WHAT: the desktop side of Share: read, convert, ask where to save, write (spec R5 to R8).
// WHY: the page gets back an export id, never a path, so it can only open or share a file made
// here. Electron's parts are passed in, so plain Node can test the rules.
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { IMAGE_BY_NAME, documentFromBlockNote } from "./model.mjs";
import { EXPORT_FORMATS, agentFileName, exportFileName, originalFileName } from "./names.mjs";

const KINDS = ["page", "row", "meeting", "doc", "day"];
const ORIGINAL = "original";
// ARCHITECT may not export a Day record or a Knowledge answer (spec R7).
const AGENT_KINDS = ["page", "row", "meeting", "doc"];
const MAX_NUMBERED = 100;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[a-z0-9]{1,64}$/i;
const MAX_TITLE = 1000;
const MAX_REMEMBERED = 100;
const NO_LINKS = ["ENOTSUP", "EOPNOTSUPP", "EPERM", "ENOSYS", "EISDIR"];
const NO_PICTURES = "Pictures are not included in Markdown or text files.";

const hasImage = (blocks) => blocks.some((b) => b.type === "image" || hasImage(b.children));

/** `screens` is only for a day: whether the text read from screenshots is included. */
function checked({ kind, id, format, title, knowledge, screens }) {
  const titleOk = title === undefined || (typeof title === "string" && title.length <= MAX_TITLE);
  const shape = kind === "day" ? DAY : ID;
  const sourceOk = kind === "knowledge" ? id === undefined : KINDS.includes(kind) && typeof id === "string" && shape.test(id);
  const screensOk = screens === undefined || (kind === "day" && typeof screens === "boolean");
  const formatOk = EXPORT_FORMATS.includes(format) || (kind === "doc" && format === ORIGINAL);
  if (!sourceOk || !formatOk || !titleOk || !screensOk) throw new Error("Invalid export request");
  return { kind, id, format, title, knowledge, screens };
}

/** Text formats name each picture instead; one warning says so. */
function withoutPictures(doc) {
  const warnings = doc.warnings.filter((w) => w !== IMAGE_BY_NAME);
  return { ...doc, warnings: hasImage(doc.blocks) ? [...warnings, NO_PICTURES] : warnings };
}

export function createExportService({ load, original, chooseFile, showInFolder, shareFile, writePdf, addImages, platform, rename = fs.promises.rename, link = fs.promises.link }) {
  const made = new Map();
  const canShare = platform === "darwin";

  // Each writer is loaded on first use, so the app starts no slower for having them.
  const convert = {
    async md(doc) {
      const { writeMarkdown } = await import("./writers/markdown.mjs");
      const plain = withoutPictures(doc);
      return { data: writeMarkdown(plain), warnings: plain.warnings };
    },
    async txt(doc) {
      const { writeText } = await import("./writers/text.mjs");
      const plain = withoutPictures(doc);
      return { data: writeText(plain), warnings: plain.warnings };
    },
    async html(doc) {
      const { writeHtml } = await import("./writers/html.mjs");
      const full = await addImages(doc);
      return { data: writeHtml(full), warnings: full.warnings };
    },
    async docx(doc) {
      const { writeDocx } = await import("./writers/docx.mjs");
      return writeDocx(await addImages(doc));
    },
    async pdf(doc) {
      return writePdf(await addImages(doc));
    },
  };

  /** Never replaces a file. A link appears all at once; some disks (exFAT) have none, so those copy. */
  async function placeNew(temporary, target) {
    try {
      await link(temporary, target);
    } catch (err) {
      if (!NO_LINKS.includes(err?.code)) throw err;
      await fs.promises.copyFile(temporary, target, fs.constants.COPYFILE_EXCL);
    }
  }

  const temporaryIn = (folder) => path.join(folder, `.geekspace-${randomUUID()}.tmp`);

  /** A finished file appears all at once, or not at all. */
  async function write(target, data, mayReplace) {
    const temporary = temporaryIn(path.dirname(target));
    try {
      await fs.promises.writeFile(temporary, data, { mode: 0o600, flag: "wx" });
      if (mayReplace) await rename(temporary, target);
      else await placeNew(temporary, target);
    } catch (err) {
      if (err?.code === "EEXIST") throw new Error(`${path.basename(target)} already exists. Choose another name.`, { cause: err });
      throw err;
    } finally {
      await fs.promises.rm(temporary, { force: true });
    }
  }

  function remember(file) {
    const exportId = randomUUID();
    made.set(exportId, file);
    if (made.size > MAX_REMEMBERED) made.delete(made.keys().next().value);
    return exportId;
  }

  function fileOf(exportId) {
    const file = made.get(exportId);
    if (!file) throw new Error("That export is no longer available here.");
    return file;
  }

  async function conversionOf({ kind, id, format, title, knowledge, screens }) {
    const stored = kind === "knowledge" ? await (await import("./knowledge.mjs")).knowledgeDocument(knowledge) : await load({ kind, id, screens });
    const doc = documentFromBlockNote({ ...stored, title: title ?? stored.title });
    return { name: exportFileName(doc.title, format), extension: format, make: () => convert[format](doc) };
  }

  /** The upload's own bytes, streamed, so a large video is never all in memory. */
  async function copyOf({ id }) {
    const file = await original(id);
    const name = originalFileName(file.name);
    return { name, extension: path.extname(name).slice(1).toLowerCase(), make: async () => ({ data: await file.open(), warnings: [] }) };
  }

  /**
   * For ARCHITECT (spec R7): no dialog. The file goes in `folder` under a new name, and a file
   * already there is never replaced: the next free number is used instead.
   */
  async function exportToFolder(request, { folder, now }) {
    const { kind, id, format, fileName } = request;
    if (!AGENT_KINDS.includes(kind) || !EXPORT_FORMATS.includes(format)) throw new Error("Invalid export request");
    if (fileName !== undefined && (typeof fileName !== "string" || fileName.length > MAX_TITLE)) throw new Error("Invalid export request");
    const { kind: checkedKind, id: checkedId } = checked({ kind, id, format });
    const stored = await load({ kind: checkedKind, id: checkedId });
    const doc = documentFromBlockNote(stored);
    const { data, warnings } = await convert[format](doc);
    await fs.promises.mkdir(folder, { recursive: true, mode: 0o700 });
    const temporary = temporaryIn(folder);
    try {
      await fs.promises.writeFile(temporary, data, { mode: 0o600, flag: "wx" });
      for (let n = 1; n <= MAX_NUMBERED; n += 1) {
        const target = path.join(folder, agentFileName(fileName ?? doc.title, format, now(), n));
        try {
          await placeNew(temporary, target);
        } catch (err) {
          if (err?.code === "EEXIST") continue;
          throw err;
        }
        return { filePath: target, format, warnings, exportId: remember(target) };
      }
      throw new Error(`There are already ${MAX_NUMBERED} exports with this name this minute.`);
    } finally {
      await fs.promises.rm(temporary, { force: true });
    }
  }

  return {
    exportToFolder,
    async exportDocument(request) {
      const asked = checked(request);
      const { name, extension, make } = asked.format === ORIGINAL ? await copyOf(asked) : await conversionOf(asked);
      const chosen = await chooseFile({ defaultPath: name, format: asked.format, extension });
      if (!chosen) return { status: "cancelled" };
      const hasExtension = !extension || path.extname(chosen).toLowerCase() === `.${extension}`;
      const target = hasExtension ? chosen : `${chosen}.${extension}`;
      const { data, warnings } = await make();
      // The Save dialog asked about replacing the name it was given, not one changed here.
      await write(target, data, hasExtension);
      return { status: "saved", exportId: remember(target), fileName: path.basename(target), warnings, canShare };
    },
    reveal: ({ exportId }) => showInFolder(fileOf(exportId)),
    share({ exportId }) {
      const file = fileOf(exportId);
      if (!canShare) throw new Error("Sharing from here works only on macOS.");
      shareFile(file);
    },
  };
}
