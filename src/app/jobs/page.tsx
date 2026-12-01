import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { Suspense } from "react";
import type { Metadata } from "next";
import { getDb } from "@/db";
import { listJobs, type JobFilters } from "@/db/queries";
import { JobCard } from "@/components/jobs/JobCard";
import { Skeleton } from "@/components/ui/skeleton";
import { CATEGORIES } from "@/lib/taxonomy";
import { one } from "@/lib/search-params";

export const metadata: Metadata = { title: "Jobs" };

export default async function JobsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const filters: JobFilters = {
    search: one(sp.q),
    category: one(sp.category),
    locationType: one(sp.location),
    page: Number(one(sp.page)) || 1,
  };

  return (
    <div className="container-page py-12">
      <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-2">
          <h1 className="font-heading text-4xl font-semibold tracking-tight">
            Jobs
          </h1>
          <p className="max-w-xl text-muted-foreground">
            Voice work posted by members. Browse open roles and pitch your
            rate, or post a job of your own.
          </p>
        </div>
        <Button asChild size="lg" className="shrink-0">
          <Link href="/jobs/new">Post a job</Link>
        </Button>
      </header>

      <form
        method="get"
        className="mb-8 grid grid-cols-2 items-end gap-3 rounded-4xl border border-border bg-card p-4 md:flex md:flex-wrap"
      >
        <Field className="col-span-2 gap-2 md:min-w-48 md:flex-1">
          <FieldLabel htmlFor="search">Search</FieldLabel>
          <Input
            id="search"
            name="q"
            defaultValue={filters.search}
            placeholder="Role, client, or keyword"
          />
        </Field>
        <Field className="min-w-0 gap-2 md:w-auto">
          <FieldLabel htmlFor="category">Category</FieldLabel>
          <NativeSelect
            id="category"
            name="category"
            defaultValue={filters.category ?? ""}
          >
            <NativeSelectOption value="">Any</NativeSelectOption>
            {CATEGORIES.map((c) => (
              <NativeSelectOption key={c} value={c}>
                {c}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        <Field className="min-w-0 gap-2 md:w-auto">
          <FieldLabel htmlFor="location">Location</FieldLabel>
          <NativeSelect
            id="location"
            name="location"
            defaultValue={filters.locationType ?? ""}
          >
            <NativeSelectOption value="">Any</NativeSelectOption>
            <NativeSelectOption value="remote">Remote</NativeSelectOption>
            <NativeSelectOption value="onsite">On-site</NativeSelectOption>
          </NativeSelect>
        </Field>
        <Button size="lg" type="submit" className="justify-self-start">
          Filter
        </Button>
      </form>

      <Suspense
        fallback={
          <div aria-hidden className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }, (_, index) => (
              <Skeleton key={index} className="h-44 rounded-4xl" />
            ))}
          </div>
        }
      >
        <JobsResults filters={filters} />
      </Suspense>
    </div>
  );
}

async function JobsResults({ filters }: { filters: JobFilters }) {
  const db = await getDb();
  const { items: jobs, total, page, pageCount } = await listJobs(db, filters);
  const filtered = Boolean(
    filters.search || filters.category || filters.locationType,
  );

  if (total === 0) {
    return (
      <Empty className="border border-dashed border-input">
        <EmptyHeader>
          <EmptyTitle>
            {filtered ? "No jobs match those filters" : "No open jobs right now"}
          </EmptyTitle>
          <EmptyDescription>
            {filtered
              ? "Try clearing the filters to see everything that's open."
              : "Closed and past-deadline posts leave the board. Post a job to start the next one."}
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          {filtered ? (
            <Button asChild size="lg" variant="outline">
              <Link href="/jobs">Clear filters</Link>
            </Button>
          ) : (
            <Button asChild size="lg">
              <Link href="/jobs/new">Post a job</Link>
            </Button>
          )}
        </EmptyContent>
      </Empty>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {jobs.map((job) => (
          <JobCard key={job.id} job={job} />
        ))}
      </div>

      {pageCount > 1 && (
        <nav
          aria-label="Job pages"
          className="flex flex-wrap items-center justify-between gap-3"
        >
          <Button
            asChild={page > 1}
            size="lg"
            variant="outline"
            disabled={page === 1}
          >
            {page > 1 ? (
              <Link href={pageHref(filters, page - 1)} rel="prev">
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
              <Link href={pageHref(filters, page + 1)} rel="next">
                Next
              </Link>
            ) : (
              <span>Next</span>
            )}
          </Button>
        </nav>
      )}
    </div>
  );
}

function pageHref(filters: JobFilters, page: number): string {
  const params = new URLSearchParams();
  if (filters.search) params.set("q", filters.search);
  if (filters.category) params.set("category", filters.category);
  if (filters.locationType) params.set("location", filters.locationType);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/jobs?${query}` : "/jobs";
}
