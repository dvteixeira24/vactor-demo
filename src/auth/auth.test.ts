import { readdir, readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getPlatformProxy } from "wrangler";
import type { CreateEmailOptions, CreateEmailRequestOptions } from "resend";
import { createAuth } from "./index";

const { getCloudflareContext, send } = vi.hoisted(() => ({
  getCloudflareContext: vi.fn(),
  send: vi.fn<(email: CreateEmailOptions, options: CreateEmailRequestOptions) => Promise<object>>()
    .mockResolvedValue({ data: { id: "mock-email" }, error: null }),
}));
vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext }));
vi.mock("resend", () => ({ Resend: class { emails = { send }; } }));

const canonical = "https://vactor.d99.xyz";
const legacy = "https://vactor.dvt24.workers.dev";
const password = "some initial password";
const newPassword = "some replacement password";
let platform: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
const tasks: Promise<unknown>[] = [];
let clientId = 0;

beforeAll(async () => {
  platform = await getPlatformProxy({ persist: false });
  getCloudflareContext.mockResolvedValue({
    env: {
      DB: platform.env.DB,
      BETTER_AUTH_SECRET: "test-only-secret-at-least-thirty-two-characters",
      BETTER_AUTH_URL: canonical,
      RESEND_API_KEY: "stub-key",
      EMAIL_FROM: "Vactor <accounts@example.com>",
    },
    ctx: { waitUntil: (task: Promise<unknown>) => { tasks.push(task); } },
  });
  const files = await readdir(new URL("../../drizzle/", import.meta.url));
  for (const file of files.filter((name) => name.startsWith("0000_") || name.endsWith("_auth_rate_limit.sql"))) {
    const sql = await readFile(new URL(`../../drizzle/${file}`, import.meta.url), "utf8");
    await platform.env.DB.batch(sql.split("--> statement-breakpoint")
      .filter((statement) => statement.trim())
      .map((statement) => platform.env.DB.prepare(statement)));
  }
}, 20_000);

afterAll(async () => { await platform?.dispose(); });

function client(origin = legacy) {
  const ip = `192.0.2.${++clientId}`;
  return async (path: string, body?: object, cookie?: string) => {
    const headers = new Headers({ "cf-connecting-ip": ip });
    if (cookie) headers.set("cookie", cookie);
    if (body) {
      headers.set("origin", origin);
      headers.set("content-type", "application/json");
    }
    const url = new URL(path.startsWith("https:") ? path : `/api/auth/${path}`, origin);
    return (await createAuth()).handler(new Request(url, {
      headers,
      method: body ? "POST" : "GET",
      body: body ? JSON.stringify(body) : undefined,
    }));
  };
}

async function lastLink() {
  await Promise.all(tasks.splice(0));
  const call = send.mock.lastCall;
  expect(call).toBeDefined();
  const link = call?.[0].text?.match(/https:\/\/\S+/)?.[0];
  expect(link).toBeDefined();
  expect(call?.[0].html).toContain("<a href=");
  expect(call?.[1].idempotencyKey).toMatch(/^vactor-(verify|reset)\/[a-f0-9]{64}$/);
  return new URL(link!);
}

