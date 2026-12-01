import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, type Page, type Request } from "@playwright/test";
import sharp from "sharp";
import { E2E_BASE_URL, E2E_MEMBERS, E2E_PASSWORD } from "./env";

const [POSTER, ACTOR] = E2E_MEMBERS;

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/dashboard");
}

/** Writes a solid PNG of the given size to a fresh temp dir and returns its path. */
async function writePng(width: number, height: number): Promise<string> {
  const dir = mkdtempSync(path.join(tmpdir(), "vactor-e2e-image-"));
  const file = path.join(dir, `${width}x${height}.png`);
  const buffer = await sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 210, g: 70, b: 40, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
  writeFileSync(file, buffer);
  return file;
}

/** Counts POST /api/images requests so the test can assert none fire before Save. */
function trackImagePosts(page: Page): { count: () => number; stop: () => void } {
  let posts = 0;
  const handler = (request: Request) => {
    if (
      request.method() === "POST" &&
      new URL(request.url()).pathname === "/api/images"
    ) {
      posts += 1;
    }
  };
  page.on("request", handler);
  return {
    count: () => posts,
    stop: () => page.off("request", handler),
  };
}

async function dragInCropper(page: Page): Promise<void> {
  const cropper = page.getByRole("dialog").locator(".reactEasyCrop_Container");
  await expect(cropper).toBeVisible();
  const box = await cropper.boundingBox();
  if (!box) throw new Error("cropper has no bounding box");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 40, y + 24, { steps: 8 });
  await page.mouse.up();
}

async function readMedia(
  page: Page,
  url: string,
): Promise<{ contentType: string | null; width: number; height: number }> {
  const response = await page.request.get(`${E2E_BASE_URL}${url}`);
  expect(response.status(), `fetching ${url}`).toBe(200);
  const meta = await sharp(await response.body()).metadata();
  return {
    contentType: response.headers()["content-type"] ?? null,
    width: meta.width ?? 0,
    height: meta.height ?? 0,
  };
}

test("photo upload crops and stores a 512x512 jpeg", async ({ page }) => {
  const fixture = await writePng(1200, 900);
  const posts = trackImagePosts(page);

  await login(page, POSTER.email);
  await page.goto("/dashboard/profile");
  await expect(page.getByRole("heading", { name: "Profile" })).toBeVisible();

  // The avatar upload is the first of the two hidden file inputs.
  await page.locator('input[type="file"]').first().setInputFiles(fixture);

  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Crop your photo")).toBeVisible();

  const save = page.getByRole("button", { name: "Save", exact: true });
  await expect(save).toBeEnabled();

  await dragInCropper(page);
  await page.getByLabel("Zoom").press("ArrowRight");

  // Nothing is uploaded until Save is clicked.
  expect(posts.count()).toBe(0);

  await save.click();
  await expect(dialog).toBeHidden();
  expect(posts.count()).toBe(1);

  const preview = page.locator('img[src^="/api/media/avatars/"]');
  await expect(preview).toBeVisible();
  const src = await preview.getAttribute("src");
  expect(src).toMatch(/^\/api\/media\/avatars\//);

  const media = await readMedia(page, src!);
  expect(media.contentType).toBe("image/jpeg");
  expect(media.width).toBe(512);
  expect(media.height).toBe(512);

  posts.stop();
});

test("cover upload crops and stores a 1600x533 jpeg", async ({ page }) => {
  const fixture = await writePng(2400, 900);

  await login(page, ACTOR.email);
  await page.goto("/dashboard/profile");
  await expect(page.getByRole("heading", { name: "Profile" })).toBeVisible();

  // The cover upload is the second of the two hidden file inputs.
  await page.locator('input[type="file"]').nth(1).setInputFiles(fixture);

  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Crop your cover")).toBeVisible();

  const save = page.getByRole("button", { name: "Save", exact: true });
  await expect(save).toBeEnabled();

  await dragInCropper(page);
  await page.getByLabel("Zoom").press("ArrowRight");

  await save.click();
  await expect(dialog).toBeHidden();

  const preview = page.locator('div[style*="/api/media/covers/"]');
  await expect(preview).toBeVisible();
  const style = await preview.getAttribute("style");
  const src = style!.match(/url\("([^"]+)"\)/)?.[1];
  expect(src).toMatch(/^\/api\/media\/covers\//);

  const media = await readMedia(page, src!);
  expect(media.contentType).toBe("image/jpeg");
  expect(media.width).toBe(1600);
  expect(media.height).toBe(533);
});
