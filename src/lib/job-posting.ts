import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { jobs, offers, user, type Job } from "@/db/schema";
import { getJobForOwner } from "@/db/queries";
import { isOwner } from "@/lib/authz";
import { formatRateType } from "@/lib/taxonomy";
import { isPastDeadline } from "@/lib/jobs";
import { sendOfferNotice, type OfferNotice } from "@/lib/offer-mail";
import type { JobInput } from "@/lib/validators/job";
import type { OfferInput } from "@/lib/validators/offer";

/** At most five posts per rolling hour per account. */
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

/** A closed or expired post stays reachable only by the member who posted it. */
export function canViewJob(
  job: Pick<Job, "ownerId" | "closedAt" | "isActive" | "deadline">,
  viewerId?: string | null,
): boolean {
  return getJobStatus(job) === "open" || isOwner(job.ownerId, viewerId);
}

/** Creates a live post for a verified member, subject to the per-account limit. */
export async function createJobForUser(
  db: Db,
  member: JobMember,
  data: JobInput,
  now = new Date(),
): Promise<JobMutationResult> {
  const since = now.getTime() - JOB_POST_RATE_LIMIT.windowMs;
  const id = crypto.randomUUID();

  // One statement: the count and the insert cannot interleave, so two
  // simultaneous submissions cannot both slip past the limit.
  const result = db.$client
    .prepare(
      `INSERT INTO jobs (
        id, owner_id, title, client_name, description, category,
        budget_min, budget_max, rate_type, currency, location_type,
        deadline, tags, is_active, posted_at
      )
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?
      WHERE (
        SELECT count(*) FROM jobs WHERE owner_id = ? AND posted_at >= ?
      ) < ?`,
    )
    .run(
      id,
      member.id,
      data.title,
      member.name,
      data.description,
      data.category,
      data.budgetMin ?? null,
      data.budgetMax ?? null,
      data.rateType,
      data.currency,
      data.locationType,
      data.deadline ?? null,
      JSON.stringify(data.tags),
      now.getTime(),
      member.id,
      since,
      JOB_POST_RATE_LIMIT.max,
    );

  if (result.changes === 0) {
    return {
      ok: false,
      error: `You can post up to ${JOB_POST_RATE_LIMIT.max} jobs an hour. Try again later.`,
    };
  }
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
  if (
    data.deadline &&
    isPastDeadline(data.deadline) &&
    data.deadline !== job.deadline
  ) {
    return { ok: false, error: "Choose today or a later date." };
  }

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
  if (!job.ownerId) {
    return { ok: false, error: "This job isn't accepting offers." };
  }
  if (getJobStatus(job) !== "open") {
    return { ok: false, error: "This job is no longer accepting offers." };
  }
  if (job.ownerId === member.id) {
    return { ok: false, error: "You can't make an offer on your own job." };
  }

  const now = new Date();
  const values = {
    rateAmount: data.rateAmount,
    rateType: data.rateType,
    currency: data.currency,
    message: data.message || null,
  };

  // One upsert on the unique (job, member) pair: a double submit across
  // connections updates instead of raising a UNIQUE error. On insert both
  // timestamps equal; on update updated_at is forced past created_at, which
  // tells us whether this submission created the offer.
  const [saved] = await db
    .insert(offers)
    .values({
      id: crypto.randomUUID(),
      jobId: job.id,
      userId: member.id,
      ...values,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [offers.jobId, offers.userId],
      set: {
        ...values,
        readAt: null,
        updatedAt: sql`max(${now.getTime()}, ${offers.createdAt} + 1)`,
      },
    })
    .returning({
      id: offers.id,
      createdAt: offers.createdAt,
      updatedAt: offers.updatedAt,
    });

  const created = saved.updatedAt.getTime() <= saved.createdAt.getTime();

  if (created) {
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
        offerId: saved.id,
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
    created,
    message: created ? "Offer submitted." : "Your offer was updated.",
  };
}
