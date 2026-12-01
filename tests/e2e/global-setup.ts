import { execSync, spawn, spawnSync, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { E2E_BASE_URL, E2E_PORT } from "./env";

const require = createRequire(path.join(process.cwd(), "package.json"));
const nextBin = require.resolve("next/dist/bin/next");

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function stopServer(server: ChildProcess) {
  if (!server.pid || server.exitCode !== null) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(server.pid), "/T", "/F"], {
      stdio: "ignore",
    });
  } else {
    try {
      process.kill(-server.pid, "SIGTERM");
    } catch {
      server.kill("SIGTERM");
    }
  }
  await Promise.race([
    new Promise<void>((resolve) => server.once("exit", () => resolve())),
    sleep(5000),
  ]);
}

async function waitForServer(server: ChildProcess, timeoutMs = 120_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) {
      throw new Error(`E2E dev server exited before becoming ready (code ${server.exitCode}).`);
    }
    try {
      const response = await fetch(`${E2E_BASE_URL}/api/health`);
      if (response.ok) return;
    } catch {
      // Still starting.
    }
    await sleep(500);
  }
  throw new Error(`E2E dev server did not answer at ${E2E_BASE_URL} within ${timeoutMs}ms.`);
}

/**
 * Gives every run its own empty SQLite + media directory, seeded from scratch,
 * so browser tests never depend on a hand-seeded data/ or .wrangler state.
 */
export default async function globalSetup() {
  const occupied = await fetch(`${E2E_BASE_URL}/api/health`)
    .then(() => true)
    .catch(() => false);
  if (occupied) {
    throw new Error(
      `Something is already serving ${E2E_BASE_URL}. Stop it or set E2E_PORT to a free port.`,
    );
  }

  const dataDir = mkdtempSync(path.join(tmpdir(), "vactor-e2e-"));
  const env = {
    ...process.env,
    DATA_DIR: dataDir,
    BETTER_AUTH_SECRET: "e2e-only-secret-at-least-thirty-two-characters",
    BETTER_AUTH_URL: E2E_BASE_URL,
    PORT: String(E2E_PORT),
  };

  execSync("pnpm db:migrate", { cwd: process.cwd(), env, stdio: "inherit" });
  execSync("pnpm db:seed", { cwd: process.cwd(), env, stdio: "inherit" });

  const server = spawn(process.execPath, [nextBin, "dev", "--port", String(E2E_PORT)], {
    cwd: process.cwd(),
    env,
    stdio: "inherit",
    detached: process.platform !== "win32",
  });

  try {
    await waitForServer(server);
  } catch (error) {
    await stopServer(server);
    rmSync(dataDir, { recursive: true, force: true });
    throw error;
  }

  return async () => {
    await stopServer(server);
    for (let attempt = 0; attempt < 20; attempt += 1) {
      try {
        rmSync(dataDir, { recursive: true, force: true });
        return;
      } catch {
        await sleep(250);
      }
    }
    console.warn(`Could not remove E2E data directory ${dataDir}`);
  };
}
