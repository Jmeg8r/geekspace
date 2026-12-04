// WHAT: title edits for pages, rows and meetings, saved after a short pause, and settled with the
// rest of a document before an export (Codex review of PR 132, rounds 2 to 10).
// WHY its own tracker: titles save through their own mutations, apart from the editor's save
// queue, so "save what is on screen first" could otherwise export an old title without a word.
// WHY one queue for the whole window: renaming a meeting renames its notes page too, so title
// saves must land in the order they were typed. One queue does that for every pair of documents,
// and nothing ever has to move between queues. Title saves are rare and small, so it is never slow.

type Item = { documentId: string; title: string; save: (title: string) => Promise<void>; from: symbol };

/** Titles typed and not yet confirmed saved, oldest first. The first may be on its way. */
let queue: Item[] = [];
let sending: Item | null = null;
let running: Promise<void> | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
/** Why a document's newest title failed. Never sent again from here: typing it again sends it. */
const failed = new Map<string, string>();
/** Changed by resetTitleSaves, so a save left running by an earlier test cannot touch the new queue. */
let generation = 0;

/** Saves the queue in order until it is empty. A failure is recorded for its document, and the
 * queue goes on: what follows was typed later, so sending it never overwrites anything newer. */
function drain(): Promise<void> {
  if (timer) clearTimeout(timer);
  timer = null;
  const mine = generation;
  running ??= (async () => {
    while (queue.length > 0 && mine === generation) {
      const item = queue[0];
      sending = item;
      try {
        await item.save(item.title);
        if (!queue.slice(1).some((next) => next.documentId === item.documentId)) failed.delete(item.documentId);
      } catch (err) {
        console.warn("A title could not be saved", err);
        // A newer title for the same document is still to come; that one decides.
        if (!queue.slice(1).some((next) => next.documentId === item.documentId)) failed.set(item.documentId, String(err));
      } finally {
        if (mine === generation) {
          queue.shift();
          sending = null;
        }
      }
    }
  })().finally(() => {
    if (mine === generation) running = null;
  });
  return running;
}

/** True while any title is typed or saving, or this document's newest title failed. */
export function titleWaiting(documentId: string): boolean {
  return queue.length > 0 || running !== null || failed.has(documentId);
}

/** Saves every title typed so far, in order. Resolves to why this document's newest title is not saved, or null. */
export async function settleTitle(documentId: string): Promise<string | null> {
  // Repeats while titles are typed meanwhile; settleDocuments' time limit bounds it.
  do await drain();
  while (queue.length > 0);
  const error = failed.get(documentId);
  return error === undefined ? null : `Your latest title could not be saved: ${error}. Type the title again.`;
}

export function trackTitleSaves(documentId: string, save: (title: string) => Promise<void>, pauseMs: number) {
  const from = Symbol(documentId);
  return {
    set(title: string) {
      const last = queue.at(-1);
      // Merges with this box's own waiting save, never with one on its way.
      if (last && last.from === from && last !== sending) Object.assign(last, { title, save });
      else queue.push({ documentId, title, save, from });
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void drain(), pauseMs);
    },
    /** Sends what is waiting now. */
    flush: () => void drain(),
    /** Sends what is waiting. A failure is still reported to an export after the page is left. */
    detach: () => void drain(),
  };
}

/** For tests: forget every title and failure. */
export function resetTitleSaves() {
  generation += 1;
  if (timer) clearTimeout(timer);
  timer = null;
  queue = [];
  sending = null;
  running = null;
  failed.clear();
}
