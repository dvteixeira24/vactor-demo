import { createReadStream } from "node:fs";
import { copyFile, mkdir, rename, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { MEDIA_DIR } from "./paths";
import { AUDIO_EXT, IMAGE_EXT } from "./upload-limits";

export * from "./upload-limits";

/* -------------------------------- files ---------------------------------- */

const CONTENT_TYPES: Record<string, string> = Object.fromEntries(
  [...Object.entries(IMAGE_EXT), ...Object.entries(AUDIO_EXT)].map(
    ([mime, ext]) => [ext, mime],
  ),
);

/** Maps a storage key to a path inside MEDIA_DIR, rejecting anything that escapes it. */
export function mediaPath(key: string): string {
  const parts = key.split("/");
  if (
    !key ||
    key.includes("\\") ||
    parts.some((part) => part === "" || part === "." || part === "..")
  ) {
    throw new Error(`Invalid media key: ${key}`);
  }
  const file = path.resolve(MEDIA_DIR, key);
  if (!file.startsWith(MEDIA_DIR + path.sep)) {
    throw new Error(`Invalid media key: ${key}`);
  }
  return file;
}

export type MediaObject = {
  body: ReadableStream;
  size: number;
  httpEtag: string;
  writeHttpMetadata(headers: Headers): void;
};

export async function putObject(
  key: string,
  body: ReadableStream | ArrayBuffer | ArrayBufferView | string | Blob,
  contentType: string,
): Promise<void> {
  const file = mediaPath(key);
  const bytes = Buffer.from(
    await new Response(body as BodyInit).arrayBuffer(),
  );
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, bytes);
  void contentType; // content type is inferred from the key's extension
}

/** Moves a finished temp file into the media tree without rewriting it. */
export async function putObjectFromFile(key: string, source: string): Promise<void> {
  const file = mediaPath(key);
  await mkdir(path.dirname(file), { recursive: true });
  try {
    await rename(source, file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EXDEV") throw error;
    await copyFile(source, file);
    await unlink(source);
  }
}

export async function deleteObject(key: string): Promise<void> {
  await unlink(mediaPath(key)).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
  });
}

/** True when the object exists on disk, without opening a read stream. */
export async function hasObject(key: string): Promise<boolean> {
  try {
    return (await stat(mediaPath(key))).isFile();
  } catch {
    return false;
  }
}

/** Fetch an object, optionally a byte range (for audio seeking). */
export async function getObject(
  key: string,
  range?: { offset: number; length: number },
): Promise<MediaObject | null> {
  let file: string;
  try {
    file = mediaPath(key);
  } catch {
    return null;
  }
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) return null;

  const ext = path.extname(file).slice(1).toLowerCase();
  const contentType = CONTENT_TYPES[ext] ?? "application/octet-stream";
  const etag = `"${info.size.toString(16)}-${Math.floor(info.mtimeMs).toString(16)}"`;
  const stream = range
    ? createReadStream(file, {
        start: range.offset,
        end: range.offset + range.length - 1,
      })
    : createReadStream(file);

  return {
    body: Readable.toWeb(stream) as ReadableStream,
    size: info.size,
    httpEtag: etag,
    writeHttpMetadata(headers) {
      headers.set("content-type", contentType);
      headers.set("content-length", String(info.size));
    },
  };
}
