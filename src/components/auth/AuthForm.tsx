"use client";

import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useId, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { authClient } from "@/auth/client";
import { safeCallbackUrl } from "@/lib/redirects";

export function AuthForm({ mode, providerNames }: { mode: "login" | "signup"; providerNames?: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const callbackUrl = safeCallbackUrl(params.get("callbackUrl"));

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [showVerifyLink, setShowVerifyLink] = useState(false);
  const [loading, setLoading] = useState(false);

  const isSignup = mode === "signup";
  const switchHref = `${isSignup ? "/login" : "/signup"}?callbackUrl=${encodeURIComponent(callbackUrl)}`;
  const verificationPath = `/verify-email?callbackUrl=${encodeURIComponent(callbackUrl)}`;

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    setShowVerifyLink(false);

    try {
      const address = email.trim().toLowerCase();
      const result = isSignup
        ? await authClient.signUp.email({ name, email: address, password, callbackURL: verificationPath })
        : await authClient.signIn.email({ email: address, password });

      if (result.error?.code === "EMAIL_NOT_VERIFIED" || (isSignup && !result.error)) {
        const emailFailed =
          (result.data as { emailDelivery?: string } | null)?.emailDelivery === "failed";
        router.push(
          isSignup && emailFailed ? `${verificationPath}&sent=0` : verificationPath,
        );
        return;
      }
      if (result.error) {
        setError(result.error.message ?? "Something went wrong. Try again.");
        setShowVerifyLink(result.error.code === "EMAIL_DELIVERY_UNAVAILABLE");
        return;
      }
      router.push(callbackUrl);
      router.refresh();
    } catch {
      setError("Could not connect. Try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      {!isSignup && params.get("reset") === "1" && (
        <FieldDescription>Password updated. Sign in with your new password.</FieldDescription>
      )}
      {isSignup && (
        <AuthField
          label="Display name"
          type="text"
          value={name}
          onChange={setName}
          autoComplete="name"
          placeholder="Jordan Rivera"
          required
        />
      )}
      <AuthField
        label="Email"
        type="email"
        value={email}
        onChange={setEmail}
        autoComplete="email"
        placeholder={isSignup ? "you@gmail.com" : "you@example.com"}
        required
      />
      {isSignup && providerNames && (
        <FieldDescription>Accepted providers: {providerNames}.</FieldDescription>
      )}
      <AuthField
        label="Password"
        type="password"
        value={password}
        onChange={setPassword}
        autoComplete={isSignup ? "new-password" : "current-password"}
        placeholder={isSignup ? "At least 8 characters" : "Your password"}
        required
        minLength={isSignup ? 8 : undefined}
      />
      {!isSignup && (
        <Link href="/forgot-password" className="self-end text-sm font-medium text-primary hover:text-foreground">
          Forgot password?
        </Link>
      )}

      {error && (
        <FieldError className="rounded-lg bg-destructive/10 px-3 py-2">
          {error}
          {showVerifyLink && (
            <Link href={verificationPath} className="mt-2 block font-medium underline underline-offset-4">
              Open the verification screen
            </Link>
          )}
        </FieldError>
      )}

      <Button size="lg" className="mt-1" type="submit" disabled={loading}>
        {loading ? "Please wait…" : isSignup ? "Create account" : "Sign in"}
      </Button>

      <p className="text-center text-sm text-muted-foreground">
        {isSignup ? "Already have an account? " : "New to Vactor? "}
        <Link
          href={switchHref}
          className="font-medium text-primary hover:text-foreground"
        >
          {isSignup ? "Sign in" : "Create one"}
        </Link>
      </p>
    </form>
  );
}

function AuthField({
  label,
  type,
  value,
  onChange,
  autoComplete,
  placeholder,
  required,
  minLength,
}: {
  label: string;
  type: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete?: string;
  placeholder?: string;
  required?: boolean;
  minLength?: number;
}) {
  const id = useId();
  return (
    <Field className="gap-2">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        placeholder={placeholder}
        required={required}
        minLength={minLength}
      />
    </Field>
  );
}
