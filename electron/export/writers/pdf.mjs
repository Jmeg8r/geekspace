// WHAT: writes an export document as a PDF, by printing our own HTML in a hidden window (spec R4, R10).
// WHY: Electron's engine lays out emoji and every language with no bundled fonts. The window gets
// no JavaScript, no network and no disk: its one page is served from memory.
// BrowserWindow and session are passed in, so plain Node can test the rules.
import { randomUUID } from "node:crypto";
import { tableCells, tableGrid } from "../model.mjs";
import { writeHtml } from "./html.mjs";

const PAGE_URL = "gs-pdf://page/";
const PAGE_POLICY = "default-src 'none'; style-src 'unsafe-inline'; img-src data:";
const TIMEOUT_MS = 60_000;
const MARGIN_INCHES = 1;
const MAX_LEVELS = 9;
// Letter less its margins, in CSS pixels, and what one nesting level and one narrow column need.
const PAGE_PIXELS = 624;
const LEVEL_PIXELS = 40;
const COLUMN_PIXELS = 26;

/** The document with whatever paper cannot hold turned into something it can, and a warning. */
export function fitToPage(doc) {
  const warnings = new Set(doc.warnings);

  function table(block, depth) {
    const width = tableCells(block.rows)[0]?.reduce((sum, cell) => sum + cell.colspan, 0) ?? 0;
    if (width <= Math.floor((PAGE_PIXELS - LEVEL_PIXELS * depth) / COLUMN_PIXELS)) return [block];
    warnings.add("A table too wide for the page was exported as lines of text.");
    return tableGrid(block.rows).map((row) => ({
      type: "paragraph",
      runs: row.flatMap((runs, i) => (i === 0 ? runs : [{ text: "  " }, ...runs])),
      children: [],
    }));
  }

  function fit(blocks, depth) {
    return blocks.flatMap((block) => {
      const deepest = depth >= MAX_LEVELS - 1;
      if (deepest && block.children.length > 0) warnings.add(`Items nested more than ${MAX_LEVELS} levels deep were exported at level ${MAX_LEVELS}.`);
      const children = fit(block.children, deepest ? depth : depth + 1);
      const fitted = block.type === "table" ? table(block, depth) : [block];
      const own = fitted.map((b, i) => ({ ...b, children: !deepest && i === fitted.length - 1 ? children : [] }));
      return deepest ? [...own, ...children] : own;
    });
  }

  const blocks = fit(doc.blocks, 0);
  return { ...doc, blocks, warnings: [...warnings] };
}

export function createPdfWriter({ BrowserWindow, session, timeoutMs = TIMEOUT_MS }) {
  // Remembered so the app never takes one of these for its own window.
  const windows = new WeakSet();

  function lockedSession(html) {
    // No "persist:" prefix, so it lives in memory, and a new name each time, so nothing is shared.
    const ses = session.fromPartition(`gs-pdf-${randomUUID()}`);
    ses.protocol.handle("gs-pdf", () => new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "content-security-policy": PAGE_POLICY } }));
    ses.webRequest.onBeforeRequest((details, callback) => callback({ cancel: details.url !== PAGE_URL && !details.url.startsWith("data:") }));
    ses.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    ses.setPermissionCheckHandler(() => false);
    return ses;
  }

  async function printHtml(html) {
    const win = new BrowserWindow({
      show: false,
      webPreferences: {
        session: lockedSession(html),
        javascript: false,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        spellcheck: false,
      },
    });
    windows.add(win);
    let timer;
    try {
      win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
      win.webContents.on("will-navigate", (event) => event.preventDefault());
      const stopped = new Promise((_resolve, reject) => {
        win.webContents.on("render-process-gone", () => reject(new Error("The PDF page stopped working.")));
        timer = setTimeout(() => reject(new Error("The PDF took too long to make.")), timeoutMs);
      });
      const printed = (async () => {
        await win.loadURL(PAGE_URL);
        return win.webContents.printToPDF({
          pageSize: "Letter",
          printBackground: true,
          margins: { top: MARGIN_INCHES, bottom: MARGIN_INCHES, left: MARGIN_INCHES, right: MARGIN_INCHES },
        });
      })();
      return await Promise.race([printed, stopped]);
    } finally {
      clearTimeout(timer);
      if (!win.isDestroyed()) win.destroy();
    }
  }

  return {
    async writePdf(doc) {
      const fitted = fitToPage(doc);
      return { data: await printHtml(writeHtml(fitted)), warnings: fitted.warnings };
    },
    printHtml,
    isPdfWindow: (window) => windows.has(window),
  };
}
