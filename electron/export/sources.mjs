// WHAT: reads one stored document from Convex by its kind and id (spec, Design: Loading).
const MISSING = "This document could not be found.";

/** `query(name, args)` runs a Convex query, for example query("pages:get", { pageId }). */
export function createLoader(query) {
  const readers = {
    async page(id) {
      const page = await query("pages:get", { pageId: id });
      if (!page || page.trashed) throw new Error(MISSING);
      if (page.kind === "database") throw new Error("A whole database cannot be exported yet.");
      return { title: page.title, content: page.content };
    },
    async row(id) {
      const found = await query("rows:get", { rowId: id });
      if (!found) throw new Error(MISSING);
      return { title: found.row.title, content: found.row.content };
    },
  };
  return ({ kind, id }) => readers[kind](id);
}
