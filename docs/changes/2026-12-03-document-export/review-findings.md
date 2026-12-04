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
