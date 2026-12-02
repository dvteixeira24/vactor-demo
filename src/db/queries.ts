import {
  and,
  desc,
  eq,
  getTableColumns,
  gte,
  inArray,
  isNull,
  like,
  or,
  sql,
} from "drizzle-orm";
import type { Db } from "./index";
import {
  demoClips,
  jobs,
  offers,
  profiles,
  user,
  type DemoClip,
  type Job,
  type Offer,
  type Profile,
} from "./schema";

export type ActorSummary = {
  id: string;
  handle: string;
  displayName: string;
  avatarKey: string | null;
  tagline: string | null;
};

export type ClipWithActor = { clip: DemoClip; actor: ActorSummary };

const actorColumns = {
  id: profiles.id,
  handle: profiles.handle,
  displayName: profiles.displayName,
  avatarKey: profiles.avatarKey,
  tagline: profiles.tagline,
};

export type ClipFilters = {
  limit?: number;
  category?: string;
  search?: string;
};

/** Latest published clips, newest first, joined with a light actor summary. */
export async function listLatestClips(
  db: Db,
  { limit = 24, category, search }: ClipFilters = {},
): Promise<ClipWithActor[]> {
  const conditions = [
    eq(profiles.isPublished, true),
    eq(demoClips.status, "ready"),
  ];
  if (category) conditions.push(eq(demoClips.category, category));
  if (search) {
    const q = `%${search}%`;
    conditions.push(
      or(
        like(demoClips.title, q),
        like(profiles.displayName, q),
        like(profiles.handle, q),
      )!,
    );
  }

  const rows = await db
    .select({ clip: demoClips, actor: actorColumns })
    .from(demoClips)
    .innerJoin(profiles, eq(demoClips.profileId, profiles.id))
    .where(and(...conditions))
    .orderBy(desc(demoClips.createdAt))
    .limit(limit);
  return rows;
}

/** All clips for a profile; public pages pass readyOnly to hide unprocessed clips. */
export async function listClipsForProfile(
  db: Db,
  profileId: string,
  { readyOnly = false }: { readyOnly?: boolean } = {},
): Promise<DemoClip[]> {
  const where = readyOnly
    ? and(eq(demoClips.profileId, profileId), eq(demoClips.status, "ready"))
    : eq(demoClips.profileId, profileId);
  return db
    .select()
    .from(demoClips)
    .where(where)
    .orderBy(desc(demoClips.createdAt));
}

export type ActorListItem = Profile & { clipCount: number };

export const PAGE_SIZE = 24;

/** Shared by every paged list so a bad ?page cannot reach SQLite's OFFSET. */
function paginate(total: number, page: number) {
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = Number.isFinite(page)
    ? Math.min(Math.max(1, Math.trunc(page)), pageCount)
    : 1;
  return { page: currentPage, pageCount, offset: (currentPage - 1) * PAGE_SIZE };
}

export type Page<T> = {
  items: T[];
  total: number;
  page: number;
  pageCount: number;
};

export type ActorFilters = {
  search?: string;
  category?: string;
  language?: string;
  tag?: string;
  page?: number;
};

export type ActorPage = Page<ActorListItem>;

