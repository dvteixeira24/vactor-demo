import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import { openDatabase, runMigrations } from "./migrate";

test("migrates from zero, then a re-run applies nothing", () => {
  const folder = mkdtempSync(path.join(tmpdir(), "vactor-migrate-"));
  const file = path.join(folder, "vactor.db");
  const db = openDatabase(file);
  try {
    expect(db.pragma("journal_mode", { simple: true })).toBe("wal");
    expect(db.pragma("foreign_keys", { simple: true })).toBe(1);
    expect(db.pragma("busy_timeout", { simple: true })).toBe(5000);

    runMigrations(db);
    const journal = JSON.parse(
      readFileSync(path.join(process.cwd(), "drizzle/meta/_journal.json"), "utf8"),
    ) as { entries: unknown[] };
    const count = () =>
      (db.prepare("SELECT COUNT(*) AS count FROM __drizzle_migrations").get() as {
        count: number;
      }).count;
    expect(count()).toBe(journal.entries.length);

    runMigrations(db);
    expect(count()).toBe(journal.entries.length);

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
