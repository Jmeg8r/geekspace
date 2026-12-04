// WHAT: reads one Markdown text on a worker thread (see readMarkdown.mjs).
import { parentPort, workerData } from "node:worker_threads";
import { markdownBlocks } from "./markdownIn.mjs";

try {
  parentPort.postMessage({ data: markdownBlocks(workerData) });
} catch (err) {
  parentPort.postMessage({ error: String(err?.message ?? err) });
}
