import { describe, expect, it } from "vitest";
import { exceedsAudioBudget } from "./upload-limits";

describe("exceedsAudioBudget", () => {
  it("allows what fits, plus half a second of rounding slack", () => {
    expect(exceedsAudioBudget(600, 600)).toBe(false);
    expect(exceedsAudioBudget(600.5, 600)).toBe(false);
    expect(exceedsAudioBudget(600.6, 600)).toBe(true);
    expect(exceedsAudioBudget(1, 0)).toBe(true);
  });
});
