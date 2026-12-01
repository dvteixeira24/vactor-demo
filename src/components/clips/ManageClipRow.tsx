"use client";

import { Button } from "@/components/ui/button";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Trash2 } from "lucide-react";
import { deleteClip } from "@/app/actions/clips";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { formatDuration } from "@/lib/audio/format";
import type { DemoClip } from "@/db/schema";

const STATUS: Record<
  DemoClip["status"],
  { label: string; variant: "default" | "outline" | "destructive" }
> = {
  ready: { label: "Ready", variant: "default" },
  processing: { label: "Processing", variant: "outline" },
  failed: { label: "Failed", variant: "destructive" },
};

export function ManageClipRow({ clip }: { clip: DemoClip }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const status = STATUS[clip.status];

  function onDelete() {
    startTransition(async () => {
      const result = await deleteClip(clip.id);
      if (result.ok) {
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <Card asChild className="flex-row items-center justify-between gap-4 p-4">
      <li>
        <div className="min-w-0">
          <p className="truncate font-medium text-foreground">{clip.title}</p>
          <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            <Badge variant="secondary">{clip.category}</Badge>
            <Badge variant={status.variant}>{status.label}</Badge>
            <span
              className="font-mono tabular-nums"
              title={
                clip.durationVerified
                  ? "Duration measured from the stored audio"
                  : "Duration reported by the browser; not yet measured on the server"
              }
            >
              {formatDuration(clip.durationSec)}
              {clip.durationVerified ? " measured" : " unverified"}
            </span>
            <span>{clip.playCount} plays</span>
          </div>
          {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
        </div>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button
              variant="outline"
              disabled={pending}
              aria-label={`Delete ${clip.title}`}
            >
              {pending ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <Trash2 className="size-4" aria-hidden />
              )}
              Delete
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                Delete &quot;{clip.title}&quot;?
              </AlertDialogTitle>
              <AlertDialogDescription>
                This can&apos;t be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={onDelete}>
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </li>
    </Card>
  );
}
