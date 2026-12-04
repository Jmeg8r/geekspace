// WHAT: types for reading Markdown on a worker thread.
import type { SavedBlock } from "./markdownIn.mjs";
export function readMarkdown(source: string, options?: { timeoutMs?: number }): Promise<{ blocks: SavedBlock[]; warnings: string[] }>;
