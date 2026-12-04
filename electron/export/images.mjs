// WHAT: puts pictures stored in Geekspace into an export document (spec R10, Security).
// WHY: only Geekspace's own storage is ever asked, and redirects are refused, so an export never
// contacts the internet. The bytes decide what a file is; the server's label is not believed.
import { isLocalStorageUrl } from "../desktopSafety.mjs";
import { IMAGE_BY_NAME } from "./model.mjs";

const MB = 1024 * 1024;
const MAX_IMAGES = 50;
const MAX_IMAGE_MB = 10;
const MAX_TOTAL_MB = 100;
// A small file can unpack into a huge picture, so its size on screen is limited before it is drawn.
const MEGAPIXEL = 1_000_000;
const MAX_IMAGE_MEGAPIXELS = 50;
const MAX_TOTAL_MEGAPIXELS = 200;
const FETCH_MS = 10_000;

class LimitError extends Error {}

function jpegSize(bytes) {
  let at = 2;
  while (at + 9 < bytes.length && bytes[at] === 0xff) {
    const marker = bytes[at + 1];
    const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isFrame) return { height: bytes.readUInt16BE(at + 5), width: bytes.readUInt16BE(at + 7) };
    at += 2 + bytes.readUInt16BE(at + 2);
  }
  return { width: 0, height: 0 };
}

function webpSize(bytes) {
  const kind = bytes.toString("latin1", 12, 16);
  if (bytes.length >= 30 && kind === "VP8X") return { width: bytes.readUIntLE(24, 3) + 1, height: bytes.readUIntLE(27, 3) + 1 };
  if (bytes.length >= 30 && kind === "VP8 ") return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff };
  if (bytes.length >= 25 && kind === "VP8L") {
    const bits = bytes.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  return { width: 0, height: 0 };
}

/** What kind of picture these bytes are, or undefined. SVG is left out: it can hold scripts. */
export function sniff(bytes) {
  const ascii = (from, to) => bytes.toString("latin1", from, to);
  if (bytes.length < 24) return undefined;
  if (ascii(0, 8) === "\x89PNG\r\n\x1a\n") return { type: "png", width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  if (ascii(0, 4) === "GIF8") return { type: "gif", width: bytes.readUInt16LE(6), height: bytes.readUInt16LE(8) };
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return { type: "jpeg", ...jpegSize(bytes) };
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return { type: "webp", ...webpSize(bytes) };
  return undefined;
}

async function readCapped(response) {
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.length;
    if (size > MAX_IMAGE_MB * MB) throw new LimitError(`A picture is over ${MAX_IMAGE_MB} MB, so the document was not exported.`);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function pngIsWhole(bytes) {
  for (let at = 8; at + 12 <= bytes.length; at += 12 + bytes.readUInt32BE(at)) {
    if (bytes.toString("latin1", at + 4, at + 8) === "IEND") return true;
  }
  return false;
}

/** False when the file was cut off. A picture viewer may still show part of one, so this is checked too. */
function isWhole(type, bytes) {
  if (type === "png") return pngIsWhole(bytes);
  if (type === "jpeg") return bytes.lastIndexOf(Buffer.from([0xff, 0xd9])) > 2;
  if (type === "gif") return bytes.lastIndexOf(0x3b) > 13;
  return bytes.readUInt32LE(4) + 8 <= bytes.length;
}

const everyBlock = (blocks) => blocks.flatMap((block) => [block, ...everyBlock(block.children)]);

/** `port()` is Geekspace's own storage port; `canDecode(type, bytes)` is whether it can be drawn. */
export function createImageLoader({ port, fetch, canDecode }) {
  async function load(url) {
    try {
      const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(FETCH_MS) });
      if (!response.ok) return undefined;
      const data = await readCapped(response);
      const kind = sniff(data);
      const pixels = kind ? kind.width * kind.height : 0;
      if (pixels === 0 || !isWhole(kind.type, data)) return undefined;
      if (pixels > MAX_IMAGE_MEGAPIXELS * MEGAPIXEL) throw new LimitError(`A picture is over ${MAX_IMAGE_MEGAPIXELS} megapixels, so the document was not exported.`);
      return (await canDecode(kind.type, data)) ? { ...kind, data, pixels } : undefined;
    } catch (err) {
      if (err instanceof LimitError) throw err;
      // The picture stays in the document by name, and the caller warns about it.
      console.warn(`export: a stored picture could not be read (${err?.name ?? "Error"})`);
      return undefined;
    }
  }

  return async function addImages(doc) {
    const stored = everyBlock(doc.blocks).filter((b) => b.type === "image" && isLocalStorageUrl(b.source, port()));
    if (stored.length > MAX_IMAGES) throw new LimitError(`This document has more than ${MAX_IMAGES} pictures, so it was not exported.`);
    const pictures = new Map();
    let total = 0;
    let pixels = 0;
    // Each picture is fetched once, but every copy counts: the file holds each one separately.
    for (const { source } of stored) {
      if (!pictures.has(source)) pictures.set(source, await load(source));
      total += pictures.get(source)?.data.length ?? 0;
      pixels += pictures.get(source)?.pixels ?? 0;
      if (pixels > MAX_TOTAL_MEGAPIXELS * MEGAPIXEL) throw new LimitError(`The pictures are over ${MAX_TOTAL_MEGAPIXELS} megapixels in all, so the document was not exported.`);
      if (total > MAX_TOTAL_MB * MB) throw new LimitError(`The pictures are over ${MAX_TOTAL_MB} MB in all, so the document was not exported.`);
    }
    const place = (blocks) => blocks.map((block) => {
      const picture = block.type === "image" ? pictures.get(block.source) : undefined;
      return { ...block, ...(picture && { picture }), children: place(block.children) };
    });
    const blocks = place(doc.blocks);
    const missing = everyBlock(blocks).some((b) => b.type === "image" && !b.picture && !b.href);
    return { ...doc, blocks, warnings: doc.warnings.filter((w) => w !== IMAGE_BY_NAME || missing) };
  };
}
