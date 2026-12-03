---
change: 2026-12-03-document-export
status: accepted
accepted_by: james
risk: medium
note: written with the draft plan on 2026-12-03; rows map to spec.md; red SHAs are recorded in each PR
---
# Evals: document-export

| ID | Req | Check | Kind | Command | Expected |
|----|-----|-------|------|---------|----------|
| E1 | R4 (A2) | All 14 blocks in Markdown, HTML, text | command | npx vitest run tests/exportWriters.test.ts | 0 |
| E2 | R3, R4 (A2) | Word structure and meeting header | command | npx vitest run tests/exportDocx.test.ts | 0 |
| E3 | R8 (A6) | File names | command | npx vitest run tests/exportNames.test.ts | 0 |
| E4 | R5 (A3) | Latest edit, failed save, conflict | command | npx vitest run tests/exportFlush.test.ts | 0 |
| E5 | R1, R2 (A1) | Surfaces and formats | command | npx vitest run tests/exportSurfaces.test.ts | 0 |
| E6 | R7 (A5) | Agent tool in both lanes; refuses Day records; stays in its folder; no overwrite | command | npx vitest run tests/exportAgent.test.ts | 0 |
| E7 | R9 (A7) | 501 transcripts; screenshot text off by default | command | npx vitest run tests/exportDayRecord.test.ts | 0 |
| E8 | R10 (A8) | Limits, remote images, scripts, links | command | npx vitest run tests/exportSafety.test.ts | 0 |
| E9 | all | Full suite | command | npm run verify | 0 |
| E10 | R6 (A4) | Word and PDF open from the packaged Mac app | james-check | - | release PR comment with screenshots |
| E11 | R6 (A4) | Word and PDF open from the Alienware install | james-check | - | release PR comment with screenshots |
| E12 | R7 (A5) | Local model exports a real notes page | james-check | - | PR 7 comment with file path and tool frame |
| E13 | R2, R4 (A2) | PDF text, page count and emoji | command | npx vitest run tests/exportPdf.test.ts | 0 |
