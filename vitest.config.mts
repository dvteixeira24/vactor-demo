import { defineConfig } from "vitest/config";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    // Every file shares one DATA_DIR, and the encode tests keep temp files in
    // it while ffmpeg runs; running files at once races their cleanup.
    fileParallelism: false,
    env: { DATA_DIR: path.join(tmpdir(), "vactor-test-data") },
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
});
