// WHAT: types for this export writer.
import type { ExportDoc } from "../model.mjs";
export function writeDocx(doc: ExportDoc): Promise<{ data: Buffer; warnings: string[] }>;
