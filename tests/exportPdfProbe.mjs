// WHAT: an Electron program the PDF tests start: makes real PDFs with the real writer.
// Usage: electron exportPdfProbe.mjs <job.json> <out dir>. Writes result.json there.
import fs from "node:fs";
import path from "node:path";
import { BrowserWindow, app, session } from "electron";
import { createImageDecoder } from "../electron/export/imageDecoder.mjs";
import { createPdfWriter } from "../electron/export/writers/pdf.mjs";

const [jobFile, outDir] = process.argv.slice(-2);
app.setPath("userData", path.join(outDir, "profile"));
app.dock?.hide();

// One writer for every job, as in the app.
const writer = createPdfWriter({ BrowserWindow, session });
const decoder = createImageDecoder({ BrowserWindow, session });

async function run(job) {
  if (job.kind === "doc") return writer.writePdf(job.doc);
  if (job.kind === "html") return { data: await writer.printHtml(job.html), warnings: [] };
  if (job.kind === "decode") return { data: Buffer.alloc(0), warnings: [String(await decoder.canDecode(job.type, Buffer.from(job.base64, "base64")))] };
  // The control: the same page in an ordinary window, which is allowed to reach the network.
  const win = new BrowserWindow({ show: false });
  await win.loadURL(`data:text/html,${encodeURIComponent(job.html)}`);
  await new Promise((resolve) => setTimeout(resolve, 1500));
  win.destroy();
  return { data: Buffer.alloc(0), warnings: [] };
}

app.on("window-all-closed", () => {});
app.whenReady().then(async () => {
  const jobs = JSON.parse(fs.readFileSync(jobFile, "utf8"));
  const results = [];
  for (const [i, job] of jobs.entries()) {
    try {
      const { data, warnings } = await run(job);
      fs.writeFileSync(path.join(outDir, `${i}.pdf`), data);
      results.push({ warnings, windowsLeft: BrowserWindow.getAllWindows().length });
    } catch (err) {
      results.push({ error: String(err?.message ?? err), windowsLeft: BrowserWindow.getAllWindows().length });
    }
  }
  fs.writeFileSync(path.join(outDir, "result.json"), JSON.stringify(results));
  app.exit(0);
});
