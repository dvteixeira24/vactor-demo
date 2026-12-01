import { Button } from "@/components/ui/button";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Building2, CalendarClock, MapPin } from "lucide-react";
import { getDb } from "@/db";
import { getJobById, getOffer, listOffersForJob } from "@/db/queries";
import { getSession } from "@/lib/session";
import { isOwner } from "@/lib/authz";
import { getJobStatus, canViewJob, type JobStatus } from "@/lib/job-posting";
import { OfferForm } from "@/components/jobs/OfferForm";
import { CloseJobButton } from "@/components/jobs/CloseJobButton";
import { MarkReadButton } from "@/components/jobs/MarkReadButton";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { formatBudget, formatDeadline } from "@/lib/jobs";
import { formatRateType } from "@/lib/taxonomy";
import { one } from "@/lib/search-params";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const db = await getDb();
  const job = await getJobById(db, id);
  if (!job) return { title: "Job" };
  // A closed or expired post 404s for strangers, so its title must not leak.
  const session = await getSession();
  const visible = canViewJob(job, session?.user.id);
  return { title: visible ? job.title : "Job" };
}

const statusLabel: Record<JobStatus, string> = {
  open: "Open",
  closed: "Closed",
  expired: "Deadline passed",
};

function formatDate(value: Date): string {
  return value.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export default async function JobDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const page = Number(one(sp.page)) || 1;
  const db = await getDb();
  const job = await getJobById(db, id);
  if (!job) notFound();

  const session = await getSession();
  const owner = isOwner(job.ownerId, session?.user.id);
  const status = getJobStatus(job);
  if (!canViewJob(job, session?.user.id)) notFound();

  const existingOffer =
    session && !owner && status === "open"
      ? await getOffer(db, job.id, session.user.id)
      : null;
  const offers = owner ? await listOffersForJob(db, job.id, page) : null;

  const deadline = formatDeadline(job.deadline);

  return (
    <div className="container-page py-12">
      <Link
        href="/jobs"
        className="text-sm text-muted-foreground hover:text-foreground"
      >
        ← All jobs
      </Link>

      <div className="mt-6 grid gap-10 lg:grid-cols-[1fr_360px]">
        <article className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <Badge variant="secondary">{job.category}</Badge>
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              <MapPin className="size-3.5" aria-hidden />
              {job.locationType === "remote" ? "Remote" : "On-site"}
            </span>
            {owner && <Badge variant={status === "open" ? "default" : "outline"}>{statusLabel[status]}</Badge>}
          </div>

          <h1 className="mt-4 font-heading text-4xl font-semibold tracking-tight">
            {job.title}
          </h1>

          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <Building2 className="size-4" aria-hidden />
              {job.clientName}
            </span>
            {deadline && (
              <span className="inline-flex items-center gap-1.5">
                <CalendarClock className="size-4" aria-hidden />
                Apply by {deadline}
              </span>
            )}
          </div>

          <Card className="mt-6 gap-0 p-5">
            <p className="text-sm text-muted-foreground">Budget</p>
            <p className="mt-1 text-xl font-medium text-foreground">
              {formatBudget(job)}
              <span className="ml-1.5 text-sm font-normal text-muted-foreground">
                {formatRateType(job.rateType)}
              </span>
            </p>
          </Card>

          <div className="mt-8">
            <p className="whitespace-pre-line text-muted-foreground">
              {job.description}
            </p>
          </div>

          {job.tags.length > 0 && (
            <div className="mt-8 flex flex-wrap gap-2">
              {job.tags.map((tag) => (
                <Badge key={tag} variant="outline">
                  {tag}
                </Badge>
              ))}
            </div>
          )}
        </article>

        <aside className="min-w-0">
          <Card className="sticky top-24 gap-0 p-5">
            {owner ? (
              <div className="flex flex-col gap-4">
                <div>
                  <h2 className="font-heading text-lg font-semibold tracking-tight">
                    Manage this job
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {status === "open"
                      ? "It is live on the public board."
                      : status === "closed"
                        ? "Closed by you; only you can see it now."
                        : "Past its deadline; only you can see it now."}
                  </p>
                </div>
                <Button asChild size="lg">
                  <Link href={`/jobs/${job.id}/edit`}>Edit job</Link>
                </Button>
                {status === "open" && <CloseJobButton jobId={job.id} />}
                <Button asChild size="lg" variant="outline">
                  <Link href="/dashboard/inbox">Offers inbox</Link>
                </Button>
              </div>
            ) : status !== "open" ? (
              <div className="flex flex-col gap-3 text-center">
                <p className="font-medium text-foreground">
                  This job is no longer open
                </p>
                <Button asChild size="lg">
                  <Link href="/jobs">Browse open jobs</Link>
                </Button>
              </div>
            ) : !session ? (
              <div className="flex flex-col gap-3 text-center">
                <p className="font-medium text-foreground">
                  Sign in to submit an offer
                </p>
                <p className="text-sm text-muted-foreground">
                  Create a profile and pitch your rate for this role.
                </p>
                <Button asChild size="lg">
                  <Link
                    href={`/login?callbackUrl=${encodeURIComponent(`/jobs/${job.id}`)}`}
                  >
                    Sign in
                  </Link>
                </Button>
              </div>
            ) : !job.ownerId ? (
              <div className="flex flex-col gap-3 text-center">
                <p className="font-medium text-foreground">
                  This demo job isn&apos;t accepting offers
                </p>
                <p className="text-sm text-muted-foreground">
                  Only jobs posted by a member can receive offers.
                </p>
                <Button asChild size="lg">
                  <Link href="/jobs">Browse open jobs</Link>
                </Button>
              </div>
            ) : (
              <>
                <h2 className="mb-4 font-heading text-lg font-semibold tracking-tight">
                  {existingOffer ? "Your offer" : "Make an offer"}
                </h2>
                {existingOffer && (
                  <p className="mb-4 text-sm text-muted-foreground">
                    You submitted this offer — update it any time.
                  </p>
                )}
                <OfferForm jobId={job.id} initial={existingOffer} />
              </>
            )}
          </Card>
        </aside>
      </div>

      {owner && offers && (
        <section id="offers" className="mt-12 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-heading text-2xl font-semibold tracking-tight">
                Offers received
              </h2>
              <p className="text-sm text-muted-foreground">
                {offers.total === 0
                  ? "No offers yet."
                  : `${offers.total} ${offers.total === 1 ? "offer" : "offers"}, newest first.`}
              </p>
            </div>
            {offers.total > 0 && (
              <Button asChild variant="outline">
                <Link href="/dashboard/inbox">Open inbox</Link>
              </Button>
            )}
          </div>

          {offers.items.length === 0 ? (
            <Card className="gap-0 p-5 text-sm text-muted-foreground">
              When an actor sends an offer it appears here and in your inbox.
            </Card>
          ) : (
            <>
              <ul className="flex flex-col gap-3">
                {offers.items.map(({ offer, actor }) => (
                  <Card
                    key={offer.id}
                    asChild
                    className="flex-row flex-wrap items-start justify-between gap-4 p-5"
                  >
                    <li>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          {actor.handle ? (
                            <Link
                              href={`/actors/${actor.handle}`}
                              className="font-medium hover:underline"
                            >
                              {actor.displayName}
                            </Link>
                          ) : (
                            <span className="font-medium">{actor.displayName}</span>
                          )}
                          {!offer.readAt && <Badge>New</Badge>}
                        </div>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {offer.currency} {offer.rateAmount}{" "}
                          {formatRateType(offer.rateType)} ·{" "}
                          {formatDate(offer.createdAt)}
                        </p>
                        {offer.message && (
                          <p className="mt-3 whitespace-pre-line text-sm text-muted-foreground">
                            {offer.message}
                          </p>
                        )}
                      </div>
                      {!offer.readAt && <MarkReadButton offerId={offer.id} />}
                    </li>
                  </Card>
                ))}
              </ul>

              {offers.pageCount > 1 && (
                <nav
                  aria-label="Offer pages"
                  className="flex flex-wrap items-center justify-between gap-3"
                >
                  <Button
                    asChild={offers.page > 1}
                    size="lg"
                    variant="outline"
                    disabled={offers.page === 1}
                  >
                    {offers.page > 1 ? (
                      <Link href={pageHref(job.id, offers.page - 1)} rel="prev">
                        Previous
                      </Link>
                    ) : (
                      <span>Previous</span>
                    )}
                  </Button>
                  <span
                    className="text-sm text-muted-foreground"
                    aria-live="polite"
                  >
                    Page {offers.page} of {offers.pageCount}
                  </span>
                  <Button
                    asChild={offers.page < offers.pageCount}
                    size="lg"
                    variant="outline"
                    disabled={offers.page === offers.pageCount}
                  >
                    {offers.page < offers.pageCount ? (
                      <Link href={pageHref(job.id, offers.page + 1)} rel="next">
                        Next
                      </Link>
                    ) : (
                      <span>Next</span>
                    )}
                  </Button>
                </nav>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}

function pageHref(jobId: string, page: number): string {
  return page > 1 ? `/jobs/${jobId}?page=${page}#offers` : `/jobs/${jobId}#offers`;
}
