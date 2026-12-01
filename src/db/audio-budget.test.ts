import { afterAll, beforeAll, expect, test } from "vitest";
import type Database from "better-sqlite3";
import { audioUsage, claimAudio, deleteAudioAttempt, durationUnits, expireAudioAttempts, failAudio, publishAudio, reserveAudio } from "./audio-budget";
import { openDatabase, runMigrations } from "./migrate";
import { createSqlite, type Sqlite } from "./sqlite";

let sqlite: Database.Database;
let db: Sqlite;

beforeAll(() => {
  sqlite = openDatabase(":memory:");
  runMigrations(sqlite);
  db = createSqlite(sqlite);
});
afterAll(() => sqlite.close());

async function profile(id: string, durationSec: number) {
  await db.batch([
    db.prepare('INSERT INTO user (id,name,email) VALUES (?,?,?)').bind(id, id, `${id}@example.test`),
    db.prepare('INSERT INTO profiles (id,user_id,handle,display_name) VALUES (?,?,?,?)').bind(id, id, id, id),
    db.prepare(`INSERT INTO demo_clips
      (id, profile_id, title, category, audio_key, mime_type, duration_sec)
      VALUES (?, ?, 'Original', 'Commercial', ?, 'audio/wav', ?)`).bind(`${id}-old`, id, `${id}-old.wav`, durationSec),
  ]);
}

function attempt(id: string, profileId: string, durationSec: number, replaceId: string | null = null) {
  return { id, profileId, replaceId, title: id, description: null, category: "Commercial", tags: [],
    audioKey: `${id}.wav`, mimeType: "audio/wav", durationSec, fileSize: 24, peaks: [], durationVerified: false };
}

test("rounds fractional milliseconds up so they cannot evade the cap", () => {
  expect(durationUnits(0.00001)).toBe(1);
  expect(durationUnits(0.001)).toBe(1);
  expect(durationUnits(10800)).toBe(10800000);
});

test("racing reservations admit exactly one at the cap; deletion frees budget", async () => {
  await profile("race", 10790);
  const attempts = [attempt("left", "race", 10), attempt("right", "race", 10)];
  expect(await reserveAudio(db, attempt("overshoot", "race", 10.001))).toBe(false);
  const accepted = await Promise.all(attempts.map((input) => reserveAudio(db, input)));
  expect(accepted.filter(Boolean)).toHaveLength(1);
  const winner = attempts[accepted.indexOf(true)];
  expect(await audioUsage(db, "race")).toMatchObject({ storedMs: 10790000, reservedMs: 10000, remainingMs: 0 });
  const claim = await claimAudio(db, "race", winner.id, "staged");
  expect(claim).toBeTruthy();
  expect(await publishAudio(db, "race", winner.id, claim!)).toBe(true);
  expect(await audioUsage(db, "race")).toMatchObject({ storedMs: 10800000, reservedMs: 0, remainingMs: 0 });
  await db.prepare("DELETE FROM demo_clips WHERE id = ?").bind(winner.id).run();
  expect(await audioUsage(db, "race")).toMatchObject({ storedMs: 10790000, reservedMs: 0, remainingMs: 10000 });
  expect(await reserveAudio(db, attempt("after-delete", "race", 10))).toBe(true);
  console.log("race: 2 uploads, 1 accepted at 10800 s; deletion released 10 s; another 10 s accepted");
});

test("failure releases replacement delta and retry claims it again atomically", async () => {
  await profile("replace", 9000);
  expect(await reserveAudio(db, attempt("replacement", "replace", 10000, "replace-old"))).toBe(true);
  expect(await audioUsage(db, "replace")).toMatchObject({ storedMs: 9000000, reservedMs: 1000000 });
  const first = await claimAudio(db, "replace", "replacement", "staged");
  expect(first).toBeTruthy();
  await failAudio(db, "replace", "replacement", first, "Test encode failed.");
  expect(await audioUsage(db, "replace")).toMatchObject({ storedMs: 9000000, reservedMs: 0 });
  const retry = await claimAudio(db, "replace", "replacement", "failed");
  expect(retry).toBeTruthy();
  expect(await publishAudio(db, "replace", "replacement", first!)).toBe(false);
  expect(await publishAudio(db, "replace", "replacement", retry!)).toBe(true);
  expect(await audioUsage(db, "replace")).toMatchObject({ storedMs: 10000000, reservedMs: 0 });
  expect(await db.prepare("SELECT audio_key FROM demo_clips WHERE id = 'replace-old'").first("audio_key")).toBe("replacement.wav");
  expect(await db.prepare("SELECT audio_key FROM clip_audio_cleanup WHERE audio_key = 'replace-old.wav'").first("audio_key")).toBe("replace-old.wav");
});