/** One page of the published actor directory, filtered server-side. */
export async function listActors(
  db: Db,
  { search, category, language, tag, page = 1 }: ActorFilters = {},
): Promise<ActorPage> {
  const conditions = [eq(profiles.isPublished, true)];

  if (category) {
    const withCategory = db
      .selectDistinct({ id: demoClips.profileId })
      .from(demoClips)
      .where(eq(demoClips.category, category));
    conditions.push(inArray(profiles.id, withCategory));
  }
  if (search) {
    const q = `%${search}%`;
    conditions.push(
      or(
        like(profiles.displayName, q),
        like(profiles.handle, q),
        like(profiles.tagline, q),
        like(profiles.location, q),
      )!,
    );
  }
  if (language) conditions.push(like(profiles.languages, `%${language}%`));
  if (tag) conditions.push(like(profiles.voiceTags, `%${tag}%`));

  // Drizzle drops the outer table's qualification inside a subquery, so
  // "id" would bind to demo_clips.id and always count zero.
  const clipCount = sql<number>`(
    select count(*) from ${demoClips} where ${demoClips.profileId} = "profiles"."id"
  )`;
  const where = and(...conditions);

  const [countRow] = await db
    .select({ total: sql<number>`count(*)` })
    .from(profiles)
    .where(where);
  const total = Number(countRow?.total ?? 0);
  const { page: currentPage, pageCount, offset } = paginate(total, page);

  const rows = await db
    .select({ ...getTableColumns(profiles), clipCount })
    .from(profiles)
    .where(where)
    .orderBy(desc(profiles.createdAt), desc(profiles.id))
    .limit(PAGE_SIZE)
    .offset(offset);

  return {
    items: rows.map((r) => ({ ...r, clipCount: Number(r.clipCount) })),
    total,
    page: currentPage,
    pageCount,
  };
}

export async function getActorByHandle(
  db: Db,
  handle: string,
): Promise<Profile | null> {
  const rows = await db
    .select()
    .from(profiles)
    .where(eq(profiles.handle, handle))
    .limit(1);
  return rows[0] ?? null;
}

export async function getProfileByUserId(
  db: Db,
  userId: string,
): Promise<Profile | null> {
  const rows = await db
    .select()
    .from(profiles)
    .where(eq(profiles.userId, userId))
    .limit(1);
  return rows[0] ?? null;
}

export async function getJobById(db: Db, id: string): Promise<Job | null> {
  const rows = await db.select().from(jobs).where(eq(jobs.id, id)).limit(1);
  return rows[0] ?? null;
}

export type JobFilters = {
  search?: string;
  category?: string;
  locationType?: string;
  page?: number;
};

export type JobPage = Page<Job>;

export async function listJobs(
  db: Db,
  { search, category, locationType, page = 1 }: JobFilters = {},
): Promise<JobPage> {
  const today = new Date().toISOString().slice(0, 10);
  const conditions = [
    eq(jobs.isActive, true),
    isNull(jobs.closedAt),
    or(isNull(jobs.deadline), gte(jobs.deadline, today))!,
  ];
  if (category) conditions.push(eq(jobs.category, category));
  if (locationType === "remote" || locationType === "onsite") {
    conditions.push(eq(jobs.locationType, locationType));
  }
  if (search) {
    const q = `%${search}%`;
    conditions.push(
      or(like(jobs.title, q), like(jobs.clientName, q), like(jobs.description, q))!,
    );
  }
  const where = and(...conditions);

  const [countRow] = await db
    .select({ total: sql<number>`count(*)` })
    .from(jobs)
    .where(where);
  const total = Number(countRow?.total ?? 0);
  const { page: currentPage, pageCount, offset } = paginate(total, page);

  const items = await db
    .select()
    .from(jobs)
    .where(where)
    .orderBy(desc(jobs.postedAt), desc(jobs.id))
    .limit(PAGE_SIZE)
    .offset(offset);
  return { items, total, page: currentPage, pageCount };
}

export async function getOffer(
  db: Db,
  jobId: string,
  userId: string,
): Promise<Offer | null> {
  const rows = await db
    .select()
    .from(offers)
    .where(and(eq(offers.jobId, jobId), eq(offers.userId, userId)))
    .limit(1);
  return rows[0] ?? null;
}

/** A job the requester owns; null for anyone else. */
export async function getJobForOwner(
  db: Db,
  jobId: string,
  ownerId: string,
): Promise<Job | null> {
  const rows = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.id, jobId), eq(jobs.ownerId, ownerId)))
    .limit(1);
  return rows[0] ?? null;
}

export type JobWithOfferCounts = {
  job: Job;
  offerCount: number;
  unreadCount: number;
};

export type JobOwnerPage = Page<JobWithOfferCounts>;

