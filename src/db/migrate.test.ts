import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import {
  REPAIRED_0009_WHEN,
  openDatabase,
  runMigrations,
} from "./migrate";

const INFLATED_0009_WHEN = 1796200000000;

type Journal = {
  entries: Array<{ tag: string; when: number }>;
};

function readJournal(): Journal {
  return JSON.parse(
    readFileSync(path.join(process.cwd(), "drizzle/meta/_journal.json"), "utf8"),
  ) as Journal;
}

function migrationCount(db: ReturnType<typeof openDatabase>): number {
  return (
    db.prepare("SELECT COUNT(*) AS count FROM __drizzle_migrations").get() as {
      count: number;
    }
  ).count;
}

function columnNames(db: ReturnType<typeof openDatabase>, table: string): string[] {
  return (
    db.prepare(`PRAGMA table_info('${table}')`).all() as Array<{ name: string }>
  ).map((column) => column.name);
}

test("migrates from zero, then a re-run applies nothing", () => {
  const folder = mkdtempSync(path.join(tmpdir(), "vactor-migrate-"));
  const file = path.join(folder, "vactor.db");
  const db = openDatabase(file);
  try {
    expect(db.pragma("journal_mode", { simple: true })).toBe("wal");
    expect(db.pragma("foreign_keys", { simple: true })).toBe(1);
    expect(db.pragma("busy_timeout", { simple: true })).toBe(5000);

    runMigrations(db);
    const journal = readJournal();
    expect(journal.entries).toHaveLength(11);
    expect(migrationCount(db)).toBe(journal.entries.length);

    runMigrations(db);
    expect(migrationCount(db)).toBe(journal.entries.length);

    // The job and offer columns land on a fresh database.
    expect(columnNames(db, "jobs")).toEqual(
      expect.arrayContaining(["owner_id", "closed_at"]),
    );
    expect(columnNames(db, "offers")).toContain("read_at");

    // Views, triggers and the auth rate-limit table survived the split.
    const view = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'view' AND name = 'profile_audio_usage'")
      .get();
    expect(view).toBeTruthy();
    const triggers = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'trigger'")
      .all()
      .map((row) => (row as { name: string }).name);
    expect(triggers).toEqual(
      expect.arrayContaining([
        "clip_plays_increment",
        "clip_audio_attempt_removed",
        "clip_audio_deleted",
        "clip_audio_replaced",
      ]),
    );
    expect(
      db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'rate_limit'").get(),
    ).toBeTruthy();
  } finally {
    db.close();
    rmSync(folder, { recursive: true, force: true });
  }
});

test("journal timestamps strictly increase and 0009 is not in the future", () => {
  const entries = readJournal().entries;
  for (let index = 1; index < entries.length; index += 1) {
    expect(entries[index].when).toBeGreaterThan(entries[index - 1].when);
  }
  expect(entries.find((entry) => entry.tag === "0009_seed_cleanup")?.when).toBe(
    REPAIRED_0009_WHEN,
  );
});

test("repairs a database that recorded the inflated 0009 and applies later migrations", () => {
  const folder = mkdtempSync(path.join(tmpdir(), "vactor-migrate-repair-"));
  const oldFolder = path.join(folder, "old-drizzle");
  const file = path.join(folder, "vactor.db");
  const realJournal = readJournal();
  const oldEntries = realJournal.entries.slice(0, 10);
  oldEntries[9] = { ...oldEntries[9], when: INFLATED_0009_WHEN };

  mkdirSync(path.join(oldFolder, "meta"), { recursive: true });
  writeFileSync(
    path.join(oldFolder, "meta/_journal.json"),
    JSON.stringify({ ...realJournal, entries: oldEntries }),
  );
  for (const entry of oldEntries) {
    cpSync(
      path.join(process.cwd(), "drizzle", `${entry.tag}.sql`),
      path.join(oldFolder, `${entry.tag}.sql`),
    );
  }

  const db = openDatabase(file);
  try {
    // Simulates a database migrated before the timestamp was corrected.
    runMigrations(db, oldFolder);
    expect(migrationCount(db)).toBe(10);
    const newest = db
      .prepare("SELECT created_at FROM __drizzle_migrations ORDER BY created_at DESC LIMIT 1")
      .get() as { created_at: number };
    expect(Number(newest.created_at)).toBe(INFLATED_0009_WHEN);

    runMigrations(db);

    expect(migrationCount(db)).toBe(realJournal.entries.length);
    expect(columnNames(db, "jobs")).toEqual(
      expect.arrayContaining(["owner_id", "closed_at"]),
    );
    expect(columnNames(db, "offers")).toContain("read_at");
  } finally {
    db.close();
    rmSync(folder, { recursive: true, force: true });
  }
});
