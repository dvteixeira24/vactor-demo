import { describe, expect, it } from "vitest";
import { jobSchema, jobUpdateSchema } from "./job";

const valid = {
  title: "Narrator for a brand spot",
  description:
    "A warm thirty-second read for a national brand campaign, English US.",
  category: "Commercial",
  budgetMin: "250",
  budgetMax: "600",
  rateType: "fixed",
  currency: "USD",
  locationType: "remote",
  deadline: "2999-01-01",
  tags: "Warm, Conversational",
};

describe("jobSchema", () => {
  it("accepts a complete job and coerces the numbers", () => {
    const result = jobSchema.parse(valid);
    expect(result.budgetMin).toBe(250);
    expect(result.budgetMax).toBe(600);
    expect(result.tags).toEqual(["Warm", "Conversational"]);
    expect(result.deadline).toBe("2999-01-01");
  });

  it("treats blank budgets, tags and deadline as empty", () => {
    const result = jobSchema.parse({
      ...valid,
      budgetMin: "",
      budgetMax: "",
      deadline: "",
      tags: "",
    });
    expect(result.budgetMin).toBeUndefined();
    expect(result.budgetMax).toBeUndefined();
    expect(result.deadline).toBeNull();
    expect(result.tags).toEqual([]);
  });

  it("rejects a deadline in the past", () => {
    const result = jobSchema.safeParse({ ...valid, deadline: "2000-01-01" });
    expect(result.success).toBe(false);
  });

  it("rejects a budget range where the minimum exceeds the maximum", () => {
    const result = jobSchema.safeParse({
      ...valid,
      budgetMin: "900",
      budgetMax: "100",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.path[0] === "budgetMax"))
        .toBe(true);
    }
  });

  it("rejects a category outside the taxonomy", () => {
    const result = jobSchema.safeParse({ ...valid, category: "Podcasting" });
    expect(result.success).toBe(false);
  });

  it("rejects a short description", () => {
    const result = jobSchema.safeParse({ ...valid, description: "Too short" });
    expect(result.success).toBe(false);
  });
});

describe("jobUpdateSchema", () => {
  it("accepts the stored past deadline on an edit", () => {
    const result = jobUpdateSchema.safeParse({
      ...valid,
      deadline: "2000-01-01",
    });
    expect(result.success).toBe(true);
  });

  it("still rejects a malformed deadline", () => {
    const result = jobUpdateSchema.safeParse({ ...valid, deadline: "soon" });
    expect(result.success).toBe(false);
  });
});
