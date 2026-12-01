/**
 * Next's standalone server expects .next/static and the migration SQL beside it.
 * Copy them after `next build` so `node .next/standalone/server.js` just works.
 */
import { cpSync, existsSync } from "node:fs";
import path from "node:path";

const standalone = path.join(".next", "standalone");

function copy(from, to) {
  if (!existsSync(from)) return;
  cpSync(from, path.join(standalone, to), { recursive: true });
}

copy(path.join(".next", "static"), path.join(".next", "static"));
copy("public", "public");
copy("drizzle", "drizzle");
