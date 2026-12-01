"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { getSqlite, getDb } from "@/db";
import { demoClips, profiles } from "@/db/schema";
import { requireUser } from "@/lib/session";
import { isOwner } from "@/lib/authz";
import { flushAudioCleanup } from "@/lib/audio-cleanup";
import { deleteObject } from "@/lib/storage";

export type ActionResult =
  | { ok: true; message?: string }
  | { ok: false; error: string };

async function loadClipOwner(clipId: string) {
  const db = await getDb();
  const rows = await db
    .select({ clip: demoClips, ownerId: profiles.userId, handle: profiles.handle })
    .from(demoClips)
    .innerJoin(profiles, eq(demoClips.profileId, profiles.id))
    .where(eq(demoClips.id, clipId))
    .limit(1);
  return { db, row: rows[0] ?? null };
}

function revalidateClipPaths(handle: string) {
  revalidatePath("/dashboard/clips");
  revalidatePath("/dashboard");
  revalidatePath("/");
  revalidatePath("/actors");
  revalidatePath(`/actors/${handle}`);
}

export async function deleteClip(clipId: string): Promise<ActionResult> {
  const user = await requireUser("/dashboard/clips");
  const { db, row } = await loadClipOwner(clipId);
  if (!row) return { ok: false, error: "Clip not found." };
  if (!isOwner(row.ownerId, user.id)) {
    return { ok: false, error: "You can only delete your own clips." };
  }

  // Delete the row first: an orphaned media file is preferable to a clip row
  // whose audio has been removed. Its duration leaves the budget view at once.
  await db.delete(demoClips).where(eq(demoClips.id, clipId));
  await deleteObject(row.clip.audioKey).catch(() => undefined);
  const sqlite = await getSqlite();
  await flushAudioCleanup(sqlite).catch(() => undefined);

  revalidateClipPaths(row.handle);
  return { ok: true, message: "Clip deleted." };
}

/** Removes a failed upload attempt and its staged original. */
export async function discardClipUpload(attemptId: string): Promise<ActionResult> {
  const user = await requireUser("/dashboard/clips");
  const db = await getDb();
  const sqlite = await getSqlite();
  const profile = (
    await db
      .select({ id: profiles.id, handle: profiles.handle })
      .from(profiles)
      .where(eq(profiles.userId, user.id))
      .limit(1)
  )[0];
  if (!profile) return { ok: false, error: "Profile not found." };

  const attempt = await sqlite
    .prepare(
      `SELECT audio_key FROM clip_audio_attempts
       WHERE id = ? AND profile_id = ? AND status = 'failed'`,
    )
    .bind(attemptId, profile.id)
    .first<{ audio_key: string }>();
  if (!attempt) return { ok: false, error: "Upload not found." };

  await sqlite
    .prepare(
      `DELETE FROM clip_audio_attempts
       WHERE id = ? AND profile_id = ? AND status = 'failed'`,
    )
    .bind(attemptId, profile.id)
    .run();
  await flushAudioCleanup(sqlite).catch(() => undefined);

  revalidateClipPaths(profile.handle);
  return { ok: true, message: "Upload discarded." };
}
