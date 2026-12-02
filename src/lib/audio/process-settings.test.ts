import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS,
  chainNodes,
  denoiseFrames,
  panValue,
  renderParams,
} from "./process-settings";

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

describe("renderParams", () => {
  it("passes volume through as dB so the gain node scales logarithmically", () => {
    expect(renderParams({ ...DEFAULT_SETTINGS, volumeDb: 6 }).gainDb).toBe(6);
    expect(renderParams({ ...DEFAULT_SETTINGS, volumeDb: -24 }).gainDb).toBe(-24);
    expect(renderParams(DEFAULT_SETTINGS).gainDb).toBe(0);
  });

  it("omits the panner at centre or on a mono source", () => {
    expect(renderParams(DEFAULT_SETTINGS).pan).toBe(0);
    expect(renderParams({ ...DEFAULT_SETTINGS, balance: 50, mono: true }).pan).toBe(0);
    expect(renderParams({ ...DEFAULT_SETTINGS, balance: 50 }).pan).toBeCloseTo(0.5);
  });

  it("includes the compressor and limiter by default, and drops them on toggle", () => {
    expect(renderParams(DEFAULT_SETTINGS).compressor).toEqual({
      threshold: -24,
      ratio: 4,
      knee: 20,
      attack: 0.01,
      release: 0.25,
    });
    expect(renderParams(DEFAULT_SETTINGS).limiterDb).toBe(-1);
    expect(renderParams({ ...DEFAULT_SETTINGS, compression: false }).compressor).toBeNull();
    expect(renderParams({ ...DEFAULT_SETTINGS, limiting: false }).limiterDb).toBeNull();
  });
});

describe("denoiseFrames", () => {
  const identity = () => {
    /* no-op: already 16-bit scaled */
  };

  it("returns an empty array for empty input", async () => {
    expect(await denoiseFrames(new Float32Array(0), 480, identity)).toEqual(
      new Float32Array(0),
    );
  });

  it("reproduces the input through an identity frame processor", async () => {
    const input = new Float32Array([0.5, -0.25, 0.1, 0.75]);
    const output = await denoiseFrames(input, 480, identity);
    expect(output.length).toBe(4);
    for (let i = 0; i < 4; i += 1) {
      expect(output[i]).toBeCloseTo(input[i], 5);
    }
  });

  it("zero-pads a partial final frame without leaking padding into the output", async () => {
    // 3 frames of 2 samples, the last holding a single sample.
    const input = new Float32Array([0.5, 0.5, 0.5, 0.5, 0.25]);
    const seen: number[] = [];
    const output = await denoiseFrames(input, 2, (frame) => {
      seen.push(frame[1]); // the padded slot of the last frame
    });
    expect(seen[2]).toBe(0);
    expect(output.length).toBe(5);
  });

  it("applies a halving processor per frame (16-bit scaling round-trips)", async () => {
    const input = new Float32Array([0.8, 0.6, 0.4]);
    const output = await denoiseFrames(input, 2, (frame) => {
      frame[0] /= 2;
      frame[1] /= 2;
    });
    expect(output[0]).toBeCloseTo(0.4, 5);
    expect(output[1]).toBeCloseTo(0.3, 5);
    expect(output[2]).toBeCloseTo(0.2, 5);
  });

  it("yields to the event loop so the page can repaint", async () => {
    let ticked = false;
    setTimeout(() => {
      ticked = true;
    }, 0);
    // Each frame burns past the 20 ms slice budget, forcing a yield.
    const slow = () => {
      const until = performance.now() + 25;
      while (performance.now() < until) {
        // Busy work standing in for one RNNoise frame.
      }
    };
    await denoiseFrames(new Float32Array(480 * 2), 480, slow);
    expect(ticked).toBe(true);
  });
});
