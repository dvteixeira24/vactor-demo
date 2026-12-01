# Upload-time image processing — design

Date: 2026-12-01
Status: approved

## Goal

Every image uploaded to the app is re-encoded server-side into a canonical, medium-quality JPEG at a sensible size, so stored files are predictable regardless of what the browser sent. Profile photo and profile cover uploads additionally get an interactive crop step (square for the photo, 3:1 for the cover).

Today these are the only two image uploads in the app (`src/components/profile/ImageUpload.tsx` → `POST /api/images`). The pipeline is written once in `src/lib/images.ts` so future upload types reuse it instead of growing their own resize code.

## Decisions

| Topic | Decision |
| --- | --- |
| Crop scope | Photo 1:1 and cover 3:1, both with the crop UI |
| Original upload | Discarded after processing; only the JPEG is stored |
| Transparency | Flattened onto white |
| Where processing happens | Browser canvas produces a WYSIWYG crop; server re-encodes with sharp (authoritative) |
| Crop UI layout | Modal dialog over the profile settings page (prototype A) |
| Photo target | 512 × 512, JPEG quality 82 |
| Cover target | 1600 × 533 (3:1), JPEG quality 82 |
| Existing stored images | Left as-is; no migration, still served by extension |

## Architecture

### Targets: `src/lib/upload-limits.ts` (existing, client-safe)

- `IMAGE_TARGETS: Record<"avatar" | "cover", { width: number; height: number }>` — 512×512 and 1600×533.
- Lives here, not in the sharp module, because the cropper uses it to size its canvas and this module is already the pure constants file both sides import.

### Server: `src/lib/images.ts` (new)

Server-only module importing `sharp` and the targets above.

- `processImage(input: Buffer, kind: "avatar" | "cover"): Promise<Buffer>`:
  - `.rotate()` — applies EXIF orientation, then metadata is dropped (sharp default).
  - `.resize(width, height, { fit: "cover", position: "centre", withoutEnlargement: true })` — normalises a forged non-square request to the target ratio; never invents resolution a small source does not have.
  - `.flatten({ background: "#ffffff" })` — alpha becomes white.
  - `.jpeg({ quality: 82, mozjpeg: true })`.

### API: `POST /api/images`

Contract is unchanged: session check, `Content-Length` guard, 5 MB limit, MIME whitelist, `kind` whitelist, `setProfileImage(kind, key)`. The only change is between `formData()` and `putObject`: buffer the file, run `processImage(file, kind)`, store the result under `imageKey(userId, kind, "jpg")` and `putObject(..., "image/jpeg")`.

Storing the processed bytes (not the client's) is what makes "all uploads are JPEG at these sizes" a rule rather than an honour system.

### Client

- `src/components/ui/dialog.tsx` (new) — shadcn Dialog built on the already-installed `radix-ui` package. The app has no dialog primitive today; only `alert-dialog` exists.
- `src/components/profile/CropDialog.tsx` (new) — `react-easy-crop` viewport, zoom slider, Reset, Cancel, Save.
  - `aspect` 1 for the photo, 3 for the cover.
  - Save draws the crop rectangle from the source image onto a canvas sized to the target (`IMAGE_TARGETS[kind]`), exports `image/jpeg` at quality 0.9, and posts that blob as `file`.
  - No network work happens until Save; the dialog works from a local object URL.
- `src/components/profile/ImageUpload.tsx` — after the existing `validateImage` check, store the file and open the dialog instead of uploading immediately. On success, set the preview to `/api/media/<key>` and `router.refresh()`, as today.

### Dependencies

- `sharp` (server; native prebuilt binaries)
- `react-easy-crop@6.2.5` (peer range accepts React 19)

## Data flow

```
select file → validateImage → object URL → CropDialog
  → Save: canvas crop → JPEG blob (q0.9)
  → POST /api/images (kind, file)
  → size/type checks → processImage (sharp: rotate, cover-resize, flatten, q82)
  → imageKey(userId, kind, "jpg") → putObject
  → setProfileImage(kind, key)  (deletes the previous object on success)
  → { key } → preview + router.refresh()
```

## Edge cases and error handling

- **File can't be decoded in the browser** — the dialog shows "That image couldn't be opened. Try another file." and offers only Cancel. No upload is attempted.
- **Upload fails** — the dialog stays open with the existing inline error text; Save can be retried.
- **Forged or bypassing request** — MIME is a string check, but sharp must successfully decode the bytes; anything that fails is rejected with 400 and nothing is stored. Output size, quality and format are always the server's.
- **Non-square or oversized input** — centre-cropped by `fit: "cover"`; `withoutEnlargement` keeps small sources at their real resolution instead of upscaling.
- **Animated GIF** — first frame, then JPEG.
- **Tiny source (< 512 px)** — stored smaller than target; the square ratio is preserved. The UI copy says "up to 512 × 512".
- **Old avatar/cover keys** — untouched; `/api/media` still infers `image/png` etc. from the extension.

## Testing

- `src/lib/images.test.ts` — build a 1200×900 RGBA PNG with sharp, run `processImage` for both kinds, assert: output is JPEG, exact target dimensions, and a corner pixel is white (alpha flattened).
- Existing `src/lib/storage.test.ts` / `upload-limits` tests keep passing; `imageKey` is called with `"jpg"` so no pure-module change there.
- No e2e for the cropper in this change; the manual check is the profile settings page in `pnpm dev`.

## Out of scope

- Multiple output sizes / thumbnails, AVIF/WebP output, CDN delivery.
- Image uploads for jobs, offers or clips — none exist yet.
- Reprocessing or migrating already-stored images.
- Re-opening the crop after saving (the original is discarded).
- Server-side cropping coordinates; the browser applies the crop, the server only enforces the canonical output.

## Risks

- `sharp` is a native dependency. Next 16 marks it external for server bundles, but the standalone Docker output must still include it — verify with a production build, not only `pnpm dev`.
- The cover band on the actor page is wider than 3:1 (~6:1 at 1440 px), so `bg-cover` trims top/bottom on large screens. 3:1 is a deliberate middle ground so the saved file is useful elsewhere too.
