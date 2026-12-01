import type { Metadata } from "next";
import Link from "next/link";
import { AuthRecoveryForm } from "@/components/auth/AuthRecoveryForm";

export const metadata: Metadata = { title: "Reset password", referrer: "no-referrer" };

export default async function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  const { token, error } = await searchParams;
  const canReset = typeof token === "string" && token.length > 0 && !error;
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1 text-center">
        <h1 className="font-heading text-3xl font-semibold tracking-tight">
          {canReset ? "Choose a new password" : "Reset link unavailable"}
        </h1>
        <p className="text-sm text-muted-foreground">
          {canReset ? "Use at least eight characters." : "This link is invalid, expired, or already used."}
        </p>
      </header>
      {canReset && <AuthRecoveryForm mode="reset" token={token} />}
      <Link href="/forgot-password" className="text-center text-sm font-medium text-primary hover:text-foreground">
        Request a new reset link
      </Link>
    </div>
  );
}
