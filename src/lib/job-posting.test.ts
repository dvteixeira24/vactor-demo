import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { drizzle } from "drizzle-orm/better-sqlite3";
import type Database from "better-sqlite3";
import { openDatabase, runMigrations } from "@/db/migrate";
import * as schema from "@/db/schema";
import { jobs, offers, user } from "@/db/schema";
import {
  PAGE_SIZE,
  listJobs,
  listJobsByOwner,
  listOffersByUser,
  listOffersForJob,
  listOffersReceived,
  markAllOffersRead,
  markOfferRead,
} from "@/db/queries";
import {
  JOB_POST_RATE_LIMIT,
  canViewJob,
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
const folders: string[] = [];

function setup() {
  const raw = openDatabase(":memory:");
  runMigrations(raw);
  instances.push(raw);
  return drizzle(raw, { schema });
}

function setupFile() {
  const folder = mkdtempSync(path.join(tmpdir(), "vactor-jobs-"));
  folders.push(folder);
  const file = path.join(folder, "vactor.db");
  const raw = openDatabase(file);
  runMigrations(raw);
  instances.push(raw);
  return { file, db: drizzle(raw, { schema }) };
}

function connect(file: string) {
  const raw = openDatabase(file);
  instances.push(raw);
  return drizzle(raw, { schema });
}

afterEach(() => {
  for (const raw of instances.splice(0)) raw.close();
  for (const folder of folders.splice(0)) {
    rmSync(folder, { recursive: true, force: true });
  }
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

const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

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

    const publicIds = (await listJobs(db)).items.map((row) => row.id);
    expect(publicIds).toContain(openId);
    expect(publicIds).not.toContain(pastId);
    expect(publicIds).not.toContain(closedId);

    const owned = (await listJobsByOwner(db, owner.id)).items;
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

    const category = (await listJobs(db, { category: "Audiobooks" })).items;
    expect(category).toHaveLength(1);
    expect(category[0].title).toBe("Audiobook marathon");

    const search = (await listJobs(db, { search: "Commercial" })).items;
    expect(search).toHaveLength(1);
    expect(search[0].title).toBe("Commercial read");
  });

  it("pages the public board and clamps a bad page", async () => {
    const db = setup();
    const owner = await addMember(db, "owner", "Owner");
    await db.insert(jobs).values(
      Array.from({ length: PAGE_SIZE + 1 }, (_, index) => ({
        id: `job-${index}`,
        ownerId: owner.id,
        clientName: "Client",
        title: `Job ${index}`,
        description: "A role long enough for the public board.",
        category: "Commercial",
        tags: [],
        postedAt: new Date(now.getTime() - index * 1000),
      })),
    );

    const first = await listJobs(db);
    expect(first.total).toBe(PAGE_SIZE + 1);
    expect(first.pageCount).toBe(2);
    expect(first.items).toHaveLength(PAGE_SIZE);

    const second = await listJobs(db, { page: 2 });
    expect(second.items).toHaveLength(1);
    expect(second.items[0].id).toBe(`job-${PAGE_SIZE}`);

    const clamped = await listJobs(db, { page: Number.NaN });
    expect(clamped.page).toBe(1);

    const ownedSecond = await listJobsByOwner(db, owner.id, 2);
    expect(ownedSecond.total).toBe(PAGE_SIZE + 1);
    expect(ownedSecond.items.map((row) => row.job.id)).toEqual([
      `job-${PAGE_SIZE}`,
    ]);
  });

  it("lets only the owner view a closed or expired post", async () => {
    const db = setup();
    const owner = await addMember(db, "owner", "Owner");
    const other = await addMember(db, "other", "Other");
    const openId = await post(db, owner.id, { title: "Open brand spot" });
    const closedId = await post(db, owner.id, { title: "Closed narration" });
    const pastId = await post(db, owner.id, {
      title: "Expired audiobook",
      deadline: "2000-01-01",
    });
    await closeJobForOwner(db, owner.id, closedId, now);

    const rows = (await listJobsByOwner(db, owner.id)).items;
    const open = rows.find((row) => row.job.id === openId)!.job;
    const closed = rows.find((row) => row.job.id === closedId)!.job;
    const expired = rows.find((row) => row.job.id === pastId)!.job;

    expect(canViewJob(open, other.id)).toBe(true);
    expect(canViewJob(open, undefined)).toBe(true);
    for (const job of [closed, expired]) {
      expect(canViewJob(job, owner.id)).toBe(true);
      expect(canViewJob(job, other.id)).toBe(false);
      expect(canViewJob(job, null)).toBe(false);
    }
    expect(canViewJob(closed, undefined)).toBe(false);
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

    const unchanged = (await listJobsByOwner(db, owner.id)).items[0].job;
    expect(unchanged.title).toBe("Original title");
    expect(unchanged.closedAt).toBeNull();

    expect((await updateJobForOwner(db, owner.id, jobId, job({ title: "Edited" }))).ok)
      .toBe(true);
    expect((await closeJobForOwner(db, owner.id, jobId, now)).ok).toBe(true);
    const closed = (await listJobsByOwner(db, owner.id)).items[0].job;
    expect(closed.title).toBe("Edited");
    expect(closed.closedAt).not.toBeNull();
  });

  it("lets the owner save an expired job without reviving or accepting a new past date", async () => {
    const db = setup();
    const owner = await addMember(db, "owner", "Owner");
    const jobId = await post(db, owner.id, {
      title: "Expired typo",
      deadline: "2000-01-01",
    });

    const saved = await updateJobForOwner(
      db,
      owner.id,
      jobId,
      job({ title: "Expired typo fixed", deadline: "2000-01-01" }),
    );
    expect(saved.ok).toBe(true);
    const stored = (await listJobsByOwner(db, owner.id)).items[0].job;
    expect(stored.title).toBe("Expired typo fixed");
    expect(stored.deadline).toBe("2000-01-01");
    expect(getJobStatus(stored, now)).toBe("expired");

    const changed = await updateJobForOwner(
      db,
      owner.id,
      jobId,
      job({ title: "Still expired", deadline: "2001-01-01" }),
    );
    expect(changed).toEqual({
      ok: false,
      error: "Choose today or a later date.",
    });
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

  it("keeps the limit atomic across two connections racing for the last slot", async () => {
    const { file, db } = setupFile();
    const owner = await addMember(db, "owner", "Owner");
    for (let index = 0; index < JOB_POST_RATE_LIMIT.max - 1; index += 1) {
      await post(db, owner.id, { title: `Job number ${index}` });
    }
    const second = connect(file);

    const [first, other] = await Promise.all([
      createJobForUser(db, { id: owner.id, name: "Owner" }, job({ title: "Race A" }), now),
      createJobForUser(
        second,
        { id: owner.id, name: "Owner" },
        job({ title: "Race B" }),
        now,
      ),
    ]);

    expect([first.ok, other.ok].filter(Boolean)).toHaveLength(1);
    expect((await listJobsByOwner(db, owner.id)).items).toHaveLength(
      JOB_POST_RATE_LIMIT.max,
    );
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

    const receivedPage = await listOffersReceived(db, poster.id);
    expect(receivedPage.total).toBe(2);
    const received = receivedPage.items;
    expect(received).toHaveLength(2);
    expect(received.map((row) => row.job.id)).toEqual([posterJob, posterJob]);
    expect((await listOffersReceived(db, otherPoster.id)).items).toHaveLength(0);
    expect((await listOffersForJob(db, otherJob)).items).toHaveLength(0);

    const offerId = received[0].offer.id;
    expect(await markOfferRead(db, offerId, otherPoster.id)).toBe(false);
    expect((await listOffersReceived(db, poster.id)).items[0].offer.readAt).toBeNull();
    expect(await markOfferRead(db, offerId, poster.id)).toBe(true);
    expect(
      (await listOffersReceived(db, poster.id)).items.find((row) => row.offer.id === offerId)!
        .offer.readAt,
    ).not.toBeNull();
  });

  it("keeps the inbox order when an offer is marked read", async () => {
    const db = setup();
    const poster = await addMember(db, "poster", "Poster");
    const mara = await addMember(db, "mara", "Mara Ellison");
    await db.insert(jobs).values([
      { id: "read-job-old", ownerId: poster.id, clientName: "Client", title: "Older job", description: "A role long enough for the list.", category: "Commercial", tags: [] },
      { id: "read-job-new", ownerId: poster.id, clientName: "Client", title: "Newer job", description: "A role long enough for the list.", category: "Commercial", tags: [] },
    ]);
    await db.insert(offers).values([
      { id: "read-offer-old", jobId: "read-job-old", userId: mara.id, rateAmount: 450, rateType: "fixed", currency: "USD", createdAt: new Date(now.getTime() - 60_000), updatedAt: new Date(now.getTime() - 60_000) },
      { id: "read-offer-new", jobId: "read-job-new", userId: mara.id, rateAmount: 500, rateType: "fixed", currency: "USD", createdAt: new Date(now.getTime()), updatedAt: new Date(now.getTime()) },
    ]);

    const order = async () =>
      (await listOffersReceived(db, poster.id)).items.map((row) => row.offer.id);
    const stamp = async (id: string) =>
      (
        (await listOffersReceived(db, poster.id)).items.find(
          (row) => row.offer.id === id,
        )!
      ).offer.updatedAt.getTime();
    expect(await order()).toEqual(["read-offer-new", "read-offer-old"]);
    const before = await stamp("read-offer-old");

    await markOfferRead(db, "read-offer-old", poster.id);

    expect(await stamp("read-offer-old")).toBe(before);
    expect(await order()).toEqual(["read-offer-new", "read-offer-old"]);

    await markAllOffersRead(db, poster.id);

    expect(await order()).toEqual(["read-offer-new", "read-offer-old"]);
  });

  it("pages the offers a member sent", async () => {
    const db = setup();
    const poster = await addMember(db, "poster", "Poster");
    const mara = await addMember(db, "mara", "Mara Ellison");
    await db.insert(jobs).values(
      Array.from({ length: PAGE_SIZE + 1 }, (_, index) => ({
        id: `sent-job-${index}`,
        ownerId: poster.id,
        clientName: "Client",
        title: `Job ${index}`,
        description: "A role long enough for the offer list.",
        category: "Commercial",
        tags: [],
        postedAt: new Date(now.getTime() - index * 1000),
      })),
    );
    await db.insert(offers).values(
      Array.from({ length: PAGE_SIZE + 1 }, (_, index) => ({
        id: `sent-offer-${index}`,
        jobId: `sent-job-${index}`,
        userId: mara.id,
        rateAmount: 400 + index,
        rateType: "fixed" as const,
        currency: "USD",
        createdAt: new Date(now.getTime() - index * 1000),
        updatedAt: new Date(now.getTime() - index * 1000),
      })),
    );

    const second = await listOffersByUser(db, mara.id, 2);
    expect(second.total).toBe(PAGE_SIZE + 1);
    expect(second.items.map((row) => row.offer.id)).toEqual([
      `sent-offer-${PAGE_SIZE}`,
    ]);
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
    const offers = (await listOffersReceived(db, poster.id)).items;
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

  it("refuses offers on ownerless, closed and past-deadline jobs", async () => {
    const db = setup();
    const poster = await addMember(db, "poster", "Poster");
    const mara = await addMember(db, "mara", "Mara Ellison");
    const notify = vi.fn<(notice: OfferNotice) => Promise<void>>(async () => undefined);
    const input: OfferInput = {
      jobId: "",
      rateAmount: 450,
      rateType: "fixed",
      currency: "USD",
    };

    await db.insert(jobs).values({
      id: "seed-job-1",
      clientName: "Seed",
      title: "Ownerless demo",
      description: "A seeded demo job that has no member behind it.",
      category: "Commercial",
      tags: [],
    });
    const ownerless = await submitOfferForUser(
      db,
      mara,
      { ...input, jobId: "seed-job-1" },
      notify,
    );
    expect(ownerless.ok).toBe(false);
    expect((await listOffersForJob(db, "seed-job-1")).items).toHaveLength(0);

    const closedId = await post(db, poster.id, { title: "Closed role" });
    await closeJobForOwner(db, poster.id, closedId, now);
    const closed = await submitOfferForUser(
      db,
      mara,
      { ...input, jobId: closedId },
      notify,
    );
    expect(closed.ok).toBe(false);

    const pastId = await post(db, poster.id, {
      title: "Past role",
      deadline: "2000-01-01",
    });
    const past = await submitOfferForUser(
      db,
      mara,
      { ...input, jobId: pastId },
      notify,
    );
    expect(past.ok).toBe(false);
    expect(notify).not.toHaveBeenCalled();
  });

  it("marks only the requester's offers read", async () => {
    const db = setup();
    const poster = await addMember(db, "poster", "Poster");
    const otherPoster = await addMember(db, "other", "Other poster");
    const mara = await addMember(db, "mara", "Mara Ellison");
    const notify = vi.fn<(notice: OfferNotice) => Promise<void>>(async () => undefined);
    const posterJob = await post(db, poster.id);
    const otherJob = await post(db, otherPoster.id, { title: "Other job" });
    const input: OfferInput = {
      jobId: "",
      rateAmount: 450,
      rateType: "fixed",
      currency: "USD",
    };

    await submitOfferForUser(db, mara, { ...input, jobId: posterJob }, notify);
    await submitOfferForUser(db, mara, { ...input, jobId: otherJob }, notify);

    expect(await markAllOffersRead(db, poster.id, now)).toBe(1);
    const mine = (await listOffersReceived(db, poster.id)).items;
    expect(mine[0].offer.readAt).not.toBeNull();
    const theirs = (await listOffersReceived(db, otherPoster.id)).items;
    expect(theirs[0].offer.readAt).toBeNull();
  });

  it("makes an edited offer unread again and sorts by update time", async () => {
    const db = setup();
    const poster = await addMember(db, "poster", "Poster");
    const mara = await addMember(db, "mara", "Mara Ellison");
    const devon = await addMember(db, "devon", "Devon Pryce");
    const jobId = await post(db, poster.id);
    const notify = vi.fn<(notice: OfferNotice) => Promise<void>>(async () => undefined);
    const input: OfferInput = {
      jobId,
      rateAmount: 450,
      rateType: "fixed",
      currency: "USD",
    };

    await submitOfferForUser(db, mara, input, notify);
    await tick();
    await submitOfferForUser(db, devon, { ...input, rateAmount: 500 }, notify);
    const first = (await listOffersReceived(db, poster.id)).items;
    expect(first.map((row) => row.actor.displayName)).toEqual([
      "Devon Pryce",
      "Mara Ellison",
    ]);

    await markAllOffersRead(db, poster.id, now);
    expect(
      (await listOffersReceived(db, poster.id)).items.every(
        (row) => row.offer.readAt !== null,
      ),
    ).toBe(true);

    // Updating the older offer clears its read state and moves it to the top.
    await tick();
    const updated = await submitOfferForUser(
      db,
      mara,
      { ...input, rateAmount: 475 },
      notify,
    );
    expect(updated.ok && updated.created).toBe(false);
    const after = (await listOffersReceived(db, poster.id)).items;
    expect(after[0].actor.displayName).toBe("Mara Ellison");
    expect(after[0].offer.readAt).toBeNull();
    expect(after[0].offer.rateAmount).toBe(475);
  });

  it("upserts a double submit from two connections without a UNIQUE error", async () => {
    const { file, db } = setupFile();
    const poster = await addMember(db, "poster", "Poster");
    const mara = await addMember(db, "mara", "Mara Ellison");
    const jobId = await post(db, poster.id);
    const second = connect(file);
    const notify = vi.fn<(notice: OfferNotice) => Promise<void>>(async () => undefined);
    const input: OfferInput = {
      jobId,
      rateAmount: 450,
      rateType: "fixed",
      currency: "USD",
    };

    const [one, two] = await Promise.all([
      submitOfferForUser(db, mara, input, notify),
      submitOfferForUser(second, mara, input, notify),
    ]);

    expect(one.ok).toBe(true);
    expect(two.ok).toBe(true);
    expect([one, two].filter((result) => result.ok && result.created)).toHaveLength(1);
    expect((await listOffersReceived(db, poster.id)).items).toHaveLength(1);
    expect(notify).toHaveBeenCalledTimes(1);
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
      expect((await listOffersReceived(db, poster.id)).items).toHaveLength(1);
    } finally {
      error.mockRestore();
    }
  });
});
