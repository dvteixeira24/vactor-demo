import type { Sqlite } from "@/db";
import { deleteObject } from "@/lib/storage";

type ProfileKeys = {
  id: string;
  avatar_key: string | null;
  cover_key: string | null;
};

/**
 * Removes a user's profile, clips, attempts, offers, sessions and account, then
 * deletes the media files those rows referenced. Other users' rows are untouched.
 */
export async function deleteAccountData(
  sqlite: Sqlite,
  userId: string,
): Promise<void> {
  const profile = await sqlite
    .prepare(
      "SELECT id, avatar_key, cover_key FROM profiles WHERE user_id = ?",
    )
    .bind(userId)
    .first<ProfileKeys>();

  const clipKeys = profile
    ? (
        await sqlite
          .prepare("SELECT audio_key FROM demo_clips WHERE profile_id = ?")
          .bind(profile.id)
          .all<{ audio_key: string }>()
      ).results.map((row) => row.audio_key)
    : [];
  const attemptKeys = profile
    ? (
        await sqlite
          .prepare("SELECT audio_key FROM clip_audio_attempts WHERE profile_id = ?")
          .bind(profile.id)
          .all<{ audio_key: string }>()
      ).results.map((row) => row.audio_key)
    : [];
  const mediaKeys = [
    ...new Set(
      [...clipKeys, ...attemptKeys, profile?.avatar_key, profile?.cover_key].filter(
        (key): key is string => Boolean(key),
      ),
    ),
  ];

  const statements = [
    sqlite.prepare("DELETE FROM offers WHERE user_id = ?").bind(userId),
    sqlite.prepare("DELETE FROM clip_plays WHERE user_id = ?").bind(userId),
  ];
  if (profile) {
    statements.push(
      sqlite
        .prepare("DELETE FROM clip_audio_attempts WHERE profile_id = ?")
        .bind(profile.id),
      sqlite.prepare("DELETE FROM demo_clips WHERE profile_id = ?").bind(profile.id),
      sqlite.prepare("DELETE FROM profiles WHERE id = ?").bind(profile.id),
    );
  }
  statements.push(
    sqlite
      .prepare(
        "DELETE FROM verification WHERE value = ?1 OR identifier = (SELECT email FROM user WHERE id = ?1)",
      )
      .bind(userId),
    sqlite.prepare("DELETE FROM session WHERE user_id = ?").bind(userId),
    sqlite.prepare("DELETE FROM account WHERE user_id = ?").bind(userId),
    sqlite.prepare("DELETE FROM profiles WHERE user_id = ?").bind(userId),
    sqlite.prepare("DELETE FROM user WHERE id = ?").bind(userId),
  );
  await sqlite.batch(statements);

  for (const key of mediaKeys) {
    try {
      await deleteObject(key);
      await sqlite
        .prepare("DELETE FROM clip_audio_cleanup WHERE audio_key = ?")
        .bind(key)
        .run();
    } catch {
      // A failed delete keeps its cleanup row so a later request retries it.
    }
  }
}
