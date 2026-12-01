import { expect, test } from "@playwright/test";

test("visitors can open the privacy policy and terms from the footer and signup", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });

  for (const source of ["/", "/signup"]) {
    for (const [path, title] of [["/privacy", "Privacy Policy"], ["/terms", "Terms of Service"]]) {
      await page.goto(source);
      const area = source === "/"
        ? page.getByRole("navigation", { name: "Footer" })
        : page.getByText(/By creating an account/);
      if (source === "/signup") await expect(area).toContainText("you confirm you are 18 or over");
      await area.getByRole("link", { name: title, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
      await expect(page.locator('time[datetime="2026-12-01"]')).toBeVisible();
      await expect(page.getByRole("article")).toContainText(
        path === "/privacy" ? "Vactor accounts are for people aged 18 and over" : "You must be at least 18",
      );
    }
  }
});

test("signup fields are keyboard reachable and the submit target is at least 44px tall", async ({
  page,
}) => {
  await page.goto("/signup");
  const name = page.getByLabel("Display name");
  const email = page.getByLabel("Email", { exact: true });
  const password = page.getByLabel("Password", { exact: true });
  const submit = page.getByRole("button", { name: "Create account" });
  await name.focus();
  await page.keyboard.press("Tab");
  await expect(email).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(password).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(submit).toBeFocused();
  const focus = await submit.evaluate((element) => {
    const style = getComputedStyle(element);
    return { outline: style.outlineStyle, shadow: style.boxShadow };
  });
  expect(focus.outline !== "none" || focus.shadow !== "none").toBe(true);
  await page.setViewportSize({ width: 360, height: 800 });
  expect((await submit.boundingBox())?.height).toBeGreaterThanOrEqual(44);
});

test("home search has a 44px touch target", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  const search = page.getByRole("button", { name: "Search", exact: true });
  expect((await search.boundingBox())?.height).toBeGreaterThanOrEqual(44);
});

test("home shows demo clips and the global player starts", async ({ page }) => {
  await page.goto("/");

  await expect(
    page.getByRole("heading", { name: /latest demos|demos|results/i }).first(),
  ).toBeVisible();

  const play = page.getByRole("button", { name: /^Play / }).first();
  await expect(play).toBeVisible();
  // A click before the player mounts is a no-op, so retry until it takes.
  await expect(async () => {
    await play.click();
    await expect(
      page.getByRole("region", { name: "Audio player" }),
    ).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
});

test("actor directory links to a public profile with clips", async ({
  page,
}) => {
  await page.goto("/actors");
  await expect(page.getByRole("heading", { name: "Actors" })).toBeVisible();

  await page
    .getByRole("link", { name: /Mara Ellison/ })
    .first()
    .click();
  await expect(page.getByRole("heading", { name: "Demo clips" })).toBeVisible();
});

test("job board opens a role or shows the empty state", async ({ page }) => {
  await page.goto("/jobs");
  const firstJob = page.locator('a[href^="/jobs/"]:not([href="/jobs/new"])').first();
  if ((await firstJob.count()) === 0) {
    // A stale local seed can leave no open jobs.
    await expect(page.getByText(/No jobs match those filters/)).toBeVisible();
    return;
  }
  await firstJob.click();

  await expect(page.getByText(/Sign in to submit an offer/)).toBeVisible();
  await expect(page.getByText(/Budget/)).toBeVisible();
});
