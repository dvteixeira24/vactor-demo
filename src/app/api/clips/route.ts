import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { getSqlite, getDb } from "@/db";
import { demoClips } from "@/db/schema";
import {
  audioUsage,
  budgetError,
  claimAudio,
  deleteAudioAttempt,
  expireAudioAttempts,
  failAudio,
  publishAudio,
  reserveAudio,
} from "@/db/audio-budget";
import { getSession } from "@/lib/session";
import { getOrCreateProfile } from "@/lib/profiles";
import { clipSchema } from "@/lib/validators/clip";
import {
  MAX_AUDIO_BYTES,
  audioExtFromMime,
  clipAudioKey,
  deleteObject,
  putObject,
  validateAudio,
} from "@/lib/storage";

function jsonField<T>(value: FormDataEntryValue | null, fallback: T): T {
  if (typeof value !== "string" || value === "") return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) {
    return Response.json({ error: "You must be signed in." }, { status: 401 });
  }

  // Require a declared size: a chunked body would otherwise be buffered in
  // full before the file-size check. The browser upload form always sends it.
  const rawLength = request.headers.get("content-length");
  const contentLength = Number(rawLength);
  if (!rawLength || !Number.isFinite(contentLength) || contentLength <= 0) {
    return Response.json(
      { error: "Content-Length is required." },
      { status: 411 },
    );
  }
  if (contentLength > MAX_AUDIO_BYTES + 64 * 1024) {
    return Response.json(
      { error: "Clip must be 25 MB or smaller" },
      { status: 413 },
    );
  }

  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return Response.json({ error: "No audio file provided." }, { status: 400 });
  }

  const fileCheck = validateAudio({ type: file.type, size: file.size });
  if (!fileCheck.ok) {
    return Response.json({ error: fileCheck.error }, { status: 400 });
  }

  const parsed = clipSchema.safeParse({
    title: form.get("title") ?? "",
    description: form.get("description") ?? "",
    category: form.get("category") ?? "",
    tags: jsonField<string[]>(form.get("tags"), []),
    durationSec: form.get("durationSec") ?? "",
    peaks: jsonField<number[]>(form.get("peaks"), []),
  });
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid clip details." },
      { status: 400 },
    );
  }
  if (!(parsed.data.durationSec > 0)) {
    return Response.json(
      { error: "Couldn't read the audio duration. Try another file." },
      { status: 400 },
    );
  }

  const db = await getDb();
  const sqlite = await getSqlite();
  const profile = await getOrCreateProfile(session.user.id, session.user.name);
  await expireAudioAttempts(sqlite, profile.id);

  // Replacement is optional; only a ready clip owned by the caller qualifies.
  const rawReplaceId = form.get("replaceClipId");
  const replaceId = typeof rawReplaceId === "string" && rawReplaceId ? rawReplaceId : null;
  if (replaceId) {
    const owned = await db
      .select({ id: demoClips.id })
      .from(demoClips)
      .where(
        and(
          eq(demoClips.id, replaceId),
          eq(demoClips.profileId, profile.id),
          eq(demoClips.status, "ready"),
        ),
      )
      .limit(1);
    if (!owned[0]) {
      return Response.json({ error: "Clip to replace not found." }, { status: 404 });
    }
  }

  const usage = await audioUsage(sqlite, profile.id);
  if (usage.overageMs > 0 && !replaceId) {
    return Response.json(
      {
        error: `Your clips use ${Math.round(usage.overageMs / 1000)} seconds more than the 3-hour limit. Delete a clip or replace a long one before uploading.`,
      },
      { status: 400 },
    );
  }

  const clipId = crypto.randomUUID();
  const ext = audioExtFromMime(file.type)!;
  const key = clipAudioKey(session.user.id, clipId, ext);

  const reserved = await reserveAudio(sqlite, {
    id: clipId,
    profileId: profile.id,
    replaceId,
    title: parsed.data.title,
    description: parsed.data.description || null,
    category: parsed.data.category,
    tags: parsed.data.tags,
    audioKey: key,
    mimeType: file.type,
    durationSec: parsed.data.durationSec,
    fileSize: file.size,
    peaks: parsed.data.peaks,
  });
  if (!reserved) {
    const now = await audioUsage(sqlite, profile.id);
    return Response.json(
      {
        error:
          now.overageMs > 0
            ? `You're ${Math.round(now.overageMs / 1000)} seconds over the 3-hour limit. Delete or shorten a clip to continue.`
            : now.clipCount >= 20
              ? "You can have at most 20 clips."
              : budgetError(now.remainingMs),
      },
      { status: 400 },
    );
  }

  try {
    await putObject(key, await file.arrayBuffer(), file.type);
  } catch {
    await deleteAudioAttempt(sqlite, profile.id, clipId);
    await deleteObject(key).catch(() => undefined);
    return Response.json({ error: "Upload failed. Try again." }, { status: 502 });
  }

  const token = await claimAudio(sqlite, profile.id, clipId, "staged");
  if (!token) {
    await deleteAudioAttempt(sqlite, profile.id, clipId);
    await deleteObject(key).catch(() => undefined);
    return Response.json(
      { error: "The upload reservation expired. Try again." },
      { status: 409 },
    );
  }

  let published = false;
  try {
    published = await publishAudio(sqlite, profile.id, clipId, token);
  } catch {
    published = false;
  }
  if (!published) {
    // Keep the staged original so the failed attempt can be retried.
    await failAudio(sqlite, profile.id, clipId, token, "Couldn't save the clip.");
    return Response.json(
      { error: "Couldn't save the clip. Retry from your clips page." },
      { status: 500 },
    );
  }

  revalidatePath("/dashboard/clips");
  revalidatePath("/dashboard");
  revalidatePath("/");
  revalidatePath("/actors");
  revalidatePath(`/actors/${profile.handle}`);

  return Response.json(
    { id: replaceId ?? clipId, status: "ready", durationVerified: false },
    { status: 201 },
  );
}
