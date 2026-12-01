# Upload-time Image Processing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Re-encode every uploaded profile image server-side into a canonical medium-quality JPEG (512×512 photo, 1600×533 cover), with an interactive square/3:1 crop in the browser before upload.

**Architecture:** The browser crops the chosen file on a canvas and posts a JPEG; `POST /api/images` runs the bytes through one `sharp`-based `processImage()` that normalises orientation, size, format and quality, then stores the result under a `.jpg` key. The old key is deleted by the existing `setProfileImage` action.

**Tech Stack:** Next.js 16.3.8 App Router, React 19, Tailwind v4 + shadcn (radix-ui), `sharp`, `react-easy-crop`, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-01-upload-image-processing-design.md`

---

### Task 1: Dependencies and shared targets

**Files:**
- Modify: `package.json`, `pnpm-lock.yaml` (via pnpm)
- Modify: `src/lib/upload-limits.ts:42-49` (add targets, reuse `ImageKind`)

- [ ] **Step 1: Install the two dependencies**

```bash
pnpm add sharp react-easy-crop
```

Expected: `sharp` and `react-easy-crop` appear under `dependencies`.

- [ ] **Step 2: Add the targets to the client-safe constants module**

In `src/lib/upload-limits.ts`, above `imageKey`, add:

```ts
export type ImageKind = "avatar" | "cover";

/** Final stored size per upload kind. Used by the cropper's canvas and by sharp. */
export const IMAGE_TARGETS: Record<ImageKind, { width: number; height: number }> = {
  avatar: { width: 512, height: 512 },
  cover: { width: 1600, height: 533 },
};
```

Change `imageKey`'s `kind: "avatar" | "cover"` parameter to `kind: ImageKind` (no behaviour change).

- [ ] **Step 3: Typecheck**

Run: `pnpm exec tsc --noEmit`
Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add package.json pnpm-lock.yaml src/lib/upload-limits.ts
git commit -m "chore(images): add sharp, react-easy-crop and image targets"
```

---

### Task 2: `processImage` with tests

**Files:**
- Create: `src/lib/images.ts`
- Test: `src/lib/images.test.ts`

- [ ] **Step 1: Write the failing tests**

`src/lib/images.test.ts`:

```ts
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
    const out = await processImage(await rgba(1200, 900), "cover");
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
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm vitest run src/lib/images.test.ts`
Expected: FAIL — cannot resolve `./images`.

- [ ] **Step 3: Write the implementation**

`src/lib/images.ts`:

```ts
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
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm vitest run src/lib/images.test.ts`
Expected: PASS, 5 tests.

- [ ] **Step 5: Commit**

```bash
git add src/lib/images.ts src/lib/images.test.ts
git commit -m "feat(images): canonical jpeg processing with sharp"
```

---

### Task 3: Route stores the processed JPEG

**Files:**
- Modify: `src/app/api/images/route.ts:1-61`

- [ ] **Step 1: Replace the storage block**

In `src/app/api/images/route.ts`:

Change the imports to:

```ts
import { getSession } from "@/lib/session";
import { setProfileImage } from "@/app/actions/profile";
import {
  MAX_IMAGE_BYTES,
  imageKey,
  putObject,
  validateImage,
} from "@/lib/storage";
import { processImage } from "@/lib/images";

export const runtime = "nodejs";
```

(remove `extFromMime`; keep the list otherwise as-is)

Replace lines 50-52 (the `ext`, `key`, `putObject` trio) with:

```ts
  let jpeg: Buffer;
  try {
    jpeg = await processImage(Buffer.from(await file.arrayBuffer()), kind);
  } catch {
    return Response.json(
      { error: "That image couldn't be read. Try another file." },
      { status: 400 },
    );
  }

  const key = imageKey(session.user.id, kind, "jpg");
  await putObject(key, jpeg, "image/jpeg");
```

- [ ] **Step 2: Typecheck and lint the route**

Run: `pnpm exec tsc --noEmit`
Expected: no errors.

Run: `pnpm lint`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/app/api/images/route.ts
git commit -m "feat(images): always store the server-processed jpeg"
```

---

### Task 4: Dialog primitive

**Files:**
- Create: `src/components/ui/dialog.tsx`

- [ ] **Step 1: Create the component**

`src/components/ui/dialog.tsx` (mirrors `alert-dialog.tsx`, which already imports from the `radix-ui` umbrella package):

```tsx
"use client";

import * as React from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { XIcon } from "lucide-react";
import { cn } from "@/lib/utils";

