import { revalidatePath } from "next/cache";
import { eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { demoClips } from "@/db/schema";
import { getSession } from "@/lib/session";
import { getOrCreateProfile } from "@/lib/profiles";
import { clipSchema } from "@/lib/validators/clip";
import {
  MAX_AUDIO_BYTES,
  MAX_CLIPS_PER_PROFILE,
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

  const db = await getDb();
  const profile = await getOrCreateProfile(session.user.id, session.user.name);

  // Cheap pre-check so an at-cap upload does not pay for an R2 PUT/DELETE.
  // The insert below is still the atomic guard.
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)` })
    .from(demoClips)
    .where(eq(demoClips.profileId, profile.id));
  if (Number(count) >= MAX_CLIPS_PER_PROFILE) {
    return Response.json(
      { error: `You can have at most ${MAX_CLIPS_PER_PROFILE} clips.` },
      { status: 400 },
    );
  }

  const clipId = crypto.randomUUID();
  const ext = audioExtFromMime(file.type)!;
  const key = clipAudioKey(session.user.id, clipId, ext);
  const data = parsed.data;

  await putObject(key, await file.arrayBuffer(), file.type);

  // One statement so two parallel uploads cannot both pass a count check.
  let changes = 0;
  try {
    const result = await db.run(sql`
      INSERT INTO demo_clips
        (id, profile_id, title, description, category, tags, audio_key,
         mime_type, duration_sec, file_size, peaks, status)
      SELECT
        ${clipId}, ${profile.id}, ${data.title}, ${data.description || null},
        ${data.category}, ${JSON.stringify(data.tags)}, ${key}, ${file.type},
        ${data.durationSec}, ${file.size}, ${JSON.stringify(data.peaks)}, 'ready'
      WHERE (
        SELECT count(*) FROM demo_clips WHERE profile_id = ${profile.id}
      ) < ${MAX_CLIPS_PER_PROFILE}
    `);
    changes = result.meta?.changes ?? 0;
  } catch (error) {
    await deleteObject(key).catch(() => undefined);
    throw error;
  }

  if (changes === 0) {
    await deleteObject(key).catch(() => undefined);
    return Response.json(
      { error: `You can have at most ${MAX_CLIPS_PER_PROFILE} clips.` },
      { status: 400 },
    );
  }

  revalidatePath("/dashboard/clips");
  revalidatePath("/dashboard");
  revalidatePath("/");
  revalidatePath("/actors");
  revalidatePath(`/actors/${profile.handle}`);

  return Response.json({ id: clipId }, { status: 201 });
}
