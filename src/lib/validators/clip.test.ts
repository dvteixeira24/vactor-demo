import { describe, expect, it } from "vitest";
import { clipSchema } from "./clip";

describe("clipSchema", () => {
  it("accepts a valid clip", () => {
    const r = clipSchema.safeParse({
      title: "Commercial demo",
      category: "Commercial",
      tags: ["warm"],
    });
    expect(r.success).toBe(true);
  });

  it("rejects an unknown category", () => {
    const r = clipSchema.safeParse({
      title: "Demo",
      category: "Nonsense",
    });
    expect(r.success).toBe(false);
  });

  it("rejects a blank title", () => {
    const r = clipSchema.safeParse({
      title: "   ",
      category: "Commercial",
    });
    expect(r.success).toBe(false);
  });

  it("rejects an overlong tag", () => {
    const r = clipSchema.safeParse({
      title: "Demo",
      category: "Commercial",
      tags: ["x".repeat(41)],
    });
    expect(r.success).toBe(false);
  });

  it("drops browser-measured duration and peaks", () => {
    const r = clipSchema.parse({
      title: "Demo",
      category: "Commercial",
      durationSec: 12,
      peaks: [0, 1],
    });
    expect(r).not.toHaveProperty("durationSec");
    expect(r).not.toHaveProperty("peaks");
  });
});
