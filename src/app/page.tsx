import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
  EmptyContent,
} from "@/components/ui/empty";
import { Button } from "@/components/ui/button";
import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/db";
import { listJobs, listLatestClips } from "@/db/queries";
import { Hero } from "@/components/home/Hero";
import { CategoryChips } from "@/components/layout/CategoryChips";
import { ClipFeed } from "@/components/clips/ClipFeed";
import { JobCard } from "@/components/jobs/JobCard";
import { one } from "@/lib/search-params";

export const metadata: Metadata = {
  title: "Vactor — voice talent, on display",
};

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const category = one(sp.category);
  const query = one(sp.q);

  const db = await getDb();
  const [clips, jobsPage] = await Promise.all([
    listLatestClips(db, { category, search: query, limit: 24 }),
    listJobs(db),
  ]);
  const jobs = jobsPage.items.slice(0, 3);

  const items = clips.map(({ clip, actor }) => ({ clip, actor }));

  return (
    <div>
      <Hero query={query} />

      <div className="container-page py-10">
        <div className="mb-6">
          <CategoryChips active={category} query={query} />
        </div>

        <div className="grid gap-10 lg:grid-cols-[1fr_320px]">
          <section className="min-w-0">
            <div className="mb-4 flex items-baseline justify-between gap-4">
              <h2 className="font-heading text-2xl font-semibold tracking-tight">
                {query
                  ? `Results for “${query}”`
                  : category
                    ? `${category} demos`
                    : "Latest demos"}
              </h2>
              <Link
                href="/actors"
                className="whitespace-nowrap text-sm font-medium text-primary hover:text-foreground"
              >
                Browse actors →
              </Link>
            </div>

            {items.length === 0 ? (
              <Empty className="border border-dashed border-input">
                <EmptyHeader>
                  <EmptyTitle>No clips to show yet</EmptyTitle>
                  <EmptyDescription>
                    {query
                      ? "Nothing matched that search. Try another term."
                      : "Once actors upload demo clips, they'll appear here."}
                  </EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <Button asChild size="lg">
                    <Link href="/signup">Add your voice</Link>
                  </Button>
                </EmptyContent>
              </Empty>
            ) : (
              <ClipFeed items={items} />
            )}
          </section>

          <aside className="min-w-0">
            <div className="mb-4 flex items-baseline justify-between gap-4">
              <h2 className="font-heading text-2xl font-semibold tracking-tight">
                Hiring now
              </h2>
              <Link
                href="/jobs"
                className="whitespace-nowrap text-sm font-medium text-primary hover:text-foreground"
              >
                All jobs →
              </Link>
            </div>
            <div className="flex flex-col gap-3">
              {jobs.length === 0 ? (
                <Empty className="border border-dashed border-input p-6">
                  <EmptyDescription>No open roles right now.</EmptyDescription>
                </Empty>
              ) : (
                jobs.map((job) => <JobCard key={job.id} job={job} />)
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
