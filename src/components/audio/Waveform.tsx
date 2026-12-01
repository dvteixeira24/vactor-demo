"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export function Waveform({
  peaks,
  progress = 0,
  onSeek,
  height = 48,
  className,
  ariaLabel = "Seek",
}: {
  peaks: number[];
  progress?: number;
  onSeek?: (ratio: number) => void;
  height?: number;
  className?: string;
  ariaLabel?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setWidth(Math.floor(entry.contentRect.width));
      }
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || width === 0) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const style = getComputedStyle(canvas);
    const playedColor = style.getPropertyValue("--primary");
    const unplayedColor = style.getPropertyValue("--muted-foreground");

    // About three CSS pixels per bar keeps 1000-peak clips from turning into
    // a solid block on narrow screens.
    const target = Math.max(
      1,
      Math.min(peaks.length || 1, Math.floor(width / 3)),
    );
    const step = peaks.length / target;
    const barWidth = width / target;
    const gap = Math.min(1.5, barWidth * 0.35);
    const bar = Math.max(1, barWidth - gap);
    const playedX = progress * width;

    for (let i = 0; i < target; i += 1) {
      const start = Math.floor(i * step);
      const end = Math.max(start + 1, Math.floor((i + 1) * step));
      let peak = 0;
      for (let j = start; j < end && j < peaks.length; j += 1) {
        peak = Math.max(peak, peaks[j] ?? 0);
      }
      const amp = Math.max(0.05, peak);
      const barHeight = amp * (height - 4);
      const x = i * barWidth + gap / 2;
      const y = (height - barHeight) / 2;
      ctx.fillStyle = x + bar <= playedX ? playedColor : unplayedColor;
      ctx.fillRect(x, y, bar, barHeight);
    }
  }, [peaks, progress, height, width]);

  const seekFromClientX = useCallback(
    (clientX: number) => {
      const canvas = canvasRef.current;
      if (!canvas || !onSeek) return;
      const rect = canvas.getBoundingClientRect();
      const ratio = Math.min(
        1,
        Math.max(0, (clientX - rect.left) / rect.width),
      );
      onSeek(ratio);
    },
    [onSeek],
  );

  return (
    <canvas
      ref={canvasRef}
      role="slider"
      tabIndex={onSeek ? 0 : -1}
      aria-label={ariaLabel}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progress * 100)}
      onClick={(e) => seekFromClientX(e.clientX)}
      onKeyDown={(e) => {
        if (!onSeek) return;
        if (e.key === "ArrowRight") onSeek(Math.min(1, progress + 0.05));
        if (e.key === "ArrowLeft") onSeek(Math.max(0, progress - 0.05));
      }}
      style={{ height, width: "100%" }}
      className={cn(onSeek && "cursor-pointer", className)}
    />
  );
}
