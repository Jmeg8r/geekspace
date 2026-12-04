// WHAT: types for the one form every export writer reads.
export interface ExportRun {
  text: string;
  href?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  code?: boolean;
  textColor?: string;
  backgroundColor?: string;
}
export interface ExportPicture {
  type: "png" | "gif" | "jpeg" | "webp";
  width: number;
  height: number;
  data: Buffer;
}
export interface ExportCell {
  runs: ExportRun[];
  colspan: number;
  rowspan: number;
}
type WithChildren = { children: ExportBlock[] };
export type ExportBlock = WithChildren &
  (
    | { type: "paragraph" | "bulletListItem" | "toggleListItem" | "quote"; runs: ExportRun[] }
    | { type: "heading"; level: number; runs: ExportRun[] }
    | { type: "numberedListItem"; start?: number; runs: ExportRun[] }
    | { type: "checkListItem"; checked: boolean; runs: ExportRun[] }
    | { type: "codeBlock"; language: string; text: string }
    | { type: "table"; rows: ExportCell[][]; headerRows: number }
    | { type: "divider" }
    | { type: "image" | "video" | "audio" | "file"; name: string; caption: string; source: string; href?: string; picture?: ExportPicture }
  );
export interface ExportDoc {
  title: string;
  header: string[];
  blocks: ExportBlock[];
  warnings: string[];
}
export const IMAGE_BY_NAME: string;
export const MODEL_BLOCK_TYPES: string[];
export function documentFromBlockNote(input: { title: string; content: string | undefined; header?: string[]; warnings?: string[] }): ExportDoc;
export function tableGrid(rows: ExportCell[][]): ExportRun[][][];
export interface ExportMergedCell {
  runs: ExportRun[];
  colspan: number;
  merge?: "start" | "continue";
}
export function tableCells(rows: ExportCell[][]): ExportMergedCell[][];