function Dialog(props: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />;
}

function DialogContent({
  className,
  children,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content>) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay
        data-slot="dialog-overlay"
        className="fixed inset-0 z-50 bg-foreground/40"
      />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        className={cn(
          "fixed top-1/2 left-1/2 z-50 grid w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 gap-4 rounded-4xl bg-popover p-6 text-popover-foreground shadow-xl ring-1 ring-foreground/5 outline-none dark:ring-foreground/10",
          className,
        )}
        {...props}
      >
        {children}
        <DialogPrimitive.Close
          className="absolute top-4 right-4 rounded-full p-1 text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          aria-label="Close"
        >
          <XIcon className="size-4" />
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

function DialogHeader({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-1.5 pr-8", className)}
      {...props}
    />
  );
}

function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("font-heading text-lg font-medium", className)}
      {...props}
    />
  );
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

function DialogFooter({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "flex flex-col-reverse gap-2 sm:flex-row sm:justify-end",
        className,
      )}
      {...props}
    />
  );
}

const DialogClose = DialogPrimitive.Close;
const DialogTrigger = DialogPrimitive.Trigger;

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
};
```

- [ ] **Step 2: Typecheck**

Run: `pnpm exec tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/components/ui/dialog.tsx
git commit -m "feat(ui): add dialog primitive"
```

---

### Task 5: Crop dialog and upload flow

**Files:**
- Create: `src/components/profile/CropDialog.tsx`
- Modify: `src/components/profile/ImageUpload.tsx:1-105`

- [ ] **Step 1: Create the cropper**

`src/components/profile/CropDialog.tsx`:

```tsx
"use client";

import { useCallback, useEffect, useState } from "react";
import Cropper, { type Area } from "react-easy-crop";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { IMAGE_TARGETS, type ImageKind } from "@/lib/upload-limits";

const ASPECT: Record<ImageKind, number> = { avatar: 1, cover: 3 };

async function cropToJpeg(
  file: File,
  area: Area,
  size: { width: number; height: number },
): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(
    bitmap,
    area.x,
    area.y,
    area.width,
    area.height,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error("Could not encode the image")),
      "image/jpeg",
      0.9,
    ),
  );
}

