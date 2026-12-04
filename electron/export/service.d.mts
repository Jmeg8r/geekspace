// WHAT: types for the desktop side of Share.
import type fs from "node:fs";
import type { ExportDoc } from "./model.mjs";
import type { ExportFormat } from "./names.mjs";
export interface StoredDocument {
  title: string;
  content: string | undefined;
  header?: string[];
}
export interface ExportRequest {
  kind: "page" | "row";
  id: string;
  format: ExportFormat;
  title?: string;
}
export type ExportResult =
  | { status: "cancelled" }
  | { status: "saved"; exportId: string; fileName: string; warnings: string[]; canShare: boolean };
export function createExportService(deps: {
  load: (source: any) => Promise<StoredDocument>;
  chooseFile: (options: { defaultPath: string; format: ExportFormat }) => Promise<string | null>;
  showInFolder: (file: string) => void;
  shareFile: (file: string) => void;
  writePdf: (doc: ExportDoc) => Promise<{ data: Buffer; warnings: string[] }>;
  addImages: (doc: ExportDoc) => Promise<ExportDoc>;
  platform: NodeJS.Platform;
  rename?: typeof fs.promises.rename;
  link?: typeof fs.promises.link;
}): {
  exportDocument(request: ExportRequest): Promise<ExportResult>;
  reveal(args: { exportId: string }): void;
  share(args: { exportId: string }): void;
};
