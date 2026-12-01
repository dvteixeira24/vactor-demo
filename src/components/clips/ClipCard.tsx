"use client";

import { Button } from "@/components/ui/button";
import Link from "next/link";
import { Pause, Play } from "lucide-react";
import { usePlayer, type Track } from "@/components/audio/PlayerProvider";
import { Waveform } from "@/components/audio/Waveform";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { formatDuration } from "@/lib/audio/format";
import { clipAudioUrl } from "@/lib/media";
import type { DemoClip } from "@/db/schema";

export type ClipCardActor = { displayName: string; handle: string };

export function ClipCard({
  clip,
  actor,
  queue,
}: {
  clip: DemoClip;
  actor: ClipCardActor;
  queue?: Track[];
}) {
  const { play, toggle, isCurrent, playing, currentTime, duration, seek } =
    usePlayer();

  const track: Track = {
    id: clip.id,
    title: clip.title,
    audioUrl: clipAudioUrl(clip.id),
    peaks: clip.peaks,
    durationSec: clip.durationSec,
    actorName: actor.displayName,
    actorHandle: actor.handle,
  };

  const current = isCurrent(clip.id);
  const total = current ? duration || clip.durationSec : clip.durationSec;
  const progress = current && total > 0 ? currentTime / total : 0;
  const isPlaying = current && playing;

  return (
    <Card asChild className="flex-row items-center gap-4 p-4">
      <article>
        <Button
          size="icon-lg"
          type="button"
          onClick={() => (current ? toggle() : play(track, queue))}
          aria-label={isPlaying ? `Pause ${clip.title}` : `Play ${clip.title}`}
        >
          {isPlaying ? (
            <Pause className="size-5" aria-hidden />
          ) : (
            <Play className="size-5 translate-x-px" aria-hidden />
          )}
        </Button>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="truncate font-medium text-foreground">
              {clip.title}
            </h3>
            <Badge variant="secondary" className="hidden sm:inline-flex">
              {clip.category}
            </Badge>
          </div>
          <Link
            href={`/actors/${actor.handle}`}
            className="text-xs text-muted-foreground hover:text-primary"
          >
            {actor.displayName}
          </Link>
          {clip.description && (
            <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
              {clip.description}
            </p>
          )}
          {clip.tags.length > 0 && (
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              {clip.tags.join(" · ")}
            </p>
          )}
          <div className="mt-1.5">
            <Waveform
              peaks={clip.peaks}
              progress={progress}
              onSeek={current ? seek : undefined}
              height={28}
              ariaLabel={`Seek within ${clip.title}`}
            />
          </div>
        </div>

        <div className="hidden shrink-0 flex-col items-end gap-1 sm:flex">
          <span className="font-mono text-xs tabular-nums text-muted-foreground">
            {formatDuration(total)}
          </span>
          <span className="text-xs text-muted-foreground">
            {clip.playCount} plays
          </span>
        </div>
      </article>
    </Card>
  );
}
