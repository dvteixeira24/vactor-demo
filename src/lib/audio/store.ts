import { rm } from "node:fs/promises";
import {
  audioUsage,
  budgetError,
  claimAudio,
  deleteAudioAttempt,
  failAudio,
  publishAudio,
  reserveAudio,
} from "@/db/audio-budget";
import type { Sqlite } from "@/db";
import { clipAudioKey, deleteObject, putObjectFromFile } from "@/lib/storage";
import { MAX_CLIPS_PER_PROFILE } from "@/lib/upload-limits";
import { EncodeError, encodeAudio, type EncodedAudio } from "./encode";

export type StoreClipInput = {
  sqlite: Sqlite;
  profileId: string;
  userId: string;
  replaceId: string | null;
  file: { bytes: Uint8Array; mime: string };
  meta: {
    title: string;
    description: string | null;
    category: string;
    tags: string[];
  };
};

export type StoreClipResult =
  | {
      ok: true;
      id: string;
      durationSec: number;
      fileSize: number;
      durationVerified: true;
    }
  | { ok: false; status: number; error: string };

/**
 * Stages the upload as Ogg Opus first, then reserves the measured duration,
 * moves the encoded file into place and publishes. Every failure before the
 * move removes the temp file and holds no budget.
 */
export async function storeClipUpload(input: StoreClipInput): Promise<StoreClipResult> {
  const { sqlite, profileId, replaceId } = input;

  const usage = await audioUsage(sqlite, profileId);
  if (usage.overageMs > 0 && !replaceId) {
    return {
      ok: false,
      status: 400,
      error: `Your clips use ${Math.round(usage.overageMs / 1000)} seconds more than the 3-hour limit. Delete a clip or replace a long one before uploading.`,
    };
  }
  if (!replaceId && usage.clipCount >= MAX_CLIPS_PER_PROFILE) {
    return { ok: false, status: 400, error: `You can have at most ${MAX_CLIPS_PER_PROFILE} clips.` };
  }

  let encoded: EncodedAudio;
  try {
    encoded = await encodeAudio({ bytes: input.file.bytes, sourceMime: input.file.mime });
  } catch (error) {
    if (error instanceof EncodeError) {
      return { ok: false, status: error.status, error: error.message };
    }
    console.error("Clip encode failed:", error);
    return { ok: false, status: 500, error: "Couldn't process this audio file. Try again." };
  }

  const discard = () => rm(encoded.path, { force: true }).catch(() => undefined);

  const clipId = crypto.randomUUID();
  const key = clipAudioKey(input.userId, clipId, "ogg");
  const reserved = await reserveAudio(sqlite, {
    id: clipId,
    profileId,
    replaceId,
    title: input.meta.title,
    description: input.meta.description,
    category: input.meta.category,
    tags: input.meta.tags,
    audioKey: key,
    mimeType: "audio/ogg",
    durationSec: encoded.durationSec,
    fileSize: encoded.fileSize,
    peaks: encoded.peaks,
    durationVerified: true,
  });
  if (!reserved) {
    await discard();
    const now = await audioUsage(sqlite, profileId);
    return {
      ok: false,
      status: 400,
      error:
        now.overageMs > 0
          ? `You're ${Math.round(now.overageMs / 1000)} seconds over the 3-hour limit. Delete or shorten a clip to continue.`
          : now.clipCount >= MAX_CLIPS_PER_PROFILE
            ? `You can have at most ${MAX_CLIPS_PER_PROFILE} clips.`
            : budgetError(now.remainingMs),
    };
  }

  try {
    await putObjectFromFile(key, encoded.path);
  } catch (error) {
    console.error("Clip move failed:", error);
    await deleteAudioAttempt(sqlite, profileId, clipId);
    await discard();
    await deleteObject(key).catch(() => undefined);
    return { ok: false, status: 502, error: "Upload failed. Try again." };
  }

  const token = await claimAudio(sqlite, profileId, clipId, "staged");
  if (!token) {
    await deleteAudioAttempt(sqlite, profileId, clipId);
    await deleteObject(key).catch(() => undefined);
    return { ok: false, status: 409, error: "The upload reservation expired. Try again." };
  }

  try {
    if (await publishAudio(sqlite, profileId, clipId, token)) {
      return {
        ok: true,
        id: replaceId ?? clipId,
        durationSec: encoded.durationSec,
        fileSize: encoded.fileSize,
        durationVerified: true,
      };
    }
  } catch (error) {
    console.error("Clip publish failed:", error);
  }

  // Keep the encoded file so the failed attempt can be retried.
  await failAudio(sqlite, profileId, clipId, token, "Couldn't save the clip.");
  return {
    ok: false,
    status: 500,
    error: "Couldn't save the clip. Retry from your clips page.",
  };
}
