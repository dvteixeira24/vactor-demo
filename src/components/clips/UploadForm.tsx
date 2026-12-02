"use client";

import {
  Field,
  FieldLabel,
  FieldDescription,
  FieldError,
} from "@/components/ui/field";
import { Card } from "@/components/ui/card";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Pause, Play, UploadCloud } from "lucide-react";
import { Waveform } from "@/components/audio/Waveform";
import { AudioProcessing } from "@/components/clips/AudioProcessing";
import { formatDuration } from "@/lib/audio/format";
import { downsamplePeaks } from "@/lib/audio/peaks";
import { CATEGORIES } from "@/lib/taxonomy";
import {
  PEAK_BUCKETS,
  exceedsAudioBudget,
  validateAudio,
} from "@/lib/upload-limits";
import { cn } from "@/lib/utils";

type Analysis = { durationSec: number; peaks: number[]; buffer: AudioBuffer };

async function analyze(file: File): Promise<Analysis> {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext;
  // 48 kHz so the decoded buffer feeds RNNoise without a second resample.
  const ctx = new AudioCtx({ sampleRate: 48000 });
  try {
    const buffer = await file.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(buffer.slice(0));
    return {
      durationSec: audioBuffer.duration,
      peaks: downsamplePeaks(audioBuffer.getChannelData(0), PEAK_BUCKETS),
      buffer: audioBuffer,
    };
  } finally {
    void ctx.close();
  }
}

function overBudgetMessage(durationSec: number, remainingSec: number) {
  return `This clip is ${formatDuration(durationSec)} but only ${formatDuration(
    remainingSec,
  )} of your 3-hour budget is left. Delete or replace a clip, or choose a shorter file.`;
}

/**
 * Reads the container's declared duration without decoding samples: decoding a
 * long file at 48 kHz costs gigabytes of PCM and can crash the tab.
 */
function probeDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    function finish(value: number | null) {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      audio.removeAttribute("src");
      resolve(value);
    }
    // A stream that never reports metadata must not leave the form stuck.
    const timer = setTimeout(() => finish(null), 5000);
    audio.preload = "metadata";
    audio.onloadedmetadata = () =>
      finish(audio.duration > 0 && Number.isFinite(audio.duration) ? audio.duration : null);
    audio.onerror = () => finish(null);
    audio.src = url;
  });
}

function upload(
  url: string,
  body: FormData,
  onProgress: (ratio: number) => void,
): Promise<{ ok: boolean; data: { error?: string; id?: string } }> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    xhr.onload = () => {
      let data: { error?: string; id?: string } = {};
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        /* ignore */
      }
      resolve({ ok: xhr.status >= 200 && xhr.status < 300, data });
    };
    xhr.onerror = () =>
      resolve({ ok: false, data: { error: "Network error" } });
    xhr.send(body);
  });
}

