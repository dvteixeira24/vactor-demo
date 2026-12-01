import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Resend } from "resend";
import { authEnv, type AuthEnv } from "@/auth/env";
import { isMailConfigured } from "@/auth/mail";

export type OfferNotice = {
  to: string;
  jobTitle: string;
  actorName: string;
  rate: string;
  offerId: string;
};

type MailEnv = Pick<AuthEnv, "BETTER_AUTH_URL" | "RESEND_API_KEY" | "EMAIL_FROM">;
export type OfferEmail = { subject: string; text: string; html: string };
type Sender = (
  env: MailEnv,
  notice: OfferNotice,
  email: OfferEmail,
) => Promise<{ error: { message?: string } | null }>;

export function offerInboxUrl(env: MailEnv): string {
  return new URL("/dashboard/inbox", new URL(env.BETTER_AUTH_URL).origin).href;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function buildOfferEmail(
  notice: OfferNotice,
  env: MailEnv,
): OfferEmail {
  const inbox = offerInboxUrl(env);
  const subject = `New offer for "${notice.jobTitle}"`;
  const text = `${notice.actorName} sent an offer for "${notice.jobTitle}".\n\nRate: ${notice.rate}\n\nOpen your inbox: ${inbox}`;
  const html = `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5"><p>${escapeHtml(notice.actorName)} sent an offer for <strong>${escapeHtml(notice.jobTitle)}</strong>.</p><p>Rate: ${escapeHtml(notice.rate)}</p><p><a href="${escapeHtml(inbox)}">Open your inbox</a></p></div>`;
  return { subject, text, html };
}

async function resendSend(
  env: MailEnv,
  notice: OfferNotice,
  email: OfferEmail,
): Promise<{ error: { message?: string } | null }> {
  const { error } = await new Resend(env.RESEND_API_KEY).emails.send(
    {
      from: env.EMAIL_FROM!,
      to: notice.to,
      subject: email.subject,
      text: email.text,
      html: email.html,
    },
    { idempotencyKey: `vactor-offer/${notice.offerId}` },
  );
  return { error };
}

/**
 * Fire-and-forget notification for one new offer. Never throws: a missing
 * configuration or a Resend failure is logged so the offer itself succeeds.
 * With MAIL_CAPTURE_DIR set (tests), the message is written there instead of
 * being sent.
 */
export async function sendOfferNotice(
  notice: OfferNotice,
  options: { env?: MailEnv; send?: Sender } = {},
): Promise<void> {
  const env = options.env ?? authEnv();
  if (!isMailConfigured(env)) {
    console.error(
      "Vactor offer email is not configured: RESEND_API_KEY and EMAIL_FROM are required",
    );
    return;
  }

  const email = buildOfferEmail(notice, env);
  try {
    const captureDir = process.env.MAIL_CAPTURE_DIR;
    if (captureDir) {
      await mkdir(captureDir, { recursive: true });
      await writeFile(
        path.join(captureDir, `${notice.offerId}.json`),
        JSON.stringify({ ...notice, ...email, inboxUrl: offerInboxUrl(env) }),
        "utf8",
      );
      return;
    }

    const { error } = await (options.send ?? resendSend)(env, notice, email);
    if (error) {
      console.error(
        `Vactor offer email failed: ${error.message ?? "unknown Resend error"}`,
      );
    }
  } catch (error) {
    console.error(
      "Vactor offer email failed:",
      error instanceof Error ? error.message : String(error),
    );
  }
}
