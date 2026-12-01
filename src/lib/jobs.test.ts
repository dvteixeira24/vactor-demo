import { describe, expect, it } from "vitest";
import { formatBudget, formatDeadline, isPastDeadline } from "./jobs";

const base = { currency: "USD", rateType: "fixed" as const };

describe("formatBudget", () => {
  it("formats a min–max range", () => {
    expect(formatBudget({ ...base, budgetMin: 500, budgetMax: 1500 })).toBe(
      "USD 500–1500",
    );
  });

  it("formats a minimum-only budget", () => {
    expect(formatBudget({ ...base, budgetMin: 500, budgetMax: null })).toBe(
      "From USD 500",
    );
  });

  it("formats a maximum-only budget", () => {
    expect(formatBudget({ ...base, budgetMin: null, budgetMax: 800 })).toBe(
      "Up to USD 800",
    );
  });

  it("falls back when no budget is set", () => {
    expect(formatBudget({ ...base, budgetMin: null, budgetMax: null })).toBe(
      "Budget TBD",
    );
  });
});

describe("formatDeadline", () => {
  it("formats a date-only value in UTC", () => {
    expect(formatDeadline("2026-12-21")).toBe("Dec 21, 2026");
  });

  it("returns the raw value when it cannot be parsed", () => {
    expect(formatDeadline("soon")).toBe("soon");
  });

  it("returns null for a missing deadline", () => {
    expect(formatDeadline(null)).toBeNull();
  });
});

describe("isPastDeadline", () => {
  const now = new Date("2026-11-30T12:00:00Z");

  it("accepts today and future dates", () => {
    expect(isPastDeadline("2026-11-30", now)).toBe(false);
    expect(isPastDeadline("2026-12-01", now)).toBe(false);
  });

  it("rejects yesterday", () => {
    expect(isPastDeadline("2026-11-29", now)).toBe(true);
  });

  it("ignores missing and non-ISO deadlines", () => {
    expect(isPastDeadline(null, now)).toBe(false);
    expect(isPastDeadline("soon", now)).toBe(false);
  });
});