export function UploadForm({ remainingSec }: { remainingSec: number }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  // A later file selection wins: a slower probe or decode for an earlier one
  // must not attach its buffer to the file now shown in the form.
  const loadSeq = useRef(0);

  const [file, setFile] = useState<File | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<string>(CATEGORIES[0]);
  const [description, setDescription] = useState("");
  const [tagText, setTagText] = useState("");
  const [phase, setPhase] = useState<
    "idle" | "analyzing" | "uploading" | "done"
  >("idle");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [cleanupEnabled, setCleanupEnabled] = useState(false);
  const [processedFile, setProcessedFile] = useState<File | null>(null);
  const [processedReady, setProcessedReady] = useState(false);

  const handleCleanupOutput = useCallback((file: File | null) => {
    setProcessedFile(file);
  }, []);
  const handleCleanupReady = useCallback((ready: boolean) => {
    setProcessedReady(ready);
  }, []);

  async function onFile(selected: File) {
    const seq = ++loadSeq.current;
    const check = validateAudio({ type: selected.type, size: selected.size });
    if (!check.ok) {
      setError(check.error);
      setFile(null);
      setAnalysis(null);
      // This selection supersedes any analysis still running, so its guarded
      // finally will not clear the phase: stop the spinner here.
      setPhase((current) => (current === "analyzing" ? "idle" : current));
      return;
    }
    setError(null);
    setFile(selected);
    setAnalysis(null);
    setCleanupEnabled(false);
    setProcessedFile(null);
    setProcessedReady(false);
    setTitle(
      (prev) => prev || selected.name.replace(/\.[^.]+$/, "").slice(0, 100),
    );
    setPhase("analyzing");
    try {
      // Refuse an over-budget file from its metadata before the full decode.
      const declared = await probeDuration(selected);
      if (seq !== loadSeq.current) return;
      if (declared !== null && exceedsAudioBudget(declared, remainingSec)) {
        setError(overBudgetMessage(declared, remainingSec));
        return;
      }
      const next = await analyze(selected);
      if (seq !== loadSeq.current) return;
      setAnalysis(next);
    } catch {
      if (seq === loadSeq.current) {
        setError(
          "Couldn't read that audio file. Try a different format (MP3 or WAV).",
        );
      }
    } finally {
      if (seq === loadSeq.current) setPhase("idle");
    }
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!file || !analysis) {
      setError("Choose an audio file first.");
      return;
    }
    setError(null);
    setPhase("uploading");
    setProgress(0);

    const body = new FormData();
    body.set("file", cleanupEnabled && processedFile ? processedFile : file);
    body.set("title", title);
    body.set("category", category);
    body.set("description", description);
    body.set(
      "tags",
      JSON.stringify(
        tagText
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
      ),
    );

    const result = await upload("/api/clips", body, setProgress);
    if (!result.ok) {
      setError(result.data.error ?? "Upload failed. Try again.");
      setPhase("idle");
      return;
    }
    setPhase("done");
    router.push("/dashboard/clips");
    router.refresh();
  }

  const busy = phase === "analyzing" || phase === "uploading";
  const overBudget = Boolean(
    analysis && exceedsAudioBudget(analysis.durationSec, remainingSec),
  );

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-6">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          const dropped = e.dataTransfer.files?.[0];
          if (dropped) void onFile(dropped);
        }}
        className={cn(
          "flex flex-col items-center gap-3 rounded-4xl border border-dashed px-6 py-10 text-center transition-colors",
          dragOver ? "border-primary bg-accent/50" : "border-input bg-card",
        )}
      >
        <UploadCloud className="size-8 text-primary" aria-hidden />
        <div>
          <p className="font-medium text-foreground">
            {file ? file.name : "Drop an audio file here"}
          </p>
          <p className="text-sm text-muted-foreground">
            MP3, WAV, M4A, OGG or WebM · up to 25 MB
          </p>
        </div>
        <Button
          variant="outline"
          size="lg"
          type="button"
          onClick={() => inputRef.current?.click()}
        >
          Choose file
        </Button>
        <Input
          ref={inputRef}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={(e) => {
            const selected = e.target.files?.[0];
            e.target.value = "";
            if (selected) void onFile(selected);
          }}
        />
      </div>

      {phase === "analyzing" && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          Reading waveform…
        </p>
      )}

      {overBudget && analysis && (
        <FieldError className="rounded-lg bg-destructive/10 px-3 py-2">
          {overBudgetMessage(analysis.durationSec, remainingSec)}
        </FieldError>
      )}

      {analysis && file && (
        <Card className="gap-0 p-4">
          <div className="mb-2 flex items-center justify-between text-sm">
            <span className="font-medium text-foreground">Preview</span>
            <span className="font-mono text-xs tabular-nums text-muted-foreground">
              {formatDuration(analysis.durationSec)}
            </span>
          </div>
          <p className="mb-2 text-xs text-muted-foreground">
            The final duration and waveform are measured from the stored
            encode, not this preview.
          </p>
          <PreviewPlayer
            file={file}
            peaks={analysis.peaks}
            durationSec={analysis.durationSec}
          />
        </Card>
      )}

      {analysis && file && (
        <AudioProcessing
          key={`${file.name}-${file.size}-${file.lastModified}`}
          file={file}
          buffer={analysis.buffer}
          peaks={analysis.peaks}
          enabled={cleanupEnabled}
          onEnabledChange={setCleanupEnabled}
          onOutput={handleCleanupOutput}
          onReady={handleCleanupReady}
        />
      )}

      <div className="grid gap-5 sm:grid-cols-2">
        <Field className="gap-2">
          <FieldLabel htmlFor="title">Title</FieldLabel>
          <Input
            id="title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Warm commercial read"
            required
            maxLength={100}
          />
        </Field>
        <Field className="gap-2">
          <FieldLabel htmlFor="category">Category</FieldLabel>
          <NativeSelect
            id="category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            {CATEGORIES.map((c) => (
              <NativeSelectOption key={c} value={c}>
                {c}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
      </div>

      <Field className="gap-2">
        <FieldLabel htmlFor="description">Description</FieldLabel>
        <Textarea
          id="description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={3}
          maxLength={1000}
          placeholder="What's the character, tone, or context?"
        />
      </Field>

      <Field className="gap-2">
        <FieldLabel htmlFor="tags">Tags</FieldLabel>
        <Input
          id="tags"
          aria-describedby="tags-hint"
          value={tagText}
          onChange={(e) => setTagText(e.target.value)}
          placeholder="comma, separated, tags"
        />
        <FieldDescription id="tags-hint">
          Optional — e.g. warm, conversational, youthful
        </FieldDescription>
      </Field>

      {phase === "uploading" && (
        <div>
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full bg-primary transition-[width]"
              style={{ width: `${Math.round(progress * 100)}%` }}
            />
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Uploading… {Math.round(progress * 100)}%
          </p>
        </div>
      )}

      {error && (
        <FieldError className="rounded-lg bg-destructive/10 px-3 py-2">
          {error}
        </FieldError>
      )}

      <Button
        size="lg"
        className="self-start"
        type="submit"
        disabled={
          busy ||
          !analysis ||
          overBudget ||
          remainingSec <= 0 ||
          (cleanupEnabled && !processedReady)
        }
      >
        {phase === "uploading" ? (
          <Loader2 className="size-4 animate-spin" aria-hidden />
        ) : (
          <Check className="size-4" aria-hidden />
        )}
        Publish clip
      </Button>
    </form>
  );
}

