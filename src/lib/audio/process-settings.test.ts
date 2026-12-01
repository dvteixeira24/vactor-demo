import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS,
  MIN_BALANCE,
  MAX_BALANCE,
  MAX_VOLUME_DB,
  MIN_VOLUME_DB,
  chainNodes,
  clampSettings,
  denoiseFrames,
  panValue,
} from "./process-settings";

describe("clampSettings", () => {
  it("returns defaults for an empty input", () => {
    expect(clampSettings({})).toEqual(DEFAULT_SETTINGS);
  });

  it("clamps volume to whole dB within −24…+12", () => {
    expect(clampSettings({ volumeDb: 99 }).volumeDb).toBe(MAX_VOLUME_DB);
    expect(clampSettings({ volumeDb: -99 }).volumeDb).toBe(MIN_VOLUME_DB);
    expect(clampSettings({ volumeDb: 3.6 }).volumeDb).toBe(4);
  });

  it("clamps balance to whole steps within −100…+100", () => {
    expect(clampSettings({ balance: 500 }).balance).toBe(MAX_BALANCE);
    expect(clampSettings({ balance: -500 }).balance).toBe(MIN_BALANCE);
    expect(clampSettings({ balance: -30.4 }).balance).toBe(-30);
  });

  it("keeps booleans as given, defaulting to their defaults", () => {
    expect(clampSettings({ mono: true }).mono).toBe(true);
    expect(clampSettings({ noiseReduction: false }).noiseReduction).toBe(false);
    expect(clampSettings({ compression: false }).compression).toBe(false);
    expect(clampSettings({ limiting: false }).limiting).toBe(false);
  });
});

describe("chainNodes", () => {
  it("enables compressor and limiter but no gain/panner at defaults", () => {
    expect(chainNodes(DEFAULT_SETTINGS)).toEqual({
      gain: false,
      panner: false,
      compressor: true,
      limiter: true,
    });
  });

  it("adds the gain node for a non-zero volume", () => {
    expect(chainNodes({ ...DEFAULT_SETTINGS, volumeDb: 6 }).gain).toBe(true);
    expect(chainNodes({ ...DEFAULT_SETTINGS, volumeDb: -12 }).gain).toBe(true);
  });

  it("adds the panner for a non-zero balance on a stereo source", () => {
    expect(chainNodes({ ...DEFAULT_SETTINGS, balance: 40 }).panner).toBe(true);
  });

  it("drops the panner when mono-only is on, even with a balance", () => {
    expect(
      chainNodes({ ...DEFAULT_SETTINGS, balance: 40, mono: true }).panner,
    ).toBe(false);
  });
});

describe("panValue", () => {
  it("maps the slider range onto the pan range", () => {
    expect(panValue(0)).toBe(0);
    expect(panValue(100)).toBe(1);
    expect(panValue(-100)).toBe(-1);
    expect(panValue(30)).toBeCloseTo(0.3);
  });
});

describe("denoiseFrames", () => {
  const identity = () => {
    /* no-op: already 16-bit scaled */
  };

  it("returns an empty array for empty input", () => {
    expect(denoiseFrames(new Float32Array(0), 480, identity)).toEqual(
      new Float32Array(0),
    );
  });

  it("reproduces the input through an identity frame processor", () => {
    const input = new Float32Array([0.5, -0.25, 0.1, 0.75]);
    const output = denoiseFrames(input, 480, identity);
    expect(output.length).toBe(4);
    for (let i = 0; i < 4; i += 1) {
      expect(output[i]).toBeCloseTo(input[i], 5);
    }
  });

  it("zero-pads a partial final frame without leaking padding into the output", () => {
    // 3 frames of 2 samples, the last holding a single sample.
    const input = new Float32Array([0.5, 0.5, 0.5, 0.5, 0.25]);
    const seen: number[] = [];
    const output = denoiseFrames(input, 2, (frame) => {
      seen.push(frame[1]); // the padded slot of the last frame
    });
    expect(seen[2]).toBe(0);
    expect(output.length).toBe(5);
  });

  it("applies a halving processor per frame (16-bit scaling round-trips)", () => {
    const input = new Float32Array([0.8, 0.6, 0.4]);
    const output = denoiseFrames(input, 2, (frame) => {
      frame[0] /= 2;
      frame[1] /= 2;
    });
    expect(output[0]).toBeCloseTo(0.4, 5);
    expect(output[1]).toBeCloseTo(0.3, 5);
    expect(output[2]).toBeCloseTo(0.2, 5);
  });
});
