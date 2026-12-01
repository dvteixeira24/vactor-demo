import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
  EmptyContent,
} from "@/components/ui/empty";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { getDb } from "@/db";
import { listOffersByUser } from "@/db/queries";
import { requireUser } from "@/lib/session";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { formatRateType } from "@/lib/taxonomy";
import { one } from "@/lib/search-params";

export const metadata = { title: "Offers" };

export default async function OffersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const user = await requireUser("/dashboard/offers");
  const db = await getDb();
  const {
    items: offers,
    total,
    page,
    pageCount,
  } = await listOffersByUser(db, user.id, Number(one(sp.page)) || 1);

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-1">
        <h1 className="font-heading text-3xl font-semibold tracking-tight">
          Offers
        </h1>
        <p className="text-muted-foreground">
          Offers you&apos;ve sent and where they stand.
        </p>
      </header>

      {total === 0 ? (
        <Empty className="border border-dashed border-input">
          <EmptyHeader>
            <EmptyTitle>No offers yet</EmptyTitle>
            <EmptyDescription>
              Browse the job board and pitch for a role to see it here.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button asChild size="lg">
              <Link href="/jobs">Browse jobs</Link>
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <div className="flex flex-col gap-8">
          <ul className="flex flex-col gap-3">
            {offers.map(({ offer, job }) => (
              <Card
                key={offer.id}
                asChild
                className="flex-row flex-wrap items-center justify-between gap-4 p-4"
              >
                <li>
                  <div className="min-w-0">
                    {job ? (
                      <Link
                        href={`/jobs/${job.id}`}
                        className="font-medium hover:underline"
                      >
                        {job.title}
                      </Link>
                    ) : (
                      <span className="font-medium text-foreground">
                        Job removed
                      </span>
                    )}
                    <p className="mt-1 text-sm text-muted-foreground">
                      {offer.currency} {offer.rateAmount}{" "}
                      {formatRateType(offer.rateType)}
                      {job ? ` · ${job.clientName}` : ""}
                    </p>
                  </div>
                  <Badge variant="secondary">Submitted</Badge>
                </li>
              </Card>
            ))}
          </ul>

          {pageCount > 1 && (
            <nav
              aria-label="Sent offer pages"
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
  return page > 1 ? `/dashboard/offers?page=${page}` : "/dashboard/offers";
}
