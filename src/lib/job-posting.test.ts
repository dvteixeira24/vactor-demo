import { afterEach, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/better-sqlite3";
import type Database from "better-sqlite3";
import { openDatabase, runMigrations } from "@/db/migrate";
import * as schema from "@/db/schema";
import { user } from "@/db/schema";
import {
  listJobs,
  listJobsByOwner,
  listOffersForJob,
  listOffersReceived,
  markOfferRead,
} from "@/db/queries";
import {
  JOB_POST_RATE_LIMIT,
  closeJobForOwner,
  createJobForUser,
  getJobStatus,
  submitOfferForUser,
  updateJobForOwner,
} from "./job-posting";
import type { JobInput } from "./validators/job";
import type { OfferInput } from "./validators/offer";
import type { OfferNotice } from "./offer-mail";

type TestDb = ReturnType<typeof setup>;

const instances: Database.Database[] = [];

function setup() {
  const raw = openDatabase(":memory:");
  runMigrations(raw);
  instances.push(raw);
  return drizzle(raw, { schema });
}

afterEach(() => {
  for (const raw of instances.splice(0)) raw.close();
});

async function addMember(
  db: TestDb,
  id: string,
  name: string,
  email = `${id}@example.com`,
) {
  await db.insert(user).values({ id, name, email, emailVerified: true });
  return { id, name };
}

const job = (over: Partial<JobInput> = {}): JobInput => ({
  title: "Narrator for a brand spot",
  description:
    "A warm thirty-second read for a national brand campaign, English US.",
  category: "Commercial",
  budgetMin: 250,
  budgetMax: 600,
  rateType: "fixed",
  currency: "USD",
  locationType: "remote",
  deadline: null,
  tags: ["Warm"],
  ...over,
});

const now = new Date("2026-12-01T12:00:00Z");

async function post(db: TestDb, ownerId: string, over: Partial<JobInput> = {}) {
  const result = await createJobForUser(
    db,
    { id: ownerId, name: "Poster" },
    job(over),
    now,
  );
  if (!result.ok) throw new Error(result.error);
  return result.jobId;
}

describe("job board visibility", () => {
  it("hides closed and past-deadline jobs from the public board only", async () => {
    const db = setup();
    const owner = await addMember(db, "owner", "Owner");
    const openId = await post(db, owner.id, { title: "Open brand spot" });
    const pastId = await post(db, owner.id, {
      title: "Expired audiobook",
      deadline: "2000-01-01",
      category: "Audiobooks",
    });
    const closedId = await post(db, owner.id, {
      title: "Closed narration",
      category: "Narration",
    });
    await closeJobForOwner(db, owner.id, closedId, now);

    const publicIds = (await listJobs(db)).map((row) => row.id);
    expect(publicIds).toContain(openId);
    expect(publicIds).not.toContain(pastId);
    expect(publicIds).not.toContain(closedId);

    const owned = await listJobsByOwner(db, owner.id);
    expect(owned.map((row) => row.job.id).sort()).toEqual(
      [openId, pastId, closedId].sort(),
    );
    const closed = owned.find((row) => row.job.id === closedId)!;
    expect(getJobStatus(closed.job, now)).toBe("closed");
    const past = owned.find((row) => row.job.id === pastId)!;
    expect(getJobStatus(past.job, now)).toBe("expired");
  });

  it("filters the public board by category and search", async () => {
    const db = setup();
    const owner = await addMember(db, "owner", "Owner");
    await post(db, owner.id, { title: "Commercial read", category: "Commercial" });
    await post(db, owner.id, {
      title: "Audiobook marathon",
      category: "Audiobooks",
    });

    const category = await listJobs(db, { category: "Audiobooks" });
    expect(category).toHaveLength(1);
    expect(category[0].title).toBe("Audiobook marathon");

    const search = await listJobs(db, { search: "Commercial" });
    expect(search).toHaveLength(1);
    expect(search[0].title).toBe("Commercial read");
  });
});

describe("job ownership", () => {
  it("lets only the owner edit or close a post", async () => {
    const db = setup();
    const owner = await addMember(db, "owner", "Owner");
    const other = await addMember(db, "other", "Other");
    const jobId = await post(db, owner.id, { title: "Original title" });

    const edit = await updateJobForOwner(db, other.id, jobId, job({ title: "Hijacked" }));
    expect(edit).toEqual({
      ok: false,
      error: "You can only edit a job you posted.",
    });
    const close = await closeJobForOwner(db, other.id, jobId, now);
    expect(close).toEqual({
      ok: false,
      error: "You can only close a job you posted.",
    });

    const unchanged = (await listJobsByOwner(db, owner.id))[0].job;
    expect(unchanged.title).toBe("Original title");
    expect(unchanged.closedAt).toBeNull();

    expect((await updateJobForOwner(db, owner.id, jobId, job({ title: "Edited" }))).ok)
      .toBe(true);
    expect((await closeJobForOwner(db, owner.id, jobId, now)).ok).toBe(true);
    const closed = (await listJobsByOwner(db, owner.id))[0].job;
    expect(closed.title).toBe("Edited");
    expect(closed.closedAt).not.toBeNull();
  });
});

describe("job posting rate limit", () => {
  it(`stops the ${JOB_POST_RATE_LIMIT.max + 1}th post in an hour and allows one later`, async () => {
    const db = setup();
    const owner = await addMember(db, "owner", "Owner");
    for (let index = 0; index < JOB_POST_RATE_LIMIT.max; index += 1) {
      await post(db, owner.id, { title: `Job number ${index}` });
    }

    const blocked = await createJobForUser(
      db,
      { id: owner.id, name: "Owner" },
      job({ title: "One too many" }),
      now,
    );
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.error).toContain("up to 5 jobs an hour");

    const later = new Date(now.getTime() + JOB_POST_RATE_LIMIT.windowMs + 1);
    const allowed = await createJobForUser(
      db,
      { id: owner.id, name: "Owner" },
      job({ title: "An hour later" }),
      later,
    );
    expect(allowed.ok).toBe(true);
  });
});

