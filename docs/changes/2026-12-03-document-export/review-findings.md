# Review findings: PR 126 (step 1)

Codex found 18 problems over nine rounds. All were fixed before merge, each with a test that
failed first. Round 6 timed out and was not counted. Round 9 was clean at 5711f80.

| Round | Problem | Level |
|---|---|---|
| 1 | Pipe inside code split a Markdown table cell | P2 |
| 1 | Long paragraphs exported slowly | P2 |
| 1 | Editor colors could make text unreadable | P2 |
| 2 | Long gaps could freeze Markdown export | P2 |
| 2 | Small merged table refused as too large | P2 |
| 2 | Typed ! before a link became a remote image | P2 |
| 3 | Text tables lost link addresses | P2 |
| 3 | Large code blocks crashed Markdown export | P2 |
| 3 | Block and cell colors were lost | P3 |
| 4 | Pipe in a link split a table cell | P2 |
| 4 | Markdown signs after a line break were not escaped | P2 |
| 5 | Touching code runs could expose HTML | P2 |
| 5 | HTML lost line breaks in quotes, headings and table headers | P3 |
| 7 | Damaged table exported empty with no warning | P2 |
| 7 | Text repeated a link address for each styled part | P2 |
| 8 | Cells spanning over 100 rows were cut short | P2 |
| 8 | Markdown lost numbered list restarts | P2 |
| 8 | Markdown lost spaces around code | P3 |

Found while fixing round 5, not by Codex: bold text touching italic text came out garbled.

# Review findings: PR 127 (step 2)

Codex found 7 problems over four rounds. All were fixed before merge, each with a test that
failed first. Round 4 was clean at 39e328a.

| Round | Problem | Level |
|---|---|---|
| 1 | Paragraphs with very many lines crashed | P2 |
| 1 | Colliding merged cells could lose a cell | P2 |
| 1 | Lists starting below zero were misnumbered | P3 |
| 1 | A real U+FFFD mark was removed | P3 |
| 2 | Words such as CURRENT became page numbers | P2 |
| 3 | Nested tables could run off the page | P2 |
| 3 | Warnings from reading the document were dropped | P2 |

Found while fixing round 1, not by Codex: invisible characters typed straight into source files.

# Review findings: PR 128 (step 3)

Codex found 1 problem over two rounds. It was fixed before merge, with a test that failed first.
Round 2 was clean at 4cad745.

| Round | Problem | Level |
|---|---|---|
| 1 | Each PDF kept its session and full text in memory until the app closed | P2 |

# Review findings: PR 129 (step 4)

Codex found 5 problems over six rounds. All were fixed before merge, each with a test that failed
first. Round 4 timed out and was not counted. Round 6 was clean at 36b6cfe.

| Round | Problem | Level |
|---|---|---|
| 1 | Copies of one picture got around the size limits | P2 |
| 2 | A crash could leave a half-written file | P2 |
| 2 | A damaged picture was added with no warning | P2 |
| 3 | A small file could unpack into a huge picture | P2 |
| 5 | A broken GIF or WebP was added with no warning | P2 |

Found by CI, not by Codex: a step 3 test allowed only 50 ms and failed on a busy machine.

Not caused by this change: `dayRecorderSupervisor.test.ts`, "waits for the final segment's row
before a clean stop returns", failed in 1 of 12 full local runs made two at a time.

## PR 130 (step 5: Meetings, Docs, Knowledge)
| Round | Commit | Level | Finding | Outcome |
|---|---|---|---|---|
| 1 | dd9d5ac | P2 | A 14 KB Markdown table used about 1 GB of memory | Fixed 97c4561: cells, list items and characters are limited before they are built |
| 1 | dd9d5ac | P2 | An answer asked after an empty search could not be exported | Fixed 97c4561 |
| 1 | dd9d5ac | P2 | Entities in link addresses were not decoded | Fixed 97c4561 |
| 2 | 97c4561 | P2 | The time limit could not stop slow block parsing | Fixed 8261e8c: parsing runs on a worker that is stopped |
| 2 | 97c4561 | P2 | Later paragraphs of a quotation left the quotation | Fixed 8261e8c: each is its own quote; other kinds warn |
| 2 | 97c4561 | P3 | Named entities such as `&eacute;` stayed as text | Fixed 8261e8c with `entities` |
| 3 | 8261e8c | - | CLEAN | Merged |

