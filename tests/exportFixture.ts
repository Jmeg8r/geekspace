// WHAT: one document holding every default BlockNote block, shared by the export tests.
export const ALL_BLOCKS = [
  { type: "heading", props: { level: 2 }, content: "Section two" },
  { type: "heading", props: { level: 6 }, content: "Section six" },
  {
    type: "paragraph",
    content: [
      { type: "text", text: "Plain ", styles: {} },
      { type: "text", text: "bold ", styles: { bold: true } },
      { type: "text", text: "italic ", styles: { italic: true } },
      { type: "text", text: "under ", styles: { underline: true } },
      { type: "text", text: "struck ", styles: { strike: true } },
      { type: "text", text: "code() ", styles: { code: true } },
      { type: "text", text: "red ", styles: { textColor: "red" } },
      { type: "link", href: "https://example.com/a", content: [{ type: "text", text: "site", styles: {} }] },
    ],
  },
  { type: "bulletListItem", content: "Bullet one", children: [{ type: "bulletListItem", content: "Bullet nested" }] },
  { type: "bulletListItem", content: "Bullet two" },
  { type: "numberedListItem", props: { start: 3 }, content: "Number three" },
  { type: "numberedListItem", content: "Number four" },
  { type: "checkListItem", props: { checked: true }, content: "Done item" },
  { type: "checkListItem", props: { checked: false }, content: "Open item" },
  { type: "toggleListItem", content: "Toggle", children: [{ type: "paragraph", content: "Inside toggle" }] },
  { type: "quote", content: "Quoted" },
  { type: "codeBlock", props: { language: "js" }, content: "const a = 1;\n```\nb < 2" },
  {
    type: "table",
    content: {
      type: "tableContent",
      headerRows: 1,
      rows: [
        { cells: ["Head A", "Head B"] },
        { cells: [[{ type: "text", text: "a|b", styles: {} }], { type: "tableCell", props: { colspan: 1, rowspan: 1 }, content: "cell" }] },
      ],
    },
  },
  { type: "divider" },
  { type: "image", props: { url: "http://127.0.0.1:3210/api/storage/1", name: "pic.png", caption: "A picture" } },
  { type: "video", props: { url: "https://example.com/v.mp4", name: "clip.mp4" } },
  { type: "audio", props: { url: "https://example.com/a.mp3", name: "talk.mp3" } },
  { type: "file", props: { url: "https://example.com/f.zip", name: "bundle.zip" } },
];
