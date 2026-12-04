// WHAT: types for exporting a day.
import type { ExportQuery, StoredDocument } from "./service.mjs";
export function dayDocument(query: ExportQuery, request: { day: string; screens?: boolean }): Promise<StoredDocument>;
