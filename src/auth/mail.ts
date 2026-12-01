import { Resend } from "resend";
import { safeCallbackUrl } from "@/lib/redirects";
import type { AuthEnv } from "./env";

type MailEnv = Pick<AuthEnv, "BETTER_AUTH_URL" | "RESEND_API_KEY" | "EMAIL_FROM">;
type AuthMail = { user: { email: string }; url: string; token: string };
type ResendError = { name: string; message: string; statusCode: number | null };

export function isMailConfigured(env: MailEnv): boolean {
  return Boolean(env.RESEND_API_KEY && env.EMAIL_FROM);
}

export async function sendAuthMail(env: MailEnv, kind: "verify" | "reset", mail: AuthMail) {
  const apiKey = env.RESEND_API_KEY;
  const from = env.EMAIL_FROM;
  if (!apiKey || !from) {
    console.error("Vactor auth email is not configured: RESEND_API_KEY and EMAIL_FROM are required");
    throw new Error("Email delivery is not configured");
  }

  const origin = new URL(env.BETTER_AUTH_URL).origin;
  const verification = kind === "verify";
  const link = new URL(verification ? "/api/auth/verify-email" : `/api/auth/reset-password/${encodeURIComponent(mail.token)}`, origin);
  const landing = new URL(verification ? "/verify-email" : "/reset-password", origin);
  if (verification) {
    const incoming = safeCallbackUrl(new URL(mail.url).searchParams.get("callbackURL"));
    const callback = new URL(incoming, origin);
    landing.searchParams.set("verified", "1");
    if (callback.pathname === "/verify-email") {
      landing.searchParams.set("callbackUrl", safeCallbackUrl(callback.searchParams.get("callbackUrl")));
    }
    link.searchParams.set("token", mail.token);
  }
  link.searchParams.set("callbackURL", landing.href);

  const subject = verification ? "Verify your Vactor email" : "Reset your Vactor password";
  const action = verification ? "Verify email address" : "Reset password";
  const detail = verification
    ? "Verify this address to finish creating your Vactor account. This link expires in one hour."
    : "Use this link to choose a new Vactor password. This link expires in 30 minutes and can only be used once.";
  const ignore = "If you didn't request this, you can ignore this email.";
  const href = link.href.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(mail.token));
  const tokenId = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const idempotencyKey = `vactor-${kind}/${tokenId}`;

  let lastError: ResendError | undefined;
  for (let attempt = 0; attempt < 3; attempt++) {
    const { error } = await new Resend(apiKey).emails.send({
      from,
      to: mail.user.email,
      subject,
      text: `${detail}\n\n${link.href}\n\n${ignore}`,
      html: `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5"><p>${detail}</p><p><a href="${href}">${action}</a></p><p>${ignore}</p></div>`,
    }, { idempotencyKey });
    if (!error) return;

    lastError = error;
    const retryable = error.statusCode === 429 || (error.statusCode ?? 0) >= 500;
    if (!retryable || attempt === 2) break;
    await new Promise((resolve) => setTimeout(resolve, 100 * 2 ** attempt));
  }

  console.error(`Vactor ${kind} email failed: ${lastError?.message ?? "unknown Resend error"}`);
  throw new Error(lastError?.message ?? "Resend rejected the message");
}
