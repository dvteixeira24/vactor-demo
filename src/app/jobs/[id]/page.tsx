import { Button } from "@/components/ui/button";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Building2, CalendarClock, MapPin } from "lucide-react";
import { getDb } from "@/db";
import { getJobById, getOffer } from "@/db/queries";
import { getSession } from "@/lib/session";
import { OfferForm } from "@/components/jobs/OfferForm";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { formatBudget, formatDeadline, isPastDeadline } from "@/lib/jobs";
import { formatRateType } from "@/lib/taxonomy";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const db = await getDb();
  const job = await getJobById(db, id);
  return { title: job?.isActive ? job.title : "Job" };
}

export default async function JobDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const db = await getDb();
  const job = await getJobById(db, id);
  if (!job || !job.isActive) notFound();

  const session = await getSession();
  const existingOffer = session
    ? await getOffer(db, job.id, session.user.id)
    : null;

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
            {isPastDeadline(job.deadline) ? (
              <div className="flex flex-col gap-3 text-center">
                <p className="font-medium text-foreground">
                  This job&apos;s deadline has passed
                </p>
                <p className="text-sm text-muted-foreground">
                  It is no longer accepting offers.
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
    </div>
  );
}
