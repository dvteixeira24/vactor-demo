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

export const ACTORS_PAGE_SIZE = 24;

export type ActorFilters = {
  search?: string;
  category?: string;
  language?: string;
  tag?: string;
  page?: number;
};

export type ActorPage = {
  items: ActorListItem[];
  total: number;
  page: number;
  pageCount: number;
};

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

  const clipCount = sql<number>`(
    select count(*) from ${demoClips} where ${demoClips.profileId} = ${profiles.id}
  )`;
  const where = and(...conditions);

  const [countRow] = await db
    .select({ total: sql<number>`count(*)` })
    .from(profiles)
    .where(where);
  const total = Number(countRow?.total ?? 0);
  const pageCount = Math.max(1, Math.ceil(total / ACTORS_PAGE_SIZE));
  const currentPage = Math.min(Math.max(1, page), pageCount);

  const rows = await db
    .select({ ...getTableColumns(profiles), clipCount })
    .from(profiles)
    .where(where)
    .orderBy(desc(profiles.createdAt), desc(profiles.id))
    .limit(ACTORS_PAGE_SIZE)
    .offset((currentPage - 1) * ACTORS_PAGE_SIZE);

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
  limit?: number;
};

export async function listJobs(
  db: Db,
  { search, category, locationType, limit = 40 }: JobFilters = {},
): Promise<Job[]> {
  const today = new Date().toISOString().slice(0, 10);
  const conditions = [
    eq(jobs.isActive, true),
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
  return db
    .select()
    .from(jobs)
    .where(and(...conditions))
    .orderBy(desc(jobs.postedAt))
    .limit(limit);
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

export type OfferWithJob = { offer: Offer; job: Job | null };

export async function listOffersByUser(
  db: Db,
  userId: string,
): Promise<OfferWithJob[]> {
  return db
    .select({ offer: offers, job: jobs })
    .from(offers)
    .leftJoin(jobs, eq(offers.jobId, jobs.id))
    .where(eq(offers.userId, userId))
    .orderBy(desc(offers.createdAt));
}

export type DashboardStats = {
  clipCount: number;
  totalPlays: number;
  offerCount: number;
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

  return {
    clipCount: Number(clipRow?.clipCount ?? 0),
    totalPlays: Number(clipRow?.totalPlays ?? 0),
    offerCount: Number(offerRow?.offerCount ?? 0),
  };
}
