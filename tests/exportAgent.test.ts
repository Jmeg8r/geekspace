import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { architectOptions } from "../electron/architect.mjs";
import { localToolDefinitions, runLocalTool } from "../electron/architectLocal.mjs";
import { EXPORT_TOOL_NAME, createExportTool } from "../electron/export/agentTool.mjs";
import { agentFileName } from "../electron/export/names.mjs";
import { createExportService } from "../electron/export/service.mjs";

// WHAT: ARCHITECT's export_document tool in both lanes (spec R7, eval E6): it writes only in its
// own folder, never replaces a file, gives back a path and never the content, refuses Day records,
// and is not added to the MCP server that outside programs use.
let dir: string;
let folder: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "geekspace-agent-"));
  folder = path.join(dir, "exports");
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const NOW = new Date(2026, 11, 3, 14, 5);
const SECRET = "the words inside the page";
function setup() {
  const load = vi.fn(async () => ({ title: "Plan: Q1", content: JSON.stringify([{ type: "paragraph", content: SECRET }]) }));
  const chooseFile = vi.fn();
  const service = createExportService({
    load, chooseFile, original: vi.fn(), showInFolder: vi.fn(), shareFile: vi.fn(),
    writePdf: async () => ({ data: Buffer.from("%PDF"), warnings: [] }), addImages: async (d) => d, platform: "darwin",
  });
  const frames: object[] = [];
  const settle = vi.fn(async (_source: { kind: string; id: string }): Promise<string | null> => null);
  const tool = createExportTool({ service, folder: () => folder, now: () => NOW, settle });
  const run = tool.run;
  type ToolArgs = { kind?: string; id?: string; format?: string; fileName?: string | number };
  const call = (args: ToolArgs) => run(args, (frame) => frames.push(frame));
  return { service, load, chooseFile, call, frames, settle, tool };
}
const result = (r: { text: string }) => JSON.parse(r.text);

describe("export_document", () => {
  it("writes into the exports folder without asking, and returns the path, format and warnings, never the content", async () => {
    const { call, chooseFile } = setup();
    const r = await call({ kind: "page", id: "p1", format: "md" });
    expect(r.isError).toBe(false);
    expect(r.text).not.toContain(SECRET);
    expect(result(r)).toEqual({ filePath: path.join(folder, "Plan Q1-2026-12-03-1405.md"), format: "md", warnings: [] });
    expect(fs.readFileSync(result(r).filePath, "utf8")).toContain(SECRET);
    expect(chooseFile).not.toHaveBeenCalled();
  });

  it("never replaces a file: a second export in the same minute gets -2, then -3", async () => {
    const { call } = setup();
    const names = [];
    for (let i = 0; i < 3; i += 1) names.push(path.basename(result(await call({ kind: "page", id: "p1", format: "txt" })).filePath));
    expect(names).toEqual(["Plan Q1-2026-12-03-1405.txt", "Plan Q1-2026-12-03-1405-2.txt", "Plan Q1-2026-12-03-1405-3.txt"]);
  });

  it("leaves a file it did not make untouched", async () => {
    const { call } = setup();
    fs.mkdirSync(folder);
    const mine = path.join(folder, "Plan Q1-2026-12-03-1405.md");
    fs.writeFileSync(mine, "James's file");
    await call({ kind: "page", id: "p1", format: "md" });
    expect(fs.readFileSync(mine, "utf8")).toBe("James's file");
  });

  it("keeps a fileName inside the folder, whatever path it names", async () => {
    const { call } = setup();
    for (const fileName of ["../../escape", "/etc/passwd", "..\\..\\win", "a/b/c.docx", "~/x", "C:\\x"]) {
      const r = await call({ kind: "page", id: "p1", format: "docx", fileName });
      expect(path.dirname(result(r).filePath), fileName).toBe(folder);
      expect(result(r).filePath.endsWith(".docx")).toBe(true);
    }
    expect(fs.readdirSync(dir)).toEqual(["exports"]);
  });

  it("refuses a Day record and points to the Share button", async () => {
    const { call, load } = setup();
    for (const kind of ["day", "Day record"]) {
      const r = await call({ kind, id: "2026-12-03", format: "md" });
      expect(r.isError).toBe(true);
      expect(r.text).toContain("Share button on the Day record page");
    }
    expect(load).not.toHaveBeenCalled();
  });

  it.each([
    [{ kind: "knowledge", id: "x", format: "md" }], [{ kind: "doc", id: "d1", format: "original" }], [{ kind: "page", id: "../x", format: "md" }],
    [{ kind: "page", id: "p1", format: "exe" }], [{ kind: "page", id: "p1", format: "md", fileName: 7 }], [{ kind: "page", format: "md" }],
  ])("explains a request it cannot do, so the model can fix it: %j", async (args) => {
    const r = await setup().call(args);
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/kind|id|format|fileName/);
  });

  it("passes on why a document could not be exported", async () => {
    const { call, load } = setup();
    load.mockRejectedValueOnce(new Error("This document could not be found."));
    const r = await call({ kind: "row", id: "r1", format: "md" });
    expect(r).toEqual({ isError: true, text: expect.stringContaining("could not be found") });
  });

  it("tells the panel which file it made, by export id, so Show in folder works", async () => {
    const { call, frames, service } = setup();
    await call({ kind: "page", id: "p1", format: "md" });
    expect(frames).toEqual([{ type: "export", exportId: expect.any(String), fileName: "Plan Q1-2026-12-03-1405.md" }]);
    // SAFETY: the frame above was just checked to carry an exportId string.
    const { exportId } = frames[0] as { exportId: string };
    expect(() => service.reveal({ exportId })).not.toThrow();
  });
});

