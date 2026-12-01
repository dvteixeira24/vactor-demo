"use client";

import { Button } from "@/components/ui/button";
import Link from "next/link";
import { Pause, Play, SkipBack, SkipForward, X } from "lucide-react";
import { formatDuration } from "@/lib/audio/format";
import { usePlayer } from "./PlayerProvider";
import { Waveform } from "./Waveform";

export function GlobalPlayer() {
  const {
    track,
    playing,
    currentTime,
    duration,
    toggle,
    seek,
    next,
    prev,
    close,
    queue,
  } = usePlayer();

  if (!track) return null;

  const total = duration || track.durationSec || 0;
  const progress = total > 0 ? currentTime / total : 0;
  const atStart = queue.length === 0 || queue[0]?.id === track.id;
  const atEnd = queue.length === 0 || queue[queue.length - 1]?.id === track.id;

  return (
    <>
      <div className="h-24" aria-hidden />
      <div
        role="region"
        aria-label="Audio player"
        className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-card/95 backdrop-blur"
      >
        <div className="container-page flex items-center gap-3 py-3 sm:gap-4">
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              type="button"
              onClick={prev}
              disabled={atStart}
              aria-label="Previous clip"
            >
              <SkipBack className="size-4" aria-hidden />
            </Button>
            <Button
              size="icon-lg"
              type="button"
              onClick={toggle}
              aria-label={playing ? "Pause" : "Play"}
            >
              {playing ? (
                <Pause className="size-5" aria-hidden />
              ) : (
                <Play className="size-5 translate-x-px" aria-hidden />
              )}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              type="button"
              onClick={next}
              disabled={atEnd}
              aria-label="Next clip"
            >
              <SkipForward className="size-4" aria-hidden />
            </Button>
          </div>

          <div className="hidden min-w-0 flex-1 items-center gap-4 sm:flex">
            <div className="min-w-0 basis-40">
              <p className="truncate text-sm font-medium text-foreground">
                {track.title}
              </p>
              <Link
                href={`/actors/${track.actorHandle}`}
                className="truncate text-xs text-muted-foreground hover:text-primary"
              >
                {track.actorName}
              </Link>
            </div>
            <div className="flex-1">
              <Waveform
                peaks={track.peaks}
                progress={progress}
                onSeek={seek}
                height={36}
                ariaLabel={`Seek within ${track.title}`}
              />
            </div>
            <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
              {formatDuration(currentTime)} / {formatDuration(total)}
            </span>
          </div>

          <div className="min-w-0 flex-1 sm:hidden">
            <p className="truncate text-sm font-medium text-foreground">
              {track.title}
            </p>
            <Waveform
              peaks={track.peaks}
              progress={progress}
              onSeek={seek}
              height={20}
              ariaLabel={`Seek within ${track.title}`}
            />
          </div>

          <Button
            variant="ghost"
            size="icon"
            type="button"
            onClick={close}
            aria-label="Close player"
          >
            <X className="size-4" aria-hidden />
          </Button>
        </div>
      </div>
    </>
  );
}
