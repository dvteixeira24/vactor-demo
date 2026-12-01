import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/components/auth/AuthForm";
import { publicProviderNames } from "@/auth/providers";
import { redirectIfAuthenticated } from "@/lib/session";

export const metadata: Metadata = { title: "Create your account" };

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string }>;
}) {
  await redirectIfAuthenticated((await searchParams).callbackUrl);
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1 text-center">
        <h1 className="font-heading text-3xl font-semibold tracking-tight">
          Join Vactor
        </h1>
        <p className="text-sm text-muted-foreground">
          Build your voice portfolio and find your next role.
        </p>
      </header>
      <Suspense>
        <AuthForm mode="signup" providerNames={publicProviderNames} />
      </Suspense>
      <p className="text-center text-sm text-muted-foreground">
        By creating an account, you confirm you are 18 or over, agree to the{" "}
        <Link href="/terms" className="text-primary underline underline-offset-4">Terms of Service</Link>
        {" "}and acknowledge the{" "}
        <Link href="/privacy" className="text-primary underline underline-offset-4">Privacy Policy</Link>.
      </p>
    </div>
  );
}