describe("unsaved edits", () => {
  it("are saved first; when they cannot be, nothing is exported and the model is told why", async () => {
    const { call, load, settle } = setup();
    settle.mockResolvedValueOnce("Your latest edits could not be saved: Error: backend down");
    const r = await call({ kind: "page", id: "p1", format: "md" });
    expect(r).toEqual({ isError: true, text: expect.stringContaining("backend down") });
    expect(settle).toHaveBeenCalledWith({ kind: "page", id: "p1" });
    expect(load).not.toHaveBeenCalled();
    expect(fs.existsSync(folder)).toBe(false);
  });
});

describe("the Claude lane's narrower tool", () => {
  it("exports only pages and rows, and says the Local lane can do meetings and uploads", async () => {
    const { tool, load } = setup();
    const narrow = tool.limitedTo(["page", "row"]);
    expect(narrow.description).toContain("kind is page or row");
    const r = await narrow.run({ kind: "meeting", id: "m1", format: "md" }, () => {});
    expect(r.isError).toBe(true);
    expect(r.text).toContain("Local");
    expect(load).not.toHaveBeenCalled();
    expect((await narrow.run({ kind: "row", id: "r1", format: "md" }, () => {})).isError).toBe(false);
  });
});

describe("file names", () => {
  it("keep the date, time and number when the title is long", () => {
    const name = agentFileName("x".repeat(300), "pdf", NOW, 12);
    expect(name.endsWith("-2026-12-03-1405-12.pdf")).toBe(true);
    expect(name.length).toBeLessThanOrEqual(120);
    expect(agentFileName("", "md", NOW, 1)).toBe("Untitled-2026-12-03-1405.md");
  });
});

describe("both lanes", () => {
  const tool = { name: EXPORT_TOOL_NAME, description: "d", parameters: { type: "object" }, fields: {}, run: vi.fn(async () => ({ text: "{}", isError: false })) };

  it("the Claude lane gets it from an in-process server, approved by its one name, and nothing else changes", () => {
    const plain = architectOptions({ env: {} });
    const opts = architectOptions({ env: {}, extraTools: [tool] });
    expect(Object.keys(opts.mcpServers ?? {})).toEqual(["geekspace", "geekspace_export"]);
    expect(opts.mcpServers?.geekspace_export).toMatchObject({ type: "sdk", name: "geekspace_export" });
    expect(opts.allowedTools).toEqual([...(plain.allowedTools ?? []), "mcp__geekspace_export__export_document"]);
    expect(opts.mcpServers?.geekspace).toEqual(plain.mcpServers?.geekspace);
    expect(opts.tools).toEqual([]);
    expect(opts.permissionMode).toBe("dontAsk");
  });

  it("the local lane lists it beside the MCP tools and runs it here, not on the MCP server", async () => {
    const mcpTools = [{ name: "get_page", description: "g", inputSchema: { type: "object", properties: {} } }];
    expect(localToolDefinitions(mcpTools, [tool]).map((t) => t.function.name)).toEqual(["get_page", EXPORT_TOOL_NAME]);
    const mcp = { callTool: vi.fn() };
    const onEvent = vi.fn();
    await runLocalTool(EXPORT_TOOL_NAME, { kind: "page" }, { mcp, extraTools: [tool], onEvent });
    expect(tool.run).toHaveBeenCalledWith({ kind: "page" }, onEvent);
    expect(mcp.callTool).not.toHaveBeenCalled();
  });

  it("both prompts say how to export and that Day records need the Share button", () => {
    for (const file of ["electron/architect.mjs", "electron/architectLocal.mjs"]) {
      const source = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
      expect(source, file).toContain("export_document");
      expect(source, file).toContain("Share button on the Day record page");
    }
  });

  it("the MCP server that outside programs use has no export tool", () => {
    expect(fs.readFileSync(path.join(__dirname, "../mcp/index.mjs"), "utf8")).not.toContain("export");
  });

  it("main gives both lanes the tool, and the panel offers Show in folder", () => {
    const main = fs.readFileSync(path.join(__dirname, "../electron/main.mjs"), "utf8");
    expect(main).toMatch(/runArchitect\(message, onEvent, \{ extraTools: \[exports\.agentTool\.limitedTo\(\["page", "row"\]\)\] \}\)/);
    expect(main).toMatch(/runArchitectLocal\(message, onEvent, \{ extraTools: \[exports\.agentTool\] \}\)/);
    expect(fs.readFileSync(path.join(__dirname, "../src/App.tsx"), "utf8")).toContain("answerSettleRequests(");
    expect(fs.readFileSync(path.join(__dirname, "../src/components/agent/AgentPanel.tsx"), "utf8")).toContain("revealExport(");
  });
});
