// WHAT: the desktop side of Share: read, convert, ask where to save, write (spec R5 to R8).
// WHY: the page gets back an export id, never a path, so it can only open or share a file made
// here. Electron's parts are passed in, so plain Node can test the rules.
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { IMAGE_BY_NAME, documentFromBlockNote } from "./model.mjs";
import { EXPORT_FORMATS, exportFileName } from "./names.mjs";

const KINDS = ["page", "row"];
const ID = /^[a-z0-9]{1,64}$/i;
const MAX_TITLE = 1000;
const MAX_REMEMBERED = 100;
const NO_LINKS = ["ENOTSUP", "EOPNOTSUPP", "EPERM", "ENOSYS", "EISDIR"];
const NO_PICTURES = "Pictures are not included in Markdown or text files.";

const hasImage = (blocks) => blocks.some((b) => b.type === "image" || hasImage(b.children));

function checked({ kind, id, format, title }) {
  const titleOk = title === undefined || (typeof title === "string" && title.length <= MAX_TITLE);
  if (!KINDS.includes(kind) || typeof id !== "string" || !ID.test(id) || !EXPORT_FORMATS.includes(format) || !titleOk)
    throw new Error("Invalid export request");
  return { kind, id, format, title };
}

/** Text formats name each picture instead; one warning says so. */
function withoutPictures(doc) {
  const warnings = doc.warnings.filter((w) => w !== IMAGE_BY_NAME);
  return { ...doc, warnings: hasImage(doc.blocks) ? [...warnings, NO_PICTURES] : warnings };
}

export function createExportService({ load, chooseFile, showInFolder, shareFile, writePdf, addImages, platform, rename = fs.promises.rename, link = fs.promises.link }) {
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

  /** A finished file appears all at once, or not at all. */
  async function write(target, data, mayReplace) {
    const temporary = path.join(path.dirname(target), `.geekspace-${randomUUID()}.tmp`);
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

  return {
    async exportDocument(request) {
      const { kind, id, format, title } = checked(request);
      const stored = await load({ kind, id });
      const doc = documentFromBlockNote({ ...stored, title: title ?? stored.title });
      const chosen = await chooseFile({ defaultPath: exportFileName(doc.title, format), format });
      if (!chosen) return { status: "cancelled" };
      const hasExtension = path.extname(chosen).toLowerCase() === `.${format}`;
      const target = hasExtension ? chosen : `${chosen}.${format}`;
      const { data, warnings } = await convert[format](doc);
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
