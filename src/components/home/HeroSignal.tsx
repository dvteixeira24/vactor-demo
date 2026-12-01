"use client";

import { useEffect, useRef } from "react";

const TAU = Math.PI * 2;
function hash(i: number) {
  i = (i ^ 61) ^ (i >>> 16);
  i = i + (i << 3);
  i = i ^ (i >>> 4);
  i = Math.imul(i, 0x27d4eb2d);
  i = i ^ (i >>> 15);
  return (i >>> 0) / 2147483647 - 1;
}
function noise(x: number) {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  return hash(i) * (1 - u) + hash(i + 1) * u;
}
function signal(tau: number) {
  const loud = 0.55 + Math.pow(Math.max(0, (noise(tau * 0.33 + 3.1) + 1) / 2), 3);
  const phase = tau * 0.34 + noise(tau * 0.19) * 0.3;
  return (Math.sin(TAU * phase)
    + 0.55 * Math.sin(TAU * phase * 2.37 + 1.3)
    + 0.32 * Math.sin(TAU * phase * 3.9 + 0.7)
    + 0.15 * Math.sin(TAU * phase * 6.1 + 2.2)) / 1.9 * loud;
}

export function HeroSignal({ className }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    // The Ink stage is the hero's exception to the design system's motion rule.
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const wideQuery = window.matchMedia("(min-width: 900px)");
    const startedAt = performance.now();
    let width = 0;
    let height = 0;
    let frame: number | undefined;
    let visible = false;
    let baseline = 0.5;
    let scale = 0.45;
    let pxPerUnit = 60;

    const layout = () => {
      const wide = wideQuery.matches;
      // Narrow screens run the trace along the hero's foot, under the card.
      baseline = wide ? 0.5 : 0.86;
      scale = wide ? 0.45 : 0.42;
      // Only the spatial term widens, so px/s and the animation pace stay put.
      pxPerUnit = wide ? 60 : 75;
    };

    function draw(t: number) {
      if (!ctx || !width || !height) return;

      const sample = (px: number) =>
        height * baseline +
        signal(t - px / pxPerUnit) * (height * scale) +
        noise(px * 0.045) * 3;
      const trace = new Path2D();
      let previousY = sample(0);
      trace.moveTo(0, previousY);
      for (let px = 2; px <= width + 2; px += 2) {
        const y = sample(px);
        trace.quadraticCurveTo(px - 2, previousY, px - 1, (previousY + y) / 2);
        previousY = y;
      }

      ctx.clearRect(0, 0, width, height);
      ctx.save();
      ctx.globalAlpha = 0.2;
      ctx.stroke(trace);
      ctx.translate(1.2, 1);
      ctx.globalAlpha = 0.09;
      ctx.stroke(trace);
      ctx.restore();
    }

    const tick = (now: number) => {
      draw((now - startedAt) / 1000);
      frame = requestAnimationFrame(tick);
    };

    const syncAnimation = () => {
      if (visible && !reducedMotion.matches) {
        frame ??= requestAnimationFrame(tick);
      } else if (frame !== undefined) {
        cancelAnimationFrame(frame);
        frame = undefined;
      }
    };

    const onMotionChange = () => {
      syncAnimation();
      if (reducedMotion.matches) draw(0);
    };

    const onWideChange = () => {
      layout();
      if (reducedMotion.matches) draw(0);
    };

    const resize = new ResizeObserver(() => {
      const bounds = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = bounds.width;
      height = bounds.height;
      canvas.width = Math.ceil(width * dpr);
      canvas.height = Math.ceil(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.lineWidth = 2;
      ctx.strokeStyle = getComputedStyle(canvas).getPropertyValue("--background").trim();

      layout();

      draw(reducedMotion.matches ? 0 : (performance.now() - startedAt) / 1000);
    });
    resize.observe(canvas);

    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      syncAnimation();
    });
    intersection.observe(canvas);
    reducedMotion.addEventListener("change", onMotionChange);
    wideQuery.addEventListener("change", onWideChange);

    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      intersection.disconnect();
      resize.disconnect();
      reducedMotion.removeEventListener("change", onMotionChange);
      wideQuery.removeEventListener("change", onWideChange);
    };
  }, []);

  return <canvas ref={canvasRef} className={className} aria-hidden />;
}
