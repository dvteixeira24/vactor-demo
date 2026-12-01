import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// One DATA_DIR per run: auth wipes the directory, so a lingering worker from
// a previous run, or a second run started too soon, must not share it.
const dataDir = mkdtempSync(path.join(tmpdir(), "vactor-test-"));
process.on("exit", () => {
  try {
    rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  } catch {
    // A leftover temp dir is harmless; exit code matters more.
  }
});

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    // Every file shares this run's DATA_DIR, and the encode tests keep temp
    // files in it while ffmpeg runs; running files at once races their cleanup.
    fileParallelism: false,
    env: { DATA_DIR: dataDir },
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
});
