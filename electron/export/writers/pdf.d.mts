// WHAT: types for this export writer.
import type { ExportDoc } from "../model.mjs";
export function fitToPage(doc: ExportDoc): ExportDoc;
export function createPdfWriter(deps: { BrowserWindow: unknown; session: unknown; timeoutMs?: number }): {
  writePdf(doc: ExportDoc): Promise<{ data: Buffer; warnings: string[] }>;
  printHtml(html: string): Promise<Buffer>;
  isPdfWindow(window: object): boolean;
};
