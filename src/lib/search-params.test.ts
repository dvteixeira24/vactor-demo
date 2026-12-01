import { describe, expect, it } from "vitest";
import { filterHref, one } from "./search-params";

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

describe("filterHref", () => {
  it("keeps the search and the category together", () => {
    expect(filterHref("/", { q: "warm", category: "Commercial" })).toBe(
      "/?q=warm&category=Commercial",
    );
  });

  it("drops params with no value and the bare question mark", () => {
    expect(filterHref("/", { q: undefined, category: "Commercial" })).toBe(
      "/?category=Commercial",
    );
    expect(filterHref("/", { q: undefined })).toBe("/");
  });
});
