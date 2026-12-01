/**
 * Bounds how many uploads one member can run at once, so parallel posts cannot
 * buffer several files and hold every encode slot.
 */
const MAX_UPLOADS_PER_USER = 2;

// shortcut: counted in memory for this single-process server, move it to shared
// storage if the app ever runs more than one instance.
const inFlight = new Map<string, number>();

/** Runs an upload with one of the member's slots held, or answers 429 at the cap. */
export async function withUploadSlot(
  userId: string,
  upload: () => Promise<Response>,
): Promise<Response> {
  const active = inFlight.get(userId) ?? 0;
  if (active >= MAX_UPLOADS_PER_USER) {
    return Response.json(
      { error: "Another upload is still running. Try again in a moment." },
      { status: 429 },
    );
  }

  inFlight.set(userId, active + 1);
  try {
    return await upload();
  } finally {
    const left = (inFlight.get(userId) ?? 1) - 1;
    if (left > 0) inFlight.set(userId, left);
    else inFlight.delete(userId);
  }
}
