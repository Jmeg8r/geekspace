// WHAT: connects Share to Electron: its three channels, the Save dialog and the share sheet.
// `handle` is main.mjs's checked handler, which refuses any caller but the app's own page.
import path from "node:path";
import { BrowserWindow, ShareMenu, app, dialog, session, shell } from "electron";
import { ConvexHttpClient } from "convex/browser";
import { makeFunctionReference } from "convex/server";
import { createImageDecoder } from "./imageDecoder.mjs";
import { createImageLoader } from "./images.mjs";
import { isLocalStorageUrl } from "../desktopSafety.mjs";
import { createExportTool } from "./agentTool.mjs";
import { createSettleBridge } from "./settle.mjs";
import { createExportService } from "./service.mjs";
import { createLoader } from "./sources.mjs";
import { createPdfWriter } from "./writers/pdf.mjs";

const SETTLE_MS = 12_000;
const FORMAT_NAMES = { docx: "Word document", pdf: "PDF", md: "Markdown", html: "Web page", txt: "Plain text" };

/** `appWindow()` is the window to attach dialogs to. Returns ARCHITECT's export tool and which windows are export windows. */
export function registerExportIpc({ handle, convexUrl, appWindow }) {
  const pdf = createPdfWriter({ BrowserWindow, session });
  const decoder = createImageDecoder({ BrowserWindow, session });
  let client;
  const query = (name, args) => {
    client ??= new ConvexHttpClient(convexUrl(), { logger: false });
    return client.query(makeFunctionReference(name), args);
  };
  const port = () => Number(new URL(convexUrl()).port);
  // Redirects are refused, so a file is only ever read from Geekspace's own storage.
  const fetchStored = (url) => {
    if (!isLocalStorageUrl(url, port())) throw new Error("Only files from Geekspace's own storage can be saved.");
    return fetch(url, { redirect: "error" });
  };
  const { load, original } = createLoader(query, { fetchStored });
  const service = createExportService({
    load,
    original,
    async chooseFile({ defaultPath, format, extension }) {
      const filters = extension ? [{ name: FORMAT_NAMES[format] ?? "Original file", extensions: [extension] }] : [];
      const options = { defaultPath, filters };
      const window = appWindow();
      const { canceled, filePath } = await (window ? dialog.showSaveDialog(window, options) : dialog.showSaveDialog(options));
      return canceled || !filePath ? null : filePath;
    },
    showInFolder: (file) => shell.showItemInFolder(file),
    shareFile: (file) => new ShareMenu({ filePaths: [file] }).popup({ window: appWindow() }),
    writePdf: pdf.writePdf,
    addImages: createImageLoader({ port, canDecode: decoder.canDecode, fetch: (url, init) => fetch(url, init) }),
    platform: process.platform,
  });
  handle("gs:export:save", (args) => service.exportDocument(args));
  handle("gs:export:reveal", (args) => service.reveal(args));
  handle("gs:export:share", (args) => service.share(args));
  // ARCHITECT saves the window's edits first (spec R5). settleDocument waits up to 10 s; this a little longer.
  const bridge = createSettleBridge({
    send: (request) => {
      const window = appWindow();
      if (!window) throw new Error("No app window");
      window.webContents.send("gs:export:settle", request);
    },
    timeoutMs: SETTLE_MS,
  });
  handle("gs:export:settled", (reply) => bridge.answer(reply ?? {}));
  async function settle({ kind, id }) {
    if (kind === "page" || kind === "row") return bridge.request([id]);
    if (kind !== "meeting") return null; // An upload is never edited here.
    const meeting = await query("meetings:get", { meetingId: id });
    return bridge.request(meeting?.pageId ? [meeting.pageId] : []);
  }
  // ARCHITECT's files go here, never anywhere it names (spec R7).
  const agentTool = createExportTool({ service, folder: () => path.join(app.getPath("userData"), "exports"), now: () => new Date(), settle });
  return { agentTool, isExportWindow: (window) => pdf.isPdfWindow(window) || decoder.isDecoderWindow(window) };
}
