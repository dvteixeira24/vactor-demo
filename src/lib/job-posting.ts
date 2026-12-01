import { and, eq, gte, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { jobs, offers, user, type Job } from "@/db/schema";
import { getJobForOwner, getOffer } from "@/db/queries";
import { formatRateType } from "@/lib/taxonomy";
import { isPastDeadline } from "@/lib/jobs";
import { sendOfferNotice, type OfferNotice } from "@/lib/offer-mail";
import type { JobInput } from "@/lib/validators/job";
import type { OfferInput } from "@/lib/validators/offer";

/** At most five posts per rolling hour per account, checked before each insert. */
export const JOB_POST_RATE_LIMIT = { max: 5, windowMs: 60 * 60 * 1000 };

export type JobMember = { id: string; name: string };
export type JobMutationResult =
  | { ok: true; jobId: string }
  | { ok: false; error: string };

export type JobStatus = "open" | "expired" | "closed";

/** Closed-by-owner wins over a passed deadline, so the owner's action shows. */
export function getJobStatus(
  job: Pick<Job, "closedAt" | "isActive" | "deadline">,
  now = new Date(),
): JobStatus {
  if (job.closedAt || !job.isActive) return "closed";
  if (isPastDeadline(job.deadline, now)) return "expired";
  return "open";
}

/** Creates a live post for a verified member, subject to the per-account limit. */
export async function createJobForUser(
  db: Db,
  member: JobMember,
  data: JobInput,
  now = new Date(),
): Promise<JobMutationResult> {
  const since = new Date(now.getTime() - JOB_POST_RATE_LIMIT.windowMs);
  const [recent] = await db
    .select({ count: sql<number>`count(*)` })
    .from(jobs)
    .where(and(eq(jobs.ownerId, member.id), gte(jobs.postedAt, since)));
  if (Number(recent?.count ?? 0) >= JOB_POST_RATE_LIMIT.max) {
    return {
      ok: false,
      error: `You can post up to ${JOB_POST_RATE_LIMIT.max} jobs an hour. Try again later.`,
    };
  }

  const id = crypto.randomUUID();
  await db.insert(jobs).values({
    id,
    ownerId: member.id,
    clientName: member.name,
    title: data.title,
    description: data.description,
    category: data.category,
    budgetMin: data.budgetMin ?? null,
    budgetMax: data.budgetMax ?? null,
    rateType: data.rateType,
    currency: data.currency,
    locationType: data.locationType,
    deadline: data.deadline ?? null,
    tags: data.tags,
    postedAt: now,
  });
  return { ok: true, jobId: id };
}

/** Owner-only edit. Non-owners get the same error whether or not the id exists. */
export async function updateJobForOwner(
  db: Db,
  ownerId: string,
  jobId: string,
  data: JobInput,
): Promise<JobMutationResult> {
  const job = await getJobForOwner(db, jobId, ownerId);
  if (!job) return { ok: false, error: "You can only edit a job you posted." };

  await db
    .update(jobs)
    .set({
      title: data.title,
      description: data.description,
      category: data.category,
      budgetMin: data.budgetMin ?? null,
      budgetMax: data.budgetMax ?? null,
      rateType: data.rateType,
      currency: data.currency,
      locationType: data.locationType,
      deadline: data.deadline ?? null,
      tags: data.tags,
    })
    .where(and(eq(jobs.id, jobId), eq(jobs.ownerId, ownerId)));
  return { ok: true, jobId };
}

/** Owner-only close; leaves past-deadline jobs distinguishable as expired. */
export async function closeJobForOwner(
  db: Db,
  ownerId: string,
  jobId: string,
  now = new Date(),
): Promise<JobMutationResult> {
  const job = await getJobForOwner(db, jobId, ownerId);
  if (!job) return { ok: false, error: "You can only close a job you posted." };

  if (!job.closedAt) {
    await db
      .update(jobs)
      .set({ closedAt: now })
      .where(and(eq(jobs.id, jobId), eq(jobs.ownerId, ownerId)));
  }
  return { ok: true, jobId };
}

export type OfferResult =
  | { ok: true; created: boolean; message: string }
  | { ok: false; error: string };

type Notify = (notice: OfferNotice) => Promise<void>;

/**
 * Inserts or updates the member's one offer on a job. A notification is fired
 * without being awaited, and only when the offer is new — never on update.
 */
export async function submitOfferForUser(
  db: Db,
  member: JobMember,
  data: OfferInput,
  notify: Notify = sendOfferNotice,
): Promise<OfferResult> {
  const [job] = await db
    .select()
    .from(jobs)
    .where(eq(jobs.id, data.jobId))
    .limit(1);
  if (!job) return { ok: false, error: "This job no longer exists." };
  if (getJobStatus(job) !== "open") {
    return { ok: false, error: "This job is no longer accepting offers." };
  }
  if (job.ownerId === member.id) {
    return { ok: false, error: "You can't make an offer on your own job." };
  }

  const existing = await getOffer(db, job.id, member.id);
  const offerId = existing?.id ?? crypto.randomUUID();
  const values = {
    rateAmount: data.rateAmount,
    rateType: data.rateType,
    currency: data.currency,
    message: data.message || null,
  };

  if (existing) {
    await db.update(offers).set(values).where(eq(offers.id, existing.id));
  } else {
    await db.insert(offers).values({
      id: offerId,
      jobId: job.id,
      userId: member.id,
      ...values,
    });
  }

  if (!existing && job.ownerId) {
    const [owner] = await db
      .select({ email: user.email })
      .from(user)
      .where(eq(user.id, job.ownerId))
      .limit(1);
    if (owner) {
      const notice: OfferNotice = {
        to: owner.email,
        jobTitle: job.title,
        actorName: member.name,
        rate: `${data.currency} ${data.rateAmount} ${formatRateType(data.rateType)}`,
        offerId,
      };
      // Node has no waitUntil: settle on its own, and log rather than throw.
      void notify(notice).catch((error: unknown) => {
        console.error(
          "Vactor offer notification failed:",
          error instanceof Error ? error.message : String(error),
        );
      });
    }
  }

  return {
    ok: true,
    created: !existing,
    message: existing ? "Your offer was updated." : "Offer submitted.",
  };
}
