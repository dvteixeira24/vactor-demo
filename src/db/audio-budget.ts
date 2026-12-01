import type { Sqlite } from "@/db";
import { MAX_AUDIO_SECONDS, MAX_CLIPS_PER_PROFILE } from "@/lib/upload-limits";

const CAP_MS = MAX_AUDIO_SECONDS * 1000;
const LEASE_SECONDS = 600;
const FAILED_RETENTION_SECONDS = 7 * 24 * 60 * 60;

export function durationUnits(seconds: number) {
  return Math.ceil(seconds * 1000);
}

const storedMs = `COALESCE((SELECT stored_ms FROM profile_audio_usage WHERE profile_id = candidate.profile_id), 0)`;
const otherReservedMs = `COALESCE((SELECT SUM(reserved_ms) FROM clip_audio_attempts
  WHERE profile_id = candidate.profile_id AND id <> candidate.id), 0)`;
const fitsBudget = `(candidate.delta_ms = 0 OR ${storedMs} + ${otherReservedMs} + candidate.delta_ms <= ${CAP_MS})`;
const clipUnits = `CAST(duration_sec * 1000 AS INTEGER) +
  (duration_sec * 1000 > CAST(duration_sec * 1000 AS INTEGER))`;

export async function audioUsage(db: Sqlite, profileId: string) {
  const usage = await db.prepare(`SELECT
      COALESCE((SELECT stored_ms FROM profile_audio_usage WHERE profile_id = ?1), 0) AS storedMs,
      COALESCE((SELECT unverified_count FROM profile_audio_usage WHERE profile_id = ?1), 0) AS unverifiedCount,
      COALESCE((SELECT SUM(reserved_ms) FROM clip_audio_attempts WHERE profile_id = ?1), 0) AS reservedMs,
      (SELECT COUNT(*) FROM demo_clips WHERE profile_id = ?1) AS clipCount,
      (SELECT COUNT(*) FROM clip_audio_attempts WHERE profile_id = ?1
        AND replace_id IS NULL AND status <> 'failed') AS pendingCount
    `).bind(profileId).first<{ storedMs: number; unverifiedCount: number; reservedMs: number; clipCount: number; pendingCount: number }>();
  if (!usage) throw new Error("Couldn't read audio usage.");
  return {
    ...usage,
    remainingMs: Math.max(0, CAP_MS - usage.storedMs - usage.reservedMs),
    overageMs: Math.max(0, usage.storedMs - CAP_MS),
  };
}

export function budgetError(remainingMs: number) {
  return `This would exceed the 3-hour audio limit. ${Math.floor(remainingMs / 1000)} seconds remaining.`;
}

export function clipLimitError() {
  return `You can have at most ${MAX_CLIPS_PER_PROFILE} clips.`;
}

type NewAttempt = {
  id: string;
  profileId: string;
  replaceId: string | null;
  title: string;
  description: string | null;
  category: string;
  tags: string[];
  audioKey: string;
  mimeType: string;
  durationSec: number;
  fileSize: number;
  peaks: number[];
  durationVerified: boolean;
};

export async function reserveAudio(db: Sqlite, input: NewAttempt) {
  const result = await db.prepare(`WITH candidate AS (
    SELECT ?1 AS id, ?2 AS profile_id, ?3 AS replace_id,
      MAX(0, ?4 - COALESCE((SELECT ${clipUnits} FROM demo_clips
        WHERE id = ?3 AND profile_id = ?2 AND status = 'ready'), 0)) AS delta_ms
  )
  INSERT INTO clip_audio_attempts
    (id, profile_id, replace_id, duration_ms, reserved_ms, title, description, category,
     tags, audio_key, mime_type, duration_sec, file_size, peaks, duration_verified, status)
  SELECT id, profile_id, replace_id, ?4, delta_ms, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, 'staged'
  FROM candidate
  WHERE ${fitsBudget} AND (
    (replace_id IS NULL AND (
      (SELECT COUNT(*) FROM demo_clips WHERE profile_id = ?2) +
      (SELECT COUNT(*) FROM clip_audio_attempts WHERE profile_id = ?2 AND replace_id IS NULL
        AND status <> 'failed')
    ) < ${MAX_CLIPS_PER_PROFILE})
    OR (replace_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM demo_clips WHERE id = ?3 AND profile_id = ?2 AND status = 'ready'
    ))
  ) ON CONFLICT(replace_id) DO NOTHING`).bind(
    input.id, input.profileId, input.replaceId, durationUnits(input.durationSec),
    input.title, input.description, input.category, JSON.stringify(input.tags), input.audioKey,
    input.mimeType, input.durationSec, input.fileSize, JSON.stringify(input.peaks),
    input.durationVerified ? 1 : 0,
  ).run();
  return result.meta.changes === 1;
}

