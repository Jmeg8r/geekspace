// WHAT: Preloaded (NODE_OPTIONS --import) into deploy-local.mjs and its child. The convex CLI
// child prints the arguments and large-index settings it was given, then exits.
// WHY: shows what deploy-local.mjs hands the CLI without deploying anything.
import path from "node:path";

if (process.argv[1]?.endsWith(path.join("node_modules", "convex", "bin", "main.js"))) {
  const seen = {
    args: process.argv.slice(2),
    createThreshold: process.env.CONVEX_MIN_DOCUMENTS_FOR_INDEX_BACKFILL_WARNING ?? null,
    deleteThreshold: process.env.CONVEX_MIN_DOCUMENTS_FOR_INDEX_DELETE_WARNING ?? null,
  };
  console.log(`CLI ${JSON.stringify(seen)}`);
  process.exit(0);
}
