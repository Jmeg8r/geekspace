import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { FORMATS } from "../src/lib/exportBridge";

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

describe("the page's export API", () => {
  it("is exactly three narrow calls", async () => {
    type Call = (...args: object[]) => Promise<object>;
    const exposed: Record<string, Record<string, Record<string, Call>>> = {};
    const invoke = vi.fn(async () => ({ ok: true }));
    vm.runInNewContext(read("electron/preload.cjs"), {
      process: { platform: "darwin" },
      require: () => ({ ipcRenderer: { invoke, on: vi.fn(), removeListener: vi.fn() }, contextBridge: { exposeInMainWorld: (k: string, v: Record<string, Record<string, Call>>) => void (exposed[k] = v) } }),
    });
    const api = exposed.geekspace.exports;
    expect(Object.keys(api).sort()).toEqual(["reveal", "save", "share"]);
    await api.save({ kind: "page", id: "p", format: "md", title: "T", path: "/etc/passwd" });
    expect(invoke).toHaveBeenLastCalledWith("gs:export:save", { kind: "page", id: "p", format: "md", title: "T" });
    await api.reveal({ exportId: "e", path: "/etc/passwd" });
    expect(invoke).toHaveBeenLastCalledWith("gs:export:reveal", { exportId: "e" });
    await api.share({ exportId: "e" });
    expect(invoke).toHaveBeenLastCalledWith("gs:export:share", { exportId: "e" });
  });
  it("uses the checked handler, and the PDF window is never an app window", () => {
    const main = read("electron/main.mjs");
    expect(main).toContain("registerExportIpc({ handle,");
    expect(main).toMatch(/function appWindows\(\) \{[\s\S]*?isExportWindow\(w\)[\s\S]*?\n\}/);
  });
});