export function CropDialog({
  file,
  kind,
  onOpenChange,
  onUploaded,
}: {
  file: File | null;
  kind: ImageKind;
  onOpenChange: (open: boolean) => void;
  onUploaded: (key: string) => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState<Area | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!file) return;
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    setArea(null);
    setError(null);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);

  const onCropComplete = useCallback((_area: Area, pixels: Area) => {
    setArea(pixels);
  }, []);

  async function save() {
    if (!file || !area) return;
    setBusy(true);
    setError(null);
    try {
      const blob = await cropToJpeg(file, area, IMAGE_TARGETS[kind]);
      const body = new FormData();
      body.set("kind", kind);
      body.set("file", new File([blob], "image.jpg", { type: "image/jpeg" }));
      const response = await fetch("/api/images", { method: "POST", body });
      const data = (await response.json().catch(() => ({}))) as {
        key?: string;
        error?: string;
      };
      if (!response.ok || !data.key) {
        setError(data.error ?? "Upload failed. Try again.");
        return;
      }
      onUploaded(data.key);
    } catch {
      setError("That image couldn't be opened. Try another file.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={file !== null} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {kind === "avatar" ? "Crop your photo" : "Crop your cover"}
          </DialogTitle>
          <DialogDescription>
            Drag to move, pinch or use the slider to zoom. Saved as a{" "}
            {IMAGE_TARGETS[kind].width} × {IMAGE_TARGETS[kind].height} JPEG.
          </DialogDescription>
        </DialogHeader>

        <div className="relative h-72 overflow-hidden rounded-2xl bg-muted">
          {url && (
            <Cropper
              image={url}
              crop={crop}
              zoom={zoom}
              aspect={ASPECT[kind]}
              onCropChange={setCrop}
              onZoomChange={setZoom}
              onCropComplete={onCropComplete}
              showGrid={false}
              objectFit="contain"
            />
          )}
        </div>

        <input
          type="range"
          min={1}
          max={3}
          step={0.01}
          value={zoom}
          onChange={(event) => setZoom(Number(event.target.value))}
          aria-label="Zoom"
          className="w-full accent-primary"
        />

        {error && <p className="text-xs text-destructive">{error}</p>}

        <DialogFooter>
          <Button
            variant="outline"
            type="button"
            onClick={() => {
              setCrop({ x: 0, y: 0 });
              setZoom(1);
            }}
            disabled={busy}
          >
            Reset
          </Button>
          <Button
            variant="outline"
            type="button"
            onClick={() => onOpenChange(false)}
            disabled={busy}
          >
            Cancel
          </Button>
          <Button type="button" onClick={save} disabled={busy || !area}>
            {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
```

- [ ] **Step 2: Rewrite `ImageUpload` to open the dialog**

Replace the whole of `src/components/profile/ImageUpload.tsx` with:

```tsx
"use client";

import { ImagePlus } from "lucide-react";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Avatar } from "@/components/profile/Avatar";
import { CropDialog } from "@/components/profile/CropDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { validateImage } from "@/lib/upload-limits";
import { cn } from "@/lib/utils";

export function ImageUpload({
  kind,
  name,
  currentUrl,
}: {
  kind: "avatar" | "cover";
  name: string;
  currentUrl?: string;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState(currentUrl);
  const [pending, setPending] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);

  function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const target = event.target;
    const file = target.files?.[0];
    target.value = "";
    if (!file) return;

    const check = validateImage({ type: file.type, size: file.size });
    if (!check.ok) {
      setError(check.error);
      return;
    }
    setError(null);
    setPending(file);
  }

  return (
    <div className="flex items-center gap-4">
      {kind === "avatar" ? (
        <Avatar name={name} src={url} size={72} />
      ) : (
        <div
          className={cn(
            "h-20 flex-1 rounded-4xl border border-border bg-accent bg-cover bg-center",
          )}
          style={url ? { backgroundImage: `url(${url})` } : undefined}
        />
      )}

      <div className="flex flex-col gap-1">
        <Button
          variant="outline"
          size="lg"
          type="button"
          onClick={() => inputRef.current?.click()}
        >
          <ImagePlus className="size-4" aria-hidden />
          {kind === "avatar" ? "Change photo" : "Change cover"}
        </Button>
        {error && <span className="text-xs text-destructive">{error}</span>}
        <Input
          ref={inputRef}
          type="file"
          accept="image/*"
          onChange={onFile}
          className="hidden"
        />
      </div>

      <CropDialog
        file={pending}
        kind={kind}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
        onUploaded={(key) => {
          setUrl(`/api/media/${key}`);
          setPending(null);
          router.refresh();
        }}
      />
    </div>
  );
}
```

- [ ] **Step 3: Typecheck and lint**

Run: `pnpm exec tsc --noEmit`
Expected: no errors.

Run: `pnpm lint`
Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add src/components/profile/CropDialog.tsx src/components/profile/ImageUpload.tsx
git commit -m "feat(profile): interactive crop before image upload"
```

---

### Task 6: Full verification

- [ ] **Step 1: Unit tests**

Run: `pnpm test`
Expected: PASS, including the 5 new `images` tests.

- [ ] **Step 2: Production build (proves sharp is traced into standalone output)**

Run: `pnpm build`
Expected: build succeeds. Then check the standalone output contains sharp:

```bash
Get-ChildItem -Recurse -Filter "sharp*" "D:\Code\vactor-image\.next\standalone\node_modules" | Select-Object -First 5 -ExpandProperty FullName
```

Expected: at least one `...\node_modules\sharp` path.

- [ ] **Step 3: Manual check in the dev server**

Run: `pnpm dev`, sign in, open `/dashboard/profile`, and for each of photo and cover:

- pick a file → the crop dialog opens with the right aspect
- drag + zoom → Save → preview updates and the old image is replaced
- the stored file under `data/media/avatars/<userId>/` is a `.jpg` at 512×512 (or 1600×533)

- [ ] **Step 4: Commit anything the build changed**

`next dev` rewrites `AGENTS.md` (the generated Next.js notice block). If `git status` shows it modified, commit it with the work; otherwise nothing to do.

---

## Self-review

- Spec coverage: targets (Task 1), sharp pipeline + white flatten + no upscale (Task 2), authoritative re-encode and `.jpg` key (Task 3), modal cropper (Tasks 4-5), error handling (Task 3 catch, Task 5 catch/keep-open), tests (Task 2), build risk (Task 6).
- No migration of existing keys: the route only affects new uploads; `getObject` still maps by extension.
- Types consistent: `ImageKind` is defined once in `upload-limits.ts` and used by `imageKey`, `processImage`, `CropDialog`.
