import { formatBudget } from "@/lib/audio/format";
import { MAX_AUDIO_SECONDS } from "@/lib/upload-limits";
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
    <section
      aria-label="Audio budget"
      className="rounded-card border border-line bg-surface p-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-medium text-ink">
          {formatBudget(usedSec)} used of {formatBudget(MAX_AUDIO_SECONDS)}
        </p>
        <p className="font-mono text-sm tabular-nums text-muted">
          {formatBudget(usage.remainingMs / 1000)} left
        </p>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-line">
        <div
          className={cn(
            "h-full transition-[width]",
            pct >= 100 ? "bg-danger" : "bg-accent",
          )}
          style={{ width: `${pct}%` }}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={MAX_AUDIO_SECONDS}
          aria-valuenow={Math.round(Math.min(usedSec, MAX_AUDIO_SECONDS))}
        />
      </div>
      <p className="mt-2 text-xs text-muted">
        {usage.clipCount} of 20 clips
        {usage.reservedMs > 0 &&
          ` · ${formatBudget(usage.reservedMs / 1000)} reserved by uploads in progress`}
      </p>
      {usage.unverifiedCount > 0 && (
        <p className="mt-2 text-xs text-muted">
          {usage.unverifiedCount}{" "}
          {usage.unverifiedCount === 1 ? "clip was" : "clips were"} uploaded
          before durations were measured on the server. Their stored durations
          count toward the limit as reported and are marked unverified.
        </p>
      )}
      {usage.overageMs > 0 && (
        <p role="status" className="mt-2 text-sm text-danger">
          Over the 3-hour limit by {formatBudget(usage.overageMs / 1000)}.
          Delete or replace a clip before uploading more.
        </p>
      )}
    </section>
  );
}
