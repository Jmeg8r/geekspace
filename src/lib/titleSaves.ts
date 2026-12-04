// WHAT: a page's or row's title edits, saved after a short pause, and settled with the rest of the
// document before an export (Codex review of PR 132, round 2).
// WHY its own tracker: titles save through their own mutation, apart from the editor's save queue,
// so "save what is on screen first" could otherwise export an old title without a word.

type Tracked = { settle(): Promise<string | null> };
const tracked = new Map<string, Tracked>();

/** Sends what is waiting, waits for a save on its way, and tries a failed one once more. */
export async function settleTitle(documentId: string): Promise<string | null> {
  return (await tracked.get(documentId)?.settle()) ?? null;
}

export function trackTitleSaves(documentId: string, save: (title: string) => Promise<void>, pauseMs: number) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let waiting: string | null = null; // typed, not yet sent
  let failed: { title: string; error: string } | null = null;
  let inFlight: Promise<void> = Promise.resolve();

  function send() {
    if (timer) clearTimeout(timer);
    timer = null;
    if (waiting === null) return inFlight;
    const title = waiting;
    waiting = null;
    inFlight = inFlight.then(async () => {
      try {
        await save(title);
        if (failed?.title === title || waiting === null) failed = null;
      } catch (err) {
        failed = { title, error: String(err) };
        console.warn("A title could not be saved", err);
      }
    });
    return inFlight;
  }

  const entry: Tracked = {
    async settle() {
      await send();
      if (failed) {
        waiting = failed.title;
        await send();
      }
      return failed ? `Your latest title could not be saved: ${failed.error}` : null;
    },
  };
  tracked.set(documentId, entry);

  return {
    set(title: string) {
      waiting = title;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void send(), pauseMs);
    },
    /** Sends what is waiting; an export of this document no longer asks this one. */
    detach() {
      void send();
      if (tracked.get(documentId) === entry) tracked.delete(documentId);
    },
  };
}