Noticed, not changed: the Docs viewer treats any type containing "xml" as text, which includes Word, Excel and
PowerPoint files, so it shows their raw bytes. The generated notes line gives its time in the backend's time zone.

## PR 131 (step 6: Day record)
Round 1 at ec53e53: CLEAN. No findings.

## Step 7 branch (ARCHITECT export), before its PR
| Round | Commit | Level | Finding | Outcome |
|---|---|---|---|---|
| 1 | db1f640 | P2 | Agent exports skipped the window's save and conflict checks | Fixed a7c9a5c: main asks the window to settle first |
| 1 | db1f640 | P2 | Claude lane cannot find meetings or uploads | Fixed a7c9a5c: Claude lane exports pages and rows only |
| 2 | a7c9a5c | P2 | Title edits were not settled | Fixed 1f90052 |
| 2 | a7c9a5c | P2 | Closing the panel lost the export result | Fixed 1f90052 |
| 3 | 1f90052 | P2 | A retry could drop a newer title | Fixed f5c5e33 |
| 3 | 1f90052 | P2 | Leaving a page forgot a pending or failed title | Fixed f5c5e33 |
| 3 | 1f90052 | P2 | Title settling had no time limit | Fixed f5c5e33 |
| 4 | f5c5e33 | P2 | A title typed during the text save escaped | Fixed 6223e38 |
| 4 | f5c5e33 | P2 | Meeting renames and table title cells were not tracked | Fixed 6223e38 |
| 5 | 6223e38 | P2 | A notes-page export skipped the meeting's rename | Fixed d166e96 (design change) |
| 5 | 6223e38 | P2 | Documents were not rechecked until all were quiet | Fixed d166e96 |
| 6 | d166e96 | P2 | Retrying a failed meeting rename could overwrite a newer page title | Fixed 4704ede: failures are reported, not resent |
| 7 | 4704ede | P2 | A timer already set could resend a failed title | Fixed 7e13520 |
| 8 | 7e13520 | P2 | A meeting rename and a notes-page title edit can save out of order, so the older wins | James chose to fix it in this PR (stop rule 7): one ordered queue per meeting and notes page |
| 9 | 3390bb7 | P2 | Leaving the page forgot a failed title (forgetIfDone ignored the error) | James chose to fix it here; fixed in the next commit |
| 9 | 3390bb7 | P2 | A meeting that gains a notes page switches title queues while saves are outstanding, so they can land out of order | James chose to fix it here; fixed in the next commit |
| 10 | da88b1d | P2 | A rename still on its way during a queue move can fail without the new queue knowing | James chose one title queue for the window; fixed in the next commit |
| 10 | da88b1d | P2 | Moved titles can go ahead of a save on its way, so one is dropped and one sent twice | James chose one title queue for the window; fixed in the next commit |
| 11 | 4cecaef | P2 | Share on a meeting checked only its notes page, not a failed meeting rename | Fixed 114b720: Share saves the meeting and its notes page together, from either page |
| 12 | 114b720 | - | CLEAN | Merged |

## Step 8: packaged Mac app (2026-12-04)

Built with `npm run package`, installed to /Applications with `ditto`, and exported the User Guide page from
the Share button through the real Save dialog.

| Check | Commit | Result |
|---|---|---|
| Word export opens in Microsoft Word | 5b5444a | Pass: 1 page, text and headings intact |
| PDF export opens in Preview | 5b5444a | Found a bug: the midline ellipsis showed as a blank gap |
| Second PDF in the same app run | 5b5444a | Pass |
| Chinese, Japanese and symbols in a PDF (scratch run, three window setups) | 5b5444a | Same bug in every setup: macOS's fallback font prints as blank space; Korean, Arabic and emoji print |
| The same PDF after the fix, packaged app | 25b7d9b | Pass: the ellipsis shows and copies out |

Fix: red test fb87b5f, fix 25b7d9b. The print style lists Arial Unicode MS, which ships with macOS, after the
system font. Not checked: Windows fonts (E11 on the Alienware should export a page with Chinese text).
