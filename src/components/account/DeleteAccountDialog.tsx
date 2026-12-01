"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Trash2 } from "lucide-react";
import { authClient } from "@/auth/client";
import { deleteAccount } from "@/app/actions/account";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

export function DeleteAccountDialog({ email }: { email: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirmed =
    value.trim().toLowerCase() === "delete" ||
    value.trim().toLowerCase() === email.trim().toLowerCase();

  async function onDelete() {
    setBusy(true);
    setError(null);
    const result = await deleteAccount(value).catch(() => ({
      ok: false as const,
      error: "Could not delete the account. Try again.",
    }));
    if (!result.ok) {
      setError(result.error);
      setBusy(false);
      return;
    }
    await authClient.signOut().catch(() => undefined);
    router.push("/");
    router.refresh();
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!busy) {
          setOpen(next);
          if (!next) {
            setValue("");
            setError(null);
          }
        }
      }}
    >
      <AlertDialogTrigger asChild>
        <Button variant="destructive" size="lg">
          <Trash2 aria-hidden />
          Delete account
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete your account?</AlertDialogTitle>
          <AlertDialogDescription>
            This permanently removes your profile, clips, audio files, images,
            offers and sign-in details. It cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>

        <Field className="gap-2">
          <FieldLabel htmlFor="delete-confirmation">
            Type {email} or delete to confirm
          </FieldLabel>
          <Input
            id="delete-confirmation"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            autoComplete="off"
            disabled={busy}
          />
        </Field>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <Button
            variant="destructive"
            disabled={!confirmed || busy}
            onClick={onDelete}
          >
            {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
            Delete everything
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
