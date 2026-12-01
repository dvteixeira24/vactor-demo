import { getSqlite } from "@/db";
import { audioUsage, budgetError, claimAudio, failAudio, listAudioAttempts, publishAudio } from "@/db/audio-budget";
import { getSession } from "@/lib/session";
import { getOrCreateProfile } from "@/lib/profiles";

/**
 * Retries a failed upload attempt. The original bytes are still in R2 at the
 * attempt's key, so no re-upload is needed. Stage 2 replaces this with a
 * re-encode; until then the stored original is published as-is.
 */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ clipId: string }> },
) {
  const session = await getSession();
  if (!session) {
    return Response.json({ error: "You must be signed in." }, { status: 401 });
  }

  const { clipId } = await params;
  const sqlite = await getSqlite();
  const profile = await getOrCreateProfile(session.user.id, session.user.name);
  const attempt = (await listAudioAttempts(sqlite, profile.id)).find(
    (row) => row.id === clipId,
  );
  if (!attempt) {
    return Response.json({ error: "Upload not found." }, { status: 404 });
  }
  if (attempt.status !== "failed") {
    return Response.json({ error: "This upload can't be retried yet." }, { status: 409 });
  }

  const token = await claimAudio(sqlite, profile.id, clipId, "failed");
  if (!token) {
    const usage = await audioUsage(sqlite, profile.id);
    return Response.json(
      { error: budgetError(usage.remainingMs) },
      { status: 400 },
    );
  }

  let published = false;
  try {
    published = await publishAudio(sqlite, profile.id, clipId, token);
  } catch {
    published = false;
  }
  if (!published) {
    await failAudio(sqlite, profile.id, clipId, token, "Retry failed.");
    return Response.json({ error: "Retry failed. Try again." }, { status: 500 });
  }

  return Response.json({ id: clipId, status: "ready" });
}
