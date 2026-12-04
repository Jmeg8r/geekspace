// WHAT: Typed renderer wrapper for the Share IPC bridge (electron/export/).
import type { ExportRequest, ExportResult } from "../../electron/export/service.mjs";

export type ExportFormat = ExportRequest["format"];
export type ExportSource = Pick<ExportRequest, "kind" | "id">;

export const FORMATS: { format: ExportFormat; label: string }[] = [
  { format: "docx", label: "Word" },
  { format: "pdf", label: "PDF" },
  { format: "md", label: "Markdown" },
  { format: "html", label: "Web page (HTML)" },
  { format: "txt", label: "Plain text" },
];

type IpcResult<T> = { ok: true; data: T } | { ok: false; error: string };

interface ExportBridge {
  save(request: ExportRequest): Promise<IpcResult<ExportResult>>;
  reveal(args: { exportId: string }): Promise<IpcResult<void>>;
  share(args: { exportId: string }): Promise<IpcResult<void>>;
}

function bridge(): ExportBridge | undefined {
  // SAFETY: preload.cjs exposes `geekspace.exports` with exactly these calls (exportSurfaces.test.ts).
  return (window as { geekspace?: { exports?: ExportBridge } }).geekspace?.exports;
}

const NOT_DESKTOP = { ok: false, error: "Sharing needs the desktop app." } as const;

export const exportAvailable = () => bridge() !== undefined;
export const saveExport = async (request: ExportRequest) => bridge()?.save(request) ?? NOT_DESKTOP;
export const revealExport = async (exportId: string) => bridge()?.reveal({ exportId }) ?? NOT_DESKTOP;
export const shareExport = async (exportId: string) => bridge()?.share({ exportId }) ?? NOT_DESKTOP;
