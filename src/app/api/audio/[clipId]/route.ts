import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { demoClips, profiles } from "@/db/schema";
import { parseRange } from "@/lib/audio/format";
import { getSession } from "@/lib/session";
import { getObject } from "@/lib/storage";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ clipId: string }> },
) {
  const { clipId } = await params;

  const db = await getDb();
  const row = (
    await db
      .select({
        clip: demoClips,
        isPublished: profiles.isPublished,
        ownerId: profiles.userId,
      })
      .from(demoClips)
      .innerJoin(profiles, eq(demoClips.profileId, profiles.id))
      .where(
        and(eq(demoClips.id, clipId), eq(demoClips.status, "ready")),
      )
      .limit(1)
  )[0];

  if (!row) return new Response("Not found", { status: 404 });

  // Draft clips are only playable by their owner.
  if (!row.isPublished) {
    const session = await getSession();
    if (session?.user.id !== row.ownerId) {
      return new Response("Not found", { status: 404 });
    }
  }

  const clip = row.clip;
  const size = clip.fileSize;
  const parsed = parseRange(request.headers.get("range"), size);

  const baseHeaders = {
    "content-type": clip.mimeType,
    "accept-ranges": "bytes",
    "cache-control": row.isPublished
      ? "public, max-age=60"
      : "private, no-store",
    "x-content-type-options": "nosniff",
  };

  if (parsed === "invalid") {
    return new Response("Range Not Satisfiable", {
      status: 416,
      headers: { ...baseHeaders, "content-range": `bytes */${size}` },
    });
  }

  if (parsed === null) {
    const object = await getObject(clip.audioKey);
    if (!object) return new Response("Not found", { status: 404 });
    return new Response(object.body, {
      status: 200,
      headers: {
        ...baseHeaders,
        "content-length": String(object.size),
        etag: object.httpEtag,
      },
    });
  }

  const { start, end } = parsed;
  const object = await getObject(clip.audioKey, {
    offset: start,
    length: end - start + 1,
  });
  if (!object) return new Response("Not found", { status: 404 });

  return new Response(object.body, {
    status: 206,
    headers: {
      ...baseHeaders,
      "content-range": `bytes ${start}-${end}/${size}`,
      "content-length": String(end - start + 1),
      etag: object.httpEtag,
    },
  });
}
