import { beforeAll, expect, test, vi } from "vitest";
import { getDb, getSqlite } from "@/db";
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

async function failedAttempt(id: string, audioKey: string) {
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
       VALUES (?1, ?2, NULL, 'Retried clip', 'Commercial', '[]', ?3, 'audio/ogg',
        2000, 0, 2, 100, '[]', 'failed', 'Test failure')`,
    )
    .bind(id, profile.id, audioKey)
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
