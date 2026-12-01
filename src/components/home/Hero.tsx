import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Search } from "lucide-react";
import { HeroSignal } from "./HeroSignal";

export function Hero({ query }: { query?: string }) {
  return (
    <section className="relative overflow-hidden border-b border-border bg-foreground text-background">
      <HeroSignal className="pointer-events-none absolute inset-0 h-full w-full" />
      <div className="relative mx-auto flex min-h-[40rem] max-w-5xl items-center justify-center px-4 py-8 sm:min-h-0 sm:px-6 sm:py-24">
        <div
          className="flex w-full max-w-2xl flex-col items-center gap-5 rounded-[2rem] border border-background/15 bg-foreground px-6 py-8 text-center shadow-2xl shadow-black/40 sm:px-10 sm:py-12"
        >
          <p className="flex items-center gap-2 text-[11px] uppercase tracking-[0.08em] text-background/60">
            <span aria-hidden className="size-2 animate-pulse rounded-full bg-background" />
            Voice talent, on display
          </p>
          <h1 className="text-balance text-4xl font-semibold leading-[1.02] tracking-tight sm:text-6xl sm:leading-[1.02]">
            Find the voice that fits your story.
          </h1>
          <p className="max-w-xl text-lg text-background/65">
            Listen to demo clips from voice actors, build your own portfolio, and
            pitch for roles — all in one place.
          </p>
          <form
            method="get"
            action="/"
            className="flex w-full max-w-xl flex-col items-stretch gap-2 sm:flex-row sm:items-center"
          >
            <Input
              name="q"
              defaultValue={query}
              placeholder="Search clips and actors"
              aria-label="Search clips and actors"
              className="flex-1 border-background/20 bg-background/10 text-background placeholder:text-background/50 focus-visible:outline-background"
            />
            <Button
              type="submit"
              size="lg"
              className="w-full bg-background text-foreground hover:bg-background/90 focus-visible:outline-background sm:w-auto"
            >
              <Search aria-hidden />
              Search
            </Button>
          </form>
        </div>
      </div>
    </section>
  );
}
