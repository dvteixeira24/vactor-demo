import sharp from "sharp";
import { IMAGE_TARGETS, type ImageKind } from "./upload-limits";

const JPEG_QUALITY = 82;

/**
 * Canonicalise an uploaded image: upright, exact target size (never upscaled),
 * alpha flattened onto white, JPEG at a fixed quality. Throws if the bytes are
 * not a decodable image.
 */
export async function processImage(
  input: Buffer,
  kind: ImageKind,
): Promise<Buffer> {
  const { width, height } = IMAGE_TARGETS[kind];
  return sharp(input)
    .rotate()
    .resize(width, height, {
      fit: "cover",
      position: "centre",
      withoutEnlargement: true,
    })
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: JPEG_QUALITY, mozjpeg: true })
    .toBuffer();
}
