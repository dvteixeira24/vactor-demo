import type Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";
import { openDatabase, runMigrations } from "./migrate";
import { createSqlite, type Sqlite } from "./sqlite";

let connection: Database.Database | undefined;
let sqlite: Sqlite | undefined;

function getConnection() {
  if (!connection) {
    connection = openDatabase();
    runMigrations(connection);
    sqlite = createSqlite(connection);
  }
  return connection;
}

/** Drizzle client over the single SQLite file. */
export async function getDb() {
  return drizzle(getConnection(), { schema });
}

/** Raw statement API for the atomic budget guards. */
export async function getSqlite(): Promise<Sqlite> {
  getConnection();
  return sqlite!;
}

/** Closes the shared connection (tests and one-shot scripts). */
export function closeDb() {
  connection?.close();
  connection = undefined;
  sqlite = undefined;
}

export type Db = Awaited<ReturnType<typeof getDb>>;
export type { Sqlite };

export { schema };
