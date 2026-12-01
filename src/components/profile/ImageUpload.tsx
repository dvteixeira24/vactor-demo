"use client";

import { ImagePlus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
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
  const [pendingUrl, setPendingUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Revoke the pending object URL when it changes or the component unmounts.
  useEffect(() => {
    if (!pendingUrl) return;
    return () => URL.revokeObjectURL(pendingUrl);
  }, [pendingUrl]);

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
    setPendingUrl(URL.createObjectURL(file));
    setPending(file);
  }

  function closeDialog() {
    setPending(null);
    setPendingUrl(null);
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
        key={pendingUrl ?? "closed"}
        file={pending}
        url={pendingUrl}
        kind={kind}
        onOpenChange={(open) => {
          if (!open) closeDialog();
        }}
        onUploaded={(key) => {
          setUrl(`/api/media/${key}`);
          closeDialog();
          router.refresh();
        }}
      />
    </div>
  );
}
