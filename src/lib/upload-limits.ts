/**
 * Pure media constants and validation — safe to import from client components
 * (no Cloudflare/worker imports). `storage.ts` re-exports these for server use.
 */

export const IMAGE_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/gif": "gif",
};

export const AUDIO_EXT: Record<string, string> = {
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/ogg": "ogg",
  "audio/webm": "webm",
  "audio/aac": "aac",
};

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
export const MAX_CLIPS_PER_PROFILE = 20;
export const MAX_AUDIO_SECONDS = 3 * 60 * 60;
export const PEAK_BUCKETS = 1000;

export type FileMeta = { type: string; size: number };
export type Validation = { ok: true } | { ok: false; error: string };

export function extFromMime(mime: string): string | null {
  return IMAGE_EXT[mime] ?? null;
}

export function audioExtFromMime(mime: string): string | null {
  return AUDIO_EXT[mime] ?? null;
}

export type ImageKind = "avatar" | "cover";

/** Final stored size per upload kind. Used by the cropper's canvas and by sharp. */
export const IMAGE_TARGETS: Record<ImageKind, { width: number; height: number }> = {
  avatar: { width: 512, height: 512 },
  cover: { width: 1600, height: 533 },
};

export function imageKey(
  userId: string,
  kind: ImageKind,
  ext: string,
): string {
  const prefix = kind === "avatar" ? "avatars" : "covers";
  return `${prefix}/${userId}/${crypto.randomUUID()}.${ext}`;
}

export function clipAudioKey(
  userId: string,
  clipId: string,
  ext: string,
): string {
  return `clips/${userId}/${clipId}.${ext}`;
}

export function validateImage(file: FileMeta): Validation {
  if (!IMAGE_EXT[file.type]) {
    return {
      ok: false,
      error: "Unsupported image type (use JPG, PNG, WebP, AVIF, or GIF)",
    };
  }
  if (file.size === 0) {
    return { ok: false, error: "Image file is empty" };
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return { ok: false, error: "Image must be 5 MB or smaller" };
  }
  return { ok: true };
}

export function validateAudio(file: FileMeta): Validation {
  if (!AUDIO_EXT[file.type]) {
    return {
      ok: false,
      error: "Unsupported audio format (use MP3, WAV, M4A, OGG, or WebM)",
    };
  }
  if (file.size === 0) {
    return { ok: false, error: "Audio file is empty" };
  }
  if (file.size > MAX_AUDIO_BYTES) {
    return { ok: false, error: "Clip must be 25 MB or smaller" };
  }
  return { ok: true };
}

/** Half a second of slack so encoder rounding does not reject a clip that fits. */
export function exceedsAudioBudget(durationSec: number, remainingSec: number) {
  return durationSec > remainingSec + 0.5;
}
