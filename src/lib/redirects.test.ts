import { describe, expect, it } from "vitest";
import { safeCallbackUrl } from "./redirects";

describe("safeCallbackUrl", () => {
  it("keeps a local path", () => {
    expect(safeCallbackUrl("/dashboard/clips")).toBe("/dashboard/clips");
    expect(safeCallbackUrl("/jobs/abc?tab=1")).toBe("/jobs/abc?tab=1");
  });

  it("falls back for external, protocol-relative and empty values", () => {
    for (const value of [
      "https://evil.example",
      "//evil.example",
      "///evil.example",
      "/\\evil.example",
      "/\t/evil.example",
      "/\t//evil.example",
      "/\n//evil.example",
      "/\r//evil.example",
      "javascript:alert(1)",
      "dashboard",
      "",
      undefined,
      null,
    ]) {
      expect(safeCallbackUrl(value)).toBe("/dashboard");
    }
  });
});
