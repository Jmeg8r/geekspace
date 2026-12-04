// WHAT: types for the desktop side of Share.
import type fs from "node:fs";
import type { ExportDoc } from "./model.mjs";
import type { KnowledgeExport } from "./knowledge.mjs";
import type { ExportFormat } from "./names.mjs";
export interface StoredDocument {
  title: string;
  content: string | undefined;
  header?: string[];
  warnings?: string[];
}
export interface OriginalFile {
  name: string;
  open(): Promise<AsyncIterable<Uint8Array>>;
}
/** Runs one Convex query, for example query("pages:get", { pageId }). */
export type ExportQuery = (name: string, args: { [key: string]: string | number | object }) => Promise<any>;
/** `id` is for everything stored; Knowledge is not stored, so it sends `knowledge` instead. */
export interface ExportRequest {
  kind: "page" | "row" | "meeting" | "doc" | "day" | "knowledge";
  id?: string;
  knowledge?: KnowledgeExport;
  /** For a day: whether the text read from screenshots is included. */
  screens?: boolean;
  format: ExportFormat | "original";
  title?: string;
}
export type ExportResult =
  | { status: "cancelled" }
  | { status: "saved"; exportId: string; fileName: string; warnings: string[]; canShare: boolean };
export function createExportService(deps: {
  load: (source: any) => Promise<StoredDocument>;
  original: (id: string) => Promise<OriginalFile>;
  chooseFile: (options: { defaultPath: string; format: ExportFormat | "original"; extension: string }) => Promise<string | null>;
  showInFolder: (file: string) => void;
  shareFile: (file: string) => void;
  writePdf: (doc: ExportDoc) => Promise<{ data: Buffer; warnings: string[] }>;
  addImages: (doc: ExportDoc) => Promise<ExportDoc>;
  platform: NodeJS.Platform;
  rename?: typeof fs.promises.rename;
  link?: typeof fs.promises.link;
}): {
  exportDocument(request: ExportRequest): Promise<ExportResult>;
  exportToFolder(
    request: { kind: string; id: string; format: ExportFormat; fileName?: string },
    where: { folder: string; now: () => Date },
  ): Promise<{ filePath: string; format: ExportFormat; warnings: string[]; exportId: string }>;
  reveal(args: { exportId: string }): void;
  share(args: { exportId: string }): void;
};
