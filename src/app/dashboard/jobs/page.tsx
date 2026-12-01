import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import Link from "next/link";
import { getDb } from "@/db";
import { listJobsByOwner } from "@/db/queries";
import { requireUser } from "@/lib/session";
import { getJobStatus, type JobStatus } from "@/lib/job-posting";
import { formatBudget } from "@/lib/jobs";
import { one } from "@/lib/search-params";

export const metadata = { title: "My jobs" };

const statusVariant: Record<JobStatus, "default" | "secondary" | "outline"> = {
  open: "default",
  expired: "secondary",
  closed: "outline",
};

const statusLabel: Record<JobStatus, string> = {
  open: "Open",
  closed: "Closed",
  expired: "Deadline passed",
};

export default async function MyJobsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const user = await requireUser("/dashboard/jobs");
  const db = await getDb();
  const {
    items: jobs,
    total,
    page,
    pageCount,
  } = await listJobsByOwner(db, user.id, Number(one(sp.page)) || 1);

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-heading text-3xl font-semibold tracking-tight">
            My jobs
          </h1>
          <p className="text-muted-foreground">
            Posts you own, including closed and past-deadline jobs only you can
            see.
          </p>
        </div>
        <Button asChild size="lg">
          <Link href="/jobs/new">Post a job</Link>
        </Button>
      </header>

      {total === 0 ? (
        <Empty className="border border-dashed border-input">
          <EmptyHeader>
            <EmptyTitle>You haven&apos;t posted a job yet</EmptyTitle>
            <EmptyDescription>
              Post a role and offers land in your inbox as members send them.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button asChild size="lg">
              <Link href="/jobs/new">Post a job</Link>
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <div className="flex flex-col gap-8">
          <ul className="flex flex-col gap-3">
            {jobs.map(({ job, offerCount, unreadCount }) => {
              const status = getJobStatus(job);
              return (
                <Card
                  key={job.id}
                  asChild
                  className="flex-row flex-wrap items-center justify-between gap-4 p-5"
                >
                  <li>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/jobs/${job.id}`}
                          className="font-medium hover:underline"
                        >
                          {job.title}
                        </Link>
                        <Badge variant={statusVariant[status]}>
                          {statusLabel[status]}
                        </Badge>
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {formatBudget(job)} · {job.category} ·{" "}
                        {job.locationType === "remote" ? "Remote" : "On-site"}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      {unreadCount > 0 && <Badge>{unreadCount} new</Badge>}
                      <Link
                        href={`/jobs/${job.id}#offers`}
                        className="text-sm text-muted-foreground hover:text-foreground"
                      >
                        {offerCount === 0
                          ? "No offers"
                          : `${offerCount} ${offerCount === 1 ? "offer" : "offers"}`}
                      </Link>
                      <Button asChild size="sm" variant="outline">
                        <Link href={`/jobs/${job.id}/edit`}>Edit</Link>
                      </Button>
                    </div>
                  </li>
                </Card>
              );
            })}
          </ul>

          {pageCount > 1 && (
            <nav
              aria-label="My job pages"
              className="flex flex-wrap items-center justify-between gap-3"
            >
              <Button
                asChild={page > 1}
                size="lg"
                variant="outline"
                disabled={page === 1}
              >
                {page > 1 ? (
                  <Link href={pageHref(page - 1)} rel="prev">
                    Previous
                  </Link>
                ) : (
                  <span>Previous</span>
                )}
              </Button>
              <span className="text-sm text-muted-foreground" aria-live="polite">
                Page {page} of {pageCount}
              </span>
              <Button
                asChild={page < pageCount}
                size="lg"
                variant="outline"
                disabled={page === pageCount}
              >
                {page < pageCount ? (
                  <Link href={pageHref(page + 1)} rel="next">
                    Next
                  </Link>
                ) : (
                  <span>Next</span>
                )}
              </Button>
            </nav>
          )}
        </div>
      )}
    </div>
  );
}

function pageHref(page: number): string {
  return page > 1 ? `/dashboard/jobs?page=${page}` : "/dashboard/jobs";
}
