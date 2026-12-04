// WHAT: reads Markdown on a worker thread that is stopped when it takes too long.
// WHY: some text takes the parser time that grows with the square of its length, and nothing can
// interrupt it on its own thread. In Electron main that would freeze the whole app.
import { Worker } from "node:worker_threads";

const MAX_MS = 5_000;

export function readMarkdown(source, { timeoutMs = MAX_MS } = {}) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./markdownWorker.mjs", import.meta.url), { workerData: source });
    const timer = setTimeout(() => settle(reject, new Error("This text took too long to read. Save the original instead.")), timeoutMs);
    function settle(done, value) {
      clearTimeout(timer);
      void worker.terminate();
      done(value);
    }
    worker.once("message", ({ data, error }) => (data ? settle(resolve, data) : settle(reject, new Error(error))));
    worker.once("error", (err) => settle(reject, err));
    worker.once("exit", () => settle(reject, new Error("This text could not be read.")));
  });
}
