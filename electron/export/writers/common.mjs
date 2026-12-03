// WHAT: pieces shared by the export writers.
const MEDIA_LABEL = { image: "Image", video: "Video", audio: "Audio", file: "File" };

/** The line that stands in for a picture, clip or file. */
export function mediaLabel(block) {
  const name = block.name || block.href || "unnamed";
  return `${MEDIA_LABEL[block.type]}: ${name}${block.caption ? ` (${block.caption})` : ""}`;
}

/** Calls visit(block, number) in order; `number` counts through each run of numbered items. */
export function eachNumbered(blocks, visit) {
  let number = 0;
  for (const block of blocks) {
    const continues = number > 0 && block.start === undefined;
    number = block.type === "numberedListItem" ? (continues ? number + 1 : (block.start ?? 1)) : 0;
    visit(block, number);
  }
}

/** Line breaks become single spaces. Linear: a whitespace regex here rescans long gaps. */
export const onOneLine = (text) => text.split("\n").map((line) => line.trim()).filter(Boolean).join(" ");

export const plain = (runs) => runs.map((run) => run.text).join("");
