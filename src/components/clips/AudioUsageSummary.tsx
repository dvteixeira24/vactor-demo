import { formatBudget } from "@/lib/audio/format";
import { MAX_AUDIO_SECONDS, MAX_CLIPS_PER_PROFILE } from "@/lib/upload-limits";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export type AudioUsage = {
  storedMs: number;
  reservedMs: number;
  remainingMs: number;
  overageMs: number;
  unverifiedCount: number;
  clipCount: number;
};

export function AudioUsageSummary({ usage }: { usage: AudioUsage }) {
  const usedSec = (usage.storedMs + usage.reservedMs) / 1000;
  const pct = Math.min(100, (usedSec / MAX_AUDIO_SECONDS) * 100);

  return (
    <Card size="sm" aria-label="Audio budget">
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="font-medium text-foreground">
            {formatBudget(usedSec)} used of {formatBudget(MAX_AUDIO_SECONDS)}
          </p>
          <p className="font-mono text-sm tabular-nums text-muted-foreground">
            {formatBudget(usage.remainingMs / 1000)} left
          </p>
        </div>
        <div
          className="h-2 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={MAX_AUDIO_SECONDS}
          aria-valuenow={Math.round(Math.min(usedSec, MAX_AUDIO_SECONDS))}
        >
          <div
            className={cn(
              "h-full transition-[width]",
              pct >= 100 ? "bg-destructive" : "bg-primary",
            )}
            style={{ width: `${pct}%` }}
          />
        </div>
        <p className="text-xs text-muted-foreground">
          {usage.clipCount} of {MAX_CLIPS_PER_PROFILE} clips
          {usage.reservedMs > 0 &&
            ` · ${formatBudget(usage.reservedMs / 1000)} reserved by uploads in progress`}
        </p>
        {usage.unverifiedCount > 0 && (
          <p className="text-xs text-muted-foreground">
            {usage.unverifiedCount}{" "}
            {usage.unverifiedCount === 1 ? "clip was" : "clips were"} uploaded
            before durations were measured on the server. Their stored durations
            count toward the limit as reported and are marked unverified.
          </p>
        )}
        {usage.overageMs > 0 && (
          <p role="status" className="text-sm text-destructive">
            Over the 3-hour limit by {formatBudget(usage.overageMs / 1000)}.
            Delete or replace a clip before uploading more.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
