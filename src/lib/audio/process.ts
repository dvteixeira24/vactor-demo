/**
 * Browser-only audio clean-up: RNNoise de-noising, a Tone.js offline render of
 * the gain/pan/compressor/limiter chain, and a WebCodecs Opus → WebM encode for
 * upload. Imported dynamically from the component so the normal upload path
 * stays light; RNNoise's WASM (~4.8 MB, inlined in its module) is itself lazy-
 * imported only when de-noising is first needed.
 */

import * as Tone from "tone";
import { ArrayBufferTarget, Muxer } from "webm-muxer";
import { downsamplePeaks } from "./peaks";
import {
  denoiseFrames,
  renderParams,
  type CleanupSettings,
} from "./process-settings";
import { PEAK_BUCKETS } from "@/lib/upload-limits";

const SAMPLE_RATE = 48_000;
const OPUS_BITRATE = 160_000;
/** Feed the encoder in chunks of this many frames to bound peak memory. */
const ENCODE_CHUNK_FRAMES = 96_000;

export type ProcessedAudio = {
  /** `audio/webm` (Opus) upload payload. */
  file: File;
  /** Preview waveform sampled from the rendered buffer. */
  peaks: number[];
};

/* -------------------------------- de-noising ------------------------------- */

// Cached per decoded buffer; a replaced file's buffer is garbage-collected.
const denoiseCache = new WeakMap<AudioBuffer, AudioBuffer>();

async function denoise(source: AudioBuffer): Promise<AudioBuffer> {
  const cached = denoiseCache.get(source);
  if (cached) return cached;

  const { Rnnoise } = await import("@shiguredo/rnnoise-wasm");
  const rnnoise = await Rnnoise.load();

  const output = new AudioBuffer({
    length: source.length,
    numberOfChannels: source.numberOfChannels,
    sampleRate: source.sampleRate,
  });
  for (let channel = 0; channel < source.numberOfChannels; channel += 1) {
    const state = rnnoise.createDenoiseState();
    try {
      const data = await denoiseFrames(
        source.getChannelData(channel),
        rnnoise.frameSize,
        (frame) => {
          state.processFrame(frame);
        },
      );
      output.copyToChannel(data, channel);
    } finally {
      state.destroy();
    }
  }
  denoiseCache.set(source, output);
  return output;
}

/* ---------------------------------- render --------------------------------- */

function renderChain(
  source: AudioBuffer,
  settings: CleanupSettings,
): Promise<Float32Array[]> {
  const params = renderParams(settings);
  const channels = settings.mono
    ? 1
    : Math.min(2, Math.max(1, source.numberOfChannels));

  return Tone.Offline(() => {
    const player = new Tone.Player(source);
    let tail: Tone.ToneAudioNode = player;

    if (params.gainDb !== 0) {
      const gain = new Tone.Gain(params.gainDb, "decibels");
      tail.connect(gain);
      tail = gain;
    }
    if (params.pan !== 0) {
      const panner = new Tone.Panner(params.pan);
      tail.connect(panner);
      tail = panner;
    }
    if (params.compressor) {
      const compressor = new Tone.Compressor(params.compressor);
      tail.connect(compressor);
      tail = compressor;
    }
    if (params.limiterDb !== null) {
      const limiter = new Tone.Limiter(params.limiterDb);
      tail.connect(limiter);
      tail = limiter;
    }

    tail.toDestination();
    player.start(0);
  }, source.duration, channels, SAMPLE_RATE).then((rendered) => {
    const result: Float32Array[] = [];
    for (let channel = 0; channel < rendered.numberOfChannels; channel += 1) {
      result.push(rendered.getChannelData(channel));
    }
    return result;
  });
}

/* ---------------------------------- encode --------------------------------- */

function encodeOpusWebm(channels: Float32Array[]): Promise<File> {
  return new Promise((resolve, reject) => {
    const muxer = new Muxer({
      target: new ArrayBufferTarget(),
      audio: {
        codec: "A_OPUS",
        sampleRate: SAMPLE_RATE,
        numberOfChannels: channels.length,
      },
    });

    const encoder = new AudioEncoder({
      output: (chunk, metadata) => muxer.addAudioChunk(chunk, metadata),
      error: (error) => {
        encoder.close();
        reject(error);
      },
    });
    encoder.configure({
      codec: "opus",
      sampleRate: SAMPLE_RATE,
      numberOfChannels: channels.length,
      bitrate: OPUS_BITRATE,
    });

    try {
      const totalFrames = channels[0].length;
      for (let offset = 0; offset < totalFrames; offset += ENCODE_CHUNK_FRAMES) {
        const frames = Math.min(ENCODE_CHUNK_FRAMES, totalFrames - offset);
        // Planar layout in a single buffer: each channel's samples contiguous.
        const data = new Float32Array(frames * channels.length);
        for (let c = 0; c < channels.length; c += 1) {
          data.set(channels[c].subarray(offset, offset + frames), c * frames);
        }
        const audioData = new AudioData({
          format: "f32-planar",
          sampleRate: SAMPLE_RATE,
          numberOfFrames: frames,
          numberOfChannels: channels.length,
          timestamp: Math.round((offset / SAMPLE_RATE) * 1_000_000),
          data,
        });
        encoder.encode(audioData);
        audioData.close();
      }
    } catch (error) {
      encoder.close();
      reject(error);
      return;
    }

    encoder
      .flush()
      .then(() => {
        muxer.finalize();
        encoder.close();
        resolve(
          new File([muxer.target.buffer], "processed.webm", {
            type: "audio/webm",
          }),
        );
      })
      .catch((error) => {
        encoder.close();
        reject(error);
      });
  });
}

/* --------------------------------- entrypoint ------------------------------ */

export async function processAudio(
  source: AudioBuffer,
  settings: CleanupSettings,
): Promise<ProcessedAudio> {
  const input = settings.noiseReduction ? await denoise(source) : source;
  const channels = await renderChain(input, settings);
  const file = await encodeOpusWebm(channels);
  return { file, peaks: downsamplePeaks(channels[0], PEAK_BUCKETS) };
}
