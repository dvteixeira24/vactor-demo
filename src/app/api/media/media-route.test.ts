import { expect, test, vi } from "vitest";
import { getDb, getSqlite } from "@/db";
import { user } from "@/db/schema";

const { getObject } = vi.hoisted(() => ({ getObject: vi.fn() }));

vi.mock("@/lib/session", () => ({ getSession: async () => null }));
vi.mock("@/lib/storage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/storage")>()),
  getObject,
}));

const { GET } = await import("./[...key]/route");

function request(key: string[]) {
  return GET(new Request("http://localhost/api/media/x"), {
    params: Promise.resolve({ key }),
  });
}

test("a draft profile's image 404s before the file is opened", async () => {
  const db = await getDb();
  await db.insert(user).values({
    id: "media-draft-user",
    name: "Media Draft",
    email: "media-draft@example.test",
  });
  const sqlite = await getSqlite();
  await sqlite
    .prepare(
      `INSERT INTO profiles (id, user_id, handle, display_name, is_published, avatar_key)
       VALUES ('media-draft-profile', 'media-draft-user', 'media-draft', 'Media Draft', 0, 'avatars/media-draft-user/a.png')`,
    )
    .run();

  const response = await request(["avatars", "media-draft-user", "a.png"]);

  expect(response.status).toBe(404);
  expect(getObject).not.toHaveBeenCalled();
});
