# Upload-time audio clean-up — design

Date: 2026-12-01
Status: approved (approach chosen by the user: process in the browser)

## Goal

While uploading a demo clip, the user can optionally clean up the audio before it
is published: RNNoise de-noising, compression, limiting, amplitude, balance and
mono-only. The processed result can be previewed in the form before publishing.

## Non-goals

- No server or image changes. `/api/clips` still measures and re-encodes every
  upload to Ogg Opus; it already accepts `audio/webm`.
- No editing of already-published clips, no per-clip processing metadata in the
  database, no presets.
- No waveform editing, trimming or fading.

## User experience

A "Clean up audio" card appears in `UploadForm` once a file has been analysed
and decoded, below the existing preview card.

- Master switch `Clean up audio` (default off). When off, the form behaves
  exactly as today.
- When on, the controls are:
  - `Noise reduction (RNNoise)` — toggle, default on.
  - `Compression` — toggle, default on.
  - `Limiting` — toggle, default on (`-1 dBFS` ceiling).
  - `Volume` — slider −24…+12 dB, default 0, 1 dB steps.
  - `Balance` — slider Left…Right (−100…+100), default centre; hidden while
    mono-only is on.
  - `Mono only` — checkbox, default off.
  - `Reset` — restores the defaults above.
- The preview card shows the processed waveform (from the rendered buffer) and a
  play/pause button for the processed audio, plus an `Original / Processed`
  A/B toggle. Picking a control re-renders after a short debounce (~300 ms) and
  shows an "Updating preview…" state; the previous preview keeps playing until
  the new one is ready. Object URLs are revoked when replaced.
- Publishing sends the processed audio when the switch is on; the switch state
  is the user's consent. If processing has failed or is unavailable, the form
  shows why, offers to turn clean-up off, and publishing stays possible with
  the original.
- The 3-hour budget check still runs on the original decoded duration.

## Processing chain

Decode the original file once into an `AudioBuffer` at 48 kHz (RNNoise is
defined at 48 kHz; the browser resamples during decode). Keep that buffer for
the lifetime of the selected file; re-decoding is not needed when only sliders
change.

Denoise (only when enabled, computed once per file and cached):

- Lazy-import `@shiguredo/rnnoise-wasm`, `Rnnoise.load()`.
- One `DenoiseState` per channel; iterate 480-sample frames
  (`rnnoise.frameSize`), zero-padding the last frame.
- RNNoise expects samples in 16-bit range: multiply the frame by 32768, call
  `processFrame`, divide the result by 32768. Keep the unprocessed tail
  samples past the source length out of the result.
- A denoised copy of the channel data replaces the source data for the render;
  stereo is denoised channel by channel.

Render with `Tone.Offline` at 48 kHz, channel count 1 when mono-only else the
source channel count (min 1, max 2), source duration:

```
player → gain (volume dB) → panner (balance, stereo only)
       → compressor (threshold -24 dB, ratio 4, knee 20, attack 0.01, release 0.25)
       → limiter (-1 dB)
       → destination
```

Each toggle drops its node from the chain. The render result is sampled into
`PEAK_BUCKETS` peaks with the existing `downsamplePeaks` for the preview
waveform.

## Encoding for upload

- `AudioEncoder` (WebCodecs) with codec `opus`, 48 kHz, the rendered channel
  count, 160 kbps; feed `AudioData` in chunks of 96 000 frames, interleaving
  channels into one `Float32Array` per chunk.
- Mux with `webm-muxer` (`Muxer` + `ArrayBufferTarget`, audio codec `A_OPUS`) and
  produce an `audio/webm` `File` named `processed.webm`.
- The server re-encodes to Ogg Opus; 160 kbps keeps that second encode clean.

## Limits and fallbacks

- `AudioEncoder` missing: the clean-up card is disabled with a short note. The
  rest of the form is unchanged.
- Clips longer than 10 minutes: clean-up is offered but the render/encode is
  skipped with the message that long clips must be uploaded unprocessed.
  `shortcut:` — chunked rendering is the upgrade path.
- Any decode, denoise, render or encode failure shows an inline error and
  leaves the unprocessed publish available.
- RNNoise WASM (~4.8 MB) and `webm-muxer` are dynamically imported only when
  clean-up is first used, so the normal upload path stays light.

## Code layout

- `src/lib/audio/process-settings.ts` — types, defaults, clamping/normalisation.
  Pure, no browser or Tone imports, unit tested.
- `src/lib/audio/process.ts` — decode, denoise, render, peaks, Opus/WebM encode.
  Browser only; imported dynamically from the component.
- `src/components/clips/AudioProcessing.tsx` — the card: controls, debounce,
  render lifecycle, preview audio element and A/B toggle.
- `src/components/clips/UploadForm.tsx` — owns the enabled state, the processed
  `File` and sends it on submit.
- `src/components/ui/slider.tsx` — only if a Radix slider is used; a styled
  native `input[type=range]` is acceptable.

Dependencies: `tone`, `@shiguredo/rnnoise-wasm`, `webm-muxer`.

## Testing

- Vitest: defaults, clamping, chain construction from settings (which nodes are
  enabled), mono/balance interaction, denoise frame padding/mixing helper if it
  is pure.
- Playwright (Chromium, existing e2e harness): sign in as the e2e actor, upload
  a generated WAV, turn clean-up on, wait for the processed preview, publish,
  and assert the clip appears and its player starts. This is the proof the
  WebCodecs/RNNoise path works in a real browser.
- `pnpm lint`, `pnpm test`, `pnpm build`.

## Acceptance criteria

1. With clean-up off, uploads behave and look exactly as before.
2. Turning any control updates the processed preview without re-selecting the
   file, and Original/Processed both play.
3. A published processed clip plays from the dashboard and its stored audio is
   the processed version (server-measured duration matches).
4. Mono-only produces a mono stored clip; balance works on stereo sources.
5. All gates above pass, and the change adds no server-side code.

## Risks

- Tone.js offline rendering of a 10-minute clip is memory heavy; the cap and
  error handling cover it.
- The RNNoise WASM package is a large single-file module; keep it dynamically
  imported so it never enters the main bundle.
- WebCodecs Opus support differs per browser; the disabled state must be clear.
