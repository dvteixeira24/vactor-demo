import { afterAll, beforeAll, expect, test } from "vitest";
import type Database from "better-sqlite3";
import { deleteAccountData } from "./account-deletion";
import { openDatabase, runMigrations } from "@/db/migrate";
import { createSqlite, type Sqlite } from "@/db/sqlite";
import { getObject, putObject } from "@/lib/storage";

let raw: Database.Database;
let sqlite: Sqlite;
const keys = {
  avatar: `avatars/delete-me/${crypto.randomUUID()}.png`,
  cover: `covers/delete-me/${crypto.randomUUID()}.jpg`,
  clip: `clips/delete-me/${crypto.randomUUID()}.wav`,
  attempt: `clips/delete-me/${crypto.randomUUID()}.wav`,
};

beforeAll(async () => {
  raw = openDatabase(":memory:");
  runMigrations(raw);
  sqlite = createSqlite(raw);

  raw.exec(`
    INSERT INTO user (id, name, email) VALUES
      ('delete-me', 'Delete Me', 'delete-me@example.test'),
      ('keep-me', 'Keep Me', 'keep-me@example.test');
    INSERT INTO profiles (id, user_id, handle, display_name, avatar_key, cover_key, is_published) VALUES
      ('delete-profile', 'delete-me', 'delete-me', 'Delete Me', '${keys.avatar}', '${keys.cover}', 1),
      ('keep-profile', 'keep-me', 'keep-me', 'Keep Me', NULL, NULL, 1);
    INSERT INTO demo_clips (id, profile_id, title, category, audio_key, mime_type, duration_sec) VALUES
      ('delete-clip', 'delete-profile', 'Gone', 'Commercial', '${keys.clip}', 'audio/wav', 2),
      ('keep-clip', 'keep-profile', 'Kept', 'Narration', 'clips/keep/kept.wav', 'audio/wav', 2);
    INSERT INTO clip_audio_attempts
      (id, profile_id, title, category, tags, audio_key, mime_type, duration_sec, duration_ms, reserved_ms, file_size, peaks, status)
      VALUES ('delete-attempt', 'delete-profile', 'Staged', 'Commercial', '[]', '${keys.attempt}', 'audio/wav', 1, 1000, 1000, 10, '[]', 'staged');
    INSERT INTO jobs (id, title, client_name, description, category) VALUES
      ('shared-job', 'Shared role', 'Client', 'Description', 'Commercial');
    INSERT INTO offers (id, job_id, user_id, rate_amount) VALUES
      ('delete-offer', 'shared-job', 'delete-me', 100),
      ('keep-offer', 'shared-job', 'keep-me', 200);
    INSERT INTO session (id, expires_at, token, user_id) VALUES
      ('delete-session', 4102444800000, 'delete-token', 'delete-me'),
      ('keep-session', 4102444800000, 'keep-token', 'keep-me');
    INSERT INTO account (id, account_id, provider_id, user_id) VALUES
      ('delete-account', 'delete-me', 'credential', 'delete-me'),
      ('keep-account', 'keep-me', 'credential', 'keep-me');
    INSERT INTO verification (id, identifier, value, expires_at) VALUES
      ('delete-verification', 'reset-password:delete-token', 'delete-me', 4102444800000),
      ('delete-email-verification', 'delete-me@example.test', 'delete-email-token', 4102444800000),
      ('keep-verification', 'reset-password:keep-token', 'keep-me', 4102444800000),
      ('keep-email-verification', 'keep-me@example.test', 'keep-email-token', 4102444800000);
  `);

  await putObject(keys.avatar, "png", "image/png");
  await putObject(keys.cover, "jpg", "image/jpeg");
  await putObject(keys.clip, "wav", "audio/wav");
  await putObject(keys.attempt, "wav", "audio/wav");
});

afterAll(() => {
  raw.close();
});

test("deletes the account, its media and its offers, keeping another member's data", async () => {
  await deleteAccountData(sqlite, "delete-me");

  const count = (table: string, where: string) =>
    (
      raw.prepare(`SELECT count(*) AS count FROM ${table} WHERE ${where}`).get() as {
        count: number;
      }
    ).count;

  expect(count("user", "id = 'delete-me'")).toBe(0);
  expect(count("profiles", "user_id = 'delete-me'")).toBe(0);
  expect(count("demo_clips", "profile_id = 'delete-profile'")).toBe(0);
  expect(count("clip_audio_attempts", "profile_id = 'delete-profile'")).toBe(0);
  expect(count("offers", "user_id = 'delete-me'")).toBe(0);
  expect(count("session", "user_id = 'delete-me'")).toBe(0);
  expect(count("account", "user_id = 'delete-me'")).toBe(0);
  expect(count("verification", "value = 'delete-me'")).toBe(0);
  expect(count("verification", "identifier = 'delete-me@example.test'")).toBe(0);

  for (const key of Object.values(keys)) {
    expect(await getObject(key)).toBeNull();
    expect(count("clip_audio_cleanup", `audio_key = '${key}'`)).toBe(0);
  }

  expect(count("user", "id = 'keep-me'")).toBe(1);
  expect(count("profiles", "id = 'keep-profile'")).toBe(1);
  expect(count("demo_clips", "id = 'keep-clip'")).toBe(1);
  expect(count("offers", "id = 'keep-offer'")).toBe(1);
  expect(count("verification", "value = 'keep-me'")).toBe(1);
  expect(count("verification", "identifier = 'keep-me@example.test'")).toBe(1);
  expect(count("jobs", "id = 'shared-job'")).toBe(1);
});
