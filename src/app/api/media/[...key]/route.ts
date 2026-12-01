import { eq, or } from "drizzle-orm";
import { getDb } from "@/db";
import { profiles } from "@/db/schema";
import { getSession } from "@/lib/session";
import { getObject } from "@/lib/storage";

// Only public image namespaces are served; clip audio goes through /api/audio.
const ALLOWED_PREFIXES = ["avatars/", "covers/"];

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ key: string[] }> },
) {
  const { key } = await params;

  let objectKey: string;
  try {
    objectKey = key.map(decodeURIComponent).join("/");
  } catch {
    return new Response("Bad request", { status: 400 });
  }

  if (
    objectKey.includes("..") ||
    !ALLOWED_PREFIXES.some((prefix) => objectKey.startsWith(prefix))
  ) {
    return new Response("Not found", { status: 404 });
  }

  // One profile lookup per image request; avatar_key/cover_key are unindexed,
  // which is fine at current profile counts.
  const db = await getDb();
  const [owner] = await db
    .select({
      userId: profiles.userId,
      isPublished: profiles.isPublished,
    })
    .from(profiles)
    .where(or(eq(profiles.avatarKey, objectKey), eq(profiles.coverKey, objectKey)))
    .limit(1);
  if (!owner) return new Response("Not found", { status: 404 });

  const headers = new Headers();
  if (owner.isPublished) {
    headers.set("cache-control", "public, max-age=31536000, immutable");
  } else {
    const session = await getSession();
    if (session?.user.id !== owner.userId) {
      return new Response("Not found", { status: 404 });
    }
    headers.set("cache-control", "private, no-store");
    headers.set("vary", "Cookie");
  }

  // Open the file only after the caller is allowed to read it: an unauthorized
  // request must not leave an unread stream (and its open descriptor) behind.
  const object = await getObject(objectKey);
  if (!object) return new Response("Not found", { status: 404 });

  object.writeHttpMetadata(headers);
  headers.set("etag", object.httpEtag);
  headers.set("x-content-type-options", "nosniff");

  return new Response(object.body, { headers });
}
