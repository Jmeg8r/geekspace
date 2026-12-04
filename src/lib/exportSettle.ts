// WHAT: the window's side of "save what is on screen first" before ARCHITECT exports
// (electron/export/settle.mjs). It saves the documents and answers with the first problem.
import { settleDocuments } from "./documentSaves";

type SettleRequest = { requestId: string; documentIds: string[] };
type SettleBridge = {
  onSettle(cb: (request: SettleRequest) => void): () => void;
  settled(reply: { requestId: string; problem: string | null }): void;
};

export function answerSettleRequests(bridge: SettleBridge): () => void {
  return bridge.onSettle(async ({ requestId, documentIds }) => {
    let problem: string | null;
    try {
      problem = await settleDocuments(documentIds);
    } catch (err) {
      problem = `Your latest edits could not be checked: ${String(err)}`;
    }
    bridge.settled({ requestId, problem });
  });
}

/** The desktop bridge, or undefined in the browser. */
export function settleBridge(): SettleBridge | undefined {
  // SAFETY: preload.cjs exposes `geekspace.exports` with onSettle and settled (exportSurfaces.test.ts).
  return (window as { geekspace?: { exports?: SettleBridge } }).geekspace?.exports;
}
