import { getSession } from "@/lib/session";
import { setProfileImage } from "@/app/actions/profile";
import { withUploadSlot } from "@/lib/upload-concurrency";
import {
  MAX_IMAGE_BYTES,
  imageKey,
  putObject,
  validateImage,
} from "@/lib/storage";
import { processImage } from "@/lib/images";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) {
    return Response.json({ error: "You must be signed in." }, { status: 401 });
  }

  return withUploadSlot(session.user.id, () => uploadImage(request, session.user.id));
}

async function uploadImage(request: Request, userId: string): Promise<Response> {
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
  if (contentLength > MAX_IMAGE_BYTES + 64 * 1024) {
    return Response.json(
      { error: "Image must be 5 MB or smaller" },
      { status: 413 },
    );
  }

  const form = await request.formData();
  const kind = form.get("kind");
  const file = form.get("file");

  if (kind !== "avatar" && kind !== "cover") {
    return Response.json({ error: "Invalid image kind." }, { status: 400 });
  }
  if (!(file instanceof File)) {
    return Response.json({ error: "No file provided." }, { status: 400 });
  }

  const check = validateImage({ type: file.type, size: file.size });
  if (!check.ok) {
    return Response.json({ error: check.error }, { status: 400 });
  }

  let jpeg: Buffer;
  try {
    jpeg = await processImage(Buffer.from(await file.arrayBuffer()), kind);
  } catch {
    return Response.json(
      { error: "That image couldn't be read. Try another file." },
      { status: 400 },
    );
  }

  const key = imageKey(userId, kind, "jpg");
  await putObject(key, jpeg, "image/jpeg");

  const result = await setProfileImage(kind, key);
  if (!result.ok) {
    // Contention from parallel uploads; the client can retry.
    return Response.json({ error: result.error }, { status: 409 });
  }

  return Response.json({ key });
}
