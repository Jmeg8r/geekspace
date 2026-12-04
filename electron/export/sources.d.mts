// WHAT: types for reading stored documents.
import type { ExportQuery, OriginalFile, StoredDocument } from "./service.mjs";
export function createLoader(
  query: ExportQuery,
  options: { fetchStored: (url: string) => Promise<Response>; timeZone?: string },
): {
  load(source: { kind: "page" | "row" | "meeting" | "doc" | "day"; id: string; screens?: boolean }): Promise<StoredDocument>;
  original(id: string): Promise<OriginalFile>;
};
