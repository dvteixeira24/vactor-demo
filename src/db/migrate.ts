import { mkdirSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { DB_PATH } from "@/lib/paths";

/**
 * 0009_seed_cleanup was hand-written with a future timestamp, which makes
 * Drizzle skip every later migration on databases that recorded it. Repair the
 * recorded row before migrating so an affected database heals itself.
 */
const INFLATED_0009_WHEN = 1796200000000;
export const REPAIRED_0009_WHEN = 1796121000000;

function repairMigrationTimestamps(db: Database.Database) {
  const recorded = db
    .prepare(
      "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = '__drizzle_migrations'",
    )
    .get();
  if (!recorded) return;
  db.prepare(
    "UPDATE __drizzle_migrations SET created_at = ? WHERE created_at = ?",
  ).run(REPAIRED_0009_WHEN, INFLATED_0009_WHEN);
}

export function openDatabase(file = DB_PATH): Database.Database {
  if (file !== ":memory:") mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  return db;
}

/** Applies pending SQL from drizzle/ and records them so a re-run is a no-op. */
export function runMigrations(
  db: Database.Database,
  folder = path.join(process.cwd(), "drizzle"),
) {
  repairMigrationTimestamps(db);
  migrate(drizzle(db), { migrationsFolder: folder });
}
