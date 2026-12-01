import { afterAll, beforeAll, expect, test } from "vitest";
import type Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";
import { ACTORS_PAGE_SIZE, listActors } from "./queries";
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
  raw.transaction(() => {
    for (let i = 0; i < 25; i += 1) {
      insert.run(`user-${i}`, `Actor ${i}`, `actor-${i}@example.test`);
      profile.run(`profile-${i}`, `user-${i}`, `actor-${i}`, `Actor ${i}`, 1);
    }
    insert.run("draft", "Draft", "draft@example.test");
    profile.run("draft-profile", "draft", "draft", "Draft", 0);
  })();
});

afterAll(() => raw.close());

test("pages the actor directory with a stable order and a total", async () => {
  const first = await listActors(db);
  expect(first.total).toBe(25);
  expect(first.page).toBe(1);
  expect(first.pageCount).toBe(2);
  expect(first.items).toHaveLength(ACTORS_PAGE_SIZE);

  const again = await listActors(db, { page: 1 });
  expect(again.items.map((actor) => actor.id)).toEqual(
    first.items.map((actor) => actor.id),
  );

  const second = await listActors(db, { page: 2 });
  expect(second.items).toHaveLength(25 - ACTORS_PAGE_SIZE);
  expect(second.items.every((actor) => actor.isPublished)).toBe(true);

  const ids = new Set(first.items.map((actor) => actor.id));
  expect(second.items.some((actor) => ids.has(actor.id))).toBe(false);

  const beyond = await listActors(db, { page: 99 });
  expect(beyond.page).toBe(2);
});

test("clamps a fractional or non-numeric page instead of failing the query", async () => {
  const fractional = await listActors(db, { page: 1.1 });
  expect(fractional.page).toBe(1);
  expect(fractional.items).toHaveLength(ACTORS_PAGE_SIZE);

  const notANumber = await listActors(db, { page: Number.NaN });
  expect(notANumber.page).toBe(1);
});
