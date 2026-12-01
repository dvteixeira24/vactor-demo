"use server";

import { getSqlite } from "@/db";
import { deleteAccountData } from "@/lib/account-deletion";
import { requireUser } from "@/lib/session";

export type DeleteAccountResult = { ok: true } | { ok: false; error: string };

/** Permanently deletes the signed-in, verified account and all of its data. */
export async function deleteAccount(
  confirmation: string,
): Promise<DeleteAccountResult> {
  const user = await requireUser("/dashboard/settings");
  const typed = confirmation.trim().toLowerCase();
  if (typed !== "delete" && typed !== user.email.trim().toLowerCase()) {
    return {
      ok: false,
      error: "Type your email address or the word delete to confirm.",
    };
  }

  await deleteAccountData(await getSqlite(), user.id);
  return { ok: true };
}
