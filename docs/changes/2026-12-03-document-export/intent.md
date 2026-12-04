---
change: 2026-12-03-document-export
status: accepted
track: T2
author: james
accepted_by: claude
linear: pending
source: conversation
build: in-progress
risk: medium
risk_reason: "a bad export could lose content without saying so, overwrite a file, or copy private recordings into a plain file"
touches:
  - electron/export/
  - package.json
  - package-lock.json
  - tests/exportDecode.test.ts
  - tests/exportDocx.test.ts
  - electron/main.mjs
  - electron/preload.cjs
  - src/components/common/ShareMenu.tsx
  - src/components/database/RowPeek.tsx
  - convex/meetings.ts
  - convex/schema.ts
  - electron/architect.mjs
  - electron/architect.d.mts
  - electron/architectLocal.mjs
  - electron/architectLocal.d.mts
  - src/components/agent/AgentPanel.tsx
  - src/lib/agentBridge.ts
  - src/lib/exportSettle.ts
  - src/lib/titleSaves.ts
  - tests/titleSaves.test.ts
  - src/App.tsx
  - tests/exportSettle.test.ts
  - tests/exportAgent.test.ts
  - src/components/dayRecorder/DayRecordView.tsx
  - src/components/docs/DocViewer.tsx
  - tests/exportDayRecord.test.ts
  - src/components/meetings/MeetingsView.tsx
  - src/components/search/KnowledgePage.tsx
  - tests/exportKnowledge.test.ts
  - tests/exportMarkdownIn.test.ts
  - tests/exportSources.test.ts
  - tests/meetingsData.test.ts
  - src/components/page/Editor.tsx
  - src/components/page/PageView.tsx
  - src/lib/documentSaves.ts
  - src/lib/exportBridge.ts
  - tests/exportFlush.test.ts
  - tests/exportImages.test.ts
  - tests/exportService.test.ts
  - tests/exportSurfaces.test.ts
  - tests/exportFixture.ts
  - tests/exportNames.test.ts
  - tests/exportPdf.test.ts
  - tests/exportPdfProbe.mjs
  - tests/exportSafety.test.ts
  - tests/exportWriters.test.ts
chatprd_review_status: not-run:draft not offered yet
---
# Intent: share and export documents

## Problem
Geekspace has no export. James wants Word and other formats from Docs, Knowledge, Day record
and every other page that stores documents, and wants the local model to be able to export too.
ARCHITECT drafted an `export_to_docx` tool; this change starts from that draft.

## Proposed outcome
A Share button on each document screen offers the formats that fit it. ARCHITECT, on the local
model or Claude, can export a saved document when asked. Files are made on this computer.

## Affected users and systems
React pages, the Electron main process and preload, Convex (one index, two read queries),
both ARCHITECT lanes, Mac and Windows packaging.

## Constraints
- Conversion is ordinary code. A model never rewrites the content.
- Nothing is uploaded. Nothing is overwritten by the agent.
- The page gets one narrow export API, not general file access.
- Repo is MIT, so no GPL exporter.

## Out of scope
Public links, online sharing, scheduled or bulk export, importing Word files, slides.
Also left out, for James to overrule: whole databases (CSV), Reader articles (held by the
separate aib-reader program), and uploaded PDF/Office/image conversion (original copy only).

## Success signals
The acceptance checks in spec.md pass on Mac and Windows.

## Open questions
None. Resolved by James, 2026-12-03: ARCHITECT may not export Day records; Share button only.