test("a profile exactly at the cap refuses any growth", async () => {
  await profile("exact", 10800);
  expect(await reserveAudio(db, attempt("full", "exact", 1))).toBe(false);
  expect(await audioUsage(db, "exact")).toMatchObject({ remainingMs: 0 });
  // The 3-hour profile itself is already exactly at the cap.
  expect(await audioUsage(db, "exact")).toMatchObject({ storedMs: 10800000, overageMs: 0 });
});

test("20-clip limit stays a separate guard from the duration budget", async () => {
  await profile("many", 1);
  const extra = Array.from({ length: 19 }, (_, i) =>
    db.prepare(`INSERT INTO demo_clips
      (id, profile_id, title, category, audio_key, mime_type, duration_sec)
      VALUES (?, 'many', ?, 'Commercial', ?, 'audio/wav', 1)`)
      .bind(`many-${i}`, `Clip ${i}`, `many-${i}.wav`),
  );
  await db.batch(extra);
  expect((await audioUsage(db, "many")).clipCount).toBe(20);
  expect(await reserveAudio(db, attempt("many-overflow", "many", 1))).toBe(false);
  expect(await reserveAudio(db, attempt("many-shrink", "many", 1, "many-old"))).toBe(true);
});

test("an abandoned staged reservation expires and releases its budget", async () => {
  await profile("stale", 100);
  expect(await reserveAudio(db, attempt("stale-attempt", "stale", 60))).toBe(true);
  expect((await audioUsage(db, "stale")).reservedMs).toBe(60000);
  await db.prepare("UPDATE clip_audio_attempts SET updated_at = unixepoch() - 601 WHERE id = 'stale-attempt'").run();
  await expireAudioAttempts(db, "stale");
  expect(await audioUsage(db, "stale")).toMatchObject({ reservedMs: 0 });
  expect(await db.prepare("SELECT status FROM clip_audio_attempts WHERE id = 'stale-attempt'").first("status")).toBe("failed");
});

test("failed attempts do not use up the 20-clip limit", async () => {
  await profile("failures", 1);
  for (let i = 0; i < 19; i += 1) {
    expect(await reserveAudio(db, attempt(`failed-${i}`, "failures", 1))).toBe(true);
  }
  // A failed upload is not a pending clip: only live clips cap the count.
  await db
    .prepare("UPDATE clip_audio_attempts SET status = 'failed', reserved_ms = 0 WHERE profile_id = 'failures'")
    .run();
  expect(await reserveAudio(db, attempt("after-failures", "failures", 1))).toBe(true);
});

test("a second retry cannot take a slot another upload already holds", async () => {
  await profile("retry-slot", 1);
  await db.batch(
    Array.from({ length: 18 }, (_, i) =>
      db
        .prepare(`INSERT INTO demo_clips
          (id, profile_id, title, category, audio_key, mime_type, duration_sec)
          VALUES (?, 'retry-slot', ?, 'Commercial', ?, 'audio/wav', 1)`)
        .bind(`retry-slot-${i}`, `Clip ${i}`, `retry-slot-${i}.wav`),
    ),
  );
  // Two failed attempts from a time when the profile still had free slots.
  await db.batch(
    ["retry-a", "retry-b"].map((id) =>
      db
        .prepare(`INSERT INTO clip_audio_attempts
          (id, profile_id, replace_id, title, category, tags, audio_key, mime_type,
           duration_ms, reserved_ms, duration_sec, file_size, peaks, status, error)
          VALUES (?, 'retry-slot', NULL, ?, 'Commercial', '[]', ?, 'audio/wav',
            1000, 0, 1, 24, '[]', 'failed', 'Test failure')`)
        .bind(id, id, `${id}.wav`),
    ),
  );

  expect(await claimAudio(db, "retry-slot", "retry-a", "failed")).toBeTruthy();
  // Nineteen clips plus the retry just claimed leave one slot, not two.
  expect(await claimAudio(db, "retry-slot", "retry-b", "failed")).toBeNull();
});

test("a staged attempt with no stored bytes is discarded and queues its key", async () => {
  await profile("discard", 100);
  expect(await reserveAudio(db, attempt("never-stored", "discard", 50))).toBe(true);
  expect((await audioUsage(db, "discard")).reservedMs).toBe(50000);
  await deleteAudioAttempt(db, "discard", "never-stored");
  expect(await audioUsage(db, "discard")).toMatchObject({ reservedMs: 0, remainingMs: 10700000 });
  expect(
    await db.prepare("SELECT audio_key FROM clip_audio_cleanup WHERE audio_key = 'never-stored.wav'").first("audio_key"),
  ).toBe("never-stored.wav");
});

test("legacy overage blocks growth but allows a shorter replacement", async () => {
  await profile("over", 11000);
  expect(await audioUsage(db, "over")).toMatchObject({ overageMs: 200000, unverifiedCount: 1 });
  expect(await reserveAudio(db, attempt("grow", "over", 1))).toBe(false);
  expect(await reserveAudio(db, attempt("shrink", "over", 10999, "over-old"))).toBe(true);
  expect(await reserveAudio(db, attempt("compete", "over", 10998, "over-old"))).toBe(false);
});
