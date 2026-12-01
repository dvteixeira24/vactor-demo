"use server";

import { revalidatePath } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { profiles } from "@/db/schema";
import { requireUser } from "@/lib/session";
import { getOrCreateProfile } from "@/lib/profiles";
import { IMAGE_EXT, deleteObject, hasObject } from "@/lib/storage";
import { profileSchema } from "@/lib/validators/profile";

export type ActionResult =
  | { ok: true; message?: string }
  | { ok: false; error: string };

/** Updates the signed-in user's profile after validation. */
export async function updateProfile(input: unknown): Promise<ActionResult> {
  const user = await requireUser("/dashboard/profile");
  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid profile details",
    };
  }

  const db = await getDb();
  const profile = await getOrCreateProfile(user.id, user.name);
  const data = parsed.data;

  await db
    .update(profiles)
    .set({
      displayName: data.displayName,
      tagline: data.tagline || null,
      bio: data.bio || null,
      location: data.location || null,
      accent: data.accent || null,
      websiteUrl: data.websiteUrl || null,
      yearsExperience: data.yearsExperience ?? null,
      languages: data.languages,
      voiceTags: data.voiceTags,
      isPublished: data.isPublished,
    })
    .where(eq(profiles.id, profile.id));

  revalidatePath("/dashboard/profile");
  revalidatePath("/dashboard");
  revalidatePath("/");
  revalidatePath("/actors");
  revalidatePath(`/actors/${profile.handle}`);
  return { ok: true, message: "Profile saved." };
}

/**
 * Sets (or clears) the avatar or cover image key for the signed-in user.
 * The key must belong to the user (uploaded by them) — a caller cannot point
 * at another user's object.
 */
export async function setProfileImage(
  kind: "avatar" | "cover",
  key: string | null,
): Promise<ActionResult> {
  const user = await requireUser("/dashboard/profile");

  if (key !== null) {
    const prefix = kind === "avatar" ? `avatars/${user.id}/` : `covers/${user.id}/`;
    const ext = key.slice(key.lastIndexOf(".") + 1).toLowerCase();
    // Only an image the user actually stored may be referenced; a bare key
    // prefix would let a caller point the profile at any object under it.
    if (
      !key.startsWith(prefix) ||
      key.length <= prefix.length ||
      !Object.values(IMAGE_EXT).includes(ext) ||
      !(await hasObject(key))
    ) {
      return { ok: false, error: "Invalid image key." };
    }
  }

  const db = await getDb();
  const profile = await getOrCreateProfile(user.id, user.name);
  const column = kind === "avatar" ? profiles.avatarKey : profiles.coverKey;
  let previousKey = kind === "avatar" ? profile.avatarKey : profile.coverKey;

  // Compare-and-swap so two parallel uploads cannot both delete the same old
  // object and leave the loser's object orphaned.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const result = await db
      .update(profiles)
      .set(kind === "avatar" ? { avatarKey: key } : { coverKey: key })
      .where(
        and(
          eq(profiles.id, profile.id),
          previousKey ? eq(column, previousKey) : isNull(column),
        ),
      )
      .run();

    if (result.changes > 0) {
      if (previousKey && previousKey !== key) {
        await deleteObject(previousKey).catch(() => undefined);
      }
      revalidatePath("/dashboard/profile");
      revalidatePath("/actors");
      revalidatePath(`/actors/${profile.handle}`);
      return { ok: true };
    }

    const current = (
      await db
        .select({
          avatarKey: profiles.avatarKey,
          coverKey: profiles.coverKey,
        })
        .from(profiles)
        .where(eq(profiles.id, profile.id))
        .limit(1)
    )[0];
    if (!current) break;
    previousKey = kind === "avatar" ? current.avatarKey : current.coverKey;
  }

  // The row kept changing; drop the new object rather than leak it.
  if (key) await deleteObject(key).catch(() => undefined);
  return { ok: false, error: "Could not save the image. Try again." };
}
