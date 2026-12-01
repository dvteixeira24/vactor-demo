import { beforeAll, expect, test, vi } from "vitest";
import { getDb, getSqlite } from "@/db";
import { audioUsage, budgetError } from "@/db/audio-budget";
import { user } from "@/db/schema";
import { getOrCreateProfile } from "@/lib/profiles";
import { putObject } from "@/lib/storage";

vi.mock("@/lib/session", () => ({
  getSession: async () => ({
    user: { id: "retry-user", name: "Retry User", email: "retry@example.test", emailVerified: true },
  }),
}));

const { POST } = await import("./[clipId]/retry/route");

function retry(clipId: string) {
  return POST(new Request("http://localhost/api/clips/x/retry", { method: "POST" }), {
    params: Promise.resolve({ clipId }),
  });
}

async function failedAttempt(
  id: string,
  audioKey: string,
  replaceId: string | null = null,
  durationMs = 2000,
) {
  const db = await getDb();
  await db.insert(user).values({
    id: "retry-user",
    name: "Retry User",
    email: "retry@example.test",
  }).onConflictDoNothing();
  const sqlite = await getSqlite();
  const profile = await getOrCreateProfile("retry-user", "Retry User");
  await sqlite
    .prepare(
      `INSERT INTO clip_audio_attempts
       (id, profile_id, replace_id, title, category, tags, audio_key, mime_type,
        duration_ms, reserved_ms, duration_sec, file_size, peaks, status, error)
       VALUES (?1, ?2, ?4, 'Retried clip', 'Commercial', '[]', ?3, 'audio/ogg',
        ?5, 0, 2, 100, '[]', 'failed', 'Test failure')`,
    )
    .bind(id, profile.id, audioKey, replaceId, durationMs)
    .run();
  return profile;
}

beforeAll(async () => {
  await (await getDb()).insert(user).values({
    id: "retry-user",
    name: "Retry User",
    email: "retry@example.test",
  }).onConflictDoNothing();
});

test("retry drops a failed attempt whose audio file never landed", async () => {
  const profile = await failedAttempt("retry-missing", "clips/retry-user/missing.ogg");

  const response = await retry("retry-missing");

  expect(response.status).toBe(410);
  const sqlite = await getSqlite();
  expect(
    await sqlite.prepare("SELECT 1 FROM clip_audio_attempts WHERE id = 'retry-missing'").first(),
  ).toBeNull();
  expect(
    await sqlite
      .prepare("SELECT 1 FROM demo_clips WHERE profile_id = ? AND audio_key = 'clips/retry-user/missing.ogg'")
      .bind(profile.id)
      .first(),
  ).toBeNull();
});

test("retry publishes a failed attempt whose file is on disk", async () => {
  const key = "clips/retry-user/ready.ogg";
  await putObject(key, "OggS", "audio/ogg");
  await failedAttempt("retry-ready", key);

  const response = await retry("retry-ready");

  expect(response.status).toBe(200);
  const sqlite = await getSqlite();
  const clip = await sqlite
    .prepare("SELECT status FROM demo_clips WHERE audio_key = ?")
    .bind(key)
    .first<{ status: string }>();
  expect(clip?.status).toBe("ready");
  expect(
    await sqlite.prepare("SELECT 1 FROM clip_audio_attempts WHERE id = 'retry-ready'").first(),
  ).toBeNull();
});

test("retry names the clip limit when every slot is taken", async () => {
  const sqlite = await getSqlite();
  const profile = await getOrCreateProfile("retry-user", "Retry User");
  const existing = await sqlite
    .prepare("SELECT COUNT(*) AS count FROM demo_clips WHERE profile_id = ?")
    .bind(profile.id)
    .first<{ count: number }>();
  for (let i = existing?.count ?? 0; i < 20; i += 1) {
    await sqlite
      .prepare(
        `INSERT INTO demo_clips
         (id, profile_id, title, category, audio_key, mime_type, duration_sec, status, duration_verified)
         VALUES (?, ?, ?, 'Commercial', ?, 'audio/wav', 1, 'ready', 1)`,
      )
      .bind(`retry-slot-${i}`, profile.id, `Clip ${i}`, `retry-slot-${i}.wav`)
      .run();
  }

  const key = "clips/retry-user/full.ogg";
  await putObject(key, "OggS", "audio/ogg");
  await failedAttempt("retry-full", key);

  const response = await retry("retry-full");

  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: "You can have at most 20 clips." });
});

test("retry of a replacement names the budget when the clip count is full", async () => {
  const sqlite = await getSqlite();
  const profile = await getOrCreateProfile("retry-user", "Retry User");
  const existing = await sqlite
    .prepare("SELECT COUNT(*) AS count FROM demo_clips WHERE profile_id = ?")
    .bind(profile.id)
    .first<{ count: number }>();
  const insert = sqlite.prepare(
    `INSERT INTO demo_clips
     (id, profile_id, title, category, audio_key, mime_type, duration_sec, status, duration_verified)
     VALUES (?, ?, ?, 'Commercial', ?, 'audio/wav', ?, 'ready', 1)`,
  );
  for (let i = existing?.count ?? 0; i < 20; i += 1) {
    await insert.bind(`retry-fill-${i}`, profile.id, `Fill ${i}`, `retry-fill-${i}.wav`, 1).run();
  }

  // Leave one second of budget, so a replacement two seconds longer cannot fit.
  const before = await audioUsage(sqlite, profile.id);
  if (before.remainingMs > 1000) {
    await insert
      .bind(
        "retry-budget",
        profile.id,
        "Budget filler",
        "retry-budget.wav",
        (before.remainingMs - 1000) / 1000,
      )
      .run();
  }
  const replaced = await sqlite
    .prepare(
      "SELECT id, duration_sec AS durationSec FROM demo_clips WHERE profile_id = ? ORDER BY duration_sec LIMIT 1",
    )
    .bind(profile.id)
    .first<{ id: string; durationSec: number }>();

  const key = "clips/retry-user/replace.ogg";
  await putObject(key, "OggS", "audio/ogg");
  await failedAttempt(
    "retry-replace",
    key,
    replaced!.id,
    Math.ceil((replaced!.durationSec + 2) * 1000),
  );

  const usage = await audioUsage(sqlite, profile.id);
  const response = await retry("retry-replace");

  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: budgetError(usage.remainingMs) });
});
