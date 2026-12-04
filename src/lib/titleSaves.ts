// WHAT: a page's, row's or meeting's title edits, saved after a short pause, and settled with the
// rest of the document before an export (Codex review of PR 132, rounds 2 to 6).
// WHY its own tracker: titles save through their own mutation, apart from the editor's save queue,
// so "save what is on screen first" could otherwise export an old title without a word. Like the
// editor's queues, there is one per document for the life of the window: leaving a page must not
// forget a title that is still saving or failed.

type Entry = {
  save: (title: string) => Promise<void>;
  /** The newest title typed that no save has confirmed yet. */
  wanted: string | null;
  /** Why the last try to save `wanted` failed. */
  error: string | null;
  running: Promise<void> | null;
  timer: ReturnType<typeof setTimeout> | null;
  mounts: number;
};

const entries = new Map<string, Entry>();

/**
 * Saves until nothing newer is waiting. A failure stops it; a newer title typed meanwhile is tried
 * next. A title that failed is never sent from here: only typing again (set) clears the failure.
 */
function drain(entry: Entry): Promise<void> {
  if (entry.timer) clearTimeout(entry.timer);
  entry.timer = null;
  if (entry.error !== null) return entry.running ?? Promise.resolve();
  entry.running ??= (async () => {
    while (entry.wanted !== null) {
      const title = entry.wanted;
      try {
        await entry.save(title);
        if (entry.wanted === title) {
          entry.wanted = null;
          entry.error = null;
        }
      } catch (err) {
        console.warn("A title could not be saved", err);
        if (entry.wanted !== title) continue;
        entry.error = String(err);
        break;
      }
    }
  })().finally(() => {
    entry.running = null;
  });
  return entry.running;
}

function forgetIfDone(documentId: string, entry: Entry) {
  if (entry.mounts === 0 && entry.wanted === null && !entry.running && entries.get(documentId) === entry) entries.delete(documentId);
}

/** True while a title of this document is typed, saving, or failed. */
export function titleWaiting(documentId: string): boolean {
  const entry = entries.get(documentId);
  return Boolean(entry && (entry.wanted !== null || entry.running));
}

/**
 * Sends a title typed but not yet sent, and waits for a save on its way. Resolves to why the
 * newest title is not saved, or null. A failed title is reported, never sent again on its own:
 * a newer title saved since, here or on a linked meeting or notes page, would be overwritten
 * (Codex review of PR 132, round 6). Typing it again sends it.
 */
export async function settleTitle(documentId: string): Promise<string | null> {
  const entry = entries.get(documentId);
  if (!entry) return null;
  if (entry.running) await entry.running;
  if (entry.wanted !== null) await drain(entry);
  const problem =
    entry.wanted === null ? null : `Your latest title could not be saved: ${entry.error ?? "it is still saving"}. Type the title again.`;
  forgetIfDone(documentId, entry);
  return problem;
}

export function trackTitleSaves(documentId: string, save: (title: string) => Promise<void>, pauseMs: number) {
  const entry: Entry = entries.get(documentId) ?? { save, wanted: null, error: null, running: null, timer: null, mounts: 0 };
  entries.set(documentId, entry);
  entry.save = save;
  entry.mounts += 1;
  return {
    set(title: string) {
      entry.wanted = title;
      entry.error = null;
      if (entry.timer) clearTimeout(entry.timer);
      entry.timer = setTimeout(() => void drain(entry), pauseMs);
    },
    /** Sends what is waiting now; a failed title waits to be typed again. */
    flush: () => void drain(entry),
    /** Sends what is waiting. Until it is saved, an export of this document still asks about it. */
    detach() {
      entry.mounts -= 1;
      void drain(entry).then(() => forgetIfDone(documentId, entry));
    },
  };
}
