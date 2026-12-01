import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { profiles, type Profile } from "@/db/schema";
import { isHandleConflict } from "@/lib/db-errors";
import { slugifyHandle, uniqueHandle } from "@/lib/handles";

/**
 * Loads the given user's profile, creating a minimal one if absent.
 *
 * NOT a server action: this lives outside any `"use server"` module so it is
 * never exposed as a public endpoint. Callers must resolve the user id from a
 * trusted session (see `requireUser`).
 */
export async function getOrCreateProfile(
  userId: string,
  displayName: string,
): Promise<Profile> {
  const db = await getDb();
  const existing = await db
    .select()
    .from(profiles)
    .where(eq(profiles.userId, userId))
    .limit(1);
  if (existing[0]) return existing[0];

  const base = slugifyHandle(displayName);
  const taken = new Set(
    (await db.select({ handle: profiles.handle }).from(profiles)).map(
      (r) => r.handle,
    ),
  );
  let handle = uniqueHandle(base, taken);
  const id = crypto.randomUUID();

  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      // A same-user race is harmless; a different user can race on the handle.
      await db
        .insert(profiles)
        .values({ id, userId, handle, displayName, isPublished: false })
        .onConflictDoNothing({ target: profiles.userId });
      break;
    } catch (error) {
      if (attempt === 4 || !isHandleConflict(error)) throw error;
      const rows = await db.select({ handle: profiles.handle }).from(profiles);
      handle = uniqueHandle(base, rows.map((r) => r.handle));
    }
  }

  const [created] = await db
    .select()
    .from(profiles)
    .where(eq(profiles.userId, userId))
    .limit(1);
  if (!created) throw new Error("Could not create profile");
  return created;
}
