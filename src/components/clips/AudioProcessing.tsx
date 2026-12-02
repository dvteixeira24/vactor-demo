"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Waveform } from "@/components/audio/Waveform";
import { formatDuration } from "@/lib/audio/format";
import {
  DEFAULT_SETTINGS,
  MAX_BALANCE,
  MAX_CLEANUP_SECONDS,
  MAX_VOLUME_DB,
  MIN_BALANCE,
  MIN_VOLUME_DB,
  type CleanupSettings,
} from "@/lib/audio/process-settings";
import { cn } from "@/lib/utils";

type Status = "idle" | "rendering" | "ready" | "error";

function volumeLabel(db: number): string {
  return `${db > 0 ? "+" : ""}${db} dB`;
}

function balanceLabel(balance: number): string {
  if (balance === 0) return "Centre";
  return balance < 0 ? `Left ${-balance}` : `Right ${balance}`;
}

export function AudioProcessing({
  file,
  buffer,
  peaks,
  enabled,
  onEnabledChange,
  onOutput,
  onReady,
}: {
  file: File;
  buffer: AudioBuffer;
  peaks: number[];
  enabled: boolean;
  onEnabledChange: (enabled: boolean) => void;
  onOutput: (file: File | null) => void;
  onReady: (ready: boolean) => void;
}) {
  const [settings, setSettings] = useState<CleanupSettings>(DEFAULT_SETTINGS);
  const [status, setStatus] = useState<Status>("idle");
  const [processed, setProcessed] = useState<{ url: string; peaks: number[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ab, setAb] = useState<"processed" | "original">("processed");
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const originalUrlRef = useRef<string | null>(null);
  const processedUrlRef = useRef<string | null>(null);
  const renderSeq = useRef(0);

  const [unavailable] = useState(() => typeof AudioEncoder === "undefined");
  const [tooLong] = useState(() => buffer.duration > MAX_CLEANUP_SECONDS);

  const duration = buffer.duration;
  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;
  const atDefaults = (
    Object.keys(DEFAULT_SETTINGS) as Array<keyof CleanupSettings>
  ).every((key) => settings[key] === DEFAULT_SETTINGS[key]);

  // Original A/B playback uses the selected file's object URL.
  useEffect(() => {
    const url = URL.createObjectURL(file);
    originalUrlRef.current = url;
    return () => {
      URL.revokeObjectURL(url);
      originalUrlRef.current = null;
    };
  }, [file]);

  useEffect(() => {
    return () => {
      // Invalidate any in-flight render so a late result can't attach its
      // output (or create an object URL) after this instance has unmounted.
      renderSeq.current += 1;
      if (processedUrlRef.current) URL.revokeObjectURL(processedUrlRef.current);
    };
  }, []);

  // Point the preview <audio> at the selected source; the empty/ended events
  // reset the play state.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const next =
      ab === "processed" && processed ? processed.url : (originalUrlRef.current ?? "");
    if (audio.src !== next) {
      audio.pause();
      audio.src = next;
      setCurrentTime(0);
    }
  }, [ab, processed]);

  const render = useCallback(async () => {
    const seq = ++renderSeq.current;
    setStatus("rendering");
    setError(null);
    onReady(false);
    try {
      const { processAudio } = await import("@/lib/audio/process");
      const result = await processAudio(buffer, settings);
      if (seq !== renderSeq.current) return;
      const url = URL.createObjectURL(result.file);
      if (processedUrlRef.current) URL.revokeObjectURL(processedUrlRef.current);
      processedUrlRef.current = url;
      setProcessed({ url, peaks: result.peaks });
      setStatus("ready");
      onOutput(result.file);
      onReady(true);
    } catch (err) {
      if (seq !== renderSeq.current) return;
      setStatus("error");
      setError(err instanceof Error ? err.message : "Couldn't process this audio.");
      onOutput(null);
      onReady(false);
    }
  }, [buffer, settings, onOutput, onReady]);

  // Re-render after a short debounce when a control changes.
  useEffect(() => {
    if (!enabled || unavailable || tooLong) return;
    const timer = setTimeout(() => {
      void render();
    }, 300);
    return () => clearTimeout(timer);
  }, [enabled, settings, buffer, unavailable, tooLong, render]);

  // Toggling the switch (on or off) invalidates any in-flight render and
  // marks the current output stale until a fresh render completes.
  useEffect(() => {
    renderSeq.current += 1;
    onReady(false);
    // Turning clean-up off hides the preview and its pause button, so stop
    // playback with it instead of leaving an audio element playing unseen.
    audioRef.current?.pause();
  }, [enabled, onReady]);

  function togglePlay() {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) void audio.play().catch(() => setPlaying(false));
    else audio.pause();
  }

  function seek(ratio: number) {
    const audio = audioRef.current;
    if (!audio || duration <= 0) return;
    audio.currentTime = ratio * duration;
    setCurrentTime(audio.currentTime);
  }

  function resetSettings() {
    onReady(false);
    setSettings(DEFAULT_SETTINGS);
  }

  const update = (patch: Partial<CleanupSettings>) => {
    onReady(false);
    setSettings((current) => ({ ...current, ...patch }));
  };

  return (
    <Card className="gap-0 p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <span className="font-medium text-foreground">Clean up audio</span>
        <div className="flex items-center gap-1.5">
          {enabled && !unavailable && !tooLong && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="text-muted-foreground"
              onClick={resetSettings}
              disabled={atDefaults}
            >
              <RotateCcw className="size-3.5" aria-hidden />
              Reset
            </Button>
          )}
          <Switch
            checked={enabled}
            onCheckedChange={onEnabledChange}
            disabled={unavailable}
            aria-label="Clean up audio"
          />
        </div>
      </div>

      {unavailable ? (
        <p className="text-xs text-muted-foreground">
          Clean-up needs AudioEncoder, which this browser doesn&apos;t provide.
          The original file will be uploaded unchanged.
        </p>
      ) : enabled && tooLong ? (
        <p className="text-xs text-muted-foreground">
          This clip is longer than 10 minutes, so it must be uploaded
          unprocessed.
        </p>
      ) : enabled ? (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-3">
            <SettingRow
              label="Noise reduction"
              description="Removes steady background hiss (RNNoise)"
            >
              <Switch
                checked={settings.noiseReduction}
                onCheckedChange={(v) => update({ noiseReduction: v })}
                aria-label="Noise reduction"
              />
            </SettingRow>
            <SettingRow
              label="Compression"
              description="Evens out loud and quiet parts"
            >
              <Switch
                checked={settings.compression}
                onCheckedChange={(v) => update({ compression: v })}
                aria-label="Compression"
              />
            </SettingRow>
            <SettingRow
              label="Limiting"
              description="Stops peaks from clipping"
            >
              <Switch
                checked={settings.limiting}
                onCheckedChange={(v) => update({ limiting: v })}
                aria-label="Limiting"
              />
            </SettingRow>

            <div className="flex flex-col gap-1.5 pt-1">
              <div className="flex items-center justify-between">
                <label htmlFor="cleanup-volume" className="text-sm text-foreground">
                  Volume
                </label>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {volumeLabel(settings.volumeDb)}
                </span>
              </div>
              <input
                id="cleanup-volume"
                type="range"
                min={MIN_VOLUME_DB}
                max={MAX_VOLUME_DB}
                step={1}
                value={settings.volumeDb}
                onChange={(e) => update({ volumeDb: Number(e.target.value) })}
                aria-label="Volume"
                className="w-full accent-primary"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="cleanup-balance"
                  className={cn(
                    "text-sm",
                    settings.mono ? "text-muted-foreground" : "text-foreground",
                  )}
                >
                  Balance
                </label>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {settings.mono ? "Mono" : balanceLabel(settings.balance)}
                </span>
              </div>
              <input
                id="cleanup-balance"
                type="range"
                min={MIN_BALANCE}
                max={MAX_BALANCE}
                step={1}
                value={settings.balance}
                onChange={(e) => update({ balance: Number(e.target.value) })}
                disabled={settings.mono}
                aria-label="Balance"
                className="w-full accent-primary"
              />
            </div>

            <SettingRow label="Mono only">
              <Switch
                checked={settings.mono}
                onCheckedChange={(v) => update({ mono: v })}
                aria-label="Mono only"
              />
            </SettingRow>
          </div>

          <div className="flex flex-col gap-2 border-t border-border pt-3">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                {status === "rendering" ? (
                  <>
                    <Loader2 className="size-3 animate-spin" aria-hidden />
                    Updating preview…
                  </>
                ) : (
                  "Preview"
                )}
              </span>
              <ToggleGroup
                type="single"
                value={ab}
                onValueChange={(v) => {
                  if (v) {
                    setAb(v as "processed" | "original");
                    setCurrentTime(0);
                  }
                }}
                variant="outline"
                size="sm"
                aria-label="Preview source"
              >
                <ToggleGroupItem value="original">Original</ToggleGroupItem>
                <ToggleGroupItem value="processed">Processed</ToggleGroupItem>
              </ToggleGroup>
            </div>

            {processed && (
              <div className="flex items-center gap-3">
                <Button
                  type="button"
                  size="icon-lg"
                  onClick={togglePlay}
                  aria-label={playing ? "Pause preview" : "Play preview"}
                >
                  {playing ? (
                    <Pause className="size-5" aria-hidden />
                  ) : (
                    <Play className="size-5 translate-x-px" aria-hidden />
                  )}
                </Button>
                <div className="min-w-0 flex-1">
                  <Waveform
                    peaks={ab === "original" ? peaks : processed.peaks}
                    progress={progress}
                    onSeek={seek}
                    height={56}
                    ariaLabel={
                      ab === "original"
                        ? "Seek within the original audio"
                        : "Seek within the cleaned audio"
                    }
                  />
                </div>
                <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
                  {formatDuration(currentTime)}
                </span>
              </div>
            )}

            {error && (
              <p role="alert" className="text-xs text-destructive">
                {error}
              </p>
            )}
          </div>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          Clean-up is off. The original file will be uploaded unchanged.
        </p>
      )}

      <audio
        ref={audioRef}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onEmptied={() => {
          setPlaying(false);
          setCurrentTime(0);
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        className="hidden"
      />
    </Card>
  );
}

function SettingRow({
  label,
  description,
  children,
}: {
  label: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <span className="block text-sm text-foreground">{label}</span>
        {description ? (
          <p className="text-xs text-foreground/70">{description}</p>
        ) : null}
      </div>
      {children}
    </div>
  );
}
