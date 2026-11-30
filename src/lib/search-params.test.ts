import { describe, expect, it } from "vitest";
import { one } from "./search-params";

describe("one", () => {
  it("returns a trimmed single value", () => {
    expect(one("  commercials ")).toBe("commercials");
  });

  it("ignores blank values, repeated params and arrays", () => {
    expect(one("   ")).toBeUndefined();
    expect(one("")).toBeUndefined();
    expect(one(undefined)).toBeUndefined();
    expect(one(["a", "b"])).toBeUndefined();
  });
});
