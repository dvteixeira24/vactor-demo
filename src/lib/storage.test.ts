import { describe, expect, it } from "vitest";
import {
  extFromMime,
  getObject,
  hasObject,
  imageKey,
  putObject,
  validateAudio,
  validateImage,
} from "./storage";

describe("media keys", () => {
  it("refuses keys that escape the media directory", async () => {
    await expect(putObject("../evil.png", "x", "image/png")).rejects.toThrow(
      "Invalid media key",
    );
    await expect(putObject("avatars/../../evil.png", "x", "image/png")).rejects.toThrow(
      "Invalid media key",
    );
    await expect(getObject("avatars\\..\\evil.png")).resolves.toBeNull();
  });
});

describe("hasObject", () => {
  it("reports a stored file and a missing or invalid key", async () => {
    await putObject("avatars/storage-test/a.png", "x", "image/png");
    await expect(hasObject("avatars/storage-test/a.png")).resolves.toBe(true);
    await expect(hasObject("avatars/storage-test/missing.png")).resolves.toBe(false);
    await expect(hasObject("../evil.png")).resolves.toBe(false);
  });
});

describe("imageKey", () => {
  it("namespaces avatars by user with an extension", () => {
    expect(imageKey("user-1", "avatar", "png")).toMatch(
      /^avatars\/user-1\/[0-9a-f-]+\.png$/,
    );
  });

  it("namespaces covers", () => {
    expect(imageKey("u", "cover", "jpg")).toMatch(/^covers\/u\//);
  });
});

describe("extFromMime", () => {
  it("maps common image types", () => {
    expect(extFromMime("image/png")).toBe("png");
    expect(extFromMime("image/jpeg")).toBe("jpg");
  });

  it("returns null for unsupported types", () => {
    expect(extFromMime("application/pdf")).toBeNull();
  });
});

describe("validateImage", () => {
  it("accepts a small PNG", () => {
    expect(validateImage({ type: "image/png", size: 1000 }).ok).toBe(true);
  });

  it("rejects files over 5 MB", () => {
    expect(validateImage({ type: "image/png", size: 6 * 1024 * 1024 }).ok).toBe(
      false,
    );
  });

  it("rejects unsupported types", () => {
    expect(validateImage({ type: "application/pdf", size: 10 }).ok).toBe(false);
  });

  it("rejects an empty file", () => {
    expect(validateImage({ type: "image/png", size: 0 }).ok).toBe(false);
  });
});

describe("validateAudio", () => {
  it("accepts an MP3 under the cap", () => {
    expect(validateAudio({ type: "audio/mpeg", size: 5_000_000 }).ok).toBe(true);
  });

  it("rejects files over 25 MB", () => {
    expect(
      validateAudio({ type: "audio/mpeg", size: 26 * 1024 * 1024 }).ok,
    ).toBe(false);
  });

  it("rejects non-audio types", () => {
    expect(validateAudio({ type: "video/mp4", size: 100 }).ok).toBe(false);
  });

  it("rejects an empty file", () => {
    expect(validateAudio({ type: "audio/mpeg", size: 0 }).ok).toBe(false);
  });
});
