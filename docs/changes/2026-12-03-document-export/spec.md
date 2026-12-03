---
change: 2026-12-03-document-export
status: accepted
track: T2
intent: ./intent.md
accepted_by: claude
linear: pending
skills_in_force: []
claude_config_sha: 2935a9c
chatprd_review_status: not-run:draft not offered yet
---
# Spec: share and export documents

## Flagged concerns
| # | ARCHITECT's draft | Problem | Resolution |
|---|---|---|---|
| C1 | Use python-docx | The app ships no Python | `docx` npm package (MIT), in JavaScript |
| C2 | Write to `/exports/` (also `/tmp/exports/`) | The two disagree; `/exports` is the disk root and `/tmp` gets cleaned | Button: Save dialog. Agent: `<userData>/exports/` |
| C3 | Add the tool to the MCP server | That server also serves outside programs, and plain Node cannot make PDFs | Tool lives in Electron main; only ARCHITECT gets it |
| C4 | `pageId` only | Rows, uploads, Day records and Knowledge answers are not pages | A `kind` plus an id |
| C5 | Add a meeting header | Generated notes already begin with "🎙️ Recorded…" | Add the header; drop that first block only on an exact match with the generated line |
| C6 | Five block types | The editor has 14 | All 14 handled (R4) |
| C7 | Unchecked "by default" | Saved check state must win | Use `props.checked` |
| C8 | Timestamp in names | The sample has only a date, so two exports in a day collide | Date and time, plus `-2` on collision |
| C9 | No user interaction | Fine for the agent only | Button opens a Save dialog |
| C10 | (missing) | Day Recorder deletes raw media after 30 days; exports would stay | Say so before saving; screenshots' text is off by default |
| C11 | (missing) | `@blocknote/xl-docx-exporter` and its PDF/ODT siblings are GPL-3.0 or paid | Not used |

## Requirements
- **R1 Surfaces.** Share appears on: doc pages (including meeting notes pages), database rows,
  meetings, uploaded Docs, Day record, and Knowledge answers/results.
- **R2 Formats.** Word, PDF, Markdown, HTML, plain text for everything written in Geekspace,
  Knowledge and Day record. Uploaded text/Markdown gets the same five plus the original.
  Every other upload gets the original only.
- **R3 Header.** Meetings and their notes pages show Recorded, Duration and Summary by in small
  italics, leaving out any value that is missing. A page that is not a meeting has no header.
- **R4 Content.** Title becomes Heading 1; heading levels 1-6 map to the same level. Handles
  paragraph, heading, bullet (0.5" per level), numbered, check, toggle, quote, code, table,
  divider, image, video, audio, file; nested blocks; bold, italic, underline, strike, code,
  colors and links. Video, audio and file become a named line. An unknown block keeps its text and adds
  a warning. Nothing is dropped silently.
- **R5 Latest edit.** Export includes what is on screen. If a save fails or a conflict is open,
  it stops and says why. Content that cannot be parsed is refused.
- **R6 Saving.** The button uses the Save dialog; Cancel is not an error. Success offers
  "Show in folder", and "Share…" on macOS (the system share sheet). Windows has no share sheet here.
- **R7 Agent.** `export_document({kind, id, format, fileName?})`, kind = page | row | meeting | doc.
  It returns `{filePath, format, warnings}` and never the content. It writes only in
  `<userData>/exports/`, never overwrites, and does not follow a path in `fileName`.
  It refuses Day records and says to use Share. ARCHITECT's panel shows a "Show in folder" button.
- **R8 Names.** Remove `<>:"/\|?*` and control characters; trim dots and spaces; avoid Windows
  reserved names (CON, NUL…); 120 characters at most; the extension always matches the format.
- **R9 Day record.** Exports the summary and all transcripts, past the screen's 500-row limit.
  Screenshot text is an unticked option. Screenshot pictures are never exported. The dialog says
  the copy is not deleted after 30 days.
- **R10 Limits.** 25 MB source, 10,000 blocks, 50 images of 10 MB each. Over a limit: stop with a
  clear message, no partial file.

## Design
```
Share button -> preload export API -> main: load source -> ExportDoc -> writer -> Save dialog
ARCHITECT    -> export_document   -> main: load source -> ExportDoc -> writer -> exports folder
```
- **One middle form, `ExportDoc`:** title, header lines, blocks, warnings. Each source is turned
  into it once, and each writer reads only it. A new format is one new writer.
- **Writers:** Markdown, HTML and text in plain code; Word with `docx`; PDF by printing our HTML
  in a hidden Electron window. All five run in Electron main.
- **Loading:** main reads stored items by id from Convex using the existing
  `ConvexClient` + `anyApi` pattern. Knowledge is not stored, so the page sends that text.
- **Meetings:** one with notes pages exports that page (it may be edited); otherwise its own fields.
- **Agent:** local lane adds the tool beside the MCP tools and runs it in main. Claude lane uses
  the Agent SDK's `createSdkMcpServer`. Both call the same function.
- **UI states:** ready, working, saved, saved with warnings, failed. Web-only mode shows a disabled
  button with "Needs the desktop app".

## Security and data
- IPC uses the existing `handle()` sender check; inputs are checked in main.
- Images load only if `isLocalStorageUrl` accepts them, with redirects refused. Others become a
  link plus a warning, so an export never contacts the internet.
- HTML is escaped; links allow only http, https and mailto. The PDF window has JavaScript off,
  sandbox on, its own session, and every network request blocked.
- "Show in folder" and "Share…" accept an export id that main issued, not a path.
- Files are created with mode 0600 in a 0700 folder (POSIX). Write to a temporary file, then move;
  the agent's final step uses an exclusive create.
- Logs hold kind, format, size and error type; no titles or content.

## Acceptance checks
- A1 (R1, R2): each surface offers exactly its listed formats.
- A2 (R3, R4): one fixture holding all 14 blocks round-trips text and structure in each format.
- A3 (R5): typing then exporting within 600 ms includes the typing; a failed save stops it.
- A4 (R6): Cancel writes nothing; Word and PDF open on Mac and Windows.
- A5 (R7): both lanes export; a Day record request is refused; traversal names stay inside; two exports make two files.
- A6 (R8): bad characters, reserved names and 121 characters are handled.
- A7 (R9): 501 transcripts all appear; screenshot text only when ticked.
- A8 (R10, security): over-limit, remote-image, script and bad-link fixtures behave as stated.

## Open questions
None. Resolved by James, 2026-12-03: ARCHITECT may not export Day records; Share button only.
