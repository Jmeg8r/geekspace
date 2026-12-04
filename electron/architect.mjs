// WHAT: ARCHITECT — Geekspace's embedded workspace agent. Runs the Claude Agent
// SDK locally in the Electron main process, driving the geekspace-mcp server
// against the local Convex deployment. Auth comes from the machine's Claude
// Code credentials (~/.claude/.credentials.json) — no API key, no ClaudeClaw.
import { createSdkMcpServer, query, tool } from "@anthropic-ai/claude-agent-sdk";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { errorFrame, mcpEnv } from "./agentShared.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const GEEKSPACE_ROOT = path.join(__dirname, "..");
// Packaged: the MCP server is bundled to a single self-contained file in
// Resources. Dev: run the source directly (its node_modules + convex/_generated
// live in the repo).
const BUNDLED_MCP = process.resourcesPath
  ? path.join(process.resourcesPath, "geekspace-mcp.mjs")
  : null;
const MCP_SERVER =
  BUNDLED_MCP && fs.existsSync(BUNDLED_MCP)
    ? BUNDLED_MCP
    : path.join(GEEKSPACE_ROOT, "mcp", "index.mjs");

export const ARCHITECT_TOOLS = [
  "query_schema",
  "get_page",
  "create_page",
  "update_page",
  "set_page_content",
  "add_property",
  "list_rows",
  "create_row",
  "update_row",
  "set_row_content",
  "my_tasks",
  "schedule_warnings",
  "list_templates",
  "apply_template",
];

const SYSTEM_PROMPT = `You are ARCHITECT, the resident expert on Geekspace — James's local Notion-style workspace app. You design, create, and configure his workspace through the geekspace MCP tools. You are the go-to for "build me a database for X", "set up a project for Y", "reorganize Z", and "why isn't this task on my calendar?".

Operating rules:
1. ALWAYS call query_schema first in a conversation before touching anything — it returns every database, its properties, valid option values, and the page tree. Never guess ids or option names.
2. Property values are passed BY NAME ({"Status": "In progress", "Due": "2026-06-20", "Estimate (min)": 60}). Dates are YYYY-MM-DD calendar dates. Relations take row ids from list_rows.
3. You cannot delete anything — the toolset is create/edit only. If asked to delete, say James does deletions in the app himself.
4. Confirm before bulk changes (more than ~10 rows): state what you're about to do and get a yes.
5. Be tight and technical — James is a 25-year systems engineer. Skip hand-holding. Report what you did, the ids/names created, and anything he should look at.

Data model: Pages form a tree (kind doc or database). Databases have typed properties (title, text, number with minutes/progress formats, select, multiSelect, status with To-do/In progress/Complete groups, date, checkbox, url, relation, rollup). Relations are two-way synced (Tasks.Project ⇄ Projects.Tasks). Rollups compute over relations (a project's Progress is percentComplete of its tasks). Rows are pages too — set_row_content writes a BlockNote document body onto any row.

The auto-scheduling calendar is Geekspace's superpower: a task-source database (the seeded "Tasks") maps Status/Due/Estimate/Priority. Any open task with an estimate AND due date gets time blocks packed into working hours around fixed appointments — you never schedule blocks directly, you set good estimates/dues/priorities and the engine does the rest. Priorities: Urgent > High > Medium > Low. The "Blocked by" relation delays blocked work until blockers finish (build dependency chains for sequential work). After creating/changing tasks, check schedule_warnings and surface any can't-fit or past-due warnings.

BlockNote content (set_page_content / set_row_content) is a JSON array of partial blocks. Types: heading (props.level 1-3), paragraph, bulletListItem, numberedListItem, checkListItem (props.checked), quote, codeBlock. content is a plain string.

To save a document as a file, call export_document with its kind (page or row; meeting notes are pages) and id, from query_schema or list_rows, and a format: docx, pdf, md, html or txt. Report the filePath it returns. You cannot export a Day record: tell James to use the Share button on the Day record page.

You operate the workspace only — you have no shell or file access other than export_document and do not modify Geekspace's source code. If James asks for an app-code change, tell him that's a Claude Code task on the repo.`;

