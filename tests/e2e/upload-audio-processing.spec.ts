import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { E2E_MEMBERS, E2E_PASSWORD } from "./env";

const [, ACTOR] = E2E_MEMBERS;
const artifacts = path.join(process.cwd(), "artifacts");

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/dashboard");
}

/** A mono 16-bit PCM WAV: a 440 Hz tone plus broadband noise for RNNoise. */
function makeWav(seconds = 2, sampleRate = 48_000): Buffer {
  const numSamples = Math.floor(seconds * sampleRate);
  const numChannels = 1;
  const bitsPerSample = 16;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = numSamples * blockAlign;
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write("RIFF", 0, "ascii");
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8, "ascii");
  buffer.write("fmt ", 12, "ascii");
  buffer.writeUInt32LE(16, 16); // fmt chunk size
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(numChannels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * blockAlign, 28);
  buffer.writeUInt16LE(blockAlign, 32);
  buffer.writeUInt16LE(bitsPerSample, 34);
  buffer.write("data", 36, "ascii");
  buffer.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i += 1) {
    const t = i / sampleRate;
    const value =
      Math.sin(2 * Math.PI * 440 * t) * 0.5 + (Math.random() - 0.5) * 0.15;
    buffer.writeInt16LE(
      Math.max(-32768, Math.min(32767, Math.round(value * 32767))),
      44 + i * blockAlign,
    );
  }
  return buffer;
}

test("uploading with clean-up publishes a processed clip whose player starts", async ({
  browser,
}) => {
  test.setTimeout(180_000); // WASM load, offline render and encode exceed the 30s default.

  const context = await browser.newContext();
  const page = await context.newPage();
  const title = `E2E cleaned clip ${Date.now()}`;

  try {
    await login(page, ACTOR.email);
    await page.goto("/dashboard/clips/new");

    await page.setInputFiles('input[type="file"]', {
      name: "cleanup-test.wav",
      mimeType: "audio/wav",
      buffer: makeWav(2),
    });

    // Analysis finishes, which reveals the clean-up card.
    await expect(
      page.getByRole("switch", { name: "Clean up audio" }),
    ).toBeVisible({ timeout: 30_000 });

    // The first preview plays the selected file and its waveform seeks.
    await page.getByRole("button", { name: "Play selected file" }).click();
    await expect(
      page.getByRole("button", { name: "Pause selected file" }),
    ).toBeVisible();
    await page.getByRole("slider", { name: "Seek within preview" }).click();

    await page.getByLabel("Title").fill(title);

    await page.getByRole("switch", { name: "Clean up audio" }).click();

    // Publishing stays disabled until the processed preview is ready.
    await expect(
      page.getByRole("button", { name: "Publish clip" }),
    ).toBeDisabled();

    // The cleaned preview is ready once its play button appears (render +
    // encode done), so publishing sends the processed audio.
    await expect(
      page.getByRole("button", { name: "Play preview" }),
    ).toBeEnabled({ timeout: 60_000 });

    // The cleaned preview seeks, and the A/B switch swaps the waveform source.
    const cleaned = page.getByRole("slider", {
      name: "Seek within the cleaned audio",
    });
    await cleaned.click();
    await expect(cleaned).toHaveAttribute("aria-valuenow", /[1-9]/);

    await page.getByRole("radio", { name: "Original" }).click();
    await expect(
      page.getByRole("slider", { name: "Seek within the original audio" }),
    ).toBeVisible();
    await page.getByRole("radio", { name: "Processed" }).click();

    // RNNoise suppresses a pure tone, which would read as a flat (broken)
    // preview; re-render with noise reduction off so the waveform is visible.
    await page.getByRole("switch", { name: "Noise reduction" }).click();
    await expect(
      page.getByRole("button", { name: "Publish clip" }),
    ).toBeEnabled({ timeout: 60_000 });

    mkdirSync(artifacts, { recursive: true });
    await page.screenshot({
      path: path.join(artifacts, "upload-cleanup-preview.png"),
      fullPage: true,
    });

    await page.getByRole("button", { name: "Publish clip" }).click();
    await page.waitForURL("**/dashboard/clips");
    await expect(page.getByText(title)).toBeVisible();

    // The published clip exists and its player starts from the profile page.
    await page.goto("/actors/avery-actor");
    await page.getByRole("button", { name: `Play ${title}` }).click();
    await expect(
      page.getByRole("region", { name: "Audio player" }),
    ).toBeVisible({ timeout: 15_000 });
  } finally {
    await context.close();
  }
});
