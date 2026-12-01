/**
 * Upload-time audio clean-up: settings types, defaults, clamping and the pure
 * DSP helpers. No browser, Tone or RNNoise imports, so this module is unit
 * tested in Node and safely imported from the component.
 */

export type CleanupSettings = {
  noiseReduction: boolean;
  compression: boolean;
  limiting: boolean;
  /** −24…+12 dB, whole-dB steps. */
  volumeDb: number;
  /** −100 (full left) … +100 (full right), centre 0. */
  balance: number;
  mono: boolean;
};

export const MIN_VOLUME_DB = -24;
export const MAX_VOLUME_DB = 12;
export const MIN_BALANCE = -100;
export const MAX_BALANCE = 100;
/** Limiter ceiling for the master limiter, in dBFS. */
export const LIMITER_CEILING_DB = -1;
/** Longer clips are uploaded unprocessed; chunked rendering is the upgrade path. */
export const MAX_CLEANUP_SECONDS = 10 * 60;

export const DEFAULT_SETTINGS: CleanupSettings = {
  noiseReduction: true,
  compression: true,
  limiting: true,
  volumeDb: 0,
  balance: 0,
  mono: false,
};

function clampInt(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)));
}

/** Coerces a partial settings object into a valid, in-range settings value. */
export function clampSettings(input: Partial<CleanupSettings>): CleanupSettings {
  return {
    noiseReduction: input.noiseReduction ?? DEFAULT_SETTINGS.noiseReduction,
    compression: input.compression ?? DEFAULT_SETTINGS.compression,
    limiting: input.limiting ?? DEFAULT_SETTINGS.limiting,
    volumeDb: clampInt(
      input.volumeDb ?? DEFAULT_SETTINGS.volumeDb,
      MIN_VOLUME_DB,
      MAX_VOLUME_DB,
    ),
    balance: clampInt(
      input.balance ?? DEFAULT_SETTINGS.balance,
      MIN_BALANCE,
      MAX_BALANCE,
    ),
    mono: input.mono ?? DEFAULT_SETTINGS.mono,
  };
}

/** Which nodes the render chain needs for the given settings. */
export type ChainNodes = {
  gain: boolean;
  panner: boolean;
  compressor: boolean;
  limiter: boolean;
};

export function chainNodes(settings: CleanupSettings): ChainNodes {
  return {
    gain: settings.volumeDb !== 0,
    // Balance only applies to a stereo render; mono downmixes instead.
    panner: !settings.mono && settings.balance !== 0,
    compressor: settings.compression,
    limiter: settings.limiting,
  };
}

/** Maps the −100…+100 balance slider to a −1…+1 stereo pan value. */
export function panValue(balance: number): number {
  return balance / 100;
}

export type CompressorParams = {
  threshold: number;
  ratio: number;
  knee: number;
  attack: number;
  release: number;
};

export const COMPRESSOR: CompressorParams = {
  threshold: -24,
  ratio: 4,
  knee: 20,
  attack: 0.01,
  release: 0.25,
};

export type RenderParams = {
  /** Gain in dB; 0 means the node is omitted. */
  gainDb: number;
  /** Stereo pan −1…+1; 0 (centre or mono) means the node is omitted. */
  pan: number;
  compressor: CompressorParams | null;
  /** Limiter ceiling in dBFS; null means the node is omitted. */
  limiterDb: number | null;
};

/** Concrete parameters for the render chain nodes. Pure, so unit-tested. */
export function renderParams(settings: CleanupSettings): RenderParams {
  const nodes = chainNodes(settings);
  return {
    gainDb: settings.volumeDb,
    pan: nodes.panner ? panValue(settings.balance) : 0,
    compressor: nodes.compressor ? COMPRESSOR : null,
    limiterDb: nodes.limiter ? LIMITER_CEILING_DB : null,
  };
}

/**
 * Runs `processFrame` over fixed-size frames of `channel`, zero-padding the
 * final partial frame. RNNoise operates on 16-bit range, so each frame is
 * scaled up by 32768 before processing and back down after; samples past the
 * source length are dropped from the result. `processFrame` receives a fresh
 * frame of exactly `frameSize` samples and may modify it in place.
 */
export function denoiseFrames(
  channel: Float32Array,
  frameSize: number,
  processFrame: (frame: Float32Array) => void,
): Float32Array<ArrayBuffer> {
  const length = channel.length;
  if (length === 0 || frameSize <= 0) return new Float32Array(0);

  const output = new Float32Array(length);
  const frame = new Float32Array(frameSize);
  for (let offset = 0; offset < length; offset += frameSize) {
    const remaining = Math.min(frameSize, length - offset);
    frame.set(channel.subarray(offset, offset + remaining));
    if (remaining < frameSize) frame.fill(0, remaining);
    for (let i = 0; i < frameSize; i += 1) frame[i] *= 32768;
    processFrame(frame);
    for (let i = 0; i < remaining; i += 1) {
      output[offset + i] = frame[i] / 32768;
    }
  }
  return output;
}
