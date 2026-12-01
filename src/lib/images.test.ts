import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { processImage } from "./images";

function rgba(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .png()
    .toBuffer();
}

describe("processImage", () => {
  it("writes a 512 square jpeg for an avatar", async () => {
    const out = await processImage(await rgba(1200, 900), "avatar");
    const meta = await sharp(out).metadata();
    expect(meta.format).toBe("jpeg");
    expect(meta.width).toBe(512);
    expect(meta.height).toBe(512);
  });

  it("writes a 1600x533 jpeg for a cover", async () => {
    const out = await processImage(await rgba(2400, 900), "cover");
    const meta = await sharp(out).metadata();
    expect(meta.format).toBe("jpeg");
    expect(meta.width).toBe(1600);
    expect(meta.height).toBe(533);
  });

  it("flattens transparency onto white", async () => {
    const out = await processImage(await rgba(300, 300), "avatar");
    const { data, info } = await sharp(out)
      .raw()
      .toBuffer({ resolveWithObject: true });
    // Top-left pixel, RGB; JPEG artifacts keep it near but not exactly 255.
    expect(info.channels).toBe(3);
    expect(data[0]).toBeGreaterThan(250);
    expect(data[1]).toBeGreaterThan(250);
    expect(data[2]).toBeGreaterThan(250);
  });

  it("does not upscale a source smaller than the target", async () => {
    const out = await processImage(await rgba(100, 100), "avatar");
    const meta = await sharp(out).metadata();
    expect(meta.width).toBe(100);
    expect(meta.height).toBe(100);
  });

  it("rejects bytes that are not an image", async () => {
    await expect(
      processImage(Buffer.from("not an image"), "avatar"),
    ).rejects.toThrow();
  });
});