function PreviewPlayer({
  file,
  peaks,
  durationSec,
}: {
  file: File;
  peaks: number[];
  durationSec: number;
}) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);

  // The selected file is previewed from its own object URL. The effect keeps
  // the URL creation and revocation paired when a new file replaces it.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const url = URL.createObjectURL(file);
    audio.src = url;
    return () => {
      audio.pause();
      audio.removeAttribute("src");
      URL.revokeObjectURL(url);
    };
  }, [file]);

  function toggle() {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) void audio.play().catch(() => setPlaying(false));
    else audio.pause();
  }

  function seek(ratio: number) {
    const audio = audioRef.current;
    if (audio && durationSec > 0) audio.currentTime = ratio * durationSec;
  }

  const progress =
    durationSec > 0 ? Math.min(1, currentTime / durationSec) : 0;

  return (
    <div className="flex items-center gap-3">
      <Button
        size="icon-lg"
        type="button"
        className="shrink-0"
        onClick={toggle}
        aria-label={playing ? "Pause selected file" : "Play selected file"}
      >
        {playing ? (
          <Pause className="size-5" aria-hidden />
        ) : (
          <Play className="size-5 translate-x-px" aria-hidden />
        )}
      </Button>
      <div className="min-w-0 flex-1">
        <Waveform
          peaks={peaks}
          progress={progress}
          onSeek={seek}
          height={56}
          ariaLabel="Seek within preview"
        />
      </div>
      <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
        {formatDuration(currentTime)}
      </span>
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
    </div>
  );
}
