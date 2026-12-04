// WHAT: main's side of "save what is on screen first" for ARCHITECT's exports (spec R5).
// WHY: edits live in the window's save queues until they reach the database, and only the
// window knows whether a save failed or an edit conflict is open. The Share button asks in the
// page; ARCHITECT runs in main, so main asks the window and waits for its answer.
import { randomUUID } from "node:crypto";

const NO_ANSWER = "The app window did not confirm that your latest edits are saved, so nothing was exported.";

/** `send({ requestId, documentIds })` delivers a request to the app window; it may throw when there is none. */
export function createSettleBridge({ send, timeoutMs }) {
  const waiting = new Map();
  return {
    request(documentIds) {
      if (documentIds.length === 0) return Promise.resolve(null);
      const requestId = randomUUID();
      return new Promise((resolve) => {
        const timer = setTimeout(() => finish(NO_ANSWER), timeoutMs);
        function finish(problem) {
          clearTimeout(timer);
          waiting.delete(requestId);
          resolve(problem);
        }
        waiting.set(requestId, finish);
        try {
          send({ requestId, documentIds });
        } catch {
          finish(NO_ANSWER); // No window to ask: say so rather than export an old copy.
        }
      });
    },
    /** The window's answer. Anything that is not an answer to a waiting request is ignored. */
    answer({ requestId, problem }) {
      const finish = typeof requestId === "string" ? waiting.get(requestId) : undefined;
      if (!finish) return;
      finish(typeof problem === "string" ? problem : problem === null ? null : NO_ANSWER);
    },
  };
}

/**
 * The documents whose edits an export of { kind, id } waits for. A meeting and its notes page go
 * together either way: renaming a meeting renames its notes page.
 */
export async function documentsToSettle({ kind, id }, query) {
  if (kind === "row") return [id];
  if (kind === "page") {
    const meeting = await query("meetings:getByPage", { pageId: id });
    return meeting ? [id, meeting.meetingId] : [id];
  }
  if (kind !== "meeting") return []; // An upload is never edited here.
  const meeting = await query("meetings:get", { meetingId: id });
  return meeting?.pageId ? [id, meeting.pageId] : [id];
}
