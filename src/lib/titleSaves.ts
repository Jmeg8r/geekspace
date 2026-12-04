// WHAT: a page's, row's or meeting's title edits, saved after a short pause, and settled with the
// rest of the document before an export (Codex review of PR 132, rounds 2 to 8).
// WHY its own tracker: titles save through their own mutations, apart from the editor's save
// queue, so "save what is on screen first" could otherwise export an old title without a word.
// Like the editor's queues it lives for the window, so leaving a page forgets nothing.
// WHY one queue for a group: renaming a meeting renames its notes page too, so their saves must
// land in the order they were typed, or an older rename overwrites a newer title.

type Save = (title: string) => Promise<void>;
type Item = { title: string; save: Save; from: symbol };

type Group = {
  /** Titles typed and not yet confirmed saved, oldest first. The first may be on its way. */
  queue: Item[];
  sending: Item | null;
  /** Why a title failed. Nothing more is sent until a title is typed again. */
  error: string | null;
  running: Promise<void> | null;
  /** A save still on its way in the group these titles came from; nothing here is sent before it lands. */
  after: Promise<void> | null;
  timer: ReturnType<typeof setTimeout> | null;
  mounts: number;
};

const groups = new Map<string, Group>();
/** Which group each document's titles are in: its own, or a linked one. */
const groupOf = new Map<string, string>();

const groupFor = (documentId: string) => groups.get(groupOf.get(documentId) ?? documentId);

/**
 * Saves the queue in order until it is empty. A failed title is dropped and the queue stops,
 * unless the same box has a newer title waiting, which replaces it. A failure is never sent
 * again from here: a newer title saved since would be overwritten (round 6).
 */
function drain(group: Group): Promise<void> {
  if (group.timer) clearTimeout(group.timer);
  group.timer = null;
  if (group.error !== null) return group.running ?? Promise.resolve();
  group.running ??= (async () => {
    if (group.after) {
      const earlier = group.after;
      group.after = null;
      await earlier;
    }
    while (group.queue.length > 0 && group.error === null) {
      const item = group.queue[0];
      group.sending = item;
      try {
        await item.save(item.title);
        group.queue.shift();
      } catch (err) {
        console.warn("A title could not be saved", err);
        group.queue.shift();
        const replaced = group.queue.some((next) => next.from === item.from);
        if (!replaced) group.error = String(err);
      } finally {
        group.sending = null;
      }
    }
  })().finally(() => {
    group.running = null;
  });
  return group.running;
}

function forgetIfDone(key: string, group: Group) {
  // A failure is kept until a title is typed again (Codex review of PR 132, round 9).
  if (group.mounts > 0 || group.queue.length > 0 || group.running || group.after || group.error !== null || groups.get(key) !== group) return;
  groups.delete(key);
  for (const [documentId, linked] of groupOf) if (linked === key) groupOf.delete(documentId);
}

/** True while a title of this document's group is typed, saving, or failed. */
export function titleWaiting(documentId: string): boolean {
  const group = groupFor(documentId);
  return Boolean(group && (group.queue.length > 0 || group.running || group.after || group.error !== null));
}

/**
 * Sends what is typed and waits for it. Resolves to why the newest title is not saved, or null.
 * Typing a title again clears a failure and sends what is queued, in order.
 */
export async function settleTitle(documentId: string): Promise<string | null> {
  const group = groupFor(documentId);
  if (!group) return null;
  // Repeats while titles are typed meanwhile; settleDocuments' time limit bounds it.
  do await drain(group);
  while (group.queue.length > 0 && group.error === null);
  const key = groupOf.get(documentId) ?? documentId;
  if (group.error !== null) return `Your latest title could not be saved: ${group.error}. Type the title again.`;
  forgetIfDone(key, group);
  return null;
}

/**
 * A document moving to another group (a meeting that gained a notes page) brings what it has not
 * saved: waiting titles go first, a save on its way lands first, and a failure is still reported
 * (Codex review of PR 132, round 9).
 */
function moveTitles(documentId: string, key: string, to: Group) {
  const fromKey = groupOf.get(documentId);
  const from = fromKey === undefined || fromKey === key ? undefined : groups.get(fromKey);
  if (!fromKey || !from) return;
  const waiting = from.queue.filter((item) => item !== from.sending);
  from.queue = from.queue.filter((item) => item === from.sending);
  to.queue.unshift(...waiting);
  to.error ??= from.error;
  from.error = null;
  if (from.running) to.after = Promise.all([to.after, from.running]).then(() => {});
  if (from.timer) clearTimeout(from.timer);
  from.timer = null;
  forgetIfDone(fromKey, from);
}

/** `group` links this document's titles to another's queue (a meeting to its notes page). */
export function trackTitleSaves(documentId: string, save: Save, pauseMs: number, { group: key = documentId } = {}) {
  const group: Group = groups.get(key) ?? { queue: [], sending: null, error: null, running: null, after: null, timer: null, mounts: 0 };
  groups.set(key, group);
  moveTitles(documentId, key, group);
  groupOf.set(documentId, key);
  group.mounts += 1;
  const from = Symbol(documentId);
  return {
    set(title: string) {
      group.error = null;
      const last = group.queue.at(-1);
      // Merges with this box's waiting save, never with one on its way.
      if (last && last.from === from && last !== group.sending) Object.assign(last, { title, save });
      else group.queue.push({ title, save, from });
      if (group.timer) clearTimeout(group.timer);
      group.timer = setTimeout(() => void drain(group), pauseMs);
    },
    /** Sends what is waiting now; a failed title waits to be typed again. */
    flush: () => void drain(group),
    /** Sends what is waiting. Until it is saved, an export of this document still asks about it. */
    detach() {
      group.mounts -= 1;
      void drain(group).then(() => forgetIfDone(key, group));
    },
  };
}
