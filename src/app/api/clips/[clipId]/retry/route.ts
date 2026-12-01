import { getSqlite } from "@/db";
import { audioUsage, budgetError, claimAudio, clipLimitError, deleteFailedAttempt, failAudio, listAudioAttempts, publishAudio } from "@/db/audio-budget";
import { getSession } from "@/lib/session";
import { getOrCreateProfile } from "@/lib/profiles";
import { hasObject } from "@/lib/storage";
import { MAX_CLIPS_PER_PROFILE } from "@/lib/upload-limits";

/**
 * Retries a failed upload attempt. The encoded file was moved into place before
 * the attempt was claimed, so no re-upload is needed unless that file is gone.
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

  // An attempt abandoned before its file landed must not publish a clip whose
  // audio key points at nothing: drop it and ask for a fresh upload.
  if (!(await hasObject(attempt.audioKey))) {
    await deleteFailedAttempt(sqlite, profile.id, clipId);
    return Response.json(
      { error: "The stored audio for this upload is gone. Upload the file again." },
      { status: 410 },
    );
  }

  const token = await claimAudio(sqlite, profile.id, clipId, "failed");
  if (!token) {
    const usage = await audioUsage(sqlite, profile.id);
    return Response.json(
      {
        error:
          // A replacement needs no free clip slot, so only a new clip can fail on the count.
          !attempt.replaceId &&
          usage.clipCount + usage.pendingCount >= MAX_CLIPS_PER_PROFILE
            ? clipLimitError()
            : budgetError(usage.remainingMs),
      },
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
