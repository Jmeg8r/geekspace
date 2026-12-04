// WHAT: types for reading stored documents.
import type { OriginalFile, StoredDocument } from "./service.mjs";
type Query = (name: string, args: { [id: string]: string }) => Promise<any>;
export function createLoader(
  query: Query,
  options: { fetchStored: (url: string) => Promise<Response>; timeZone?: string },
): {
  load(source: { kind: "page" | "row" | "meeting" | "doc"; id: string }): Promise<StoredDocument>;
  original(id: string): Promise<OriginalFile>;
};