/** One page of every post a member owns, including closed and expired ones. */
export async function listJobsByOwner(
  db: Db,
  ownerId: string,
  page = 1,
): Promise<JobOwnerPage> {
  // Keep "jobs"."id" qualified: inside the subquery an unqualified "id"
  // binds to offers.id.
  const offerCount = sql<number>`(
    select count(*) from ${offers} where ${offers.jobId} = "jobs"."id"
  )`;
  const unreadCount = sql<number>`(
    select count(*) from ${offers}
    where ${offers.jobId} = "jobs"."id" and ${offers.readAt} is null
  )`;
  const where = eq(jobs.ownerId, ownerId);
  const [countRow] = await db
    .select({ total: sql<number>`count(*)` })
    .from(jobs)
    .where(where);
  const total = Number(countRow?.total ?? 0);
  const { page: currentPage, pageCount, offset } = paginate(total, page);

  const rows = await db
    .select({ job: jobs, offerCount, unreadCount })
    .from(jobs)
    .where(where)
    .orderBy(desc(jobs.postedAt), desc(jobs.id))
    .limit(PAGE_SIZE)
    .offset(offset);
  return {
    items: rows.map((row) => ({
      ...row,
      offerCount: Number(row.offerCount),
      unreadCount: Number(row.unreadCount),
    })),
    total,
    page: currentPage,
    pageCount,
  };
}

export type OfferWithActor = {
  offer: Offer;
  job: Job;
  actor: {
    id: string;
    name: string;
    handle: string | null;
    displayName: string;
    avatarKey: string | null;
    tagline: string | null;
  };
};

export type OfferPage = Page<OfferWithActor>;

const offerActorColumns = {
  id: user.id,
  name: user.name,
  handle: profiles.handle,
  displayName: sql<string>`coalesce(${profiles.displayName}, ${user.name})`,
  avatarKey: profiles.avatarKey,
  tagline: profiles.tagline,
};

/** Offers on one job, newest first. Call only after checking ownership. */
export async function listOffersForJob(
  db: Db,
  jobId: string,
  page = 1,
): Promise<OfferPage> {
  const [countRow] = await db
    .select({ total: sql<number>`count(*)` })
    .from(offers)
    .where(eq(offers.jobId, jobId));
  const total = Number(countRow?.total ?? 0);
  const { page: currentPage, pageCount, offset } = paginate(total, page);

  const items = await db
    .select({ offer: offers, job: jobs, actor: offerActorColumns })
    .from(offers)
    .innerJoin(jobs, eq(offers.jobId, jobs.id))
    .innerJoin(user, eq(offers.userId, user.id))
    .leftJoin(profiles, eq(profiles.userId, offers.userId))
    .where(eq(offers.jobId, jobId))
    .orderBy(desc(offers.updatedAt), desc(offers.id))
    .limit(PAGE_SIZE)
    .offset(offset);
  return { items, total, page: currentPage, pageCount };
}

/** Offers received across every job a member owns, newest first. */
export async function listOffersReceived(
  db: Db,
  ownerId: string,
  page = 1,
): Promise<OfferPage> {
  const [countRow] = await db
    .select({ total: sql<number>`count(*)` })
    .from(offers)
    .innerJoin(jobs, eq(offers.jobId, jobs.id))
    .where(eq(jobs.ownerId, ownerId));
  const total = Number(countRow?.total ?? 0);
  const { page: currentPage, pageCount, offset } = paginate(total, page);

  const items = await db
    .select({ offer: offers, job: jobs, actor: offerActorColumns })
    .from(offers)
    .innerJoin(jobs, eq(offers.jobId, jobs.id))
    .innerJoin(user, eq(offers.userId, user.id))
    .leftJoin(profiles, eq(profiles.userId, offers.userId))
    .where(eq(jobs.ownerId, ownerId))
    .orderBy(desc(offers.updatedAt), desc(offers.id))
    .limit(PAGE_SIZE)
    .offset(offset);
  return { items, total, page: currentPage, pageCount };
}

