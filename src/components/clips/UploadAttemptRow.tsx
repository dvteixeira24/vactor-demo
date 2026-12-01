"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RotateCw, Trash2 } from "lucide-react";
import { discardClipUpload } from "@/app/actions/clips";
import type { AudioAttempt } from "@/db/audio-budget";
import { Badge } from "@/components/ui/Badge";
import { formatDuration } from "@/lib/audio/format";

const LABELS: Record<AudioAttempt["status"], string> = {
  staged: "Staged",
  processing: "Processing",
  failed: "Failed",
};

const TONES: Record<AudioAttempt["status"], "neutral" | "warn" | "danger"> = {
  staged: "neutral",
  processing: "warn",
  failed: "danger",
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
      }
    });
  }

  function onDiscard() {
    if (!window.confirm(`Discard “${attempt.title}” and its file?`)) return;
    startTransition(async () => {
      const result = await discardClipUpload(attempt.id);
      if (result.ok) router.refresh();
      else setError(result.error);
    });
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-surface p-3">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <p className="truncate text-sm font-medium text-ink">{attempt.title}</p>
          <Badge tone={TONES[attempt.status]}>{LABELS[attempt.status]}</Badge>
        </div>
        <p className="mt-1 text-xs text-muted">
          {attempt.category} ·{" "}
          <span className="font-mono tabular-nums">
            {formatDuration(attempt.durationSec)}
          </span>
          {attempt.error && ` · ${attempt.error}`}
        </p>
        {error && <p className="mt-1 text-xs text-danger">{error}</p>}
      </div>

      {attempt.status === "failed" && (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRetry}
            disabled={pending}
            className="inline-flex items-center gap-1.5 rounded-pill border border-line-strong px-3 py-1.5 text-sm text-ink-soft hover:border-accent-ring disabled:opacity-60"
          >
            {pending ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
            ) : (
              <RotateCw className="size-3.5" aria-hidden />
            )}
            Retry
          </button>
          <button
            type="button"
            onClick={onDiscard}
            disabled={pending}
            aria-label={`Discard ${attempt.title}`}
            className="inline-flex items-center gap-1.5 rounded-pill border border-line-strong px-3 py-1.5 text-sm text-ink-soft hover:border-danger hover:text-danger disabled:opacity-60"
          >
            <Trash2 className="size-3.5" aria-hidden />
            Discard
          </button>
        </div>
      )}
    </li>
  );
}