describe("auth on local D1 with stubbed Resend", () => {
  it("rejects an unknown domain on the signup API, and normalizes allowed addresses", async () => {
    const request = client();
    const rejected = await request("sign-up/email", { email: "voice@studio.example", name: "Voice", password });
    expect(rejected.status).toBe(400);
    expect(await rejected.json()).toMatchObject({ code: "PUBLIC_EMAIL_REQUIRED" });
    const accepted = await request("sign-up/email", { email: "  Normalize@GMAIL.COM ", name: "Voice", password });
    expect(accepted.status).toBe(200);
    expect(await accepted.json()).toMatchObject({ user: { email: "normalize@gmail.com" }, token: null });
    await lastLink();
  });

  it("sends a canonical 1-hour link, rejects expired verification, and requires sign-in after verification", async () => {
    const email = "verify@gmail.com";
    const request = client();
    const signup = await request("sign-up/email", {
      email, name: "Voice", password, callbackURL: "/verify-email?callbackUrl=%2Fdashboard%2Fprofile",
    });
    expect(signup.status).toBe(200);
    expect(signup.headers.get("set-cookie")).toBeNull();
    const link = await lastLink();
    expect(link.origin).toBe(canonical);
    const callback = new URL(link.searchParams.get("callbackURL")!, canonical);
    expect(callback.pathname).toBe("/verify-email");
    expect(callback.searchParams.get("callbackUrl")).toBe("/dashboard/profile");
    const payload = JSON.parse(Buffer.from(link.searchParams.get("token")!.split(".")[1], "base64url").toString());
    expect(payload.exp - payload.iat).toBe(3600);
    const blocked = await request("sign-in/email", { email, password });
    expect(blocked.status).toBe(403);
    expect(await blocked.json()).toMatchObject({ code: "EMAIL_NOT_VERIFIED" });

    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime((payload.exp + 1) * 1000);
    try {
      const expired = await request(link.href);
      expect(expired.headers.get("location")).toContain("error=TOKEN_EXPIRED");
    } finally { vi.useRealTimers(); }

    const verified = await request(link.href);
    expect(verified.headers.get("location")).toBe(callback.href);
    expect(verified.headers.get("set-cookie")).toBeNull();
    expect((await request(link.href)).headers.get("location")).toBe(callback.href);
    expect((await request("sign-in/email", { email, password })).status).toBe(200);
  });

  it("lets legacy custom-domain accounts verify and keeps the callback on Vactor", async () => {
    const email = "legacy@studio.example";
    await platform.env.DB.prepare("INSERT INTO user (id, name, email) VALUES ('legacy', 'Legacy', ?)")
      .bind(email).run();
    const request = client();
    const response = await request("send-verification-email", {
      email, callbackURL: "/verify-email?callbackUrl=https%3A%2F%2Funtrusted.example%2F",
    });
    expect(response.status).toBe(200);
    const location = (await request((await lastLink()).href)).headers.get("location")!;
    const callback = new URL(location);
    expect(callback.origin).toBe(canonical);
    expect(callback.searchParams.get("callbackUrl")).toBe("/dashboard");
    const account = await platform.env.DB.prepare("SELECT email_verified FROM user WHERE id = 'legacy'").first();
    expect(account).toMatchObject({ email_verified: 1 });
  });

  it("enforces a 30-minute reset expiry, consumes a token once, and revokes sessions", async () => {
    const email = "recover@gmail.com";
    const request = client(canonical);
    expect((await request("sign-up/email", { email, name: "Voice", password })).status).toBe(200);
    await request((await lastLink()).href);
    const signedIn = await request("sign-in/email", { email, password });
    const cookie = signedIn.headers.getSetCookie().map((value) => value.split(";")[0]).join("; ");
    expect(cookie).not.toBe("");

    const start = Date.now();
    const response = await request("request-password-reset", { email });
    const unknown = await request("request-password-reset", { email: "nonexistent@gmail.com" });
    expect(await response.json()).toEqual(await unknown.json());
    const expiredLink = await lastLink();
    expect(expiredLink.origin).toBe(canonical);
    const expiredToken = expiredLink.pathname.split("/").at(-1)!;
    const record = await platform.env.DB.prepare(
      "SELECT expires_at FROM verification WHERE identifier = ?",
    ).bind(`reset-password:${expiredToken}`).first<number>("expires_at");
    expect(record).toBeGreaterThanOrEqual(start + 1_800_000);
    expect(record).toBeLessThanOrEqual(Date.now() + 1_800_000);
    await platform.env.DB.prepare("UPDATE verification SET expires_at = 1 WHERE identifier = ?")
      .bind(`reset-password:${expiredToken}`).run();
    expect((await request(expiredLink.href)).headers.get("location")).toContain("error=INVALID_TOKEN");
    expect((await request("reset-password", { token: expiredToken, newPassword })).status).toBe(400);

    await request("request-password-reset", { email });
    const reset = await request((await lastLink()).href);
    const resetPage = new URL(reset.headers.get("location")!);
    expect(resetPage.pathname).toBe("/reset-password");
    const token = resetPage.searchParams.get("token");
    const attempts = await Promise.all([request("reset-password", { token, newPassword }), request("reset-password", { token, newPassword })]);
    expect(attempts.map(({ status }) => status).sort()).toEqual([200, 400]);
    expect((await request("reset-password", { token, newPassword })).status).toBe(400);
    expect(await (await request("get-session", undefined, cookie)).json()).toBeNull();
    expect((await request("sign-in/email", { email, password })).status).toBe(401);
    expect((await request("sign-in/email", { email, password: newPassword })).status).toBe(200);
  });

  it("persists resend cooldowns across auth instances and uses separate Workers IP buckets", async () => {
    const request = client();
    const body = { email: "unknown@gmail.com" };
    expect((await request("send-verification-email", body)).status).toBe(200);
    expect((await request("send-verification-email", body)).status).toBe(429);
    expect((await client()("send-verification-email", body)).status).toBe(200);
  });
});
