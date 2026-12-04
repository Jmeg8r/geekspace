// WHAT: types for reading stored documents.
import type { ExportRequest, StoredDocument } from "./service.mjs";
type Query = (name: string, args: { pageId: string } | { rowId: string }) => Promise<any>;
export function createLoader(query: Query): (source: Pick<ExportRequest, "kind" | "id">) => Promise<StoredDocument>;
