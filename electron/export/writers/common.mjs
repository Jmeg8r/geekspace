// WHAT: pieces shared by the export writers.
// The editor's own shades (COLORS_DEFAULT in @blocknote/core; a test checks they match). Copied
// because that package needs a browser, and a plain CSS name would make red on red unreadable.
export const SHADES = {
  gray: { text: "#9b9a97", background: "#ebeced" },
  brown: { text: "#64473a", background: "#e9e5e3" },
  red: { text: "#e03e3e", background: "#fbe4e4" },
  orange: { text: "#d9730d", background: "#f6e9d9" },
  yellow: { text: "#dfab01", background: "#fbf3db" },
  green: { text: "#4d6461", background: "#ddedea" },
  blue: { text: "#0b6e99", background: "#ddebf1" },
  purple: { text: "#6940a5", background: "#eae4f2" },
  pink: { text: "#ad1a72", background: "#f4dfeb" },
};

const MEDIA_LABEL = { image: "Image", video: "Video", audio: "Audio", file: "File" };

/** The line that stands in for a picture, clip or file. */
export function mediaLabel(block) {
  const name = block.name || block.href || "unnamed";
  return `${MEDIA_LABEL[block.type]}: ${name}${block.caption ? ` (${block.caption})` : ""}`;
}

/** Calls visit(block, number) in order; `number` counts through each run of numbered items. */
export function eachNumbered(blocks, visit) {
  let number = 0;
  let counting = false;
  for (const block of blocks) {
    const isNumbered = block.type === "numberedListItem";
    const continues = counting && block.start === undefined;
    number = isNumbered ? (continues ? number + 1 : (block.start ?? 1)) : 0;
    counting = isNumbered;
    visit(block, number);
  }
}

/** Line breaks become single spaces. Linear: a whitespace regex here rescans long gaps. */
export const onOneLine = (text) => text.split("\n").map((line) => line.trim()).filter(Boolean).join(" ");
