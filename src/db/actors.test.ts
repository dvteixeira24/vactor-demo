import { afterAll, beforeAll, expect, test } from "vitest";
import type Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";
import { PAGE_SIZE, listActors } from "./queries";
import { openDatabase, runMigrations } from "./migrate";
import type { Db } from "./index";

let raw: Database.Database;
let db: Db;

beforeAll(() => {
  raw = openDatabase(":memory:");
  runMigrations(raw);
  db = drizzle(raw, { schema }) as Db;

  const insert = raw.prepare(
    "INSERT INTO user (id, name, email) VALUES (?, ?, ?)",
  );
  const profile = raw.prepare(
    "INSERT INTO profiles (id, user_id, handle, display_name, is_published, created_at) VALUES (?, ?, ?, ?, ?, 1000)",
  );
  const clip = raw.prepare(
    "INSERT INTO demo_clips (id, profile_id, title, category, audio_key, mime_type) VALUES (?, ?, ?, 'Narration', ?, 'audio/wav')",
  );
  raw.transaction(() => {
    for (let i = 0; i < 25; i += 1) {
      insert.run(`user-${i}`, `Actor ${i}`, `actor-${i}@example.test`);
      profile.run(`profile-${i}`, `user-${i}`, `actor-${i}`, `Actor ${i}`, 1);
    }
    insert.run("draft", "Draft", "draft@example.test");
    profile.run("draft-profile", "draft", "draft", "Draft", 0);
    clip.run("clip-a", "profile-24", "One", "clips/a.wav");
    clip.run("clip-b", "profile-24", "Two", "clips/b.wav");
    clip.run("clip-c", "profile-23", "Three", "clips/c.wav");
  })();
});

afterAll(() => raw.close());

test("pages the actor directory with a stable order and a total", async () => {
  const first = await listActors(db);
  expect(first.total).toBe(25);
  expect(first.page).toBe(1);
  expect(first.pageCount).toBe(2);
  expect(first.items).toHaveLength(PAGE_SIZE);

  const again = await listActors(db, { page: 1 });
  expect(again.items.map((actor) => actor.id)).toEqual(
    first.items.map((actor) => actor.id),
  );

  const second = await listActors(db, { page: 2 });
  expect(second.items).toHaveLength(25 - PAGE_SIZE);
  expect(second.items.every((actor) => actor.isPublished)).toBe(true);

  const ids = new Set(first.items.map((actor) => actor.id));
  expect(second.items.some((actor) => ids.has(actor.id))).toBe(false);

  const counts = Object.fromEntries(
    first.items.map((actor) => [actor.id, actor.clipCount]),
  );
  expect(counts["profile-24"]).toBe(2);
  expect(counts["profile-23"]).toBe(1);
  expect(counts["profile-22"]).toBe(0);

  const beyond = await listActors(db, { page: 99 });
  expect(beyond.page).toBe(2);
});

test("clamps a fractional or non-numeric page instead of failing the query", async () => {
  const fractional = await listActors(db, { page: 1.1 });
  expect(fractional.page).toBe(1);
  expect(fractional.items).toHaveLength(PAGE_SIZE);

  const notANumber = await listActors(db, { page: Number.NaN });
  expect(notANumber.page).toBe(1);
});
