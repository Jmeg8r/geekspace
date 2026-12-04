// WHAT: connects Share to Electron: its three channels, the Save dialog and the share sheet.
// `handle` is main.mjs's checked handler, which refuses any caller but the app's own page.
import { BrowserWindow, ShareMenu, dialog, nativeImage, session, shell } from "electron";
import { ConvexHttpClient } from "convex/browser";
import { makeFunctionReference } from "convex/server";
import { createImageLoader } from "./images.mjs";
import { createExportService } from "./service.mjs";
import { createLoader } from "./sources.mjs";
import { createPdfWriter } from "./writers/pdf.mjs";

const FORMAT_NAMES = { docx: "Word document", pdf: "PDF", md: "Markdown", html: "Web page", txt: "Plain text" };

// Electron can test-draw only these two kinds here; the others are checked for being whole.
const DRAWABLE = ["png", "jpeg"];
const canDecode = (type, bytes) => !DRAWABLE.includes(type) || !nativeImage.createFromBuffer(bytes).isEmpty();

/** `appWindow()` is the window to attach dialogs to. Returns what main.mjs needs to know. */
export function registerExportIpc({ handle, convexUrl, appWindow }) {
  const pdf = createPdfWriter({ BrowserWindow, session });
  let client;
  const query = (name, args) => {
    client ??= new ConvexHttpClient(convexUrl(), { logger: false });
    return client.query(makeFunctionReference(name), args);
  };
  const service = createExportService({
    load: createLoader(query),
    async chooseFile({ defaultPath, format }) {
      const options = { defaultPath, filters: [{ name: FORMAT_NAMES[format], extensions: [format] }] };
      const window = appWindow();
      const { canceled, filePath } = await (window ? dialog.showSaveDialog(window, options) : dialog.showSaveDialog(options));
      return canceled || !filePath ? null : filePath;
    },
    showInFolder: (file) => shell.showItemInFolder(file),
    shareFile: (file) => new ShareMenu({ filePaths: [file] }).popup({ window: appWindow() }),
    writePdf: pdf.writePdf,
    addImages: createImageLoader({ port: () => Number(new URL(convexUrl()).port), canDecode, fetch: (url, init) => fetch(url, init) }),
    platform: process.platform,
  });
  handle("gs:export:save", (args) => service.exportDocument(args));
  handle("gs:export:reveal", (args) => service.reveal(args));
  handle("gs:export:share", (args) => service.share(args));
  return { isPdfWindow: pdf.isPdfWindow };
}
