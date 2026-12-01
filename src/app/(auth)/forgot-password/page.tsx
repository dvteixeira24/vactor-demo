import type { Metadata } from "next";
import Link from "next/link";
import { AuthRecoveryForm } from "@/components/auth/AuthRecoveryForm";

export const metadata: Metadata = { title: "Forgot password" };

export default function ForgotPasswordPage() {
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1 text-center">
        <h1 className="font-heading text-3xl font-semibold tracking-tight">Forgot password?</h1>
        <p className="text-sm text-muted-foreground">Enter the email address you use for Vactor.</p>
      </header>
      <AuthRecoveryForm mode="request" />
      <Link href="/login" className="text-center text-sm font-medium text-primary hover:text-foreground">
        Back to sign in
      </Link>
    </div>
  );
}