export async function countUnreadOffers(
  db: Db,
  ownerId: string,
): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)` })
    .from(offers)
    .innerJoin(jobs, eq(offers.jobId, jobs.id))
    .where(and(eq(jobs.ownerId, ownerId), isNull(offers.readAt)));
  return Number(row?.count ?? 0);
}

/** Owner-only: an offer on someone else's job is left untouched. */
export async function markOfferRead(
  db: Db,
  offerId: string,
  ownerId: string,
  now = new Date(),
): Promise<boolean> {
  const ownedJobs = db
    .select({ id: jobs.id })
    .from(jobs)
    .where(eq(jobs.ownerId, ownerId));
  // Opening an offer is not an edit: keep updated_at (the inbox sort key) still
  // so reading one cannot reorder the list or duplicate a row across pages.
  const result = await db
    .update(offers)
    .set({ readAt: now, updatedAt: sql`${offers.updatedAt}` })
    .where(and(eq(offers.id, offerId), inArray(offers.jobId, ownedJobs)))
    .run();
  return result.changes > 0;
}

export async function markAllOffersRead(
  db: Db,
  ownerId: string,
  now = new Date(),
): Promise<number> {
  const ownedJobs = db
    .select({ id: jobs.id })
    .from(jobs)
    .where(eq(jobs.ownerId, ownerId));
  const result = await db
    .update(offers)
    .set({ readAt: now, updatedAt: sql`${offers.updatedAt}` })
    .where(and(inArray(offers.jobId, ownedJobs), isNull(offers.readAt)))
    .run();
  return result.changes;
}

export type OfferWithJob = { offer: Offer; job: Job | null };

export type OfferWithJobPage = Page<OfferWithJob>;

/** One page of the offers a member sent, newest first. */
export async function listOffersByUser(
  db: Db,
  userId: string,
  page = 1,
): Promise<OfferWithJobPage> {
  const where = eq(offers.userId, userId);
  const [countRow] = await db
    .select({ total: sql<number>`count(*)` })
    .from(offers)
    .where(where);
  const total = Number(countRow?.total ?? 0);
  const { page: currentPage, pageCount, offset } = paginate(total, page);

  const items = await db
    .select({ offer: offers, job: jobs })
    .from(offers)
    .leftJoin(jobs, eq(offers.jobId, jobs.id))
    .where(where)
    .orderBy(desc(offers.updatedAt), desc(offers.id))
    .limit(PAGE_SIZE)
    .offset(offset);
  return { items, total, page: currentPage, pageCount };
}

export type DashboardStats = {
  clipCount: number;
  totalPlays: number;
  offerCount: number;
  offersReceived: number;
  unreadOffers: number;
};

export async function getDashboardStats(
  db: Db,
  userId: string,
  profileId: string | null,
): Promise<DashboardStats> {
  const [clipRow] = profileId
    ? await db
        .select({
          clipCount: sql<number>`count(*)`,
          totalPlays: sql<number>`coalesce(sum(${demoClips.playCount}), 0)`,
        })
        .from(demoClips)
        .where(eq(demoClips.profileId, profileId))
    : [{ clipCount: 0, totalPlays: 0 }];

  const [offerRow] = await db
    .select({ offerCount: sql<number>`count(*)` })
    .from(offers)
    .where(eq(offers.userId, userId));

  const [receivedRow] = await db
    .select({
      offersReceived: sql<number>`count(*)`,
      unreadOffers: sql<number>`coalesce(sum(case when ${offers.readAt} is null then 1 else 0 end), 0)`,
    })
    .from(offers)
    .innerJoin(jobs, eq(offers.jobId, jobs.id))
    .where(eq(jobs.ownerId, userId));

  return {
    clipCount: Number(clipRow?.clipCount ?? 0),
    totalPlays: Number(clipRow?.totalPlays ?? 0),
    offerCount: Number(offerRow?.offerCount ?? 0),
    offersReceived: Number(receivedRow?.offersReceived ?? 0),
    unreadOffers: Number(receivedRow?.unreadOffers ?? 0),
  };
}
