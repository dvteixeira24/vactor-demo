import { spawn } from "node:child_process";
import { mkdir, readdir, rm, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { DATA_DIR } from "@/lib/paths";
import { MAX_AUDIO_SECONDS, PEAK_BUCKETS, audioExtFromMime } from "@/lib/upload-limits";

/**
 * A 25 MB source lands at roughly 35 minutes of 96 kbps audio; libopus runs
 * far faster than realtime, and the PCM decode for peaks is the slow half.
 * Three minutes of wall clock leaves headroom on a small VPS while still
 * killing an encode that has wedged.
 */
export const ENCODE_TIMEOUT_MS = 3 * 60 * 1000;
export const MAX_CONCURRENT_ENCODES = 2;

const TEMP_DIR = path.join(DATA_DIR, "tmp");
const PEAKS_SAMPLE_RATE = 8000;

export class EncodeError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "EncodeError";
  }
}

/* --------------------------- concurrency limit ---------------------------- */

let active = 0;
const waiting: Array<() => void> = [];

export function activeEncodeCount() {
  return active;
}

/** Runs a task in one of the process-wide encode slots. */
export async function withEncodeSlot<T>(task: () => Promise<T>): Promise<T> {
  if (active < MAX_CONCURRENT_ENCODES) {
    active += 1;
  } else {
    // The releasing task hands its slot over, so `active` stays counted.
    await new Promise<void>((resolve) => waiting.push(resolve));
  }
  try {
    return await task();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else active -= 1;
  }
}

/* ------------------------------- processes -------------------------------- */

type RunOptions = {
  deadline: number;
  captureStdout?: boolean;
  onStdout?: (chunk: Buffer) => void;
};
type RunResult = { stdout: Buffer; stderr: string };

function timeoutError() {
  return new EncodeError("Audio processing timed out. Try a shorter clip.", 504);
}

function runProcess(command: string, args: string[], options: RunOptions): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const remaining = options.deadline - Date.now();
    if (remaining <= 0) {
      reject(timeoutError());
      return;
    }

    const child = spawn(command, args, {
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    const stdout: Buffer[] = [];
    let stderr = "";
    let settled = false;
    let timedOut = false;

    // Kill, then settle on "close" so the temp file is no longer held open
    // when the caller removes it.
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, remaining);

    function finish(settle: () => void) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      settle();
    }

    child.stdout.on("data", (chunk: Buffer) => {
      if (options.onStdout) options.onStdout(chunk);
      else if (options.captureStdout) stdout.push(chunk);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr = `${stderr}${chunk.toString()}`.slice(-2000);
    });
    child.on("error", () => {
      finish(() =>
        reject(new EncodeError("Audio processing is unavailable on this server.", 500)),
      );
    });
    child.on("close", (code) => {
      finish(() => {
        if (timedOut) {
          reject(timeoutError());
          return;
        }
        if (code === 0) {
          resolve({ stdout: Buffer.concat(stdout), stderr });
          return;
        }
        console.error(`${command} exited with ${code}: ${stderr}`);
        reject(new EncodeError("Couldn't process this audio file. Try a different file.", 422));
      });
    });
  });
}

/* --------------------------------- probing -------------------------------- */

type Probe = {
  durationSec: number;
  codec: string;
  format: string;
  /** Samples ffmpeg will emit at PEAKS_SAMPLE_RATE, from the stream ticks. */
  decodedSamples: number;
};

async function probe(file: string, deadline: number): Promise<Probe> {
  const { stdout } = await runProcess(
    process.env.FFPROBE_PATH ?? "ffprobe",
    [
      "-v", "error",
      "-show_entries",
      "format=duration,format_name:stream=codec_name,codec_type,duration_ts,initial_padding,sample_rate",
      "-of", "json",
      file,
    ],
    { deadline, captureStdout: true },
  );

  let parsed: {
    format?: { duration?: string; format_name?: string };
    streams?: Array<{
      codec_name?: string;
      codec_type?: string;
      duration_ts?: number | string;
      initial_padding?: number | string;
      sample_rate?: number | string;
    }>;
  };
  try {
    parsed = JSON.parse(stdout.toString());
  } catch {
    throw new EncodeError("Couldn't read the encoded audio. Try a different file.", 422);
  }

  const durationSec = Number(parsed.format?.duration);
  const audio = parsed.streams?.find((stream) => stream.codec_type === "audio");
  if (!Number.isFinite(durationSec) || durationSec <= 0 || !audio?.codec_name) {
    throw new EncodeError("Couldn't read the encoded audio. Try a different file.", 422);
  }

  // Ogg duration includes Opus pre-skip; ffmpeg trims it when decoding.
  const streamSamples =
    Number(audio.duration_ts ?? 0) - Number(audio.initial_padding ?? 0);
  const sourceRate = Number(audio.sample_rate ?? 0);
  const decodedSamples =
    streamSamples > 0 && sourceRate > 0
      ? Math.floor((streamSamples * PEAKS_SAMPLE_RATE) / sourceRate)
      : Math.round(durationSec * PEAKS_SAMPLE_RATE);

  return {
    durationSec,
    codec: audio.codec_name,
    format: parsed.format?.format_name ?? "",
    decodedSamples,
  };
}

