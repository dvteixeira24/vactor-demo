"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requireUser } from "@/lib/session";
import { submitOfferForUser } from "@/lib/job-posting";
import { offerSchema } from "@/lib/validators/offer";

export type OfferResult =
  | { ok: true; message: string }
  | { ok: false; error: string };

/**
 * Submits or updates the signed-in user's offer for a job. One offer per
 * actor per job — a second submission updates the existing row.
 */
export async function submitOffer(input: unknown): Promise<OfferResult> {
  const user = await requireUser();
  const parsed = offerSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid offer.",
    };
  }

  const db = await getDb();
  const result = await submitOfferForUser(db, user, parsed.data);
  if (!result.ok) return result;

  revalidatePath(`/jobs/${parsed.data.jobId}`);
  revalidatePath("/dashboard/offers");
  revalidatePath("/dashboard/inbox");
  revalidatePath("/dashboard");
  return { ok: true, message: result.message };
}