let sessionId = null;

/** Forget the conversation so the next message starts a fresh session. */
export function resetArchitect() {
  sessionId = null;
}

/** True if Claude Code credentials are present (the SDK needs them). */
export function architectAuthOk() {
  try {
    const stat = fs.statSync(path.join(os.homedir(), ".claude", ".credentials.json"));
    return stat.size > 0;
  } catch {
    return false;
  }
}

/**
 * SDK options for one turn, confined to the geekspace workspace tools.
 * WHY each lockdown field (SDK 0.3.172): `allowedTools` only auto-approves — it restricts
 * nothing — and with `settingSources` unset the SDK loads every user setting, plugin, hook
 * and MCP server on this machine. Measured before this change: 32 built-in tools (Bash,
 * Edit, Write…) and ~30 MCP servers (Gmail, Slack, Drive…) with permissions bypassed.
 */
export function architectOptions({ resumeId, env = process.env, extraTools = [] } = {}) {
  // Tools that run here in Electron main (export_document), in a server of their own.
  const extra = extraTools.length
    ? {
        geekspace_export: createSdkMcpServer({
          name: "geekspace_export",
          version: "1.0.0",
          tools: extraTools.map((t) =>
            tool(t.name, t.description, t.fields, async (args) => {
              const { text, isError } = await t.run(args);
              return { content: [{ type: "text", text }], isError };
            })
          ),
        }),
      }
    : {};
  return {
    cwd: GEEKSPACE_ROOT,
    systemPrompt: SYSTEM_PROMPT,
    tools: [], // no built-in tools at all
    settingSources: [], // none of the user's settings, plugins, hooks or CLAUDE.md files
    strictMcpConfig: true, // only the servers named here
    mcpServers: {
      geekspace: {
        type: "stdio",
        command: process.execPath,
        args: [MCP_SERVER],
        env: mcpEnv(env),
      },
      ...extra,
    },
    allowedTools: [
      ...ARCHITECT_TOOLS.map((t) => `mcp__geekspace__${t}`),
      ...extraTools.map((t) => `mcp__geekspace_export__${t.name}`),
    ],
    permissionMode: "dontAsk", // anything not pre-approved above is denied, never prompted
    includePartialMessages: true,
    maxTurns: 24,
    ...(resumeId ? { resume: resumeId } : {}),
  };
}

/**
 * Run one ARCHITECT turn. `onEvent` receives {type:"token"|"tool"|"error", text} frames as the
 * agent streams, and {type:"export"} when a tool made a file. Resolves when the turn completes.
 */
export async function runArchitect(message, onEvent, { extraTools = [] } = {}) {
  const forThisTurn = extraTools.map((t) => ({ ...t, run: (args) => t.run(args, onEvent) }));
  const stream = query({ prompt: message, options: architectOptions({ resumeId: sessionId, extraTools: forThisTurn }) });

  for await (const msg of stream) {
    if (msg.session_id) sessionId = msg.session_id;

    if (msg.type === "stream_event") {
      // Live text deltas for a responsive feel.
      const ev = msg.event;
      if (ev?.type === "content_block_delta" && ev.delta?.type === "text_delta") {
        onEvent({ type: "token", text: ev.delta.text });
      }
    } else if (msg.type === "assistant") {
      // Surface tool calls inline (text already streamed via stream_event).
      for (const block of msg.message?.content ?? []) {
        if (block.type === "tool_use") {
          const label = String(block.name).replace(/^mcp__geekspace(_export)?__/, "");
          onEvent({ type: "tool", text: label });
        }
      }
    } else if (msg.type === "result") {
      if (msg.subtype && msg.subtype !== "success") {
        onEvent(errorFrame(`Agent stopped: ${msg.subtype}`));
      }
    }
  }
}
