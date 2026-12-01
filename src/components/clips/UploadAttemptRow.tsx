"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RotateCw, Trash2 } from "lucide-react";
import { discardClipUpload } from "@/app/actions/clips";
import type { AudioAttempt } from "@/db/audio-budget";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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

const LABELS: Record<AudioAttempt["status"], string> = {
  staged: "Staged",
  processing: "Processing",
  failed: "Failed",
};

const TONES: Record<
  AudioAttempt["status"],
  "outline" | "secondary" | "destructive"
> = {
  staged: "outline",
  processing: "secondary",
  failed: "destructive",
};

export function UploadAttemptRow({ attempt }: { attempt: AudioAttempt }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onRetry() {
    startTransition(async () => {
      const response = await fetch(`/api/clips/${attempt.id}/retry`, {
        method: "POST",
      });
      if (response.ok) {
        router.refresh();
      } else {
        const data = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        setError(data.error ?? "Retry failed.");
        // A 410 deleted the attempt server-side, so refresh to drop its row.
        if (response.status === 410) router.refresh();
      }
    });
  }

  function onDiscard() {
    startTransition(async () => {
      const result = await discardClipUpload(attempt.id);
      if (result.ok) router.refresh();
      else setError(result.error);
    });
  }

  return (
    <Card asChild size="sm" className="flex-row flex-wrap items-center justify-between gap-3">
      <li>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate text-sm font-medium text-foreground">
              {attempt.title}
            </p>
            <Badge variant={TONES[attempt.status]}>
              {LABELS[attempt.status]}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {attempt.category} ·{" "}
            <span className="font-mono tabular-nums">
              {formatDuration(attempt.durationSec)}
            </span>
            {attempt.error && ` · ${attempt.error}`}
          </p>
          {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
        </div>

        {attempt.status === "failed" && (
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={onRetry}
              disabled={pending}
            >
              {pending ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
              ) : (
                <RotateCw className="size-3.5" aria-hidden />
              )}
              Retry
            </Button>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={pending}
                  aria-label={`Discard ${attempt.title}`}
                >
                  <Trash2 className="size-3.5" aria-hidden />
                  Discard
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>
                    Discard &quot;{attempt.title}&quot;?
                  </AlertDialogTitle>
                  <AlertDialogDescription>
                    The upload and its stored file are removed. This
                    can&apos;t be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction variant="destructive" onClick={onDiscard}>
                    Discard
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        )}
      </li>
    </Card>
  );
}
