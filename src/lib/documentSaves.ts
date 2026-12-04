import { createSaveQueue } from "./saveQueue";
import { settleTitle, titleWaiting } from "./titleSaves";

// WHAT: one save queue per document for the life of the window, shared by every editor
// mount of that document. Saves report to whichever editor is mounted now.
// WHY: a per-mount queue keeps draining after its editor unmounts, so leaving a page
// mid-save and reopening it ran two queues side by side, and an older pending value could
// land after a newer one (Codex review of PR #51). See docs/changes/2026-10-15-editor-saves/.

export type DocumentSaveHooks = {
  save: (value: string) => Promise<void>;
  saved?: (value: string) => void;
  report?: (error: string | null) => void;
  /** Sends typing that is still waiting for its pause to end. */
  push?: () => void;
  /** Why what is on screen is not what is saved, or null when it is. */
  problem?: () => string | null;
};

type Entry = {
  queue: ReturnType<typeof createSaveQueue>;
  hooks: DocumentSaveHooks;
  mounts: number;
};

const entries = new Map<string, Entry>();

function createEntry(hooks: DocumentSaveHooks): Entry {
  const entry: Entry = {
    hooks,
    mounts: 0,
    queue: createSaveQueue(
      async (value) => {
        await entry.hooks.save(value);
        entry.hooks.saved?.(value);
      },
      (error) => entry.hooks.report?.(error)
    ),
  };
  return entry;
}

export function attachDocumentSaves(documentId: string, hooks: DocumentSaveHooks) {
  const entry = entries.get(documentId) ?? createEntry(hooks);
  entries.set(documentId, entry);
  entry.hooks = hooks;
  entry.mounts += 1;
  // A save that failed before this editor mounted is still stopped: say so, so it can Retry.
  const failure = entry.queue.error();
  if (failure) hooks.report?.(failure);
  return {
    queue: entry.queue,
    detach() {
      entry.mounts -= 1;
      if (entry.mounts > 0) return;
      // Keep sending what is queued; stop reporting to the editor that left.
      entry.hooks = { save: hooks.save };
      if (!entry.queue.hasUnsaved()) entries.delete(documentId);
    },
  };
}

const SETTLE_MS = 10_000;
const NO_ANSWER = "The backend has not answered, so your latest edits are not saved yet.";

/**
 * Save everything on screen for this document before it is exported. Returns null once it is
 * saved, or a sentence saying why it is not. WHY not just flush(): flush() also resolves when a
 * save failed or an edit conflict holds the queue, and an export would then use an old copy.
 */
export async function settleDocument(documentId: string, { timeoutMs = SETTLE_MS } = {}): Promise<string | null> {
  const expired = Date.now() + timeoutMs;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), timeoutMs);
  });
  try {
    // The title and the text share one time limit, and are settled until neither has anything
    // left: a title can be retyped while the text is still saving.
    for (;;) {
      const title = await Promise.race([settleTitle(documentId), timeout]);
      if (title === "timeout") return NO_ANSWER;
      if (title) return title;
      const entry = entries.get(documentId);
      if (entry) {
        entry.hooks.push?.();
        // One flush can end while a newer edit, made meanwhile, is still waiting.
        do {
          const result = await Promise.race([entry.queue.flush(), timeout]);
          if (result === "timeout" || Date.now() > expired) return NO_ANSWER;
          const error = entry.queue.error();
          if (error) return `Your latest edits could not be saved: ${error}`;
        } while (entry.queue.inFlight() !== undefined);
      }
      if (titleWaiting(documentId)) continue;
      if (!entry) return null;
      if (entry.queue.hasUnsaved()) return "This document has unsaved edits. Settle the notice above it first.";
      return entry.hooks.problem?.() ?? null;
    }
  } finally {
    clearTimeout(timer);
  }
}
