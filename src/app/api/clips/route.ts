import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { getSqlite, getDb } from "@/db";
import { demoClips } from "@/db/schema";
import { expireAudioAttempts } from "@/db/audio-budget";
import { getSession } from "@/lib/session";
import { getOrCreateProfile } from "@/lib/profiles";
import { clipSchema } from "@/lib/validators/clip";
import { MAX_AUDIO_BYTES, validateAudio } from "@/lib/storage";
import { storeClipUpload } from "@/lib/audio/store";
import { withUploadSlot } from "@/lib/upload-concurrency";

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

  return withUploadSlot(session.user.id, () =>
    uploadClip(request, session.user.id, session.user.name),
  );
}

async function uploadClip(request: Request, userId: string, userName: string): Promise<Response> {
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
  });
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid clip details." },
      { status: 400 },
    );
  }

  const db = await getDb();
  const sqlite = await getSqlite();
  const profile = await getOrCreateProfile(userId, userName);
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

  const result = await storeClipUpload({
    sqlite,
    profileId: profile.id,
    userId,
    replaceId,
    file: { bytes: Buffer.from(await file.arrayBuffer()), mime: file.type },
    meta: {
      title: parsed.data.title,
      description: parsed.data.description || null,
      category: parsed.data.category,
      tags: parsed.data.tags,
    },
  });
  if (!result.ok) {
    return Response.json({ error: result.error }, { status: result.status });
  }

  revalidatePath("/dashboard/clips");
  revalidatePath("/dashboard");
  revalidatePath("/");
  revalidatePath("/actors");
  revalidatePath(`/actors/${profile.handle}`);

  return Response.json(
    {
      id: result.id,
      status: "ready",
      durationSec: result.durationSec,
      durationVerified: result.durationVerified,
    },
    { status: 201 },
  );
}