describe("offer visibility", () => {
  it("shows an owner offers on their jobs and no one else's", async () => {
    const db = setup();
    const poster = await addMember(db, "poster", "Poster");
    const otherPoster = await addMember(db, "other", "Other poster");
    const mara = await addMember(db, "mara", "Mara Ellison");
    const devon = await addMember(db, "devon", "Devon Pryce");
    const posterJob = await post(db, poster.id);
    const otherJob = await post(db, otherPoster.id, { title: "Other job" });

    const notify = vi.fn<(notice: OfferNotice) => Promise<void>>(async () => undefined);
    expect(
      (
        await submitOfferForUser(
          db,
          mara,
          { jobId: posterJob, rateAmount: 450, rateType: "fixed", currency: "USD" },
          notify,
        )
      ).ok,
    ).toBe(true);
    expect(
      (
        await submitOfferForUser(
          db,
          devon,
          { jobId: posterJob, rateAmount: 500, rateType: "hourly", currency: "USD" },
          notify,
        )
      ).ok,
    ).toBe(true);

    const received = await listOffersReceived(db, poster.id);
    expect(received).toHaveLength(2);
    expect(received.map((row) => row.job.id)).toEqual([posterJob, posterJob]);
    expect(await listOffersReceived(db, otherPoster.id)).toHaveLength(0);
    expect(await listOffersForJob(db, otherJob)).toHaveLength(0);

    const offerId = received[0].offer.id;
    expect(await markOfferRead(db, offerId, otherPoster.id)).toBe(false);
    expect((await listOffersReceived(db, poster.id))[0].offer.readAt).toBeNull();
    expect(await markOfferRead(db, offerId, poster.id)).toBe(true);
    expect(
      (await listOffersReceived(db, poster.id)).find((row) => row.offer.id === offerId)!
        .offer.readAt,
    ).not.toBeNull();
  });

  it("keeps one offer per member and refuses the owner's own offer", async () => {
    const db = setup();
    const poster = await addMember(db, "poster", "Poster");
    const mara = await addMember(db, "mara", "Mara Ellison");
    const jobId = await post(db, poster.id);
    const notify = vi.fn<(notice: OfferNotice) => Promise<void>>(async () => undefined);

    await submitOfferForUser(
      db,
      mara,
      { jobId, rateAmount: 450, rateType: "fixed", currency: "USD" },
      notify,
    );
    await submitOfferForUser(
      db,
      mara,
      { jobId, rateAmount: 500, rateType: "fixed", currency: "USD" },
      notify,
    );
    const offers = await listOffersReceived(db, poster.id);
    expect(offers).toHaveLength(1);
    expect(offers[0].offer.rateAmount).toBe(500);

    const own = await submitOfferForUser(
      db,
      poster,
      { jobId, rateAmount: 450, rateType: "fixed", currency: "USD" },
      notify,
    );
    expect(own.ok).toBe(false);
  });
});

describe("offer email", () => {
  it("notifies once for a new offer and not when it is updated", async () => {
    const db = setup();
    const poster = await addMember(db, "poster", "Poster");
    const mara = await addMember(db, "mara", "Mara Ellison");
    const jobId = await post(db, poster.id, { title: "Warm brand narrator" });
    const notify = vi.fn<(notice: OfferNotice) => Promise<void>>(async () => undefined);
    const input: OfferInput = {
      jobId,
      rateAmount: 450,
      rateType: "fixed",
      currency: "USD",
    };

    const first = await submitOfferForUser(db, mara, input, notify);
    expect(first.ok && first.created).toBe(true);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify.mock.calls[0][0]).toMatchObject({
      to: "poster@example.com",
      jobTitle: "Warm brand narrator",
      actorName: "Mara Ellison",
      rate: "USD 450 fixed",
    });

    const update = await submitOfferForUser(
      db,
      mara,
      { ...input, rateAmount: 500 },
      notify,
    );
    expect(update.ok && update.created).toBe(false);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("keeps the offer when notification fails", async () => {
    const db = setup();
    const poster = await addMember(db, "poster", "Poster");
    const mara = await addMember(db, "mara", "Mara Ellison");
    const jobId = await post(db, poster.id);
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const input: OfferInput = {
        jobId,
        rateAmount: 450,
        rateType: "fixed",
        currency: "USD",
      };
      const result = await submitOfferForUser(
        db,
        mara,
        input,
        async () => {
          throw new Error("mail down");
        },
      );
      expect(result.ok).toBe(true);
      await Promise.resolve();
      expect(error).toHaveBeenCalled();
      expect(await listOffersReceived(db, poster.id)).toHaveLength(1);
    } finally {
      error.mockRestore();
    }
  });
});
