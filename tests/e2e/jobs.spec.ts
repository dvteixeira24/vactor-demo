import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { E2E_MEMBERS, E2E_PASSWORD } from "./env";

const [POSTER, ACTOR] = E2E_MEMBERS;
const screenshots = path.join(process.cwd(), "artifacts", "screenshots");

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/dashboard");
}

async function shot(page: Page, name: string) {
  mkdirSync(screenshots, { recursive: true });
  for (const width of [360, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.screenshot({
      path: path.join(screenshots, `${name}-${width}.png`),
      fullPage: true,
    });
  }
  await page.setViewportSize({ width: 1280, height: 900 });
}

async function capturedMail(dir: string) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const files = readdirSync(dir).filter((file) => file.endsWith(".json"));
    if (files.length > 0) {
      return JSON.parse(readFileSync(path.join(dir, files[0]), "utf8")) as {
        subject: string;
        text: string;
        to: string;
      };
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`No captured offer email in ${dir}`);
}

test("a member posts a job, another offers, and the poster sees it in the inbox", async ({
  browser,
}) => {
  const mailDir = process.env.E2E_MAIL_DIR;
  expect(mailDir, "global setup must expose the capture directory").toBeTruthy();

  const posterContext = await browser.newContext();
  const actorContext = await browser.newContext();
  const poster = await posterContext.newPage();
  const actor = await actorContext.newPage();

  try {
    await login(poster, POSTER.email);
    await poster.goto("/jobs/new");
    await shot(poster, "job-form");

    const title = `E2E brand spot ${Date.now()}`;
    await poster.getByLabel("Job title").fill(title);
    await poster
      .getByLabel("Description")
      .fill(
        "A warm thirty-second spot for a national brand campaign. English US, broadcast usage for one year.",
      );
    await poster.getByLabel("Budget from").fill("250");
    await poster.getByLabel("Budget to").fill("600");
    await poster.getByLabel("Tags (optional)").fill("Warm, Conversational");
    await poster.getByRole("button", { name: "Post job" }).click();
    await poster.waitForURL(/\/jobs\/[0-9a-f-]+$/);
    const jobUrl = poster.url();
    await expect(poster.getByRole("heading", { name: title })).toBeVisible();

    await login(actor, ACTOR.email);
    await actor.goto(jobUrl);
    await actor.getByLabel("Your rate").fill("450");
    await actor.getByLabel("Basis").selectOption("fixed");
    await actor
      .getByLabel("Message")
      .fill("I can deliver this warm, conversational read tomorrow.");
    await actor.getByRole("button", { name: "Submit offer" }).click();
    await expect(actor.getByText("Offer submitted.")).toBeVisible();

    await poster.goto("/dashboard/inbox");
    await expect(poster.getByRole("heading", { name: "Inbox" })).toBeVisible();
    await expect(poster.getByText(ACTOR.name)).toBeVisible();
    await expect(poster.getByText("New", { exact: true })).toBeVisible();
    await expect(poster.getByRole("link", { name: title })).toBeVisible();
    await shot(poster, "inbox");

    await poster.goto(`${jobUrl}#offers`);
    await expect(
      poster.getByRole("heading", { name: "Offers received" }),
    ).toBeVisible();
    await expect(poster.getByText(ACTOR.name)).toBeVisible();
    await expect(poster.getByText(/USD 450/)).toBeVisible();
    await shot(poster, "job-with-offers");

    const mail = await capturedMail(mailDir!);
    expect(mail.to).toBe(POSTER.email);
    expect(mail.subject).toContain(title);
    expect(mail.text).toContain(ACTOR.name);
    expect(mail.text).toContain("USD 450 fixed");
    expect(mail.text).toContain("/dashboard/inbox");
  } finally {
    await posterContext.close();
    await actorContext.close();
  }
});
