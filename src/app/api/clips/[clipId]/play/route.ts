import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { clipPlays, demoClips } from "@/db/schema";
import { getSession } from "@/lib/session";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ clipId: string }> },
) {
  // Only signed-in plays count, and each user counts at most once per clip.
  // This keeps the public endpoint from being an unbounded write loop.
  const session = await getSession();
  if (!session) {
    return new Response("Unauthorized", { status: 401 });
  }

  const { clipId } = await params;
  const db = await getDb();

  const clip = (
    await db
      .select({ id: demoClips.id })
      .from(demoClips)
      .where(eq(demoClips.id, clipId))
      .limit(1)
  )[0];
  if (!clip) return new Response("Not found", { status: 404 });

  // Read first so repeats never take D1's write path. The trigger on the
  // insert bumps play_count atomically with the new clip_plays row.
  const existing = await db
    .select({ clipId: clipPlays.clipId })
    .from(clipPlays)
    .where(
      and(eq(clipPlays.clipId, clipId), eq(clipPlays.userId, session.user.id)),
    )
    .limit(1);

  if (existing.length === 0) {
    await db
      .insert(clipPlays)
      .values({ clipId, userId: session.user.id })
      .onConflictDoNothing();
  }

  return Response.json({ ok: true });
}
