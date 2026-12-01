import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildOfferEmail, sendOfferNotice, type OfferNotice } from "./offer-mail";

const notice: OfferNotice = {
  to: "poster@example.com",
  jobTitle: "Warm brand narrator",
  actorName: "Mara Ellison",
  rate: "USD 450 fixed",
  offerId: "offer-1",
};

const env = {
  BETTER_AUTH_URL: "https://vactor.test",
  RESEND_API_KEY: "re_test",
  EMAIL_FROM: "Vactor <hello@vactor.test>",
};

type TestSender = (
  env: unknown,
  notice: OfferNotice,
  email: unknown,
) => Promise<{ error: { message?: string } | null }>;

afterEach(() => {
  vi.restoreAllMocks();
  delete process.env.MAIL_CAPTURE_DIR;
});

describe("buildOfferEmail", () => {
  it("names the job, actor, rate and inbox link", () => {
    const email = buildOfferEmail(notice, env);
    expect(email.subject).toContain("Warm brand narrator");
    expect(email.text).toContain("Mara Ellison");
    expect(email.text).toContain("USD 450 fixed");
    expect(email.text).toContain("https://vactor.test/dashboard/inbox");
    expect(email.html).toContain("https://vactor.test/dashboard/inbox");
  });
});

describe("sendOfferNotice", () => {
  it("sends one message through the injected sender", async () => {
    const send = vi.fn<TestSender>(async () => ({ error: null }));
    await sendOfferNotice(notice, { env, send });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][1]).toMatchObject({
      to: "poster@example.com",
      jobTitle: "Warm brand narrator",
    });
  });

  it("logs and does not send when mail is not configured", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const send = vi.fn<TestSender>(async () => ({ error: null }));
    await sendOfferNotice(notice, {
      env: { ...env, RESEND_API_KEY: undefined },
      send,
    });
    expect(send).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalled();
  });

  it("logs a sender failure without throwing", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(
      sendOfferNotice(notice, {
        env,
        send: async () => ({ error: { message: "Resend is down" } }),
      }),
    ).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining("Resend is down"),
    );
  });

  it("writes to MAIL_CAPTURE_DIR instead of sending", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "vactor-mail-"));
    process.env.MAIL_CAPTURE_DIR = dir;
    const send = vi.fn<TestSender>(async () => ({ error: null }));
    try {
      await sendOfferNotice(notice, { env, send });
      expect(send).not.toHaveBeenCalled();
      const captured = JSON.parse(
        readFileSync(path.join(dir, "offer-1.json"), "utf8"),
      ) as { subject: string; text: string };
      expect(captured.subject).toContain("Warm brand narrator");
      expect(captured.text).toContain("Mara Ellison");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
