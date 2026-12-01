/**
 * URL for a stored media object. Media is served through the range-aware
 * route rather than exposed publicly, so keys stay opaque.
 */
export function mediaUrl(key: string | null | undefined): string | undefined {
  if (!key) return undefined;
  return `/api/media/${key
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/")}`;
}

/** Public URL for a clip's audio stream. */
export function clipAudioUrl(clipId: string): string {
  return `/api/audio/${clipId}`;
}
