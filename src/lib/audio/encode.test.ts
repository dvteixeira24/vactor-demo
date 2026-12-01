import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type Database from "better-sqlite3";
import { audioUsage, reserveAudio } from "@/db/audio-budget";
import { openDatabase, runMigrations } from "@/db/migrate";
import { createSqlite, type Sqlite } from "@/db/sqlite";
import { DATA_DIR, MEDIA_DIR } from "@/lib/paths";
import { mediaPath } from "@/lib/storage";
import { EncodeError, activeEncodeCount, encodeAudio, withEncodeSlot } from "./encode";
import { downsamplePeaks } from "./peaks";
import { storeClipUpload } from "./store";

/**
 * Only a missing binary skips these tests. Any other spawn or probe failure is
 * a broken environment and must fail with its real error instead of hiding the
 * whole suite behind a skip.
 */
function toolAvailable(command: string) {
  const result = spawnSync(command, ["-version"], { encoding: "utf8" });
  if (result.error) {
    if ((result.error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw new Error(`Could not run ${command} -version: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(
      `${command} -version exited with ${result.status ?? result.signal}: ${result.stderr}`,
    );
  }
  return true;
}

const hasFfmpeg = toolAvailable("ffmpeg") && toolAvailable("ffprobe");

if (!hasFfmpeg) {
  console.warn(
    "ffmpeg/ffprobe not found — skipping audio encoding tests. They run in the Docker image, which installs ffmpeg.",
  );
}

const TEMP_DIR = path.join(DATA_DIR, "tmp");
let sqlite: Database.Database;
let db: Sqlite;
let toneDir: string;

function run(command: string, args: string[]) {
  const result = spawnSync(command, args, { encoding: "utf8" });
  if (result.error) {
    throw new Error(`${command} ${args[0]} could not start: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args[0]} exited with ${result.status ?? result.signal}: ${result.stderr}`,
    );
  }
  return result.stdout;
}

async function makeTone(seconds: number): Promise<string> {
  const file = path.join(toneDir, `tone-${seconds}-${crypto.randomUUID()}.wav`);
  run("ffmpeg", [
    "-v", "error", "-y",
    "-f", "lavfi",
    "-i", `sine=frequency=440:duration=${seconds}`,
    "-ac", "2", "-ar", "48000",
    "-c:a", "pcm_s16le",
    file,
  ]);
  return file;
}

/** Fully buffers the decoded PCM; only used on short clips in tests. */
function bufferedPeaks(file: string): number[] {
  const result = spawnSync(
    "ffmpeg",
    ["-v", "error", "-i", file, "-map", "0:a:0", "-ac", "1", "-ar", "8000", "-f", "f32le", "pipe:1"],
    { maxBuffer: 16 * 1024 * 1024 },
  );
  if (result.error) {
    throw new Error(`ffmpeg decode could not start: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(
      `ffmpeg decode exited with ${result.status ?? result.signal}: ${result.stderr}`,
    );
  }
  const data = result.stdout;
  const samples = new Float32Array(data.buffer, data.byteOffset, Math.floor(data.length / 4));
  return downsamplePeaks(samples, 1000);
}

function probe(file: string) {
  return JSON.parse(
    run("ffprobe", [
      "-v", "error",
      "-show_entries", "format=duration,format_name,bit_rate:stream=codec_name,channels",
      "-of", "json",
      file,
    ]),
  ) as {
    format: { duration: string; format_name: string; bit_rate?: string };
    streams: Array<{ codec_name: string; channels: number }>;
  };
}

async function makeProfile(id: string) {
  await db.batch([
    db.prepare("INSERT INTO user (id,name,email) VALUES (?,?,?)").bind(id, id, `${id}@example.test`),
    db.prepare("INSERT INTO profiles (id,user_id,handle,display_name) VALUES (?,?,?,?)").bind(id, id, id, id),
  ]);
}

function uploadMeta(id: string) {
  return { title: id, description: null, category: "Commercial", tags: [] };
}

async function mediaFiles() {
  return (await readdir(MEDIA_DIR, { recursive: true }).catch(() => [] as string[]))
    .map(String)
    .sort();
}

describe.skipIf(!hasFfmpeg)("audio encoding with ffmpeg", () => {
  beforeAll(async () => {
    sqlite = openDatabase(":memory:");
    runMigrations(sqlite);
    db = createSqlite(sqlite);
    toneDir = await mkdtemp(path.join(tmpdir(), "vactor-tones-"));
  });

  afterAll(async () => {
    sqlite.close();
    await rm(toneDir, { recursive: true, force: true });
    await rm(path.join(MEDIA_DIR, "clips"), { recursive: true, force: true });
    await rm(TEMP_DIR, { recursive: true, force: true });
  });

  it("stores Ogg Opus at ~96 kbps with a measured duration, 1000 peaks and duration_verified", async () => {
    const wav = await makeTone(2);
    const bytes = await readFile(wav);

    const encoded = await encodeAudio({ bytes, sourceMime: "audio/wav" });
    const info = probe(encoded.path);

    expect(path.extname(encoded.path)).toBe(".ogg");
    expect(info.format.format_name).toContain("ogg");
    expect(info.streams[0].codec_name).toBe("opus");
    expect(info.streams[0].channels).toBe(2);
    expect(Math.abs(encoded.durationSec - 2)).toBeLessThanOrEqual(0.1);

    const kbps = (encoded.fileSize * 8) / encoded.durationSec / 1000;
    expect(kbps).toBeGreaterThan(64);
    expect(kbps).toBeLessThan(140);

    expect(encoded.peaks).toHaveLength(1000);
    expect(Math.max(...encoded.peaks)).toBeGreaterThan(0.1);
    expect(Math.min(...encoded.peaks)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...encoded.peaks)).toBeLessThanOrEqual(1);
    // Streaming buckets must equal the buffered helper's output.
    expect(encoded.peaks).toEqual(bufferedPeaks(encoded.path));

    await rm(encoded.path, { force: true });

    await makeProfile("encode-user");
    const result = await storeClipUpload({
      sqlite: db,
      profileId: "encode-user",
      userId: "encode-user",
      replaceId: null,
      file: { bytes, mime: "audio/wav" },
      meta: uploadMeta("Measured clip"),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const row = await db
      .prepare(
        `SELECT mime_type, duration_sec, duration_verified, file_size, peaks, audio_key
         FROM demo_clips WHERE id = ?`,
      )
      .bind(result.id)
      .first<{
        mime_type: string;
        duration_sec: number;
        duration_verified: number;
        file_size: number;
        peaks: string;
        audio_key: string;
      }>();

    expect(row?.mime_type).toBe("audio/ogg");
    expect(row?.duration_verified).toBe(1);
    expect(Math.abs((row?.duration_sec ?? 0) - 2)).toBeLessThanOrEqual(0.1);
    expect(row?.file_size).toBe(result.fileSize);
    expect(JSON.parse(row!.peaks)).toHaveLength(1000);

    const stored = await readFile(mediaPath(row!.audio_key));
    expect(stored.subarray(0, 4).toString()).toBe("OggS");

    // Budget comes from the measured duration, not the browser's 2.000.
    const usage = await audioUsage(db, "encode-user");
    expect(usage.storedMs).toBe(Math.ceil((row?.duration_sec ?? 0) * 1000));
    expect(usage.reservedMs).toBe(0);
    expect(await db.prepare("SELECT COUNT(*) AS n FROM clip_audio_attempts").first("n")).toBe(0);
  });

  it("rejects an over-budget encode and leaves no file and no reservation", async () => {
    await makeProfile("budget-user");
    await db
      .prepare(
        `INSERT INTO demo_clips
         (id, profile_id, title, category, audio_key, mime_type, duration_sec, status, duration_verified)
         VALUES ('big', 'budget-user', 'Big', 'Commercial', 'big.wav', 'audio/wav', 10799, 'ready', 1)`,
      )
      .run();

    const wav = await makeTone(2);
    const tempBefore = await readdir(TEMP_DIR).catch(() => [] as string[]);
    const mediaBefore = await mediaFiles();

    const result = await storeClipUpload({
      sqlite: db,
      profileId: "budget-user",
      userId: "budget-user",
      replaceId: null,
      file: { bytes: await readFile(wav), mime: "audio/wav" },
      meta: uploadMeta("Over budget"),
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.status).toBe(400);
    expect(result.error).toBe("This would exceed the 3-hour audio limit. 1 seconds remaining.");

    expect(await db.prepare("SELECT COUNT(*) AS n FROM clip_audio_attempts").first("n")).toBe(0);
    expect((await audioUsage(db, "budget-user")).reservedMs).toBe(0);
    expect((await audioUsage(db, "budget-user")).clipCount).toBe(1);

    const tempAfter = await readdir(TEMP_DIR).catch(() => [] as string[]);
    expect(tempAfter.filter((name) => !tempBefore.includes(name))).toEqual([]);
    expect(await mediaFiles()).toEqual(mediaBefore);
  });

  it("names the clip limit when a pending upload already fills the last slot", async () => {
    await makeProfile("slot-race");
    const insert = db.prepare(
      `INSERT INTO demo_clips
       (id, profile_id, title, category, audio_key, mime_type, duration_sec, status, duration_verified)
       VALUES (?, 'slot-race', ?, 'Commercial', ?, 'audio/wav', 1, 'ready', 1)`,
    );
    for (let i = 0; i < 19; i += 1) {
      await insert.bind(`slot-race-${i}`, `Clip ${i}`, `slot-race-${i}.wav`).run();
    }
    // Another upload reserved the twentieth slot between the check and the insert.
    expect(
      await reserveAudio(db, {
        id: "slot-race-pending",
        profileId: "slot-race",
        replaceId: null,
        title: "Pending",
        description: null,
        category: "Commercial",
        tags: [],
        audioKey: "clips/slot-race/pending.ogg",
        mimeType: "audio/ogg",
        durationSec: 1,
        fileSize: 100,
        peaks: [],
        durationVerified: false,
      }),
    ).toBe(true);

    const result = await storeClipUpload({
      sqlite: db,
      profileId: "slot-race",
      userId: "slot-race",
      replaceId: null,
      file: { bytes: await readFile(await makeTone(2)), mime: "audio/wav" },
      meta: uploadMeta("Blocked clip"),
    });

    expect(result).toEqual({
      ok: false,
      status: 400,
      error: "You can have at most 20 clips.",
    });
  });

  it("rejects undecodable bytes with a clear 422", async () => {
    await expect(
      encodeAudio({ bytes: Buffer.from("definitely not audio"), sourceMime: "audio/wav" }),
    ).rejects.toMatchObject({ status: 422 } satisfies Partial<EncodeError>);
  });

  it("runs at most two encodes at once", async () => {
    const started: number[] = [];
    const gates: Array<() => void> = [];
    let running = 0;
    let peak = 0;
    const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

    const tasks = Array.from({ length: 5 }, (_, index) =>
      withEncodeSlot(async () => {
        running += 1;
        peak = Math.max(peak, running);
        started.push(index);
        await new Promise<void>((resolve) => gates.push(resolve));
        running -= 1;
        return index;
      }),
    );

    await tick();
    expect(started).toHaveLength(2);
    expect(activeEncodeCount()).toBe(2);

    while (started.length < 5) {
      gates.shift()?.();
      await tick();
    }
    while (gates.length > 0) {
      gates.shift()?.();
      await tick();
    }
    await Promise.all(tasks);

    expect(peak).toBe(2);
    expect(activeEncodeCount()).toBe(0);
  });

  it("keeps peak memory flat for a 30-minute input", { timeout: 240_000 }, async () => {
    const file = path.join(toneDir, "long.mp3");
    run("ffmpeg", [
      "-v", "error", "-y",
      "-f", "lavfi",
      "-i", "sine=frequency=220:duration=1800",
      "-ac", "1", "-ar", "8000",
      "-c:a", "libmp3lame", "-b:a", "16k",
      file,
    ]);
    const bytes = await readFile(file);

    const baseline = process.memoryUsage().arrayBuffers;
    let peak = baseline;
    const sampler = setInterval(() => {
      peak = Math.max(peak, process.memoryUsage().arrayBuffers);
    }, 20);

    try {
      const encoded = await encodeAudio({ bytes, sourceMime: "audio/mpeg" });
      expect(encoded.durationSec).toBeGreaterThan(1790);
      expect(encoded.peaks).toHaveLength(1000);
      await rm(encoded.path, { force: true });
    } finally {
      clearInterval(sampler);
    }

    const growthMb = (peak - baseline) / (1024 * 1024);
    // Buffering the decoded PCM would add ~57 MB (plus a concat copy).
    expect(growthMb).toBeLessThan(40);
  });

  it("kills an encode past the wall-clock limit and leaves no temp file or reservation", async () => {
    const wav = await makeTone(120);
    const before = await readdir(TEMP_DIR).catch(() => [] as string[]);
    const attemptsBefore = await db
      .prepare("SELECT COUNT(*) AS n FROM clip_audio_attempts")
      .first("n");

    await expect(
      encodeAudio({ bytes: await readFile(wav), sourceMime: "audio/wav", timeoutMs: 100 }),
    ).rejects.toMatchObject({ status: 504 } satisfies Partial<EncodeError>);

    const after = await readdir(TEMP_DIR).catch(() => [] as string[]);
    expect(after.filter((name) => !before.includes(name))).toEqual([]);
    expect(await db.prepare("SELECT COUNT(*) AS n FROM clip_audio_attempts").first("n")).toBe(
      attemptsBefore,
    );
  });
});
