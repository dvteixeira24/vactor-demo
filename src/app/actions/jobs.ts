"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requireUser } from "@/lib/session";
import {
  closeJobForOwner,
  createJobForUser,
  updateJobForOwner,
} from "@/lib/job-posting";
import { markAllOffersRead, markOfferRead } from "@/db/queries";
import { jobSchema, jobUpdateSchema } from "@/lib/validators/job";

export type JobFormResult =
  | { ok: true; jobId: string }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

function fieldErrors(error: {
  flatten: () => { fieldErrors: Record<string, string[] | undefined> };
}): Record<string, string> {
  return Object.fromEntries(
    Object.entries(error.flatten().fieldErrors)
      .filter((entry): entry is [string, string[]] => Boolean(entry[1]?.length))
      .map(([field, messages]) => [field, messages[0]]),
  );
}

function revalidateJobs(jobId?: string) {
  revalidatePath("/jobs");
  if (jobId) revalidatePath(`/jobs/${jobId}`);
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/jobs");
  revalidatePath("/dashboard/inbox");
}

export async function createJob(input: unknown): Promise<JobFormResult> {
  const user = await requireUser("/jobs/new");
  const parsed = jobSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Check the job details.",
      fieldErrors: fieldErrors(parsed.error),
    };
  }

  const db = await getDb();
  const result = await createJobForUser(db, user, parsed.data);
  if (result.ok) revalidateJobs(result.jobId);
  return result;
}

export async function updateJob(
  jobId: string,
  input: unknown,
): Promise<JobFormResult> {
  const user = await requireUser(`/jobs/${jobId}/edit`);
  const parsed = jobUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Check the job details.",
      fieldErrors: fieldErrors(parsed.error),
    };
  }

  const db = await getDb();
  const result = await updateJobForOwner(db, user.id, jobId, parsed.data);
  if (result.ok) revalidateJobs(jobId);
  return result;
}

export async function closeJob(
  jobId: string,
): Promise<{ ok: boolean; error?: string }> {
  const user = await requireUser("/dashboard/jobs");
  const db = await getDb();
  const result = await closeJobForOwner(db, user.id, jobId);
  if (result.ok) revalidateJobs(jobId);
  return result.ok ? { ok: true } : { ok: false, error: result.error };
}

export async function markRead(
  offerId: string,
): Promise<{ ok: boolean }> {
  const user = await requireUser("/dashboard/inbox");
  const db = await getDb();
  const ok = await markOfferRead(db, offerId, user.id);
  if (ok) {
    revalidatePath("/dashboard/inbox");
    revalidatePath("/dashboard/jobs");
    revalidatePath("/dashboard");
  }
  return { ok };
}

export async function markAllRead(): Promise<{ ok: boolean }> {
  const user = await requireUser("/dashboard/inbox");
  const db = await getDb();
  await markAllOffersRead(db, user.id);
  revalidatePath("/dashboard/inbox");
  revalidatePath("/dashboard/jobs");
  revalidatePath("/dashboard");
  return { ok: true };
}
