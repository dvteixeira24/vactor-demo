import { expect, test, vi } from "vitest";
import { getSqlite } from "@/db";

vi.mock("@/lib/session", () => ({
  getSession: async () => ({
    user: {
      id: "play-user",
      name: "Play User",
      email: "play@example.test",
      emailVerified: true,
    },
  }),
}));

const { POST } = await import("./[clipId]/play/route");

function play(clipId: string) {
  return POST(new Request("http://localhost/api/clips/x/play", { method: "POST" }), {
    params: Promise.resolve({ clipId }),
  });
}

async function seedClip(
  id: string,
  published: boolean,
  status = "ready",
) {
  const sqlite = await getSqlite();
  await sqlite
    .prepare(
      `INSERT OR IGNORE INTO user (id, name, email)
       VALUES ('play-user', 'Play User', 'play@example.test')`,
    )
    .run();
  await sqlite
    .prepare(
      `INSERT INTO user (id, name, email) VALUES (?1, ?2, ?3)`,
    )
    .bind(`owner-${id}`, `Owner ${id}`, `owner-${id}@example.test`)
    .run();
  await sqlite
    .prepare(
      `INSERT INTO profiles (id, user_id, handle, display_name, is_published)
       VALUES (?1, ?2, ?3, ?4, ?5)`,
    )
    .bind(
      `profile-${id}`,
      `owner-${id}`,
      `handle-${id}`,
      `Play ${id}`,
      published ? 1 : 0,
    )
    .run();
  await sqlite
    .prepare(
      `INSERT INTO demo_clips
       (id, profile_id, title, category, audio_key, mime_type, duration_sec,
        file_size, peaks, status)
       VALUES (?1, ?2, 'Clip', 'Commercial', ?3, 'audio/ogg', 1, 10, '[]', ?4)`,
    )
    .bind(id, `profile-${id}`, `clips/play-user/${id}.ogg`, status)
    .run();
}

test("counts a published clip once per signed-in user", async () => {
  await seedClip("play-public", true);

  expect((await play("play-public")).status).toBe(200);
  expect((await play("play-public")).status).toBe(200);
  expect((await play("play-missing")).status).toBe(404);

  const sqlite = await getSqlite();
  expect(
    await sqlite
      .prepare("SELECT play_count FROM demo_clips WHERE id = 'play-public'")
      .first("play_count"),
  ).toBe(1);
});

test("ignores a play on a draft portfolio or an unprocessed clip", async () => {
  await seedClip("play-draft", false);
  await seedClip("play-processing", true, "processing");

  expect((await play("play-draft")).status).toBe(404);
  expect((await play("play-processing")).status).toBe(404);

  const sqlite = await getSqlite();
  for (const id of ["play-draft", "play-processing"]) {
    expect(
      await sqlite
        .prepare("SELECT play_count FROM demo_clips WHERE id = ?")
        .bind(id)
        .first("play_count"),
    ).toBe(0);
    expect(
      await sqlite
        .prepare("SELECT 1 FROM clip_plays WHERE clip_id = ?")
        .bind(id)
        .first(),
    ).toBeNull();
  }
});
