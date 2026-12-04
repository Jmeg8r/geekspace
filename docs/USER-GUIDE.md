# Geekspace User Guide

Everything you can do in Geekspace, and how. A condensed version of this guide lives inside the app — look for **📖 User Guide** in the sidebar.

---

## 1. Starting and stopping

**Normal use — the standalone app:** double-click **Geekspace.app** (macOS), or launch
**Geekspace** from the Start menu (Windows — installed under
`%LOCALAPPDATA%\Programs\Geekspace`). It starts its own local backend automatically and
opens the window — no terminal, nothing else to run. Quit with ⌘Q on macOS (clean
shutdown) or close the window on Windows (the backend is stopped forcefully but safely —
WAL-mode SQLite recovers on next start; see Known limits in the README). Your data lives in
`~/Library/Application Support/Geekspace/` on macOS or `%APPDATA%\Geekspace\` on Windows,
and survives quits, restarts, and crashes. Nothing touches the cloud.

**Building the app:** from the repo, `npm run package` produces `Geekspace.app` + a `.dmg`
in `release/` (macOS), or `npm run package:win` produces
`release\Geekspace Setup 0.1.0.exe` (Windows, NSIS installer). One time, to carry your
existing workspace over, run `npm run migrate:local-data`. First open of the unsigned
build: on macOS, right-click → Open; on Windows, SmartScreen shows "Windows protected your
PC" — click **More info** → **Run anyway**.

**Developing from source:**

```bash
cd ~/Projects/geekspace
npm run dev          # backend + UI + app window, all together
```

- **Stop it with one Ctrl-C** in that terminal — this shuts down all three processes cleanly.
- If you ever see *"A local backend is still running on port 3210"*, something exited uncleanly. Fix: `lsof -ti:3210 | xargs kill`, then `npm run dev` again.
- In dev, data lives under the repo's `.convex/`; the packaged app uses `~/Library/Application Support/Geekspace/`. Both are local SQLite — nothing touches the cloud.
- `npm run dev` opens the window only after Vite (:5173) and a backend on :3210 both answer, so the window attaches to `convex dev`'s backend. If :3210 stays silent for two minutes it stops with `Timed out waiting for: tcp:127.0.0.1:3210` instead of opening a window. The installed app uses the same port, so don't run the two at once.
- First-time setup on a new machine: `npm install`, then `npm run dev`, then `npm run seed` once.

---

## 2. Pages and writing

| Action | How |
|---|---|
| New page / database | Sidebar **+ New page**, or hover **Pages** → **+**, or `⌘N` |
| Page inside a page | Hover a sidebar item → **+** |
| Block menu | Type **/** anywhere in a page |
| Markdown shortcuts | `#`, `##`, `-`, `1.`, `[]`, `>` then space |
| Move blocks | Drag the ⋮⋮ handle in the left margin |
| Images | `/image`, then upload — stored in your local backend |
| Icon | Click the big icon above the title |
| Favorite | Star (top right) — pins it to the sidebar Favorites |
| Trash / restore | ⋯ menu → Move to trash; **Trash** at the sidebar bottom to restore or delete forever |

Everything autosaves continuously — there is no save button anywhere in Geekspace.

## 3. Databases

A database is a page full of structured rows. **Every row is also a page** — open it (hover → **Open** in tables, click a card on boards) to get its properties plus a full document.

**Properties** (columns): text, number (plain/minutes/percent/dollar/progress), select, multi-select, status (grouped To-do / In progress / Complete), date (optional time + end date), checkbox, URL, relation, rollup, created/updated time. Add one with **+** at the end of the table header; click any header to rename it, edit its options (click a swatch to recycle its color), or delete it.

**Views** are saved lenses over the same rows — Table, Board, List, Calendar, Timeline. Each view keeps its own **Filter**, **Sort**, and **Properties** (column visibility) settings from the toolbar. Add views with **+** next to the tabs.

