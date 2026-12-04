---
change: 2026-12-03-document-export
status: accepted
track: T2
intent: ./intent.md
linear: pending
---
# Plan: share and export documents

Checked against origin/main at 1ce2d1a.

## Decisions most likely to change
1. Agent export lives in Electron, not the MCP server. Cost: Claude Code and ChatPRD cannot use it.
2. Day record is button-only (decided by James, 2026-12-03). Cost: ARCHITECT must tell you to press Share.
3. Agent files go in the app's data folder, which avoids a macOS Downloads/Documents permission
   prompt and iCloud copies. Cost: harder to find, hence "Show in folder".
4. One `export_document` tool replaces `export_to_docx`. Cost: differs from ARCHITECT's draft.

## Files that change
| Area | Files |
|---|---|
| New core | `electron/export/`: `model.mjs`, `sources.mjs`, `names.mjs`, `writers/{markdown,html,text,docx,pdf}.mjs`, `service.mjs`, `ipc.mjs`, `agentTool.mjs`, with `.d.mts` where tests import |
| Electron | `main.mjs`, `preload.cjs`, `architect.mjs`, `architectLocal.mjs` |
| Convex | `schema.ts` (meetings `by_pageId` index), `meetings.ts` (`getByPage`), `assistant.ts` (paged transcripts, paged screenshot text) |
| UI, new | `src/components/common/ShareMenu.tsx`, `src/lib/exportBridge.ts` |
| UI, button added | `PageView`, `RowPeek`, `MeetingsView`, `DocViewer`, `DayRecordView`, `KnowledgePage`, `AgentPanel` |
| Saves | `Editor.tsx`, `documentSaves.ts` (flush before export) |
| Other | `package.json`, lockfile, `docs/USER-GUIDE.md`, `tests/export*.test.ts` |

## Order of work
One PR each. Within each: failing test commit, then code, `npm run verify`, Codex, merge.

1. **Core, Markdown, HTML, text.** → verify: the 14-block fixture passes for all three; name and limit tests.
2. **Word.** Add `docx`, pinned to a version old enough for Safe-chain and checked against OSV
   (latest on 2026-12-03 is 9.16.2, released 2026-11-28). → verify: unzip, check headings, lists, boxes, header; open in Word.
3. **PDF.** → verify: text and page count; blocked-network and script fixtures; emoji render.
4. **Save path and Share on doc pages and rows.** IPC, preload, dialog, flush, share sheet.
   → verify: A3, A4; live use of the dev app.
5. **Meetings, Docs, Knowledge.** → verify: header appears once; edited notes keep edits; uploads offer the right formats.
6. **Day record.** → verify: 501-row test; option off by default; notice shown.
7. **ARCHITECT, both lanes.** Tool, allowlist, system prompt, Show in folder.
   → verify: one real Ollama run and one Claude run; path tests; MCP tool list is unchanged.
8. **Packaging and guide.** → verify: `npm run package` on the Mac and `npm run package:win` on the
   Alienware; install, export Word and PDF on each.

PRs 5, 6 and 7 all edit `main.mjs` or `preload.cjs`, so they go in order.

## Risks
- **Lost content:** unknown blocks keep text and warn; the fixture fails if BlockNote adds a block type.
- **Old text exported:** the editor waits 600 ms before queueing a save. `flush()` resolves even
  when a save fails or is held, so check `error()`, `hasUnsaved()` and the conflict state after it.
- **Local model picks the wrong id:** flat arguments, and errors tell it to look the id up again.
- **Claude lane finds fewer meetings:** its allowlist lacks `list_meetings`, `get_meeting` and
  `search_workspace`. It can still export a notes page. Widening that is a separate choice.
- **Schema change:** adding an index is additive; check function sync on a copy of real data.

## Proof
`npm run verify`; `node scripts/audit-gate.mjs`; the rows in evals.md; screenshots of all six
Share surfaces; opened Word and PDF files on both systems.

## Options not taken
- BlockNote's exporters: GPL or paid.
- python-docx, Pandoc, LibreOffice: each needs another program installed.
- `html-to-docx`: less control over lists, checkboxes and styles.
- A PDF library: needs bundled fonts for emoji; Electron already has an engine.
- Letting the model write the file: it can change or drop words.

## Deviations
- The plan documents ship in the same PR as step 1, to save a review round.
- File names are also held to 200 UTF-8 bytes: 120 Chinese characters is 360 bytes and APFS allows 255.
- A table whose merged cells could cover over 100,000 positions is refused, so it cannot freeze the app.
- Until image loading lands (step 4), an image is exported by name, with a warning.
- Word: `docx` is pinned to 9.16.0 (released 2026-11-19; OSV lists nothing for it). `fflate` is a
  test-only package that unzips the result.
- Word's own limits: over 63 columns becomes lines of text, over 9 levels flattens (both warn); a
  link over 2,000 characters or a list number over 32,767 is written as text.
- PDF: the page is served from memory, not a temporary file. Word and PDF both use US Letter.
- Forge CI has no Electron (ELECTRON_SKIP_BINARY_DOWNLOAD=1), so it skips only the real-PDF tests.
  Anywhere else a missing Electron fails them. E13's full run is therefore a local run.
- `pdfjs-dist` 6.5.438 is a test-only package that reads the PDFs back.
- A table too wide for the page becomes lines of text, and nesting past 9 levels flattens (both warn).
- For step 4: `appWindows()` in main.mjs must leave out the export windows (`isExportWindow`).
- Step 4: pictures also stop at 100 MB in all. Word names a WebP picture; Markdown and text name every
  picture (both warn). A database row exports its title and text, not its property values.
