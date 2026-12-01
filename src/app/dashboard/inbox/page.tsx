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
import { countUnreadOffers, listOffersReceived } from "@/db/queries";
import { requireUser } from "@/lib/session";
import { MarkReadButton } from "@/components/jobs/MarkReadButton";
import { formatRateType } from "@/lib/taxonomy";
import { one } from "@/lib/search-params";

export const metadata = { title: "Inbox" };

function formatDate(value: Date): string {
  return value.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export default async function InboxPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const pageParam = Number(one(sp.page)) || 1;
  const user = await requireUser("/dashboard/inbox");
  const db = await getDb();
  const [offersPage, unread] = await Promise.all([
    listOffersReceived(db, user.id, pageParam),
    countUnreadOffers(db, user.id),
  ]);
  const { items: offers, total, page, pageCount } = offersPage;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-heading text-3xl font-semibold tracking-tight">
            Inbox
          </h1>
          <p className="text-muted-foreground">
            Offers on the jobs you posted, newest first.
          </p>
        </div>
        {unread > 0 && (
          <div className="flex flex-wrap items-center gap-3">
            <Badge>{unread} unread</Badge>
            <MarkReadButton label="Mark all read" />
          </div>
        )}
      </header>

      {total === 0 ? (
        <Empty className="border border-dashed border-input">
          <EmptyHeader>
            <EmptyTitle>No offers yet</EmptyTitle>
            <EmptyDescription>
              When a member offers on one of your jobs it appears here, and we
              email you about it.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button asChild size="lg">
              <Link href="/dashboard/jobs">Go to my jobs</Link>
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <div className="flex flex-col gap-8">
          <ul className="flex flex-col gap-3">
            {offers.map(({ offer, job, actor }) => (
              <Card key={offer.id} className="gap-3 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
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
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {!offer.readAt && <MarkReadButton offerId={offer.id} />}
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/jobs/${job.id}#offers`}>{job.title}</Link>
                    </Button>
                  </div>
                </div>
                {offer.message && (
                  <p className="whitespace-pre-line text-sm text-muted-foreground">
                    {offer.message}
                  </p>
                )}
              </Card>
            ))}
          </ul>

          {pageCount > 1 && (
            <nav
              aria-label="Inbox pages"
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
  return page > 1 ? `/dashboard/inbox?page=${page}` : "/dashboard/inbox";
}
