import { getSqlite, type Sqlite } from "@/db";
import { deleteObject } from "@/lib/storage";

/**
 * Deletes objects whose rows were already removed. A failed R2 delete keeps its
 * queue row so the next request retries it.
 */
export async function flushAudioCleanup(db?: Sqlite) {
  const d1 = db ?? (await getSqlite());
  const { results } = await d1
    .prepare(
      `SELECT audio_key FROM clip_audio_cleanup
       WHERE delete_after <= unixepoch() ORDER BY delete_after LIMIT 20`,
    )
    .all<{ audio_key: string }>();

  for (const { audio_key } of results) {
    try {
      await deleteObject(audio_key);
      await d1
        .prepare("DELETE FROM clip_audio_cleanup WHERE audio_key = ?")
        .bind(audio_key)
        .run();
    } catch {
      // Keep the queue row and retry on a later request.
    }
  }
}
