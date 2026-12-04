// WHAT: types for putting stored pictures into an export document.
import type { ExportDoc } from "./model.mjs";
type Fetch = (url: string, init?: { redirect?: "error"; signal?: AbortSignal }) => Promise<Response>;
export function createImageLoader(deps: { port: () => number; fetch: Fetch; canDecode: (type: string, bytes: Buffer) => boolean | Promise<boolean> }): (doc: ExportDoc) => Promise<ExportDoc>;
