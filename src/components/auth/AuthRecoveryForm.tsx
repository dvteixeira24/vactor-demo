"use client";

import { useEffect, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/auth/client";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

type RecoveryProps =
  | { mode: "resend"; verificationPath: string }
  | { mode: "request" }
  | { mode: "reset"; token: string };

export function AuthRecoveryForm(props: RecoveryProps) {
  const router = useRouter();
  const id = useId();
  const [value, setValue] = useState("");
  const [loading, setLoading] = useState(false);
  const [cooldown, setCooldown] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const reset = props.mode === "reset";

  useEffect(() => {
    if (!cooldown) return;
    const timer = window.setTimeout(() => setCooldown(false), 60_000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (loading || cooldown) return;
    setLoading(true);
    setStatus("");
    setError("");
    const email = value.trim().toLowerCase();
    try {
      if (props.mode === "reset") {
        const { error } = await authClient.resetPassword({ token: props.token, newPassword: value });
        if (error) {
          setError(error.code === "INVALID_TOKEN"
            ? "This link has expired or was already used. Request a new one below."
            : error.message ?? "Could not reset your password. Try again.");
        } else {
          router.replace("/login?reset=1");
        }
        return;
      }

      const { error } = props.mode === "resend"
        ? await authClient.sendVerificationEmail({ email, callbackURL: props.verificationPath })
        : await authClient.requestPasswordReset({ email, redirectTo: "/reset-password" });

      if (error && error.code !== "EMAIL_ALREADY_VERIFIED" && error.code !== "EMAIL_MISMATCH") {
        if (error.code === "EMAIL_DELIVERY_UNAVAILABLE") {
          setError(error.message ?? "Could not send the email. Try again later.");
        } else {
          setError(error.status === 429 ? "Too many requests. Wait before trying again." : "Could not request a link. Check the email address and try again.");
          if (props.mode === "resend" && error.status === 429) setCooldown(true);
        }
        return;
      }
      if (props.mode === "resend") {
        setCooldown(true);
        setStatus("If this address still needs verification, check your inbox for a link.");
      } else {
        setStatus("If an account uses this address, check your inbox for a reset link.");
      }
    } catch {
      setError("Could not connect. Try again.");
    } finally {
      setLoading(false);
    }
  }

  const label = reset ? "Save new password" : props.mode === "resend" ? "Resend verification email" : "Send reset link";
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field className="gap-2">
        <FieldLabel htmlFor={id}>{reset ? "New password" : "Email"}</FieldLabel>
        <Input
          id={id}
          type={reset ? "password" : "email"}
          autoComplete={reset ? "new-password" : "email"}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          minLength={reset ? 8 : undefined}
          required
        />
      </Field>
      {status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}
      {error && (
        <FieldError className="rounded-lg bg-destructive/10 px-3 py-2">
          {error}
        </FieldError>
      )}
      <Button size="lg" className="mt-1" type="submit" disabled={loading || cooldown}>
        {loading ? "Please wait…" : cooldown ? "You can resend in one minute" : label}
      </Button>
    </form>
  );
}