/**
 * Streams decoded PCM and keeps only the running maximum per bucket, so memory
 * is O(PEAK_BUCKETS) however long the clip is. Bucket edges are the same
 * `floor(i * total / count)` blocks `downsamplePeaks` uses, with `total` taken
 * from the ffprobe duration.
 */
async function decodePeaks(
  file: string,
  totalSamples: number,
  deadline: number,
): Promise<number[]> {
  const count = Math.min(PEAK_BUCKETS, Math.max(1, totalSamples));
  const peaks = new Float64Array(count);
  const edge = (index: number) => Math.floor((index * totalSamples) / count);

  let bucket = 0;
  let nextEdge = edge(1);
  let sampleIndex = 0;
  let carry = Buffer.alloc(0);

  await runProcess(
    process.env.FFMPEG_PATH ?? "ffmpeg",
    [
      "-v", "error",
      "-i", file,
      "-map", "0:a:0",
      "-ac", "1",
      "-ar", String(PEAKS_SAMPLE_RATE),
      "-f", "f32le",
      "pipe:1",
    ],
    {
      deadline,
      onStdout: (chunk) => {
        const buffer = carry.length > 0 ? Buffer.concat([carry, chunk]) : chunk;
        const usable = buffer.length - (buffer.length % 4);
        for (let offset = 0; offset < usable; offset += 4) {
          const value = Math.abs(buffer.readFloatLE(offset));
          while (bucket < count - 1 && sampleIndex >= nextEdge) {
            bucket += 1;
            nextEdge = edge(bucket + 1);
          }
          if (value > peaks[bucket]) peaks[bucket] = value;
          sampleIndex += 1;
        }
        carry =
          usable < buffer.length ? Buffer.from(buffer.subarray(usable)) : Buffer.alloc(0);
      },
    },
  );

  return Array.from(peaks, (value) => Math.round(value * 1000) / 1000);
}

/* --------------------------------- encoding -------------------------------- */

export type EncodedAudio = {
  /** Temp file inside DATA_DIR/tmp; the caller moves or removes it. */
  path: string;
  durationSec: number;
  peaks: number[];
  fileSize: number;
};

/** Removes temp files abandoned by a crashed encode. */
async function sweepStaleTempFiles() {
  const names = await readdir(TEMP_DIR).catch(() => [] as string[]);
  const cutoff = Date.now() - ENCODE_TIMEOUT_MS;
  await Promise.all(
    names.map(async (name) => {
      const file = path.join(TEMP_DIR, name);
      const info = await stat(file).catch(() => null);
      if (info?.isFile() && info.mtimeMs < cutoff) {
        await rm(file, { force: true }).catch(() => undefined);
      }
    }),
  );
}

/**
 * Encodes any accepted upload to Ogg Opus (96 kbps, source channel count) and
 * measures the stored file itself: ffprobe duration and PCM peaks.
 */
export async function encodeAudio(input: {
  bytes: Uint8Array;
  sourceMime: string;
  timeoutMs?: number;
}): Promise<EncodedAudio> {
  const deadline = Date.now() + (input.timeoutMs ?? ENCODE_TIMEOUT_MS);

  return withEncodeSlot(async () => {
    await mkdir(TEMP_DIR, { recursive: true });
    await sweepStaleTempFiles();

    const id = crypto.randomUUID();
    const sourceFile = path.join(TEMP_DIR, `${id}.${audioExtFromMime(input.sourceMime) ?? "bin"}`);
    const outputFile = path.join(TEMP_DIR, `${id}.ogg`);

    try {
      await writeFile(sourceFile, input.bytes);

      await runProcess(
        process.env.FFMPEG_PATH ?? "ffmpeg",
        [
          "-v", "error",
          "-y",
          "-i", sourceFile,
          "-vn",
          "-map", "0:a:0",
          "-c:a", "libopus",
          "-b:a", "96k",
          "-f", "ogg",
          outputFile,
        ],
        { deadline },
      );

      const probeResult = await probe(outputFile, deadline);
      if (probeResult.codec !== "opus" || !probeResult.format.includes("ogg")) {
        throw new EncodeError("The encoder did not produce Ogg Opus.", 500);
      }
      if (probeResult.durationSec > MAX_AUDIO_SECONDS) {
        throw new EncodeError(
          `This clip is ${Math.round(probeResult.durationSec)} seconds long; the limit is 3 hours.`,
          400,
        );
      }

      const [peaks, info] = await Promise.all([
        decodePeaks(outputFile, probeResult.decodedSamples, deadline),
        stat(outputFile),
      ]);

      await unlink(sourceFile).catch(() => undefined);
      return {
        path: outputFile,
        durationSec: probeResult.durationSec,
        peaks,
        fileSize: info.size,
      };
    } catch (error) {
      await rm(sourceFile, { force: true }).catch(() => undefined);
      await rm(outputFile, { force: true }).catch(() => undefined);
      throw error;
    }
  });
}
