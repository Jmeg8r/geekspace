import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { FORMATS, uploadFormats } from "../src/lib/exportBridge";

// WHAT: which screens have Share, what it offers, and how little the page is given (spec R1, R2).
const read = (p: string) => fs.readFileSync(path.join(__dirname, "..", p), "utf8");

describe("Share", () => {
  it("offers the five formats", () => {
    expect(FORMATS.map((f) => f.format)).toEqual(["docx", "pdf", "md", "html", "txt"]);
  });
  it("is on doc pages and database rows, with the right source", () => {
    expect(read("src/components/page/PageView.tsx")).toMatch(/page\.kind === "doc" && \(\s*<ShareMenu source=\{\{ kind: "page", id: page\._id \}\}/);
    expect(read("src/components/database/RowPeek.tsx")).toContain('<ShareMenu source={{ kind: "row", id: row._id }}');
  });
});

describe("Share on the other screens", () => {
  // A rename of either renames both, so Share saves the meeting and its notes page first (Codex review of PR 132, round 11).
  it("is on meetings, and saves the meeting and its notes page first", () => {
    expect(read("src/components/meetings/MeetingsView.tsx")).toMatch(/<ShareMenu\s+source=\{\{ kind: "meeting", id: meetingId \}\}\s+settle=\{\[meetingId, \.\.\.\(meeting\.pageId \? \[meeting\.pageId\] : \[\]\)\]\}/);
  });
  it("on a meeting's notes page, saves the meeting first too", () => {
    const page = read("src/components/page/PageView.tsx");
    expect(page).toContain("useQuery(api.meetings.getByPage, { pageId: page._id })");
    expect(page).toContain("settle={[page._id, ...(meeting ? [meeting.meetingId] : [])]}");
  });
  it("is on uploads, with the formats that fit the file", () => {
    expect(read("src/components/docs/DocViewer.tsx")).toContain('<ShareMenu source={{ kind: "doc", id: doc._id }} formats={uploadFormats(doc.name, doc.mime)}');
    const five = ["docx", "pdf", "md", "html", "txt"];
    const offered = (name: string, mime: string) => uploadFormats(name, mime).map((f) => f.format);
    for (const [name, mime] of [["a.md", "text/markdown"], ["a.txt", "text/plain"], ["a.csv", "text/csv"], ["a.json", "application/json"], ["a.sh", "application/x-sh"]])
      expect(offered(name, mime)).toEqual([...five, "original"]);
    for (const mime of ["application/pdf", "image/png", "image/svg+xml", "application/octet-stream", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"])
      expect(offered("a", mime)).toEqual(["original"]);
  });
  it("is on Knowledge, once there is something to share", () => {
    expect(read("src/components/search/KnowledgePage.tsx")).toContain("(answer || results.length > 0) && (");
    expect(read("src/components/search/KnowledgePage.tsx")).toContain('source={{ kind: "knowledge", knowledge: { answer, found } }}');
  });
});

describe("title edits", () => {
  it("are tracked on pages and rows, so an export can save them first", () => {
    expect(read("src/components/page/PageView.tsx")).toContain("trackTitleSaves(");
    expect(read("src/components/database/RowPeek.tsx")).toContain("trackTitleSaves(");
    expect(read("src/components/database/cells.tsx")).toContain("trackTitleSaves(");
    expect(read("src/components/meetings/MeetingsView.tsx")).toContain("trackTitleSaves(");
  });
});

describe("ARCHITECT's panel", () => {
  it("keeps listening while it is closed, so a reply or a saved file is not lost", () => {
    const panel = read("src/components/agent/AgentPanel.tsx");
    expect(panel).toMatch(/return onAgentEvent\(\(e\) => \{[\s\S]*?\n {2}\}, \[\]\);/);
  });
});

describe("the page's export API", () => {
  it("is exactly five narrow calls", async () => {
    type Call = (...args: object[]) => Promise<object>;
    const exposed: Record<string, Record<string, Record<string, Call>>> = {};
    const invoke = vi.fn(async () => ({ ok: true }));
    vm.runInNewContext(read("electron/preload.cjs"), {
      process: { platform: "darwin" },
      require: () => ({ ipcRenderer: { invoke, on: vi.fn(), removeListener: vi.fn() }, contextBridge: { exposeInMainWorld: (k: string, v: Record<string, Record<string, Call>>) => void (exposed[k] = v) } }),
    });
    const api = exposed.geekspace.exports;
    expect(Object.keys(api).sort()).toEqual(["onSettle", "reveal", "save", "settled", "share"]);
    await api.save({ kind: "page", id: "p", format: "md", title: "T", path: "/etc/passwd" });
    expect(invoke).toHaveBeenLastCalledWith("gs:export:save", { kind: "page", id: "p", format: "md", title: "T" });
    const knowledge = { answer: null, found: null };
    await api.save({ kind: "knowledge", format: "md", knowledge });
    expect(invoke).toHaveBeenLastCalledWith("gs:export:save", { kind: "knowledge", format: "md", knowledge });
    await api.save({ kind: "day", id: "2026-11-02", format: "md", screens: true });
    expect(invoke).toHaveBeenLastCalledWith("gs:export:save", { kind: "day", id: "2026-11-02", format: "md", screens: true });
    await api.reveal({ exportId: "e", path: "/etc/passwd" });
    expect(invoke).toHaveBeenLastCalledWith("gs:export:reveal", { exportId: "e" });
    await api.settled({ requestId: "r", problem: null, path: "/etc/passwd" });
    expect(invoke).toHaveBeenLastCalledWith("gs:export:settled", { requestId: "r", problem: null });
    await api.share({ exportId: "e" });
    expect(invoke).toHaveBeenLastCalledWith("gs:export:share", { exportId: "e" });
  });
  it("uses the checked handler, and the PDF window is never an app window", () => {
    const main = read("electron/main.mjs");
    expect(main).toContain("registerExportIpc({ handle,");
    expect(main).toMatch(/function appWindows\(\) \{[\s\S]*?isExportWindow\(w\)[\s\S]*?\n\}/);
  });
});