- Step 4 was tried with the real button, preload, IPC and writers in Electron against a stand-in
  backend, with the Save dialog answered by the test. The real dialog and share sheet are checked in E10.
- A picture stops at 50 megapixels and all pictures at 200, so a small file cannot unpack into a huge one.
- Step 5: `marked` 18.2.1 (released 2026-11-16, MIT, no dependencies; OSV lists nothing for it) reads uploaded Markdown.
- Which uploads are text is an exact list: a Word file's type contains "xml", so the Docs viewer's loose match would
  call it text. Plain text becomes paragraphs; CSV, JSON, HTML and code keep their exact text in one block.
- A text upload that is not UTF-8 is refused and says to save the original. Over 20,000 characters in one stretch of
  Markdown loses its formatting (with a warning), because the parser's time grows with the square of the length.
- The generated notes line is compared with one the backend rebuilds, because the backend wrote it in its own time
  zone. The header shows this computer's time zone.
- An original is streamed and has no size limit. A Knowledge result exports the snippet on screen, not the article.
- Uploaded Markdown and Knowledge answers stop at 1,000,000 characters and 10,000 list items or table cells: a 14 KB
  table was measured using about 1 GB before this limit. They are read on a worker thread that is stopped after 5
  seconds, because the parser cannot be interrupted. A worker was seen starting from a packed app (asar) with Electron.
- `entities` 8.1.0 (released 2026-09-07, BSD-2-Clause, no dependencies; OSV lists nothing for it) decodes `&eacute;` and
  the like. It was already installed for tests through jsdom.
- A quoted list, table, heading or code is exported outside the quotation, with a warning: the editor's quote holds words only.
- Step 6: no database change. `assistant:dayTranscripts` and `dayScreens` already read a day in pages.
- The page sends a date and the tick; main works out the day's window. Unticked screenshot text is never read. The
  notice and the tick are in the Share menu, before the Save dialog, so Windows shows them too. The tick clears when the menu closes.
- A day stops at 10,000 rows or 25 MB of text. Drafts and the assistant's actions are not exported: R9 names the summary and transcripts.
- Step 7: export_document runs in Electron main. The local lane lists it after the MCP tools; the Claude lane gets
  it from an in-process server named geekspace_export, approved by that one name. mcp/index.mjs is unchanged.
- Names are "<title>-YYYY-MM-DD-HHmm.<format>", then -2, -3 up to 100. fileName is only a title; any path in it is
  removed. The model gets the path and warnings; the panel gets an export id for Show in folder.
- Proof run: qwen3-coder:30b exported a stand-in page in 5 seconds and refused a Day record. The Claude lane could not
  run: no Claude Code login on this Mac ("Not logged in"). Its options are covered by tests only.
- Codex round 1 on step 7: before ARCHITECT exports, main asks the app window to save that document (a meeting: its
  notes page) and waits up to 12 seconds. A failed save, an open conflict, no window or no answer stops the export.
- The Claude lane exports pages and rows only; it cannot look up meetings or uploads, and widening its allowlist
  would send transcripts and screen text to Anthropic. That stays James's choice.
- Re-run with qwen3-coder:30b: saved edits then exported; a failed save left no file and the model said why.
- Codex round 2 on step 7: titles save through their own mutation, so they get a tracker that settles with the
  document (send what waits, wait, retry a failure once). The agent panel listens while closed, so a reply or a
  saved file is not lost when it is closed mid-turn.
- Codex round 3 on step 7: one title tracker per document for the life of the window (like the editor queues), so a
  title still saving or failed is not forgotten when its page is left; a newer title is never traded for an older
  failed one; title and text share the 10-second limit.
- Codex round 4 on step 7: settling repeats until title and text are both quiet. Meeting renames and title cells in
  database tables are tracked too, and a meeting export settles the meeting and its notes page. Continued past
  round 4 because each fix is small and clear (stop rule 6). A meeting renamed just before leaving its page was
  never saved before; it now is.
- Codex round 5 on step 7, design change (stop rule 6): an export settles one list of documents under one time
  limit and repeats until all are quiet. A notes page brings its meeting into the list, and a meeting its notes page.
- Codex round 6 on step 7, design change: a failed title is reported and never sent again on its own, because a
  meeting rename also renames its notes page and a retry could overwrite a newer title. Typing it again sends it.
- Codex round 7 on step 7: the no-resend rule lives in the one function that sends titles, so a timer already set
  cannot resend a failed title.
- Codex round 8 on step 7 (James chose to fix it in this PR): a meeting's title saves share its notes page's queue,
  so titles land in the order typed. Typing again merges with its own waiting save, never one on its way.
- Codex round 9 on step 7 (James chose to fix it here): a failed title is kept until typed again, and a meeting
  that gains a notes page moves its waiting titles to the front of that queue, after any save still on its way.
- Codex round 10 on step 7, design change (James chose it): one title queue for the whole window. Titles save in the
  order typed across every document, nothing moves between queues, and a failure is recorded for its document and
  never resent. A stuck title save holds the rest; the 10-second settle limit then says the backend has not answered.
- Step 8, found installing the packaged app: PDFs printed Chinese, Japanese and some symbols (the midline
  ellipsis) as blank space, because macOS's fallback font for them does not survive Electron's PDF printer.
  The print style now names Arial Unicode MS after the system font; the HTML export is unchanged on screen.
