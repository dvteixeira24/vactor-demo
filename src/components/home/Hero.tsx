import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Search } from "lucide-react";

export function Hero({ query }: { query?: string }) {
  return (
    <section className="border-b border-border bg-card">
      <div className="container-page flex flex-col items-center gap-6 py-12 text-center sm:py-20">
        <h1 className="max-w-3xl text-balance font-heading text-4xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">
          Find the voice that fits your story.
        </h1>
        <p className="max-w-xl text-lg text-muted-foreground">
          Listen to demo clips from voice actors, build your own portfolio, and
          pitch for roles — all in one place.
        </p>

        <form
          method="get"
          action="/"
          className="flex w-full max-w-xl items-center gap-2"
        >
          <Input
            name="q"
            defaultValue={query}
            placeholder="Search clips and actors"
            aria-label="Search clips and actors"
            className="flex-1"
          />
          <Button size="lg" type="submit">
            <Search aria-hidden />
            Search
          </Button>
        </form>
        <Badge variant="outline">Voice talent, on display</Badge>
      </div>
    </section>
  );
}