**Relations & rollups:** a relation links rows across (or within) a database, and both sides stay in sync automatically. A rollup computes over related rows — count, sum, average, min/max, or **% complete** against a status property (that's what powers project progress bars).

## 4. Project management

Your workspace follows Notion's Projects setup:

- **Projects** ⇄ **Tasks** via the Project relation. Each project's **Progress** bar is the % of its related tasks marked Done.
- **Sub-tasks:** set a task's **Parent task** — the parent's **Sub-tasks** list updates itself.
- **Dependencies:** set **Blocked by** on a task. Two things happen:
  - Timeline views draw an arrow from blocker → blocked.
  - **The auto-scheduler refuses to schedule blocked work before its blockers finish** (this is beyond Notion, where dependencies are just visual). Blocked tasks show a ⛓ chip in My Tasks. Completing the blocker unblocks them automatically.
- **Sprints:** the Sprints database holds two-week iterations (Upcoming / Current / Completed) with their own progress rollups. On the Tasks page, **Sprint Board** shows the current sprint as a kanban and **Backlog** lists unassigned open tasks. When a sprint ends, open the Sprints page and hit **🏁 Complete sprint** — it closes the current one, promotes (or creates) the next, **rolls every unfinished task forward**, and repoints the Sprint Board.

- **Templates:** on the Projects page, **From template** stamps out a whole project — tasks land with due dates *offset from your chosen start date*, dependency chains pre-wired, and the auto-scheduler blocks time immediately. Three built-ins ship (ASTGL Article, Podcast Episode, Home-Lab Project); save your own from any project's peek view (the template icon next to delete). Also in `⌘K` → "New project from template".

**My Tasks** on Home aggregates open tasks across every task database — Overdue / Today / Upcoming — with one-click done checkboxes.

## 5. The self-scheduling calendar

The core idea, borrowed from Motion/Reclaim: **appointments are fixed, tasks are fluid.** Give a task an *estimate* and a *due date*, and the engine packs work blocks into your working hours around everything that's fixed — earliest-deadline-first, then priority, splitting big tasks into chunks (30 min–2 h by default) with buffers between items.

**Reading the week grid:**

| Look | Meaning |
|---|---|
| Solid color block | Fixed event (appointment) |
| Translucent block, ⚡ | Auto-scheduled task block — the engine may move it |
| Solid block with 🔒 | Locked block — you placed it; the engine schedules around it |
| Red stripes | Past due — couldn't fit before the deadline |
| Dotted left edge | Synced from macOS Calendar (read-only) |
| Red line | Now |

**Interactions:** drag on empty space to create an event · drag a block/event to move (moving a task block **locks** it) · drag the bottom edge to resize · right-click a task block to lock/unlock, mark the task done, or open it · click anything for details. Keyboard: **T** today, **J/K** forward/back, **W/M** week/month.

**Everything reflows automatically** — add or move an appointment, change an estimate or due date, complete a task, drag a block, or change working hours, and the whole future plan recomputes. Past and in-progress blocks are never rewritten; remaining work is recalculated from what's left.

**When work doesn't fit**, nothing silently disappears: the red **needs attention** badge lists tasks that can't fit before the horizon, tasks scheduled past their due date, and tasks missing an estimate.

## 6. AI meeting notes

**Meetings** in the sidebar (`⌘3`) is a fully local recreation of Notion's AI Meeting Notes: record → transcribe → summarize, with nothing leaving your Mac.

**Recording a meeting:**
1. Hit **Record**. Name the meeting, pick a **meeting type** — the summary is tailored to it (General, Standup, 1:1, Client call, Interview, Brainstorm) — and optionally link a calendar event (one happening *right now* is pre-selected).
2. The first time, macOS asks for **Microphone** permission — click OK. (This prompt is
   macOS-only; on Windows the app uses standard microphone permissions and requests access
   automatically the first time you record.)
3. A floating recorder appears bottom-right with a live level meter. It follows you anywhere in the app; pause/resume as needed.
4. **Stop** kicks off the pipeline: audio is saved, **whisper.cpp** transcribes it (progress shown live), then your **local Ollama model** writes a summary with key points, decisions, and action items.

**What you get:** a meeting record (audio playback, full transcript, structured summary) *and* an auto-created notes page under **🎙️ Meeting Notes** — searchable like any page, with action items as checkboxes. Hover an action item on the meeting → **+ task** sends it to your Tasks database.

**Good to know:**
- It records your **microphone**. For the far side of video calls, use speakers instead of headphones, or route system audio with a loopback device (BlackHole) set as input.
- Summarizer model and Ollama URL live in **Settings → AI meeting notes**, along with tool status (ffmpeg, whisper.cpp, speech model — with a one-click model download). Default model: your first `gemma*`, currently `gemma4:31b-mlx`.
- **Windows tool setup:** ffmpeg via `winget install Gyan.FFmpeg` (the app finds it on PATH); whisper.cpp has no winget package — download a whisper.cpp Windows release zip and drop `whisper-cli.exe` into `%USERPROFILE%\.geekspace\tools`; Ollama has a native Windows installer at ollama.com.
- If the AI leg fails (Ollama not running, say), the recording and transcript are safe — hit **Re-run AI** on the meeting.
- Deleting a meeting removes its audio but keeps the notes page.

## 7. macOS Calendar & Mail

macOS-only: Calendar sync and the Mail inbox use macOS Automation and aren't available on
Windows — the Windows build hides both surfaces (the Settings section and the Mail widget)
entirely.

Open **Settings → macOS integrations** (visible only in the desktop app):

**Calendar sync** — toggle it on, pick which calendars to include, hit **Sync now**. The first sync triggers a macOS permission prompt (*"Geekspace would like to control Calendar"*) — click **OK**. From then on it syncs at launch, on window focus, and every 5 minutes (Calendar.app must be running; the sync covers last week through five weeks out). Synced events appear with a dotted edge, are read-only in Geekspace, and — the whole point — **the auto-scheduler treats them as fixed busy time**. Edit or delete them in Calendar; changes flow back on the next sync.

**Mail inbox** — toggle "Mail inbox on Home." The Home screen gains an Inbox section showing recent messages from Mail.app (unread dots included). Hover a message: **↗** opens it in Mail; **+** creates a task from it, with a link back to the original email in the task's notes. Same one-time permission prompt, this time for Mail.

If you denied a prompt and the integration errors out: System Settings → Privacy & Security → **Automation** → enable Calendar/Mail under Geekspace (or Electron during `npm run dev`).


## 8. Enterprise Search (Knowledge)

**Knowledge** in the sidebar searches your ASTGL knowledge base (the local `mcp-astgl-knowledge` server) — semantic search over every article, tutorial, and FAQ, with relevance scores and source links that open in your browser. The **Answer** button asks for a single sourced answer (explicit click — it costs a daily-quota query). `⌘K` also shows ASTGL results inline for any query of 3+ characters.

Quota: 50 queries/day anonymous; set `ASTGL_API_KEY=<key>` in `.env.local` for 500/day (get a key via the server's `register` tool). If Ollama is down, results silently degrade to keyword-only.

## 9. The ARCHITECT agent

**Agent** in the sidebar opens a chat with ARCHITECT — Geekspace's embedded workspace expert. It designs, creates, and configures your workspace on request ("set up a database for tracking podcast guests", "create a project for next week's article with a dependency chain") through the `geekspace-mcp` server. Its changes appear live, it can read your schedule and warnings, and it **cannot delete anything** by design. It can also export a document to a file (see section 11).

It runs in the app's main process and has two lanes sharing the same workspace tools, picked with the **Local / Claude** toggle in the panel header. **Local** (the default) runs free on your own Ollama: it needs `ollama serve` running (at `OLLAMA_URL`, default `http://127.0.0.1:11434`) with at least one usable chat model pulled. It prefers `qwen3-coder`, then `gpt-oss`, `qwen3`, `llama3.3`, `mistral`; set `GEEKSPACE_LOCAL_MODEL` in `.env.local` to pin one. **Claude** uses the Claude Agent SDK, authenticated by your existing Claude Code sign-in (no API key), but it bills the Agent SDK credit pool, so save it for complex design work; run `claude` once in a terminal if the panel says "Claude sign-in needed". If Ollama is unreachable the panel switches to the Claude lane when that is available. The agent needs the local Convex backend, which the app starts automatically (or `npm run dev` when developing from source).

Because the workspace is exposed as a standard MCP server, you can also point Claude Code or Claude Desktop at it for the identical tools: `claude mcp add geekspace --env CONVEX_URL=http://127.0.0.1:3210 -- node ~/Projects/geekspace/mcp/index.mjs`.

## 10. Docs library

**Docs** in the sidebar is the file library: drag files anywhere on the page (or hit Upload). PDFs render natively, images/video/audio play in-app, markdown and code get formatted previews — anything else opens via the **Open** button in its default macOS app. Files can be linked to a project (uploads inherit the active project filter) and `⌘K` finds them by name. Deleting a doc removes the file from storage.

## 11. Sharing and exporting

Every document screen has a **Share** button (the share icon at the top right): pages, database rows
(full page and peek), meetings, Docs uploads, Knowledge results and Day records. Pick a format:

- **Word** (.docx), **PDF**, **Markdown**, **Web page (HTML)** or **Plain text**.
- Markdown, text and code uploads in **Docs** also offer **Original file**, an exact copy. Other uploads
  (PDFs, images, Word files) show only Original file.

Geekspace saves your latest typing first, titles included, then asks where to put the file. When it
is done the menu shows the file name, any notes about content that changed on the way (an image
from the web becomes a link, say), **Show in folder** and, on the Mac, **Share…** for Mail, AirDrop and the rest.

**What goes in the file:**
- **Pages and rows:** the title, then the content.
- **Meetings:** when it was recorded, how long it ran and which model wrote the summary, then the
  notes page.
- **Knowledge:** your question with the answer, and the search results with their links.
- **Day records:** the day's summary and transcripts. Text read from screenshots is left out unless
  you tick **Include text read from screenshots**; the tick clears each time the menu closes.
  Geekspace deletes recordings and screenshots after 30 days, but never the copy you export.

**Asking ARCHITECT:** "export my Launch plan page as Word" works too. ARCHITECT saves to
Geekspace's exports folder (on the Mac, `~/Library/Application Support/Geekspace/exports`; on
Windows, `%APPDATA%\Geekspace\exports`) and never replaces a file: a second export in the same minute
gets `-2`, `-3` and so on. The chat shows a **Show in folder** button. The Local lane can export
pages, rows, meetings and uploads; the Claude lane exports pages and rows only. Neither exports Day
records: use the Share button on the Day record page.

## 12. Settings

- **Appearance:** Light / Dark / System (ASTGL light = warm gray + burnt orange; dark = deep navy + vivid orange).
- **Working hours:** which days and what window the scheduler may use.
- **Auto-scheduling:** smallest/largest block size, buffer between items, planning horizon.

## 13. Keyboard shortcuts

On Windows, `Ctrl` takes the place of `⌘` for every shortcut below — the app shows the
right glyph for your platform.

| Key | Action |
|---|---|
| `⌘K` | Search everything / command palette |
| `⌘N` | New page |
| `⌘1` / `⌘2` / `⌘3` | Home / Calendar / Meetings |
| `T`, `J`, `K`, `W`, `M` | Calendar: today, next, previous, week, month |
| `/` | Block menu in any page |
| `Esc` | Close any modal |

## 14. Troubleshooting

| Symptom | Fix |
|---|---|
| "Port 3210 still running" on `npm run dev` | macOS/Linux: `lsof -ti:3210 \| xargs kill`, retry. Windows: `netstat -ano \| findstr :3210` to find the PID, then `taskkill /PID <pid> /F`, retry. Backend logs on Windows live at `%APPDATA%\Geekspace\logs\convex.log`. |
| App shows different data than `npm run dev` (dev only) | Starting Electron alone (`electron .`) with nothing on :3210 starts the bundled backend against `~/Library/Application Support/Geekspace/`, the installed app's data, not the repo's `.convex/`. That needs the convex CLI's cached backend binary; without it the app stops with *"Convex backend binary not found"*. For dev data, use `npm run dev`. |
| Calendar/Mail sync error mentioning permissions | System Settings → Privacy & Security → Automation |
| Mail/Calendar "timed out" | Three causes, same symptom: ① the macOS permission dialog is blocking — it can hide **behind windows**; find it, approve once. ② The app is **unresponsive** — quit and reopen Mail/Calendar. ③ A very large mailbox/calendar — just Refresh and wait. |
| "Calendar.app isn't running" | Open Calendar (sync needs it alive), or hit Sync now after opening it |
| A task never gets scheduled | It needs both an **estimate** and ideally a due date; check the needs-attention badge |
| Agent panel says "Ollama unavailable" / "Ollama isn't reachable" | The default Local lane can't reach Ollama: start `ollama serve`, or switch the panel to the Claude lane. If it says Ollama has no usable models, pull one (e.g. `ollama pull qwen3-coder:30b`) |
| Agent panel says "Claude sign-in needed" (Claude lane only) | Run `claude` once in a terminal to sign in to Claude Code on this machine, then reopen the panel |
| Knowledge search errors | The mcp-astgl-knowledge build may be stale (`npm run build` there) or the daily quota is spent |
| Blocks an hour off after a DST switch | Any reflow self-corrects (open the app / hit Reflow) |
| Meeting stuck in "Transcribing" after a crash | Open the meeting → **Re-run AI** (audio is always saved first) |
| Summary fails with an Ollama error | Make sure `ollama serve` is running; check Settings → AI meeting notes |
| Recording has no speech detected | Check the input device in System Settings → Sound; the level meter should move while you talk |

---

*Geekspace — an As The Geek Learns build. If you do something more than twice, automate it.*