export async function claimAudio(db: Sqlite, profileId: string, id: string, from: "staged" | "failed") {
  const token = crypto.randomUUID();
  // A retry of a failed attempt re-uses a slot it no longer holds, so count the
  // other pending new clips as reserveAudio does; otherwise two claims can both
  // pass at 19 live clips and publish the 21st.
  const result = await db.prepare(`WITH candidate AS MATERIALIZED (
    SELECT id, profile_id, replace_id, MAX(0, duration_ms - COALESCE((SELECT ${clipUnits}
      FROM demo_clips WHERE id = clip_audio_attempts.replace_id AND status = 'ready'), 0)) AS delta_ms
    FROM clip_audio_attempts WHERE profile_id = ?1 AND id = ?2 AND status = ?3
  )
  UPDATE clip_audio_attempts SET status = 'processing', reserved_ms = candidate.delta_ms,
    claim_id = ?4, updated_at = unixepoch(), error = NULL
  FROM candidate WHERE clip_audio_attempts.id = candidate.id AND ${fitsBudget}
    AND (candidate.replace_id IS NOT NULL OR
      (SELECT COUNT(*) FROM demo_clips WHERE profile_id = ?1) +
      (SELECT COUNT(*) FROM clip_audio_attempts WHERE profile_id = ?1
        AND replace_id IS NULL AND status <> 'failed' AND id <> candidate.id)
      < ${MAX_CLIPS_PER_PROFILE})`)
    .bind(profileId, id, from, token).run();
  return result.meta.changes === 1 ? token : null;
}

export async function failAudio(db: Sqlite, profileId: string, id: string, token: string | null, error: string) {
  await db.prepare(`UPDATE clip_audio_attempts
    SET status = 'failed', reserved_ms = 0, error = ?4, claim_id = NULL, updated_at = unixepoch()
    WHERE profile_id = ?1 AND id = ?2 AND claim_id IS ?3
      AND status = CASE WHEN ?3 IS NULL THEN 'staged' ELSE 'processing' END`)
    .bind(profileId, id, token, error).run();
}

/** Removes a staged attempt whose bytes never landed, freeing its budget. */
export async function deleteAudioAttempt(db: Sqlite, profileId: string, id: string) {
  await db.prepare(`DELETE FROM clip_audio_attempts
    WHERE profile_id = ? AND id = ? AND status = 'staged'`).bind(profileId, id).run();
}

/** Removes a failed attempt, freeing its budget and queueing its file. */
export async function deleteFailedAttempt(db: Sqlite, profileId: string, id: string) {
  await db.prepare(`DELETE FROM clip_audio_attempts
    WHERE profile_id = ? AND id = ? AND status = 'failed'`).bind(profileId, id).run();
}

export async function publishAudio(db: Sqlite, profileId: string, id: string, token: string) {
  // The reservation holds the duration delta. The attempt is consumed only if
  // that exact key is published, in the same SQLite transaction.
  const [published] = await db.batch([
    db.prepare(`INSERT INTO demo_clips
      (id, profile_id, title, description, category, tags, audio_key, mime_type,
       duration_sec, file_size, peaks, status, duration_verified)
    SELECT COALESCE(replace_id, id), profile_id, title, description, category, tags, audio_key,
      mime_type, duration_sec, file_size, peaks, 'ready', duration_verified
    FROM clip_audio_attempts WHERE profile_id = ?1 AND id = ?2 AND status = 'processing' AND claim_id = ?3
    ON CONFLICT(id) DO UPDATE SET title = excluded.title, description = excluded.description,
      category = excluded.category, tags = excluded.tags, audio_key = excluded.audio_key,
      mime_type = excluded.mime_type, duration_sec = excluded.duration_sec, file_size = excluded.file_size,
      peaks = excluded.peaks, status = 'ready', duration_verified = excluded.duration_verified,
      updated_at = CAST(unixepoch('subsecond') * 1000 AS INTEGER)`)
      .bind(profileId, id, token),
    db.prepare(`DELETE FROM clip_audio_attempts WHERE profile_id = ?1 AND id = ?2 AND claim_id = ?3
      AND EXISTS (SELECT 1 FROM demo_clips WHERE id = COALESCE(clip_audio_attempts.replace_id, clip_audio_attempts.id)
        AND audio_key = clip_audio_attempts.audio_key)`).bind(profileId, id, token),
  ]);
  return published.meta.changes > 0;
}

export type AudioAttempt = {
  id: string;
  replaceId: string | null;
  title: string;
  category: string;
  durationSec: number;
  audioKey: string;
  status: "staged" | "processing" | "failed";
  error: string | null;
};

export async function listAudioAttempts(db: Sqlite, profileId: string) {
  const { results } = await db.prepare(`SELECT id, replace_id AS replaceId, title, category,
    duration_sec AS durationSec, audio_key AS audioKey, status, error FROM clip_audio_attempts
    WHERE profile_id = ?
    ORDER BY updated_at DESC`).bind(profileId).all<AudioAttempt>();
  return results;
}

export async function expireAudioAttempts(db: Sqlite, profileId: string) {
  await db.batch([
    db.prepare(`UPDATE clip_audio_attempts SET status = 'failed', reserved_ms = 0, claim_id = NULL,
      error = 'Upload interrupted. Retry or select the file again.', updated_at = unixepoch()
      WHERE profile_id = ? AND status IN ('staged', 'processing') AND updated_at <= unixepoch() - ${LEASE_SECONDS}`)
      .bind(profileId),
    db.prepare(`DELETE FROM clip_audio_attempts WHERE profile_id = ? AND status = 'failed'
      AND updated_at <= unixepoch() - ${FAILED_RETENTION_SECONDS}`).bind(profileId),
  ]);
}
