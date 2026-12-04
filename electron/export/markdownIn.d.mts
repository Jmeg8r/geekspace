// WHAT: types for reading Markdown. The blocks are the editor's own saved form.
export interface SavedBlock {
  type: string;
  props?: { [name: string]: string | number | boolean };
  content?: string | object;
  children?: SavedBlock[];
}
export function markdownBlocks(source: string, options?: { now?: () => number }): { blocks: SavedBlock[]; warnings: string[] };
