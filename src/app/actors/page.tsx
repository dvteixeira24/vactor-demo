import {
  Empty,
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
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/db";
import { listActors, type ActorFilters } from "@/db/queries";
import { ActorCard } from "@/components/profile/ActorCard";
import { Skeleton } from "@/components/ui/skeleton";
import { CATEGORIES, LANGUAGES, VOICE_TAGS } from "@/lib/taxonomy";
import { one } from "@/lib/search-params";

export const metadata: Metadata = { title: "Actors" };

export default async function ActorsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const filters: ActorFilters = {
    search: one(sp.q),
    category: one(sp.category),
    language: one(sp.language),
    tag: one(sp.tag),
    page: Number(one(sp.page)) || 1,
  };

  return (
    <div className="container-page py-12">
      <header className="mb-8 flex flex-col gap-2">
        <h1 className="font-heading text-4xl font-semibold tracking-tight">
          Actors
        </h1>
        <p className="max-w-xl text-muted-foreground">
          Browse voice talent by category, language, and voice character.
        </p>
      </header>

      <form
        method="get"
        className="mb-8 grid grid-cols-2 items-end gap-3 rounded-4xl border border-border bg-card p-4 md:flex md:flex-wrap"
      >
        <Field className="col-span-2 gap-2 md:min-w-44 md:flex-1">
          <FieldLabel htmlFor="search">Search</FieldLabel>
          <Input
            id="search"
            name="q"
            defaultValue={filters.search}
            placeholder="Name, location, or handle"
          />
        </Field>
        <Select
          name="category"
          label="Category"
          options={CATEGORIES}
          value={filters.category}
        />
        <Select
          name="language"
          label="Language"
          options={LANGUAGES}
          value={filters.language}
        />
        <Select
          name="tag"
          label="Voice"
          options={VOICE_TAGS}
          value={filters.tag}
        />
        <Button size="lg" type="submit" className="justify-self-start">
          Filter
        </Button>
      </form>

      <Suspense
        fallback={
          <div aria-hidden className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }, (_, index) => (
              <Skeleton key={index} className="h-52 rounded-4xl" />
            ))}
          </div>
        }
      >
        <ActorsResults filters={filters} />
      </Suspense>
    </div>
  );
}

async function ActorsResults({ filters }: { filters: ActorFilters }) {
  const db = await getDb();
  const { items: actors, total, page, pageCount } = await listActors(db, filters);

  if (total === 0) {
    const filtered = Boolean(
      filters.search || filters.category || filters.language || filters.tag,
    );
    return (
      <Empty className="border border-dashed border-input">
        <EmptyHeader>
          <EmptyTitle>
            {filtered ? "No actors match those filters" : "No actors yet"}
          </EmptyTitle>
          <EmptyDescription>
            {filtered
              ? "Try widening your search, or clear the filters to see everyone."
              : "Published profiles will appear here once actors join."}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {actors.map((actor) => (
          <ActorCard key={actor.id} actor={actor} />
        ))}
      </div>

      {pageCount > 1 && (
        <nav
          aria-label="Actor pages"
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

function pageHref(filters: ActorFilters, page: number): string {
  const params = new URLSearchParams();
  if (filters.search) params.set("q", filters.search);
  if (filters.category) params.set("category", filters.category);
  if (filters.language) params.set("language", filters.language);
  if (filters.tag) params.set("tag", filters.tag);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/actors?${query}` : "/actors";
}

function Select({
  name,
  label,
  options,
  value,
}: {
  name: string;
  label: string;
  options: readonly string[];
  value?: string;
}) {
  return (
    <Field className="min-w-0 gap-2 md:w-auto">
      <FieldLabel htmlFor={name}>{label}</FieldLabel>
      <NativeSelect id={name} name={name} defaultValue={value ?? ""}>
        <NativeSelectOption value="">Any</NativeSelectOption>
        {options.map((option) => (
          <NativeSelectOption key={option} value={option}>
            {option}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </Field>
  );
}
