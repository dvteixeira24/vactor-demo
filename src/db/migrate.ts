import { mkdirSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { DB_PATH } from "@/lib/paths";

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
  migrate(drizzle(db), { migrationsFolder: folder });
}
