import type { Metadata } from "next";
import Link from "next/link";
import { AuthRecoveryForm } from "@/components/auth/AuthRecoveryForm";
import { safeCallbackUrl } from "@/lib/redirects";

export const metadata: Metadata = { title: "Verify your email", referrer: "no-referrer" };

export default async function VerifyEmailPage({ searchParams }: PageProps<"/verify-email">) {
  const { callbackUrl, verified, error, sent } = await searchParams;
  const next = encodeURIComponent(safeCallbackUrl(typeof callbackUrl === "string" ? callbackUrl : null));
  const success = verified === "1" && !error;
  const mailFailed = sent === "0" && !success && !error;
  const title = success
    ? "Email verified"
    : error
      ? "Verification link unavailable"
      : mailFailed
        ? "Account created"
        : "Check your email";
  const detail = success
    ? "Your email is verified, even if you've already used this link. Sign in to continue to Vactor."
    : error === "TOKEN_EXPIRED"
      ? "This link expired. Request a new verification email below."
      : error ? "This link is invalid. Request a new verification email below."
        : mailFailed
          ? "Your account exists, but we couldn't send the verification email. Request another one below."
          : "If your address needs verification, look for a Vactor email. If it hasn't arrived, you can request another one below.";

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1 text-center">
        <h1 className="font-heading text-3xl font-semibold tracking-tight">{title}</h1>
        <p className="text-sm text-muted-foreground">{detail}</p>
      </header>
      {!success && <AuthRecoveryForm mode="resend" verificationPath={`/verify-email?callbackUrl=${next}`} />}
      <Link href={`/login?callbackUrl=${next}`} className="text-center text-sm font-medium text-primary hover:text-foreground">
        Sign in
      </Link>
    </div>
  );
}
