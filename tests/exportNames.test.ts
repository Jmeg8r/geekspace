import { describe, expect, it } from "vitest";
import { exportFileName } from "../electron/export/names.mjs";

// WHAT: export file names are legal on macOS and Windows (spec R8).
describe("exportFileName", () => {
  it("removes forbidden characters and paths", () => {
    expect(exportFileName('a<b>:"/\\|?*\u0000c', "md")).toBe("abc.md");
    expect(exportFileName("../../etc/passwd", "txt")).toBe("etcpasswd.txt");
    expect(exportFileName("invoice\u202efdp", "md")).toBe("invoicefdp.md");
  });
  it("falls back when nothing is left and trims dots and spaces", () => {
    expect(exportFileName(" .. ", "md")).toBe("Untitled.md");
    expect(exportFileName(" note. ", "md")).toBe("note.md");
  });
  it("avoids Windows reserved names, with or without an extension", () => {
    for (const n of ["CON", "nul", "COM1", "LPT9.backup"]) expect(exportFileName(n, "md").startsWith("_")).toBe(true);
    expect(exportFileName("Console", "md")).toBe("Console.md");
  });
  it("always ends with the format's extension, once", () => {
    expect(exportFileName("a.docx", "docx")).toBe("a.docx");
    expect(exportFileName("a.DOCX", "pdf")).toBe("a.pdf");
    expect(exportFileName("v1.2", "md")).toBe("v1.2.md");
  });
  it("holds 120 characters and 200 bytes, never splitting a character", () => {
    expect(exportFileName("x".repeat(121), "md")).toBe("x".repeat(117) + ".md");
    const cjk = exportFileName("語".repeat(120), "md");
    expect(Buffer.byteLength(cjk)).toBeLessThanOrEqual(200);
    expect(cjk.endsWith(".md")).toBe(true);
    expect(exportFileName("😀".repeat(100), "md")).not.toContain("�");
    const emoji = exportFileName("😀".repeat(100), "md");
    expect(Buffer.from(emoji).toString()).toBe(emoji);
  });
  it("refuses an unknown format", () => {
    // @ts-expect-error the type refuses it too
    expect(() => exportFileName("a", "exe")).toThrow("Unknown export format");
  });
});
