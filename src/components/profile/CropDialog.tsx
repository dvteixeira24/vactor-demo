"use client";

import { useCallback, useState } from "react";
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
  url,
  kind,
  onOpenChange,
  onUploaded,
}: {
  file: File | null;
  url: string | null;
  kind: ImageKind;
  onOpenChange: (open: boolean) => void;
  onUploaded: (key: string) => void;
}) {
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState<Area | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
